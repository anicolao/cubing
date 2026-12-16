//! A single cancellable BLE session owns both cubes and the robot. While one
//! cube is being prepared, only the other cube can emit timed turns.
mod motion;
mod mount;
mod recovery;
mod station;
#[cfg(test)]
mod tests;

use crate::{
    error, gan,
    radio::{connected, Radio},
    robot::{self, Robot},
    Result,
};
use btleplug::{api::Peripheral as _, platform::Peripheral};
use motion::{drive, drive_burst};
use mount::{probes, sensor_frame};
use station::{Cube, Station};
#[cfg(test)]
use {
    mount::{axis, mount},
    station::wait_for_settle,
    std::time::Instant,
};

use recovery::Trail;
use serde::Serialize;
use std::{sync::Mutex, time::Duration};
use tauri::{ipc::Channel, State};
use tokio::{
    sync::oneshot,
    time::{sleep, timeout},
};

#[derive(Serialize, Clone)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Event {
    Linking {
        label: String,
    },
    Ready,
    Turn {
        cube: usize,
        token: String,
        time: u64,
    },
    Progress {
        cube: usize,
        count: usize,
        turns: Vec<String>,
    },
    Mounted {
        cube: usize,
        frame: String,
        request: u32,
    },
    Prepared {
        cube: usize,
        turns: Vec<String>,
        frame: String,
    },
    Recovered {
        cube: usize,
    },
    Blocked {
        cube: usize,
        reason: String,
        confirmable: bool,
        recoverable: bool,
    },
}

struct Job {
    enabled: String,
    cube: usize,
    moves: Vec<String>,
    confirm: bool,
    recover: bool,
    burst: bool,
}
#[derive(Default)]
pub struct Control(
    Mutex<Option<(String, String, oneshot::Sender<Job>)>>,
    Mutex<Option<(String, u32, oneshot::Sender<Option<Vec<String>>>)>>,
);

// Only a pending mount check can receive a replacement route. A delayed
// response must never be interpreted as a new request to start the robot.
#[tauri::command]
pub fn robot_route(
    control: State<'_, Control>,
    session: String,
    request: u32,
    moves: Option<Vec<String>>,
) -> Result<()> {
    let mut pending = control.1.lock().unwrap();
    if pending
        .as_ref()
        .is_some_and(|(s, n, _)| s == &session && *n == request)
    {
        let (_, _, send) = pending.take().unwrap();
        return send.send(moves).map_err(|_| "Mount check expired.".into());
    }
    Err("No matching mount check.".into())
}

fn profile(enabled: &str) -> Result<()> {
    if enabled
        .char_indices()
        .any(|(i, f)| !robot::FACES.contains(f) || enabled[..i].contains(f))
    {
        return Err("Invalid robot health profile.".into());
    }
    Ok(())
}

fn validate(cube: usize, moves: &[String], enabled: &str) -> Result<()> {
    profile(enabled)?;
    if cube > 1 || moves.len() > 80 {
        return Err("Expected one cube and at most 80 motor turns.".into());
    }
    for m in moves {
        robot::packet(&[m])?;
        if !enabled.contains(&m[..1]) {
            return Err(format!("Motor {} disabled in Robot health.", &m[..1]));
        }
    }
    Ok(())
}

#[tauri::command]
pub fn robot_prepare(
    control: State<'_, Control>,
    session: String,
    cube: usize,
    moves: Vec<String>,
    confirm: bool,
    recover: bool,
    burst: bool,
) -> Result<()> {
    if recover && (cube > 1 || !moves.is_empty() || confirm || burst) {
        return Err("Invalid recovery request.".into());
    }
    let mut control = control.0.lock().unwrap();
    let (_, enabled, _) = control
        .as_ref()
        .filter(|(key, _, _)| key == &session)
        .ok_or("Robot busy or session ended.")?;
    validate(cube, &moves, enabled)?;
    let (_, enabled, send) = control.take().unwrap();
    send.send(Job {
        enabled,
        cube,
        moves,
        confirm,
        recover,
        burst,
    })
    .map_err(|_| "Robot disconnected.".into())
}

async fn release(devices: &[Peripheral]) {
    for device in devices.iter().rev() {
        let _ = timeout(Duration::from_secs(2), device.disconnect()).await;
    }
}

#[tauri::command]
pub async fn robot_wake(radio: State<'_, Radio>, id: String, enabled: String) -> Result<()> {
    profile(&enabled)?;
    let motor = enabled.get(..1).ok_or("No enabled motor for wake.")?;
    let devices = radio.take(&[id])?;
    let mut stop = radio.sessions.begin().await;
    let result = tokio::select! {
        biased;
        _ = stop.changed() => Err("Wake cancelled.".into()),
        res = timeout(Duration::from_secs(15), async {
            Robot::open(&devices[0]).await?.wake(motor).await
        }) => res.unwrap_or_else(|_| Err("Robot wake timed out.".into())),
    };
    release(&devices).await;
    result
}

#[tauri::command]
pub async fn robot_connect(
    control: State<'_, Control>,
    radio: State<'_, Radio>,
    session: String,
    ids: [String; 3],
    enabled: String,
    addresses: [String; 2],
    channel: Channel<Event>,
) -> Result<()> {
    profile(&enabled)?;
    let devices = radio.take(&ids)?;
    let mut stop = radio.sessions.begin().await;
    let result = tokio::select! {
        biased;
        _ = stop.changed() => Ok(()),
        res = run(&devices, addresses, &session, &enabled, &control, &channel) => res,
    };
    control.0.lock().unwrap().take();
    control.1.lock().unwrap().take();
    release(&devices).await;
    result
}

type Packet = [u8; 20];
// Cube-frame quarter turns and intervals in milliseconds.
type Reports = Vec<(String, u16)>;

// The electronics can be out of sync with the stickers. Keep the user's
// reference local to this particular connection, without resetting firmware.
struct Reference {
    solved: Packet,
    trail: Option<Trail>,
    pending: Option<(Packet, u8)>,
}
// Ignore reserved fields but bind a visual confirmation to one exact
// reading, including the move counter (a turn and undo changes it).
fn reading(packet: Packet) -> (Packet, u8) {
    (gan::position(packet), (packet[0] << 4) | (packet[1] >> 4))
}

impl Reference {
    fn unknown_position(&mut self, packet: Packet) -> String {
        self.pending = Some(reading(packet));
        "Bluetooth matches neither the solved position nor a step of this scramble. No turns sent. Check all six faces.".into()
    }
}

impl Default for Reference {
    fn default() -> Self {
        // Gen 2 identity permutation and zero orientations.
        let mut solved = [0; 20];
        solved[2..12].copy_from_slice(&[0x53, 0x97, 0, 0, 2, 0x46, 0x8a, 0xcf, 0x13, 0x40]);
        Self {
            solved,
            pending: None,
            trail: None,
        }
    }
}

#[cfg(test)]
async fn prepare(
    station: &mut impl Station,
    job: &Job,
    reference: &mut Reference,
    progress: impl FnMut(&[String]) -> Result<()>,
) -> Result<(Vec<String>, String)> {
    prepare_framed(
        station,
        job,
        reference,
        progress,
        None::<fn(String) -> std::future::Ready<Result<Vec<String>>>>,
    )
    .await
}

async fn prepare_framed<F: std::future::Future<Output = Result<Vec<String>>>>(
    station: &mut impl Station,
    job: &Job,
    reference: &mut Reference,
    mut progress: impl FnMut(&[String]) -> Result<()>,
    replan: Option<impl FnOnce(String) -> F>,
) -> Result<(Vec<String>, String)> {
    validate(job.cube, &job.moves, &job.enabled)?;
    let pending = reference.pending.take();
    let packet = if reference.trail.is_some() {
        station.recovery_snapshot().await?
    } else {
        station.snapshot().await?
    };
    let (start, counter) = reading(packet);
    if job.confirm {
        if pending != Some((start, counter)) {
            return Err("Cube moved since the last check. Check it and retry.".into());
        }
    } else if let Some(trail) = &mut reference.trail {
        if start != trail.origin {
            if trail.prefix(start).is_some() {
                return Err(
                    "Cube matches a step of the interrupted scramble. Choose Undo to solved."
                        .into(),
                );
            }
            return Err(reference.unknown_position(packet));
        }
    } else if start != reference.solved {
        reference.pending = Some((start, counter));
        return Err(
            "The Bluetooth position differs from the solved reference. Check all six faces.".into(),
        );
    }
    // With no motor prefix the hand scramble uses the default GAN frame.
    if job.moves.is_empty() {
        reference.solved = start;
        reference.trail = None;
        return Ok((Vec::new(), "URFDLB".into()));
    }
    let probes = probes(&job.enabled);
    let trail = reference.trail.insert(Trail::new(start));
    let mut check = Vec::new();
    for &motor in &probes {
        trail.probing(motor);
        let step = format!("Mount check {} of {}", check.len() + 1, probes.len() * 2);
        let face = drive(station, motor, &step, start, None, Some(trail)).await?;
        let step = format!("Mount check {} of {}", check.len() + 2, probes.len() * 2);
        let undo = drive(
            station,
            &format!("{motor}'"),
            &step,
            gan::after(start, &face),
            Some(&format!("{face}'")),
            Some(trail),
        )
        .await?;
        check.push(face);
        check.push(undo);
    }
    let frame = sensor_frame(&probes, &check)?;
    reference.solved = start;
    reference.trail = None;
    let moves = if let Some(plan) = replan.filter(|_| frame != "URFDLB") {
        let route = plan(frame.clone()).await?;
        validate(job.cube, &route, &job.enabled)?;
        // Planning may have taken a few seconds. Recheck before motion.
        if gan::position(station.snapshot().await?) != start {
            return Err("Cube moved while planning. Check the mount and retry.".into());
        }
        route
    } else {
        job.moves.clone()
    };
    if moves.is_empty() {
        return Ok((vec![], frame));
    }
    let trail = reference.trail.insert(Trail::new(start));
    let mut turns = vec![];
    for motors in moves.chunks(if job.burst { 4 } else { 1 }) {
        let expected = motors
            .iter()
            .map(|motor| {
                let i = "URFDLB".find(&motor[..1]).unwrap();
                format!("{}{}", frame.as_bytes()[i] as char, &motor[1..])
            })
            .collect::<Vec<_>>();
        if job.burst {
            drive_burst(station, trail, motors, &expected)
                .await
                .map_err(|e| {
                    format!(
                        "Scramble turns {}–{} · {e}",
                        turns.len() + 1,
                        turns.len() + motors.len()
                    )
                })?;
        } else {
            let step = format!("Scramble turn {} of {}", turns.len() + 1, moves.len());
            let before = trail.record(&motors[0], &expected[0]);
            drive(
                station,
                &motors[0],
                &step,
                before,
                Some(&expected[0]),
                Some(trail),
            )
            .await?;
        }
        turns.extend(expected);
        progress(&turns)?;
    }
    if trail.end() == start {
        return Err("Cube still reports solved.".into());
    }
    reference.trail = None;
    Ok((turns, frame))
}

async fn run(
    devices: &[Peripheral],
    addresses: [String; 2],
    session: &str,
    enabled: &str,
    control: &Control,
    channel: &Channel<Event>,
) -> Result<()> {
    let linking = |s: &str| {
        channel
            .send(Event::Linking { label: s.into() })
            .map_err(error)
    };
    linking("Connecting robot…")?;
    let robot = timeout(Duration::from_secs(15), Robot::open(&devices[0]))
        .await
        .map_err(|_| "Robot connection timed out.")??;
    let pending = timeout(Duration::from_secs(4), robot.pending())
        .await
        .map_err(|_| "Robot status timed out.")??;
    if pending != 0 {
        return Err("Wait for the robot to finish.".into());
    }
    let mut cubes = Vec::new();
    for (slot, address) in addresses.into_iter().enumerate() {
        linking(if slot == 0 {
            "Connecting cube A…"
        } else {
            "Connecting cube B…"
        })?;
        cubes.push(
            timeout(
                Duration::from_secs(55),
                Cube::open(slot, &devices[slot + 1], address),
            )
            .await
            .map_err(|_| "Cube connection timed out. Wake both cubes and scan again.")??,
        )
    }
    let health = async {
        loop {
            sleep(Duration::from_secs(2)).await;
            for (i, p) in devices.iter().enumerate() {
                if !connected(p.is_connected()).await? {
                    return Err(format!(
                        "{} disconnected.",
                        ["Robot", "Cube A", "Cube B"][i]
                    ));
                }
            }
        }
    };
    let work = async {
        let mut references = [Reference::default(), Reference::default()];
        let mut event = Event::Ready;
        let mut request = 0u32;
        loop {
            let (tx, rx) = oneshot::channel();
            *control.0.lock().unwrap() = Some((session.to_owned(), enabled.to_owned(), tx));
            channel.send(event).map_err(error)?;
            let (a, b) = cubes.split_at_mut(1);
            let job = tokio::select! {
                res = a[0].listen(channel) => return res,
                res = b[0].listen(channel) => return res,
                job = rx => job.map_err(|_| "Session ended.")?,
            };
            let (mounted, hand) = if job.cube == 0 {
                (&mut a[0], &mut b[0])
            } else {
                (&mut b[0], &mut a[0])
            };
            let cube = job.cube;
            request = request.wrapping_add(1);
            let report = |count, turns| {
                channel
                    .send(Event::Progress { cube, count, turns })
                    .map_err(error)
            };
            let mut station = (mounted, &robot);
            let reference = &mut references[cube];
            let action = async {
                if job.recover {
                    reference
                        .rewind(&mut station, |count| report(count, vec![]))
                        .await?;
                    Ok::<_, String>(Event::Recovered { cube })
                } else {
                    let (turns, frame) = prepare_framed(
                        &mut station,
                        &job,
                        reference,
                        |turns| report(turns.len(), turns.to_vec()),
                        Some(|frame| async move {
                            let (tx, rx) = oneshot::channel();
                            *control.1.lock().unwrap() = Some((session.to_owned(), request, tx));
                            channel
                                .send(Event::Mounted {
                                    cube,
                                    frame,
                                    request,
                                })
                                .map_err(error)?;
                            timeout(Duration::from_secs(10), rx)
                                .await
                                .ok()
                                .and_then(|r| r.ok())
                                .flatten()
                                .ok_or_else(|| {
                                    "Could not plan for this mount. Check the cube and retry."
                                        .into()
                                })
                        }),
                    )
                    .await?;
                    Ok(Event::Prepared { cube, turns, frame })
                }
            };
            // Bound the session even if an individual snapshot stops responding.
            let count = if job.recover { 81 } else { 80 };
            let budget = Duration::from_secs(30 + 3 * count as u64);
            let result = tokio::select! {
                res = hand.listen(channel) => return res,
                res = timeout(budget, action) => res,
            };
            control.1.lock().unwrap().take();
            event = result
                .unwrap_or_else(|_| {
                    Err("Robot timed out. Check the cube and robot before retrying.".into())
                })
                .unwrap_or_else(|reason| Event::Blocked {
                    cube,
                    reason,
                    confirmable: reference.pending.is_some(),
                    recoverable: reference.trail.is_some(),
                });
        }
    };
    tokio::select! {
        res = health => res,
        res = work => res,
    }
}
