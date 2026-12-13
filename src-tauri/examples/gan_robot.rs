//! Standalone bench test. No Tauri session, history, account or app IPC.
//! Robot wire format reference: https://github.com/cubing/cubing.js/blob/main/src/cubing/bluetooth/smart-robot/GanRobot.ts
#[path = "../src/gan.rs"]
mod gan;
#[path = "../src/robot.rs"]
mod robot;
use robot::Robot;
#[path = "gan_robot/bench.rs"]
mod bench;
#[cfg(unix)]
#[path = "gan_robot/manual.rs"]
mod manual;

use btleplug::{
    api::{
        Central, CharPropFlags, Characteristic, Manager as _, Peripheral as _, ScanFilter,
        ValueNotification, WriteType,
    },
    platform::{Manager, Peripheral},
};
use futures::{Stream, StreamExt};
use std::{collections::HashMap, error::Error, time::Duration};
use tokio::time::{sleep, timeout};

// The CLI has no .app bundle. Supply the Bluetooth usage description to macOS.
#[cfg(target_os = "macos")]
#[used]
#[link_section = "__TEXT,__info_plist"]
static INFO: [u8; include_bytes!("../Info.plist").len()] = *include_bytes!("../Info.plist");

type Result<T> = std::result::Result<T, Box<dyn Error>>;
const USAGE: &str =
    "gan_robot manual ROBOT|--dry-run | scan | status ROBOT | wake ROBOT | check ROBOT CUBE | round-trip ROBOT CUBE [MOTOR] | trial ROBOT CUBE MOTOR paired|quiet-pair|single|quiet|compound|cw|ccw [1..4] | repeat-seven ROBOT CUBE COUNT | route ROBOT CUBE mixed-no-left|ramp-no-left|l2|l2-l|l2-l-green|left-ccw|left-ccw-3|left-cw|left-cw-3|left-seven-base|base-cw|switch|burst|burst-sides|burst-scramble|burst-no-left|no-left|sides|scramble|session|session-readback|session-delay";

fn kind(name: &str) -> Option<&'static str> {
    let upper = name.to_ascii_uppercase();
    let live = upper.rsplit('[').next()?.trim_end_matches(']');
    if robot::named(name) {
        Some("robot")
    } else if live.starts_with("MG3I")
        || live.starts_with("GANIC")
        || live.starts_with("GANI3")
        || live.starts_with("GAN356I3")
    {
        Some("cube")
    } else {
        None
    }
}

// Pack the selected motor's clockwise and inverse quarter turns in one
// write so that completing the pair doesn't depend on a second BLE write.
fn round_trip(face: &str) -> Result<[u8; 18]> {
    if !robot::FACES.contains(face) || face.len() != 1 {
        return Err("Choose one motor: R F D L B".into());
    }
    Ok(robot::packet(&[face, &format!("{face}'")])?)
}

async fn find(names: &[String]) -> Result<Vec<Peripheral>> {
    let manager = Manager::new().await?;
    let adapter = manager
        .adapters()
        .await?
        .into_iter()
        .next()
        .ok_or("No Bluetooth adapter")?;
    adapter.start_scan(ScanFilter::default()).await?;
    let mut found = HashMap::new();
    let scan = async {
        for _ in 0..75 {
            sleep(Duration::from_millis(200)).await;
            for p in adapter.peripherals().await? {
                let Some(name) = p.properties().await?.and_then(|v| v.local_name) else {
                    continue;
                };
                let Some(label) = kind(&name) else { continue };
                if let Some(prev) = found.insert(name.clone(), p.clone()) {
                    if prev.id() != p.id() && names.contains(&name) {
                        return Err("Duplicate device name".into());
                    }
                } else {
                    println!("Found {label}: {name}");
                }
            }
            if !names.is_empty() && names.iter().all(|n| found.contains_key(n)) {
                break;
            }
        }
        names
            .iter()
            .map(|n| {
                found
                    .remove(n)
                    .ok_or_else(|| format!("No advertisement for {n}").into())
            })
            .collect::<Result<Vec<_>>>()
    }
    .await;
    adapter.stop_scan().await?;
    scan
}

fn characteristic(p: &Peripheral, uuid: &str) -> Result<Characteristic> {
    p.characteristics()
        .into_iter()
        .find(|c| c.uuid.to_string() == uuid)
        .ok_or_else(|| format!("Missing characteristic {uuid}").into())
}
async fn setup(p: &Peripheral) -> Result<()> {
    p.connect().await?;
    p.discover_services().await?;
    Ok(())
}
async fn packet(
    stream: &mut (impl Stream<Item = ValueNotification> + Unpin),
    notify: &Characteristic,
    protocol: &gan::Protocol,
) -> Result<[u8; 20]> {
    while let Some(event) = stream.next().await {
        if event.uuid == notify.uuid && event.value.len() == 20 {
            return Ok(protocol.decrypt(event.value.try_into().unwrap()));
        }
    }
    Err("Cube disconnected".into())
}

fn verify(turns: &[String], before: [u8; 20], after: [u8; 20]) -> Result<()> {
    if turns.len() != 2 || turns[1] != format!("{}'", turns[0]) || turns[0].len() != 1 {
        return Err(format!("Expected two inverse quarter turns, received {turns:?}").into());
    }
    if gan::position(before) != gan::position(after) {
        return Err("Cube position changed".into());
    }
    Ok(())
}

enum Action {
    Check,
    Wake,
    Packet([u8; 18]),
    Trial(bench::Trial),
}

async fn run(devices: &[Peripheral], action: Action) -> Result<()> {
    let robot = Robot::open(&devices[0]).await?;
    let queue = robot.pending().await?;
    println!("Robot connected. Pending moves: {queue}");
    if queue != 0 && (!matches!(action, Action::Check) || devices.len() > 1) {
        return Err("Robot busy".into());
    }
    let Some(cube) = devices.get(1) else {
        if matches!(action, Action::Wake) {
            println!("Waking with separate R and R' requests.");
            robot.wake("R").await?;
            println!("Wake command complete. Robot idle. Cube position unverified.");
        } else if let Some(last) = robot.last_command().await {
            println!("Last queued moves: {last}");
        }
        return Ok(());
    };
    println!("Connecting to cube…");
    timeout(Duration::from_secs(50), setup(cube))
        .await
        .map_err(|_| "Cube connection timed out before any moves")??;
    println!("Cube services ready.");
    let props = cube
        .properties()
        .await?
        .ok_or("Missing cube advertisement")?;
    let salt = props
        .manufacturer_data
        .values()
        .find(|v| v.len() >= 6)
        .ok_or("Missing cube address")?;
    let mut protocol = gan::Protocol::new(salt[salt.len() - 6..].try_into()?);
    let notify = characteristic(cube, gan::NOTIFY)?;
    let command = characteristic(cube, gan::WRITE)?;
    let mode = if command.properties.contains(CharPropFlags::WRITE) {
        WriteType::WithResponse
    } else {
        WriteType::WithoutResponse
    };
    let mut stream = cube.notifications().await?;
    cube.subscribe(&notify).await?;
    cube.write(&command, &protocol.request(), mode).await?;
    println!("Waiting for initial cube state.");
    let before = loop {
        let msg = packet(&mut stream, &notify, &protocol).await?;
        protocol.decode(msg)?;
        if protocol.counter.is_some() {
            break msg;
        }
    };
    println!(
        "Cube connected. State validated at counter {}. Position {:02x?}",
        protocol.counter.unwrap(),
        &gan::position(before)[1..13]
    );
    if let Action::Trial(trial) = action {
        return trial
            .run(
                &robot,
                cube,
                &command,
                mode,
                &notify,
                &mut stream,
                &mut protocol,
                before,
            )
            .await;
    }
    let Action::Packet(bytes) = action else {
        return Ok(());
    };
    if robot.pending().await? != 0 || !cube.is_connected().await? {
        return Err("Devices no longer ready".into());
    }
    println!("Sending one turn and its inverse.");
    robot.send(&bytes).await?;
    println!("Robot acknowledged the write.");
    let mut turns = Vec::new();
    while turns.len() < 2 {
        let msg = packet(&mut stream, &notify, &protocol).await?;
        for (token, _) in protocol.decode(msg)? {
            println!("Cube reported {token}");
            turns.push(token);
        }
    }
    robot.idle().await?;
    cube.write(&command, &protocol.request(), mode).await?;
    loop {
        let msg = packet(&mut stream, &notify, &protocol).await?;
        if msg[0] >> 4 == 4 {
            let expected = protocol.counter;
            protocol.counter = None;
            protocol.decode(msg)?;
            if protocol.counter != expected {
                return Err("Cube counter changed during verification".into());
            }
            verify(&turns, before, msg)?;
            println!("Verified. Robot idle, two inverse turns, original cube position restored.");
            return Ok(());
        }
        if !protocol.decode(msg)?.is_empty() {
            return Err("Unexpected additional turn".into());
        }
    }
}

async fn cli() -> Result<()> {
    let args = std::env::args().skip(1).collect::<Vec<_>>();
    let Some((action, rest)) = args.split_first() else {
        return Err(USAGE.into());
    };
    #[cfg(unix)]
    if action == "manual" {
        return manual::run(rest).await;
    }
    let (names, motion) = match (action.as_str(), rest.len()) {
        ("scan", 0) | ("status", 1) | ("check", 2) => (rest, Action::Check),
        ("trial", 4 | 5) => (&rest[..2], Action::Trial(bench::Trial::parse(&rest[2..])?)),
        ("repeat-seven", 3) => (
            &rest[..2],
            Action::Trial(bench::Trial::repeat_seven(rest[2].parse()?)?),
        ),
        ("route", 3) => (&rest[..2], Action::Trial(bench::Trial::route(&rest[2])?)),
        ("wake", 1) => (rest, Action::Wake),
        ("round-trip", 2 | 3) => (
            &rest[..2],
            Action::Packet(round_trip(rest.get(2).map_or("R", String::as_str))?),
        ),
        _ => return Err(USAGE.into()),
    };
    for (name, expected) in names.iter().zip(["robot", "cube"]) {
        if kind(name) != Some(expected) {
            return Err(format!("Expected {expected} name from scan").into());
        }
    }
    let devices = timeout(Duration::from_secs(22), find(names)).await??;
    if devices.is_empty() {
        return Ok(());
    }
    let budget = match action.as_str() {
        "repeat-seven" => 1800,
        "route" if matches!(rest[2].as_str(), "ramp-no-left" | "mixed-no-left") => 300,
        "route" => 140,
        _ => 75,
    };
    let result = timeout(Duration::from_secs(budget), run(&devices, motion)).await;
    for p in devices.iter().rev() {
        let _ = timeout(Duration::from_secs(2), p.disconnect()).await;
    }
    result.map_err(|_| "Timed out. Check power, pairing and cube position before retrying.")?
}

fn main() -> Result<()> {
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()?
        .block_on(cli())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn isolated_device_names() {
        assert_eq!(kind("GAN-0123"), Some("robot"));
        assert_eq!(kind("GANi3XXX [GANi3abc]"), Some("cube"));
        assert_eq!(kind("GANicXXX [GANic123]"), Some("cube"));
        assert_eq!(kind("MG3iXXX"), Some("cube"));
        assert_eq!(kind("MG3iXXX [MG3i335]"), Some("cube"));
        for n in ["MG5", "Headphones"] {
            assert_eq!(kind(n), None)
        }
    }
    #[test]
    fn one_command_includes_undo_and_padding() {
        for (face, first) in [
            ("R", 0x02),
            ("F", 0x35),
            ("D", 0x68),
            ("L", 0x9b),
            ("B", 0xce),
        ] {
            let buf = round_trip(face).unwrap();
            assert_eq!(buf[0], first);
            assert_eq!(buf[1..], [255; 17]);
        }
        for invalid in ["", "U", "R F", "R2"] {
            assert!(round_trip(invalid).is_err())
        }
    }
    #[test]
    fn both_feedback_and_state_must_match() {
        let moves = ["L".into(), "L'".into()];
        let before = [0; 20];
        let mut after = before;
        after[1] = 0x20;
        assert!(verify(&moves, before, after).is_ok());
        assert!(verify(&moves[..1], before, after).is_err());
        assert!(verify(&["R".into(), "L'".into()], before, after).is_err());
        after[12] = 4;
        assert!(verify(&moves, before, after).is_err());
    }
}
