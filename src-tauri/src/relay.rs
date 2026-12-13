//! A single cancellable BLE session owns both cubes and the robot. While one
//! cube is being prepared, only the other cube can emit timed turns.
mod recovery;
use crate::{
    connected, error, gan, open_cube,
    robot::{self, Robot},
    Radio, Result,
};
use btleplug::{
    api::{CharPropFlags, Characteristic, Peripheral as _, WriteType},
    platform::Peripheral,
};
use futures::{Stream, StreamExt};
use recovery::Trail;
use serde::Serialize;
use std::{
    sync::Mutex,
    time::{Duration, Instant},
};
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
    radio: State<'_, Radio>,
    session: String,
    request: u32,
    moves: Option<Vec<String>>,
) -> Result<()> {
    let mut pending = radio.relay.1.lock().unwrap();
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
    radio: State<'_, Radio>,
    session: String,
    cube: usize,
    moves: Vec<String>,
    confirm: bool,
    recover: bool,
    burst: bool,
) -> Result<()> {
    if recover {
        if cube > 1 || !moves.is_empty() || confirm || burst {
            return Err("Invalid recovery request.".into());
        }
    }
    let mut control = radio.relay.0.lock().unwrap();
    let Some((key, enabled, _)) = control.as_ref() else {
        return Err("Robot busy or session ended.".into());
    };
    if key != &session {
        return Err("Robot busy or session ended.".into());
    }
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

fn take(radio: &Radio, ids: &[String]) -> Result<Vec<Peripheral>> {
    let mut devices = radio.devices.lock().unwrap();
    if ids
        .iter()
        .enumerate()
        .any(|(i, id)| ids[..i].contains(id) || !devices.contains_key(id))
    {
        return Err("Scan again and select three different devices.".into());
    }
    Ok(ids.iter().map(|id| devices.remove(id).unwrap()).collect())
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
    let devices = take(&radio, &[id])?;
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
    radio: State<'_, Radio>,
    session: String,
    ids: [String; 3],
    enabled: String,
    addresses: [String; 2],
    channel: Channel<Event>,
) -> Result<()> {
    profile(&enabled)?;
    let devices = take(&radio, &ids)?;
    let mut stop = radio.sessions.begin().await;
    let result = tokio::select! {
        biased;
        _ = stop.changed() => Ok(()),
        res = run(&devices, addresses, &session, &enabled, &radio.relay, &channel) => res,
    };
    radio.relay.0.lock().unwrap().take();
    radio.relay.1.lock().unwrap().take();
    release(&devices).await;
    result
}

struct Cube<'a> {
    slot: usize,
    link: &'a Peripheral,
    write: Characteristic,
    protocol: gan::Protocol,
    packets: std::pin::Pin<Box<dyn Stream<Item = Vec<u8>> + Send + 'a>>,
    time: u64,
    last: Instant,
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

impl<'a> Cube<'a> {
    async fn open(slot: usize, link: &'a Peripheral, address: String) -> Result<Self> {
        let (protocol, packets) = open_cube(link, address).await?;
        let write = link
            .characteristics()
            .into_iter()
            .find(|c| c.uuid.to_string() == gan::WRITE)
            .ok_or("Missing cube command service")?;
        let mut cube = Self {
            slot,
            link,
            protocol,
            write,
            packets: Box::pin(packets),
            time: 0,
            last: Instant::now(),
        };
        cube.state(false).await?;
        Ok(cube)
    }
    async fn read(&mut self) -> Result<Packet> {
        loop {
            let bytes = self.packets.next().await.ok_or("Cube disconnected.")?;
            if let Ok(packet) = bytes.try_into() {
                return Ok(self.protocol.decrypt(packet));
            }
        }
    }
    async fn state(&mut self, request: bool) -> Result<Packet> {
        if request {
            let mode = if self.write.properties.contains(CharPropFlags::WRITE) {
                WriteType::WithResponse
            } else {
                WriteType::WithoutResponse
            };
            self.link
                .write(&self.write, &self.protocol.request(), mode)
                .await
                .map_err(error)?;
        }
        loop {
            let p = self.read().await?;
            if p[0] >> 4 == 4 {
                let expected = self.protocol.counter.take();
                self.protocol.decode(p)?;
                if expected.is_some() && expected != self.protocol.counter {
                    return Err("Cube moved unexpectedly or lost turns.".into());
                }
                return Ok(p);
            }
            if !self.protocol.decode(p)?.is_empty() {
                return Err("Cube moved during the position check.".into());
            }
        }
    }
    async fn listen(&mut self, channel: &Channel<Event>) -> Result<()> {
        loop {
            let packet = self.read().await?;
            for (token, delta) in self.protocol.decode(packet)? {
                let now = Instant::now();
                self.time += if delta > 0 {
                    delta as u64
                } else {
                    now.duration_since(self.last).as_millis() as u64
                };
                self.last = now;
                channel
                    .send(Event::Turn {
                        cube: self.slot,
                        token,
                        time: self.time,
                    })
                    .map_err(error)?;
            }
        }
    }
    async fn next_turns(&mut self) -> Result<Reports> {
        loop {
            let packet = self.read().await?;
            let turns = self.protocol.decode(packet)?;
            if !turns.is_empty() {
                return Ok(turns);
            }
        }
    }
}

trait Station {
    async fn snapshot(&mut self) -> Result<Packet>;
    async fn recovery_snapshot(&mut self) -> Result<Packet> {
        self.snapshot().await
    }
    async fn turn(&mut self, motor: &str) -> Result<Reports>;
    async fn burst(&mut self, _motors: &[String]) -> Result<Reports> {
        Err("Fast mode unavailable.".into())
    }
    async fn last_command(&mut self) -> Option<String> {
        None
    }
}
impl Station for (&mut Cube<'_>, &Robot) {
    async fn snapshot(&mut self) -> Result<Packet> {
        self.0.state(true).await
    }
    async fn recovery_snapshot(&mut self) -> Result<Packet> {
        if self.1.pending().await? != 0 {
            return Err("Robot still busy. Wait for it to stop before recovery.".into());
        }
        // The stalled command may have lost its notification. Require two
        // matching, validated reads and an exact match with a recorded step.
        self.0.protocol.counter = None;
        let first = self.snapshot().await?;
        sleep(Duration::from_millis(150)).await;
        let second = self.snapshot().await?;
        if gan::position(first) != gan::position(second) {
            return Err("Cube is still moving. Wait for it to settle.".into());
        }
        Ok(second)
    }
    async fn last_command(&mut self) -> Option<String> {
        self.1.last_command().await
    }
    async fn burst(&mut self, motors: &[String]) -> Result<Reports> {
        let moves = motors.iter().map(String::as_str).collect::<Vec<_>>();
        self.1.send(&robot::burst(&moves)?).await?;
        let mut turns = vec![];
        while let Ok(batch) = timeout(robot::TURN_PAUSE, self.0.next_turns()).await {
            turns.extend(batch?);
            if turns.len() > motors.len() {
                return Err("Extra turns. Check alignment.".into());
            }
        }
        if self.1.pending().await? != 0 {
            return Err("Robot still busy. Wait for motion to stop.".into());
        }
        Ok(turns)
    }
    async fn turn(&mut self, motor: &str) -> Result<Reports> {
        // Queue depth alone doesn't tell us whether a layer has settled.
        // Never queue a second motor action behind an unverified turn.
        self.1.send(&robot::packet(&[motor])?).await?;
        let turns = self.0.next_turns().await?;
        // A queue read can already say zero while a second turn is in
        // flight. Leave the robot alone until cube feedback has settled.
        let turns = wait_for_settle(turns, self.0.next_turns()).await?;
        self.1.idle().await?;
        Ok(turns)
    }
}

async fn wait_for_settle(
    mut turns: Reports,
    next: impl std::future::Future<Output = Result<Reports>>,
) -> Result<Reports> {
    // A single notification can also contain multiple turns from GAN history.
    if turns.len() == 1 {
        if let Ok(more) = timeout(robot::TURN_PAUSE, next).await {
            turns.extend(more?);
        }
    }
    Ok(turns)
}

async fn drive(
    station: &mut impl Station,
    motor: &str,
    step: &str,
    before: Packet,
    expected: Option<&str>,
    forward_trail: Option<&mut Trail>,
) -> Result<String> {
    let stopped = |error: String| {
        format!("{step} (motor {motor}) · {error} Check alignment before retrying.")
    };
    let turns = timeout(
        Duration::from_secs(3) + robot::TURN_PAUSE,
        station.turn(motor),
    )
    .await
    .unwrap_or_else(|_| Err("Timed out waiting for the robot and cube.".into()))
    .map_err(stopped)?;
    // A forward mount probe discovers the face. Its direction is known.
    let matches_request = |token: &str| {
        expected.map_or_else(
            || token.len() == 1 && "URFDLB".contains(token),
            |want| token == want,
        )
    };
    if let [(token, _)] = turns.as_slice() {
        if matches_request(token) {
            let state = timeout(Duration::from_secs(2), station.snapshot())
                .await
                .map_err(|_| stopped("Position check timed out.".into()))?
                .map_err(stopped)?;
            if gan::position(state) != gan::after(before, token) {
                return Err(stopped(format!(
                    "Cube reported {token} but its position disagrees. Stopped."
                )));
            }
            return Ok(token.clone());
        }
    }
    // Diagnostics only. Neither read can authorize further motion.
    let queued = station
        .last_command()
        .await
        .unwrap_or_else(|| "unavailable".into());
    let sequence = turns
        .iter()
        .map(|(t, _)| t.as_str())
        .collect::<Vec<_>>()
        .join(" ");
    let byte = robot::packet(&[motor])?[0];
    let mut error = format!("Sent {motor} (90°, 0x{byte:02X}). Robot readback: {queued}.");
    if let Some(want) = expected {
        error.push_str(&format!(" Expected {want}."));
    }
    error.push_str(&format!(" Cube reported {sequence}."));
    if let [(a, _), (b, delta)] = turns.as_slice() {
        if a == b {
            error.push_str(&format!(" Half turn ({}2, 180°).", &a[..1]));
        } else if a[..1] == b[..1] {
            error.push_str(" Turn and reversal.");
        }
        if *delta != 0 {
            error.push_str(&format!(" {delta} ms apart."));
        }
    }
    if turns.len() > 1 {
        let predicted = turns.iter().fold(before, |p, (t, _)| gan::after(p, t));
        error.push_str(
            match timeout(Duration::from_millis(800), station.snapshot()).await {
                Ok(Ok(p)) if gan::position(p) == predicted => {
                    if let (Some(trail), [(a, _), (b, _)]) = (forward_trail, turns.as_slice()) {
                        if a == b && matches_request(a) && queued == motor {
                            trail.record_overrun(motor, a);
                        }
                    }
                    " Cube position matches the reports."
                }
                Ok(Ok(_)) => " Cube position disagrees with the reports.",
                _ => " Cube position unavailable.",
            },
        );
    }
    Err(stopped(error))
}

// A missed turn can be followed by later turns from the same write. Only
// reconcile a subsequence confirmed by the counter, state and robot readback.
async fn drive_burst(
    station: &mut impl Station,
    trail: &mut Trail,
    motors: &[String],
    expected: &[String],
) -> Result<()> {
    let before = trail.end();
    for (motor, token) in motors.iter().zip(expected) {
        trail.record(motor, token);
    }
    let reports = station.burst(motors).await?;
    let readback = station.last_command().await;
    let state = gan::position(station.snapshot().await?);
    let actual = reports
        .into_iter()
        .map(|(token, _)| token)
        .collect::<Vec<_>>();
    let requested = motors.join(" ");
    if readback.as_deref() != Some(&requested) {
        return Err(format!(
            "Sent {requested}. Robot readback: {}.",
            readback.as_deref().unwrap_or("unavailable")
        ));
    }
    if actual.iter().fold(before, |p, t| gan::after(p, t)) != state {
        return Err("Cube position disagrees with the turn reports.".into());
    }
    if actual != expected {
        trail.reconcile(motors, expected, &actual);
        let seen = if actual.is_empty() {
            "no turns".into()
        } else {
            actual.join(" ")
        };
        return Err(format!(
            "Sent {requested}. Expected {}. Cube reported {seen}. Check alignment.",
            expected.join(" ")
        ));
    }
    Ok(())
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
            None,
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
            timeout(
                Duration::from_secs(6),
                drive_burst(station, trail, motors, &expected),
            )
            .await
            .unwrap_or_else(|_| Err("Timed out. Wait for all motion to stop.".into()))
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

fn probes(enabled: &str) -> Vec<&'static str> {
    let mut out = vec![];
    for motor in ["R", "D", "F", "B", "L"] {
        if enabled.contains(motor) && out.iter().all(|&other| axis(other) != axis(motor)) {
            out.push(motor);
            if out.len() == 2 {
                break;
            }
        }
    }
    out
}
fn axis(face: &str) -> usize {
    "URFDLB".find(face).unwrap() % 3
}

// Compute the same orthonormal basis in motor and sensor labels, then
// translate all six faces, including the unpowered top, for the handoff.
fn sensor_frame(probes: &[&str], check: &[String]) -> Result<String> {
    let names = "URFDLB";
    if probes.len() == 1 {
        if check[0] != probes[0] {
            return Err("Only one axis available. Mount white up and green front.".into());
        }
        return Ok(names.into());
    }
    let motor = mount(
        &probes
            .iter()
            .flat_map(|f| [f.to_string(), format!("{f}'")])
            .collect::<Vec<_>>(),
    )?;
    let sensor = mount(check)?;
    let mut result = [b' '; 6];
    for (m, s) in motor.into_iter().zip(sensor) {
        let i = names.find(m).unwrap();
        let j = names.find(s).unwrap();
        result[i] = s as u8;
        result[(i + 3) % 6] = names.as_bytes()[(j + 3) % 6];
    }
    Ok(String::from_utf8(result.to_vec()).unwrap())
}

// In the cube's URFDLB coordinate frame, down × right = front.
fn mount(check: &[String]) -> Result<[char; 5]> {
    let invalid = "Mount check failed. Check the cube and grippers.";
    if check.len() != 4
        || check
            .chunks_exact(2)
            .any(|pair| pair[0].len() != 1 || pair[1] != format!("{}'", pair[0]))
    {
        return Err(invalid.into());
    }
    let coordinates = [
        [0, 1, 0],
        [1, 0, 0],
        [0, 0, 1],
        [0, -1, 0],
        [-1, 0, 0],
        [0, 0, -1],
    ];
    let names = b"URFDLB";
    let index = |s: &str| {
        names
            .iter()
            .position(|&b| b == s.as_bytes()[0])
            .ok_or(invalid)
    };
    let r = index(&check[0])?;
    let d = index(&check[2])?;
    let [a, b, c] = coordinates[d];
    let [x, y, z] = coordinates[r];
    let f = coordinates
        .iter()
        .position(|v| *v == [b * z - c * y, c * x - a * z, a * y - b * x])
        .ok_or(invalid)?;
    Ok([r, f, d, (r + 3) % 6, (f + 3) % 6].map(|i| names[i] as char))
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

#[cfg(test)]
mod tests {
    use super::*;
    fn alternating_moves() -> Vec<String> {
        ["R", "D'"]
            .repeat(10)
            .into_iter()
            .map(str::to_owned)
            .collect()
    }
    #[test]
    fn rotation_from_two_motors() {
        for right in "URFDLB".chars() {
            for down in "URFDLB".chars() {
                let check = [
                    right.to_string(),
                    format!("{right}'"),
                    down.to_string(),
                    format!("{down}'"),
                ];
                let faces = mount(&check);
                let same = "URFDLB".find(right).unwrap() % 3 == "URFDLB".find(down).unwrap() % 3;
                assert_eq!(faces.is_err(), same);
                if let Ok(motors) = faces {
                    assert_eq!([motors[0], motors[2]], [right, down]);
                }
            }
        }
        assert_eq!(
            mount(&["R".into(), "R'".into(), "D".into(), "D'".into()]).unwrap(),
            ['R', 'F', 'D', 'L', 'B']
        );
        assert!(mount(&["R".into(), "L'".into(), "F".into(), "F'".into()]).is_err());
    }
    #[test]
    fn require_solved_start_and_bounded_jobs() {
        let mut p = [0; 20];
        p[..12].copy_from_slice(&[
            0x4f, 0xf0, 0x53, 0x97, 0, 0, 2, 0x46, 0x8a, 0xcf, 0x13, 0x40,
        ]);
        assert_eq!(gan::position(p), Reference::default().solved);
        p[12] = 4;
        assert_ne!(gan::position(p), Reference::default().solved);
        let moves = alternating_moves();
        assert!(validate(0, &moves, "RD").is_ok());
        assert!(validate(0, &moves, "RF").is_err());
        assert!(validate(2, &moves, "RD").is_err());
        assert!(validate(0, &["L'".into()], "RFDB").is_err());
        assert!(validate(0, &["L'".into()], "L").is_ok());
        assert!(validate(0, &[], "").is_ok());
        assert!(validate(0, &[], "UR").is_err());
        assert!(validate(0, &[], "RR").is_err());
        assert!(validate(0, &vec!["R".into(); 81], "R").is_err());
        assert!(validate(1, &["U".into()], "RFDLB").is_err());
    }

    struct FakeStation {
        states: Vec<Packet>,
        commands: usize,
        mismatch: Option<usize>,
        stale: Option<usize>,
        position: Packet,
    }
    impl Station for FakeStation {
        async fn snapshot(&mut self) -> Result<Packet> {
            let state = self.states.remove(0);
            self.position = gan::position(state);
            Ok(state)
        }
        async fn turn(&mut self, motor: &str) -> Result<Reports> {
            self.commands += 1;
            if self.mismatch == Some(self.commands) {
                return Ok(vec![("U'".into(), 0)]);
            }
            // Mounted with the robot's right motor on the cube's left.
            let i = robot::FACES.find(&motor[..1]).unwrap();
            let token = format!("{}{}", ['L', 'F', 'U', 'R', 'B'][i], &motor[1..]);
            if self.stale != Some(self.commands) {
                self.position = gan::after(self.position, &token);
            }
            self.states.insert(0, self.position);
            Ok(vec![(token, 0)])
        }
    }
    #[tokio::test]
    async fn check_before_motion_and_check_feedback_before_each_turn() {
        let moves = ["R", "D'", "F'", "D", "L", "D", "B", "D'", "R'", "D"]
            .repeat(2)
            .into_iter()
            .map(str::to_owned)
            .collect();
        let job = Job {
            enabled: robot::FACES.into(),
            cube: 0,
            moves,
            confirm: false,
            recover: false,
            burst: false,
        };
        let home = Reference::default().solved;
        let mut offset = home;
        offset[12] ^= 4;
        for (start, mismatch, stale, expected) in [
            (offset, None, None, 0),
            (home, Some(1), None, 1),
            (home, Some(2), None, 2),
            (home, None, Some(4), 4),
            (home, None, Some(5), 5),
            (home, Some(7), None, 7),
            (home, None, Some(24), 24),
        ] {
            let mut fake = FakeStation {
                states: vec![start],
                position: start,
                commands: 0,
                mismatch,
                stale,
            };
            assert!(
                prepare(&mut fake, &job, &mut Reference::default(), |_| Ok(()))
                    .await
                    .is_err()
            );
            assert_eq!(fake.commands, expected);
        }
        let mut fake = FakeStation {
            states: vec![home],
            position: home,
            stale: None,
            commands: 0,
            mismatch: None,
        };
        let mut progress = vec![];
        let (turns, frame) = prepare(&mut fake, &job, &mut Reference::default(), |count| {
            progress.push(count.len());
            Ok(())
        })
        .await
        .unwrap();
        assert_eq!(
            turns,
            ["L", "U'", "F'", "U", "R", "U", "B", "U'", "L'", "U"].repeat(2)
        );
        assert_eq!(frame, "DLFURB");
        assert_eq!(fake.commands, 24);
        assert_eq!(progress, (1..=20).collect::<Vec<_>>());
    }

    #[tokio::test]
    async fn rotated_mount_validates_replacement_before_scrambling() {
        let home = Reference::default().solved;
        let job = Job {
            enabled: "RFDB".into(),
            cube: 0,
            moves: vec!["R".into()],
            confirm: false,
            recover: false,
            burst: false,
        };
        for (replacement, changed) in [("L", false), ("F", true), ("F", false)] {
            let mut after = home;
            if changed {
                after[12] ^= 4;
            }
            let mut fake = FakeStation {
                states: vec![home, after],
                commands: 0,
                mismatch: None,
                stale: None,
                position: home,
            };
            let result = prepare_framed(
                &mut fake,
                &job,
                &mut Reference::default(),
                |_| Ok(()),
                Some(|frame: String| async move {
                    assert_eq!(frame, "DLFURB");
                    Ok(vec![replacement.into()])
                }),
            )
            .await;
            if changed || replacement == "L" {
                assert!(result.is_err());
                assert_eq!(fake.commands, 4);
            } else {
                assert_eq!(result.unwrap().0, ["F"]);
                assert_eq!(fake.commands, 5);
            }
        }
    }

    #[tokio::test]
    async fn settling_requires_a_full_quiet_second() {
        let before = Instant::now();
        let first = vec![("F".into(), 0)];
        assert_eq!(
            wait_for_settle(first.clone(), std::future::pending())
                .await
                .unwrap(),
            first
        );
        assert!(before.elapsed() >= Duration::from_secs(1));
        let extra_turn = async {
            sleep(Duration::from_millis(300)).await;
            Ok(vec![("F".to_string(), 300)])
        };
        let split = wait_for_settle(first, extra_turn).await.unwrap();
        assert_eq!(split, [("F".into(), 0), ("F".into(), 300)]);
        assert_eq!(
            wait_for_settle(split.clone(), async {
                panic!("already received two turns")
            })
            .await
            .unwrap(),
            split
        );
    }

    #[tokio::test]
    async fn extra_base_feedback_stops_before_the_inverse_and_explains_the_motion() {
        struct Overrun {
            commands: Vec<String>,
            extra: &'static str,
            readback: Option<String>,
        }
        impl Station for Overrun {
            async fn snapshot(&mut self) -> Result<Packet> {
                let start = Reference::default().solved;
                Ok(match self.commands.len() {
                    0 | 2 => start,
                    1 => gan::after(start, "R"),
                    _ => gan::after(gan::after(start, "U"), "U"),
                })
            }
            async fn turn(&mut self, motor: &str) -> Result<Reports> {
                self.commands.push(motor.into());
                Ok(match motor {
                    "R" | "R'" => vec![(motor.to_owned(), 0)],
                    "D" => vec![("U".into(), 0), (self.extra.into(), 127)],
                    _ => panic!("unexpected command {motor}"),
                })
            }
            async fn last_command(&mut self) -> Option<String> {
                self.readback.take()
            }
        }
        let job = Job {
            enabled: robot::FACES.into(),
            cube: 0,
            moves: alternating_moves(),
            confirm: false,
            recover: false,
            burst: false,
        };
        for (extra, queued, message, position) in [
            ("U", Some("D"), "Half turn (U2, 180°)", "matches"),
            ("U'", Some("D D'"), "Turn and reversal", "disagrees"),
            ("L", None, "Cube reported U L", "disagrees"),
        ] {
            let mut station = Overrun {
                commands: vec![],
                extra,
                readback: queued.map(str::to_owned),
            };
            let error = prepare(&mut station, &job, &mut Reference::default(), |_| {
                panic!("must not start scramble")
            })
            .await
            .unwrap_err();
            assert_eq!(station.commands, ["R", "R'", "D"]);
            assert!(error.contains("Mount check 3 of 4 (motor D)"));
            assert!(error.contains("Sent D (90°, 0x6F)"));
            assert!(error.contains(&format!(
                "Robot readback: {}.",
                queued.unwrap_or("unavailable")
            )));
            assert!(error.contains(&format!("Cube reported U {extra}.")));
            assert!(error.contains(message));
            assert!(error.contains("127 ms apart"));
            assert!(error.contains(&format!("Cube position {position}")));
        }
    }

    #[tokio::test]
    async fn missing_feedback_stops_before_the_next_command() {
        struct Stalled(usize, Packet);
        impl Station for Stalled {
            async fn snapshot(&mut self) -> Result<Packet> {
                Ok(self.1)
            }
            async fn turn(&mut self, motor: &str) -> Result<Reports> {
                self.0 += 1;
                if self.0 == 7 {
                    return std::future::pending().await;
                }
                self.1 = gan::after(self.1, motor);
                Ok(vec![(motor.to_owned(), 0)])
            }
        }
        let mut station = Stalled(0, Reference::default().solved);
        let job = Job {
            enabled: robot::FACES.into(),
            cube: 0,
            moves: alternating_moves(),
            confirm: false,
            recover: false,
            burst: false,
        };
        let mut completed = 0;
        let error = prepare(&mut station, &job, &mut Reference::default(), |n| {
            completed = n.len();
            Ok(())
        })
        .await
        .unwrap_err();
        assert!(error.contains("Scramble turn 3 of 20 (motor R)"));
        assert_eq!(completed, 2);
        assert_eq!(station.0, 7); // four mount turns and three scramble attempts
    }

    #[tokio::test]
    async fn confirmed_solved_reference_is_scoped_and_survives_later_swaps() {
        let mut job = Job {
            enabled: robot::FACES.into(),
            cube: 0,
            moves: alternating_moves(),
            confirm: false,
            recover: false,
            burst: false,
        };
        let mut reference = Reference::default();
        let home = reference.solved;
        let mut drift = home;
        drift[11] ^= 0x18; // two flipped edges (bits 91 and 92)
        let mut later = drift;
        later[1] |= 0x40; // same position, different move count
        later[12] |= 3;
        later[13] = 0xff;
        let mut fake = FakeStation {
            states: vec![drift, later, later, later, drift],
            position: drift,
            stale: None,
            commands: 0,
            mismatch: None,
        };
        assert!(prepare(&mut fake, &job, &mut reference, |_| Ok(()))
            .await
            .is_err());
        assert!(reference.pending.is_some());
        job.confirm = true;
        assert!(prepare(&mut fake, &job, &mut reference, |_| Ok(()))
            .await
            .is_err());
        assert_eq!(fake.commands, 0);
        assert_eq!(reference.solved, home);
        job.confirm = false;
        assert!(prepare(&mut fake, &job, &mut reference, |_| Ok(()))
            .await
            .is_err());
        job.confirm = true;
        prepare(&mut fake, &job, &mut reference, |_| Ok(()))
            .await
            .unwrap();
        assert_eq!(reference.solved, drift);
        assert_eq!(Reference::default().solved, home);
        job.confirm = false;
        prepare(&mut fake, &job, &mut reference, |_| Ok(()))
            .await
            .unwrap();
        assert_eq!(fake.commands, 48);
    }
    #[test]
    fn all_health_profiles_choose_enabled_probes_and_reconstruct_the_mount() {
        let labels = "URFDLB";
        for mask in 0..32 {
            let enabled = robot::FACES
                .chars()
                .enumerate()
                .filter(|(i, _)| mask & (1 << i) != 0)
                .map(|(_, c)| c)
                .collect::<String>();
            let probes = probes(&enabled);
            assert!(probes.iter().all(|m| enabled.contains(m)));
            if enabled.is_empty() {
                assert!(probes.is_empty());
                continue;
            }
            if probes.len() == 1 {
                assert!(enabled
                    .chars()
                    .all(|c| axis(&c.to_string()) == axis(probes[0])));
                let m = probes[0];
                assert_eq!(
                    sensor_frame(&probes, &[m.into(), format!("{m}'")]).unwrap(),
                    labels
                );
                assert!(sensor_frame(&probes, &["U".into(), "U'".into()]).is_err());
                continue;
            }
            for r in labels.chars() {
                for d in labels.chars() {
                    let Ok([right, front, down, left, back]) = mount(&[
                        r.to_string(),
                        format!("{r}'"),
                        d.to_string(),
                        format!("{d}'"),
                    ]) else {
                        continue;
                    };
                    let up = labels.as_bytes()[(labels.find(down).unwrap() + 3) % 6] as char;
                    let expected = [up, right, front, down, left, back];
                    let check = probes
                        .iter()
                        .flat_map(|m| {
                            let f = expected[labels.find(m).unwrap()];
                            [f.to_string(), format!("{f}'")]
                        })
                        .collect::<Vec<_>>();
                    assert_eq!(
                        sensor_frame(&probes, &check).unwrap(),
                        expected.iter().collect::<String>()
                    );
                }
            }
        }
    }

    #[tokio::test]
    async fn disabled_motors_stay_off_even_during_mount_and_manual_only_jobs() {
        let mut reference = Reference::default();
        let mut fake = FakeStation {
            states: vec![reference.solved],
            commands: 0,
            mismatch: None,
            stale: None,
            position: reference.solved,
        };
        let mut job = Job {
            enabled: "FB".into(),
            moves: vec!["R".into()],
            cube: 0,
            confirm: false,
            recover: false,
            burst: false,
        };
        assert!(prepare(&mut fake, &job, &mut reference, |_| Ok(()))
            .await
            .is_err());
        assert_eq!(fake.commands, 0);
        job.moves.clear();
        let (turns, _) = prepare(&mut fake, &job, &mut reference, |_| Ok(()))
            .await
            .unwrap();
        assert!(turns.is_empty());
        assert_eq!(fake.commands, 0);
        fake.states.push(reference.solved);
        job.enabled = "FLB".into();
        job.moves = vec!["F".into(), "L".into(), "B'".into()];
        let (turns, frame) = prepare(&mut fake, &job, &mut reference, |_| Ok(()))
            .await
            .unwrap();
        assert_eq!(frame, "DLFURB");
        assert_eq!(turns, ["F", "R", "B'"]);
        assert_eq!(fake.commands, 7);
    }
}
