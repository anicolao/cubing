//! Bounded probes. A failed check never sends a corrective move.
use super::*;
use std::time::Instant;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Check {
    Readback,
    PositionOnly,
    ExtraPause,
}

pub struct Trial {
    moves: String,
    kind: String,
    repeats: usize,
    check: Check,
    probe_sensor: Option<&'static str>,
}

async fn next_turns(
    stream: &mut (impl Stream<Item = ValueNotification> + Unpin),
    notify: &Characteristic,
    protocol: &mut gan::Protocol,
) -> Result<Vec<(String, u16)>> {
    loop {
        let msg = packet(stream, notify, protocol).await?;
        let batch = protocol.decode(msg)?;
        if !batch.is_empty() {
            return Ok(batch);
        }
    }
}

const SEVEN_AND_BASE: &str = "L L L L L L L D D'";
const SIX_AND_BASE: &str = "L L L L L L D D'";

// Keep the BLE connection open during inspection, but never proceed on silence.
async fn inspection(completed: usize) -> Result<()> {
    use std::io::IsTerminal;
    if !std::io::stdin().is_terminal() {
        return Err("Inspection requires a terminal".into());
    }
    println!("Paused after {completed}. Only if aligned, running freely and clear, enter continue. Anything else stops.");
    let (tx, rx) = tokio::sync::oneshot::channel();
    std::thread::spawn(move || {
        let mut line = String::new();
        let _ = tx.send(std::io::stdin().read_line(&mut line).is_ok() && line.trim() == "continue");
    });
    if !timeout(Duration::from_secs(120), rx).await?? {
        return Err("Stopped at inspection.".into());
    }
    Ok(())
}

const RAMP_LENGTHS: [usize; 6] = [2, 4, 8, 16, 32, 36];
const PASSES: usize = 5;

// Protocol permits 18 bytes, two commands per byte. Keep this encoder
// independent of other routes so it cannot queue any left motor command.
fn ramp_packet(moves: &[&str]) -> Result<[u8; 18]> {
    if !RAMP_LENGTHS.contains(&moves.len()) {
        return Err("Unsupported ramp length".into());
    }
    let mut bytes = [0xff; 18];
    for (i, pair) in moves.chunks_exact(2).enumerate() {
        if !matches!(pair[0], "R" | "R'" | "B" | "B'" | "F" | "F'")
            || !matches!(pair[1], "D" | "D'")
        {
            return Err("Expected R/F/B and D quarter turns only".into());
        }
        bytes[i] = (robot::packet(&[pair[0]])?[0] & 0xf0) | (robot::packet(&[pair[1]])?[0] >> 4);
    }
    Ok(bytes)
}

fn ramp_commands() -> Result<Vec<([u8; 18], String)>> {
    let mut packets = Vec::new();
    // A reproducible selection of both directions on all four motors.
    let sides = ["R", "F'", "B", "R'", "F", "B'"];
    let base = ["D", "D'", "D'", "D", "D'", "D", "D", "D'"];
    for (level, n) in RAMP_LENGTHS.into_iter().enumerate() {
        for trial in 0..PASSES {
            let mut moves = Vec::with_capacity(n);
            for k in 0..n / 2 {
                moves.push(sides[(level + trial + k) % sides.len()]);
                moves.push(base[(level + trial + k) % base.len()]);
            }
            packets.push((ramp_packet(&moves)?, moves.join(" ")));
        }
    }
    Ok(packets)
}

const MIXED_TRIALS: usize = 10;

// Fixed xorshift32 seed so the whole experiment is reproducible. Sample
// with replacement, preserving same-face repeats and immediate inverses.
fn mixed_commands() -> Result<Vec<([u8; 18], String)>> {
    let mut state = 0x36da_2026u32;
    let choices = ["R", "R'", "F", "F'", "B", "B'", "D", "D'"];
    let mut commands = Vec::new();
    for _ in 0..MIXED_TRIALS {
        let mut bytes = [0; 18];
        let mut moves = Vec::with_capacity(36);
        for byte in &mut bytes {
            for _ in 0..2 {
                state ^= state << 13;
                state ^= state >> 17;
                state ^= state << 5;
                let token = choices[(state >> 29) as usize];
                let code = robot::packet(&[token])?[0] >> 4;
                if !matches!(code, 0 | 2 | 3 | 5 | 6 | 8 | 12 | 14) {
                    return Err("Expected a quarter turn on R, F, B or D".into());
                }
                *byte = (*byte << 4) | code;
                moves.push(token);
            }
        }
        commands.push((bytes, moves.join(" ")));
    }
    Ok(commands)
}

impl Trial {
    pub fn repeat_seven(count: usize) -> Result<Self> {
        if !(1..=50).contains(&count) {
            return Err("Choose 1 through 50 trials.".into());
        }
        let mut trial = Self::route("left-seven-base")?;
        // Distinct from the original command-fidelity test. The hypothesis
        // here is specifically six registered left turns and a D round trip.
        trial.probe_sensor = Some(SIX_AND_BASE);
        trial.repeats = count;
        Ok(trial)
    }

    fn repeat_position(origin: [u8; 20], i: usize) -> [u8; 20] {
        if i % 2 == 0 {
            origin
        } else {
            gan::after(gan::after(origin, "L"), "L")
        }
    }

    fn report_limit(&self) -> usize {
        match self.probe_sensor {
            // Collect all nine if the motor actually delivers the seventh L.
            Some(SIX_AND_BASE) => 9,
            Some(sensor) => sensor
                .split_whitespace()
                .map(|token| if token.ends_with('2') { 2 } else { 1 })
                .sum(),
            None if self.kind == "burst" => 4,
            None => 3,
        }
    }

    fn route_matches(expected: &str, turns: &[String]) -> bool {
        if matches!(expected, "L2" | "L2 L" | "F2 F") {
            let face = &expected[..1];
            let inverse = format!("{face}'");
            let [a, b, rest @ ..] = turns else {
                return false;
            };
            return a == b
                && (a == face || a == &inverse)
                && rest
                    .iter()
                    .map(String::as_str)
                    .eq(expected.split_whitespace().skip(1));
        }
        turns
            .iter()
            .map(String::as_str)
            .eq(expected.split_whitespace())
    }

    // Motor and sensor labels coincide unless the probe specifies a rotated mount.
    // Bound both the length and order. Never queue the return in advance.
    pub fn route(name: &str) -> Result<Self> {
        let moves = match name {
            "ramp-no-left" | "mixed-no-left" => {
                return Ok(Self {
                    moves: name.into(),
                    kind: name.into(),
                    repeats: 1,
                    check: Check::Readback,
                    probe_sensor: None,
                })
            }
            // A sensor-confirmed L2 was physically misaligned. Isolate it
            // from all round trips, mixed routes and automatic retries.
            "l2" | "l2-l" | "l2-l-green" | "left-ccw" | "left-ccw-3" | "left-cw" | "left-cw-3"
            | "left-seven-base" | "base-cw" => {
                let motor = match name {
                    "l2" => "L2",
                    "left-ccw" => "L'",
                    "base-cw" => "D",
                    "left-seven-base" => SEVEN_AND_BASE,
                    "left-cw" => "L",
                    "left-cw-3" => "L L L",
                    "left-ccw-3" => "L' L' L'",
                    _ => "L2 L",
                };
                return Ok(Self {
                    moves: motor.into(),
                    kind: "one-packet".into(),
                    repeats: 1,
                    check: Check::Readback,
                    probe_sensor: Some(if name == "l2-l-green" { "F2 F" } else { motor }),
                });
            }
            "switch" | "burst" => "B D B' D'",
            "sides" | "burst-sides" => "R D F' D' L D B' D'",
            "no-left" | "burst-no-left" => "B D R' D F D' R D B' D' F' D R D' F' D' B D F' D",
            "scramble" | "burst-scramble" => "B D R' D F D' L D B' D' F' D R D' L' D' B D F' D",
            "session" | "session-readback" | "session-delay" => {
                "L' D' F D B' D' R D' R D L D' B D F' D' R' D L D"
            }
            _ => return Err(USAGE.into()),
        };
        Ok(Self {
            moves: moves.into(),
            kind: if name.starts_with("burst") {
                "burst"
            } else if name.starts_with("session") {
                "session"
            } else {
                "route"
            }
            .into(),
            repeats: 1,
            probe_sensor: None,
            check: match name {
                "session" => Check::PositionOnly,
                "session-delay" => Check::ExtraPause,
                _ => Check::Readback,
            },
        })
    }

    pub fn parse(args: &[String]) -> Result<Self> {
        let repeats = args.get(2).map_or(Ok(1), |s| s.parse::<usize>())?;
        if args[0].len() != 1
            || !robot::FACES.contains(&args[0])
            || !matches!(
                args[1].as_str(),
                "paired" | "quiet-pair" | "single" | "quiet" | "compound" | "cw" | "ccw"
            )
            || (matches!(args[1].as_str(), "cw" | "ccw") && repeats != 1)
            || !(1..=4).contains(&repeats)
        {
            return Err(USAGE.into());
        }
        Ok(Self {
            moves: args[0].clone(),
            kind: args[1].clone(),
            repeats,
            probe_sensor: None,
            check: Check::Readback,
        })
    }

    fn commands(&self) -> Result<Vec<([u8; 18], String)>> {
        let f = self.moves.as_str();
        let inv = format!("{f}'");
        Ok(match self.kind.as_str() {
            "ramp-no-left" => return ramp_commands(),
            "mixed-no-left" => return mixed_commands(),
            "route" | "session" | "burst" => {
                let forward = f.split_whitespace().map(str::to_owned).collect::<Vec<_>>();
                let reverse = forward.iter().rev().map(|t| {
                    t.strip_suffix('\'')
                        .map(str::to_owned)
                        .unwrap_or_else(|| format!("{t}'"))
                });
                let mount = if self.kind == "session" {
                    "R R' D D'"
                } else {
                    ""
                };
                let turns = mount
                    .split_whitespace()
                    .map(str::to_owned)
                    .chain(forward.iter().cloned())
                    .chain(reverse)
                    .collect::<Vec<_>>();
                if self.kind == "burst" {
                    if forward.len() % 4 != 0 {
                        return Err("Incomplete four-turn packet".into());
                    }
                    return turns
                        .chunks_exact(4)
                        .map(|chunk| {
                            let moves = chunk.iter().map(String::as_str).collect::<Vec<_>>();
                            Ok((robot::burst(&moves)?, chunk.join(" ")))
                        })
                        .collect();
                }
                turns
                    .into_iter()
                    .map(|m| Ok((robot::packet(&[&m])?, m)))
                    .collect::<Result<Vec<_>>>()?
            }
            "one-packet" => {
                let mut bytes = [0xff; 18];
                match f {
                    "D" | "L" | "L'" => bytes = robot::packet(&[f])?,
                    SEVEN_AND_BASE => bytes[..5].copy_from_slice(&[0x99, 0x99, 0x99, 0x96, 0x8f]),
                    "L L L" => bytes[..2].copy_from_slice(&[0x99, 0x9f]),
                    "L2" => bytes[0] = 0xaf,
                    "L2 L" => bytes[0] = 0xa9,
                    "L' L' L'" => bytes[..2].copy_from_slice(&[0xbb, 0xbf]),
                    _ => return Err(USAGE.into()),
                };
                vec![(bytes, f.into())]
            }
            "paired" | "quiet-pair" => vec![(round_trip(f)?, format!("{f} {inv}"))],
            "cw" => vec![(robot::packet(&[f])?, f.into())],
            "ccw" => vec![(robot::packet(&[&inv])?, inv)],
            "compound" => {
                // cubing.js singleMoveFixHack. Keep this confined to this bench.
                let compound = |quarter: &str| -> Result<_> {
                    let mut bytes = robot::packet(&[quarter])?;
                    let half = robot::FACES.find(f).unwrap() as u8 * 3 + 1;
                    bytes[0] = (bytes[0] & 0xf0) | half;
                    Ok((bytes, format!("{quarter} {f}2")))
                };
                vec![compound(&inv)?, compound(f)?]
            }
            _ => vec![
                (robot::packet(&[f])?, f.into()),
                (robot::packet(&[&inv])?, inv),
            ],
        })
    }

    #[allow(clippy::too_many_arguments)]
    pub async fn run(
        &self,
        robot: &Robot,
        cube: &Peripheral,
        command: &Characteristic,
        mode: WriteType,
        notify: &Characteristic,
        stream: &mut (impl Stream<Item = ValueNotification> + Unpin),
        protocol: &mut gan::Protocol,
        initial: [u8; 20],
    ) -> Result<()> {
        let origin = gan::position(initial);
        let mut before = origin;
        let mut axis = None;
        let commands = self.commands()?;
        println!(
            "trial {} {} {:?} start={:02x?}",
            self.moves,
            self.kind,
            self.check,
            &origin[1..13]
        );
        let mount_len = if self.kind == "session" { 4 } else { 0 };
        let ramp = matches!(self.kind.as_str(), "ramp-no-left" | "mixed-no-left");
        let passes = if self.kind == "mixed-no-left" {
            MIXED_TRIALS
        } else {
            PASSES
        };
        let repeat_seven = self.probe_sensor == Some(SIX_AND_BASE);
        for i in 1..=self.repeats {
            if repeat_seven && (i == 4 || (i > 1 && (i - 1) % 10 == 0)) {
                inspection(i - 1).await?;
                // Request a fresh position after the pause. Reject movement
                // during inspection, even if it restored the previous state.
                let saved = protocol.counter;
                cube.write(command, &protocol.request(), mode).await?;
                let msg =
                    timeout(Duration::from_secs(3), packet(stream, notify, protocol)).await??;
                if msg[0] >> 4 != 4 || gan::position(msg) != before {
                    return Err("Missing or changed position after inspection".into());
                }
                protocol.counter = None;
                protocol.decode(msg)?;
                if protocol.counter != saved {
                    return Err("Turn counter changed during inspection".into());
                }
            }
            for (index, (bytes, expected)) in commands.iter().enumerate() {
                if !cube.is_connected().await? {
                    return Err("Disconnected".into());
                }
                let counter = protocol.counter.unwrap();
                let n = expected.split_whitespace().count();
                let max_reports = if ramp { n } else { self.report_limit() };
                if ramp {
                    println!(
                        "BEGIN length={n} trial={}/{} counter={counter} bytes={bytes:02x?}",
                        index % passes + 1,
                        passes
                    );
                }
                let start = Instant::now();
                println!(
                    "cycle {i} packet {}/{} request {expected} byte {:02x}",
                    index + 1,
                    commands.len(),
                    bytes[0]
                );
                robot.send(bytes).await?;
                let ack = start.elapsed().as_millis();
                let mut turns = vec![];
                let mut idle = None;
                loop {
                    let next =
                        timeout(robot::TURN_PAUSE, next_turns(stream, notify, protocol)).await;
                    let Ok(batch) = next else { break };
                    let batch = match batch {
                        Ok(turns) => turns,
                        Err(err) if self.probe_sensor.is_some() => {
                            let pending = timeout(Duration::from_secs(1), robot.pending()).await;
                            return Err(format!("Cube feedback lost: {err}. Queue check: {pending:?}. Keep clear and power off. No retries.").into());
                        }
                        Err(err) => return Err(err),
                    };
                    for (token, delta) in batch {
                        println!(
                            "  +{} ms {token} cube_interval={delta}",
                            start.elapsed().as_millis()
                        );
                        turns.push(token);
                    }
                    if idle.is_none() && matches!(self.kind.as_str(), "paired" | "single") {
                        robot.idle().await?;
                        idle = Some(start.elapsed().as_millis());
                    }
                    if turns.len() > max_reports {
                        if self.kind == "one-packet" || ramp {
                            break; // Read queue status even on extra motion.
                        }
                        return Err("Too many reports".into());
                    }
                }
                let pending = robot.pending().await?;
                let readback = match self.check {
                    Check::Readback => robot.last_command().await,
                    Check::PositionOnly => None,
                    Check::ExtraPause => {
                        sleep(Duration::from_millis(150)).await;
                        None
                    }
                };
                println!("  ack={ack} ms idle={idle:?} ms pending={pending} readback={readback:?}");
                if pending != 0 {
                    eprintln!("Robot still reports {pending} pending after {expected}. Keep clear. No further motor commands.");
                }
                if self.kind == "one-packet" && pending == 0 {
                    println!("Watching for late turns for 10 seconds before checking position.");
                    let late = timeout(
                        Duration::from_secs(10),
                        next_turns(stream, notify, protocol),
                    )
                    .await;
                    if let Ok(batch) = late {
                        return Err(format!("Late movement after {expected}: {:?}", batch?).into());
                    }
                }
                cube.write(command, &protocol.request(), mode).await?;
                let after = timeout(Duration::from_secs(2), async {
                    loop {
                        let msg = packet(stream, notify, protocol).await?;
                        if msg[0] >> 4 == 4 {
                            protocol.counter = None;
                            protocol.decode(msg)?;
                            return Ok::<_, Box<dyn Error>>(gan::position(msg));
                        }
                        if !protocol.decode(msg)?.is_empty() {
                            return Err("Late motion".into());
                        }
                    }
                })
                .await??;
                let predicted = turns.iter().fold(before, |state, t| gan::after(state, t));
                let delta = protocol.counter.unwrap().wrapping_sub(counter);
                println!(
                    "  reported={} count={delta} state_match={} home={} position={:02x?}",
                    turns.join(" "),
                    predicted == after,
                    origin == after,
                    &after[1..13]
                );
                if pending != 0 {
                    return Err(format!("Stopped with {pending} pending after {expected}. Disconnecting cannot cancel queued motion.").into());
                }
                if self.check == Check::Readback && readback.as_ref() != Some(expected) {
                    return Err(format!(
                        "Unexpected robot readback after {expected}: {readback:?}"
                    )
                    .into());
                }
                if after != predicted || delta as usize != turns.len() {
                    return Err(format!(
                        "Cube position or counter disagrees with reports after {expected}."
                    )
                    .into());
                }
                if ramp {
                    if !Self::route_matches(expected, &turns) {
                        return Err(format!(
                            "STOP packet {}. Expected {expected}, received {turns:?}. No retries.",
                            index + 1
                        )
                        .into());
                    }
                    before = after;
                    println!(
                        "PASS length={n} trial={}/{} counter={counter}->{} total={}ms",
                        index % passes + 1,
                        passes,
                        protocol.counter.unwrap(),
                        start.elapsed().as_millis()
                    );
                    if (index + 1) % passes == 0 {
                        println!("LEVEL length={n} verified {passes}/{passes}");
                    }
                    continue;
                }
                if let Some(sensor) = self.probe_sensor {
                    if !Self::route_matches(sensor, &turns) {
                        return Err(format!(
                            "Motor {expected} expected cube {sensor}, received {turns:?}."
                        )
                        .into());
                    }
                    if repeat_seven {
                        if after != Self::repeat_position(origin, i) {
                            return Err(format!("Unexpected L2 position after trial {i}").into());
                        }
                        before = after;
                        println!(
                            "L2 trial {i}/{} verified, counter {counter} -> {}",
                            self.repeats,
                            protocol.counter.unwrap()
                        );
                        continue;
                    }
                    println!("Motor {expected}, electronic {sensor} only. Check physical alignment with power off. No return move.");
                    return Ok(());
                }
                if matches!(self.kind.as_str(), "route" | "session" | "burst") {
                    if !Self::route_matches(expected, &turns) {
                        if self.check != Check::Readback {
                            println!("  fault readback={:?}", robot.last_command().await);
                        }
                        return Err(format!(
                            "Stopped at packet {}. Expected {expected}, received {turns:?}.",
                            index + 1
                        )
                        .into());
                    }
                    before = after;
                    if index + 1 == mount_len && before != origin {
                        return Err("Mount check did not return to start".into());
                    }
                    if index + 1 == (commands.len() + mount_len) / 2 {
                        if before == origin {
                            return Err("Unexpected starting position at midpoint".into());
                        }
                        println!("Forward route verified. Returning on the same path.");
                    }
                    continue;
                }
                let face =
                    axis.get_or_insert_with(|| turns.first().map(|t| t.as_bytes()[0]).unwrap_or(0));
                if !self.matches(index, *face, &turns) {
                    return Err("Unexpected quarter turns. Stopped.".into());
                }
                before = after;
            }
            if ramp {
                println!("Run complete. No return moves.");
                return Ok(());
            }
            if repeat_seven {
                continue;
            }
            if before != origin && !matches!(self.kind.as_str(), "cw" | "ccw") {
                return Err("Trial did not restore initial position".into());
            }
            println!("cycle {i} verified");
        }
        Ok(())
    }

    fn matches(&self, index: usize, axis: u8, turns: &[String]) -> bool {
        if turns.iter().any(|t| t.as_bytes()[0] != axis) {
            return false;
        }
        let signs = turns.iter().map(|t| t.ends_with('\'')).collect::<Vec<_>>();
        match self.kind.as_str() {
            "paired" | "quiet-pair" => signs == [false, true],
            "ccw" => signs == [true],
            "compound" => signs.len() == 3 && signs[0] == (index == 0) && signs[1] == signs[2],
            _ => signs == [index == 1],
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn ramp_is_thirty_checked_no_left_writes() {
        let trial = Trial::route("ramp-no-left").unwrap();
        assert_eq!(trial.repeats, 1);
        assert_eq!(trial.check, Check::Readback);
        let commands = trial.commands().unwrap();
        assert_eq!(commands.len(), 30);
        for (level, packets) in commands.chunks_exact(5).enumerate() {
            let n = [2, 4, 8, 16, 32, 36][level];
            for (bytes, expected) in packets {
                assert_eq!(expected.split_whitespace().count(), n);
                assert!(bytes[..n / 2]
                    .iter()
                    .all(|b| matches!(b >> 4, 0 | 2 | 3 | 5 | 12 | 14) && matches!(b & 15, 6 | 8)));
                assert!(bytes[n / 2..].iter().all(|&b| b == 255));
                for (i, token) in expected.split_whitespace().enumerate() {
                    let shift = if i % 2 == 0 { 4 } else { 0 };
                    assert_eq!(
                        (bytes[i / 2] >> shift) & 15,
                        robot::packet(&[token]).unwrap()[0] >> 4
                    );
                }
            }
        }
        for pair in [["L", "D"], ["L'", "D"], ["R", "L"], ["D", "F"], ["R2", "D"]] {
            assert!(ramp_packet(&pair).is_err());
        }
        assert!(ramp_packet(&["R", "D"].repeat(19)).is_err());
    }

    #[test]
    fn mixed_packets_cover_side_transitions_and_never_drive_left() {
        let trial = Trial::route("mixed-no-left").unwrap();
        assert_eq!(trial.check, Check::Readback);
        assert_eq!(trial.repeats, 1);
        let commands = trial.commands().unwrap();
        assert_eq!(commands.len(), 10);
        assert_eq!(commands, mixed_commands().unwrap());
        let mut seen = std::collections::HashSet::new();
        for (bytes, moves) in commands {
            assert!(seen.insert(bytes));
            let turns = moves.split_whitespace().collect::<Vec<_>>();
            assert_eq!(turns.len(), 36);
            assert!(turns.windows(2).any(|p| !p[0].starts_with('D')
                && !p[1].starts_with('D')
                && p[0].as_bytes()[0] != p[1].as_bytes()[0]));
            for (i, token) in turns.iter().enumerate() {
                let code = (bytes[i / 2] >> if i % 2 == 0 { 4 } else { 0 }) & 15;
                assert!(matches!(code, 0 | 2 | 3 | 5 | 6 | 8 | 12 | 14));
                assert_eq!(code, robot::packet(&[token]).unwrap()[0] >> 4);
            }
        }
    }

    fn test_trial(mode: &str) -> Trial {
        Trial::parse(&["B".into(), mode.into()]).unwrap()
    }

    #[test]
    fn native_l2_has_no_follow_up_or_mixed_route() {
        let trial = Trial::route("l2").unwrap();
        assert_eq!(trial.repeats, 1);
        assert_eq!(trial.check, Check::Readback);
        let commands = trial.commands().unwrap();
        assert_eq!(commands.len(), 1);
        let (packet, token) = &commands[0];
        assert_eq!(packet[0], 0xaf);
        assert_eq!(packet[1..], [0xff; 17]);
        assert_eq!(token, "L2");
        assert!(Trial::route("l2-base").is_err());
        assert!(robot::packet(&["L2"]).is_err());
        for t in ["L", "L'"] {
            assert!(Trial::route_matches("L2", &[t.into(), t.into()]));
        }
        for reports in ["", "L", "L L'", "L' L", "R R", "L L L", "L L D"] {
            let turns = reports
                .split_whitespace()
                .map(str::to_owned)
                .collect::<Vec<_>>();
            assert!(!Trial::route_matches("L2", &turns));
        }
    }
    #[test]
    fn left_half_then_quarter_is_one_packet_with_no_return() {
        let trial = Trial::route("l2-l").unwrap();
        assert_eq!(trial.repeats, 1);
        assert_eq!(trial.check, Check::Readback);
        let mut packet = [0xff; 18];
        packet[0] = 0xa9;
        assert_eq!(trial.commands().unwrap(), vec![(packet, "L2 L".into())]);
        for reports in [
            "L L L", "L' L' L", "", "L'", "L L", "L L L'", "L L R", "L L' L", "L L L L",
        ] {
            let turns = reports
                .split_whitespace()
                .map(str::to_owned)
                .collect::<Vec<_>>();
            assert_eq!(
                Trial::route_matches("L2 L", &turns),
                matches!(reports, "L L L" | "L' L' L")
            );
        }
    }

    #[test]
    fn seven_lefts_then_base_round_trip_requires_all_nine_reports() {
        let trial = Trial::route("left-seven-base").unwrap();
        let mut packet = [0xff; 18];
        packet[..5].copy_from_slice(&[0x99, 0x99, 0x99, 0x96, 0x8f]);
        assert_eq!(
            trial.commands().unwrap(),
            vec![(packet, SEVEN_AND_BASE.into())]
        );
        assert_eq!(trial.check, Check::Readback);
        assert_eq!(trial.repeats, 1);
        assert_eq!(trial.report_limit(), 9);
        let expected = trial.probe_sensor.unwrap();
        let reports = ["L", "L", "L", "L", "L", "L", "L", "D", "D'"].map(str::to_owned);
        assert!(Trial::route_matches(expected, &reports));
        assert!(!Trial::route_matches(expected, &reports[..7]));
        assert!(!Trial::route_matches(expected, &reports[..8]));
        assert!(!Trial::route_matches(expected, &["L'".into()]));
        let mut origin = [0; 20];
        origin[2..12].copy_from_slice(&[0x53, 0x97, 0, 0, 2, 0x46, 0x8a, 0xcf, 0x13, 0x40]);
        let after = reports.iter().fold(origin, |p, t| gan::after(p, t));
        assert_eq!(after, gan::after(origin, "L'"));
    }

    #[test]
    fn repeat_trial_preserves_wire_command_and_checks_l2_on_every_iteration() {
        assert!(Trial::repeat_seven(0).is_err());
        assert!(Trial::repeat_seven(51).is_err());
        let trial = Trial::repeat_seven(50).unwrap();
        assert_eq!(trial.repeats, 50);
        assert_eq!(trial.report_limit(), 9);
        assert_eq!(trial.check, Check::Readback);
        assert_eq!(
            trial.commands().unwrap(),
            Trial::route("left-seven-base").unwrap().commands().unwrap()
        );
        let expected = trial.probe_sensor.unwrap();
        let turns = ["L", "L", "L", "L", "L", "L", "D", "D'"].map(str::to_owned);
        assert!(Trial::route_matches(expected, &turns));
        assert!(!Trial::route_matches(expected, &turns[..6]));
        assert!(!Trial::route_matches(expected, &turns[..7]));
        assert!(!Trial::route_matches(
            expected,
            &SEVEN_AND_BASE
                .split_whitespace()
                .map(str::to_owned)
                .collect::<Vec<_>>()
        ));
        let mut origin = [0; 20];
        origin[2..12].copy_from_slice(&[0x53, 0x97, 0, 0, 2, 0x46, 0x8a, 0xcf, 0x13, 0x40]);
        let mut p = origin;
        for i in 1..=50 {
            p = turns.iter().fold(p, |p, t| gan::after(p, t));
            assert_eq!(p, Trial::repeat_position(origin, i));
        }
        assert_eq!(p, origin);
    }

    #[test]
    fn six_registered_left_turns_with_both_base_turns_end_at_l2() {
        // Fresh iCarry positions before and after the nine-command bench trial.
        let mut start = [0; 20];
        start[1..13].copy_from_slice(&[
            0x01, 0x0b, 0xf5, 0x0c, 0x12, 0x03, 0x26, 0xe9, 0x4d, 0x0a, 0x40, 0x00,
        ]);
        let mut end = [0; 20];
        end[1..13].copy_from_slice(&[
            0x00, 0xab, 0xe6, 0x0c, 0x12, 0x03, 0x46, 0xe9, 0x2d, 0x04, 0xa0, 0x00,
        ]);
        let reports = ["L", "L", "L", "L", "L", "L", "D", "D'"].map(str::to_owned);
        assert!(!Trial::route_matches(SEVEN_AND_BASE, &reports));
        assert_eq!(end, reports.iter().fold(start, |p, t| gan::after(p, t)));
        assert_eq!(end, gan::after(gan::after(start, "L"), "L"));
        assert_ne!(end, gan::after(start, "L'"));
    }

    #[test]
    fn quarter_probes_send_one_write_and_require_exact_reports() {
        for (route, first, motor) in [
            ("left-ccw", [0xbf, 0xff], "L'"),
            ("base-cw", [0x6f, 0xff], "D"),
            ("left-cw", [0x9f, 0xff], "L"),
            ("left-cw-3", [0x99, 0x9f], "L L L"),
        ] {
            let trial = Trial::route(route).unwrap();
            assert_eq!(trial.repeats, 1);
            assert_eq!(trial.check, Check::Readback);
            let mut packet = [0xff; 18];
            packet[..2].copy_from_slice(&first);
            assert_eq!(trial.commands().unwrap(), vec![(packet, motor.into())]);
            for reports in [
                "", "D", "D D", "L", "L L", "L L L", "L L L L", "L'", "L L L'", "F F F",
            ] {
                let turns = reports
                    .split_whitespace()
                    .map(str::to_owned)
                    .collect::<Vec<_>>();
                assert_eq!(
                    Trial::route_matches(trial.probe_sensor.unwrap(), &turns),
                    reports == motor
                );
            }
        }
    }

    #[test]
    fn three_left_inverse_quarters_are_not_collapsed_to_one_clockwise_turn() {
        let trial = Trial::route("left-ccw-3").unwrap();
        assert_eq!(trial.repeats, 1);
        assert_eq!(trial.check, Check::Readback);
        let mut packet = [0xff; 18];
        packet[..2].copy_from_slice(&[0xbb, 0xbf]);
        assert_eq!(trial.commands().unwrap(), vec![(packet, "L' L' L'".into())]);
        let expected = trial.probe_sensor.unwrap();
        for reports in ["L' L' L'", "L", "L' L'", "L L L", "L' L' R'", "L' L' L' L'"] {
            let turns = reports
                .split_whitespace()
                .map(str::to_owned)
                .collect::<Vec<_>>();
            assert_eq!(
                Trial::route_matches(expected, &turns),
                reports == "L' L' L'"
            );
        }
    }

    #[test]
    fn rotating_green_to_left_changes_only_the_expected_sensor_face() {
        let original = Trial::route("l2-l").unwrap();
        let rotated = Trial::route("l2-l-green").unwrap();
        assert_eq!(original.commands().unwrap(), rotated.commands().unwrap());
        assert_eq!(rotated.repeats, 1);
        assert_eq!(rotated.check, Check::Readback);
        assert_eq!(original.probe_sensor, Some("L2 L"));
        assert_eq!(rotated.probe_sensor, Some("F2 F"));
        for reports in [
            "F F F", "F' F' F", "L L L", "F F", "F F F'", "F F' F", "F F L", "F'",
        ] {
            let turns = reports
                .split_whitespace()
                .map(str::to_owned)
                .collect::<Vec<_>>();
            assert_eq!(
                Trial::route_matches(rotated.probe_sensor.unwrap(), &turns),
                matches!(reports, "F F F" | "F' F' F")
            );
        }
    }

    #[test]
    fn burst_packets_match_slow_switch_route_and_restore_start() {
        for (name, paced) in [
            ("burst", "switch"),
            ("burst-sides", "sides"),
            ("burst-scramble", "scramble"),
            ("burst-no-left", "no-left"),
        ] {
            let burst = Trial::route(name).unwrap();
            let commands = burst.commands().unwrap();
            assert_eq!(burst.repeats, 1);
            assert_eq!(burst.check, Check::Readback);
            let slow = Trial::route(paced).unwrap().commands().unwrap();
            if name == "burst-no-left" {
                assert_eq!(commands.len(), 10);
                assert!(commands.iter().all(|(_, m)| !m.contains('L')));
            }
            assert_eq!(commands.len() * 4, slow.len());
            for ((bytes, moves), quarters) in commands.iter().zip(slow.chunks_exact(4)) {
                assert_eq!(bytes[2..], [0xff; 16]);
                assert!(moves
                    .split_whitespace()
                    .eq(quarters.iter().map(|(_, m)| m.as_str())));
                for (i, (packet, _)) in quarters.iter().enumerate() {
                    let shift = if i % 2 == 0 { 4 } else { 0 };
                    assert_eq!((bytes[i / 2] >> shift) & 15, packet[0] >> 4);
                }
            }
        }
    }

    #[test]
    fn timing_comparisons_keep_the_same_packets() {
        let session = Trial::route("session").unwrap();
        assert_eq!(session.check, Check::PositionOnly);
        let packets = session.commands().unwrap();
        assert_eq!(packets[4 + 10].1, "L");
        for (name, check) in [
            ("session-readback", Check::Readback),
            ("session-delay", Check::ExtraPause),
        ] {
            let run = Trial::route(name).unwrap();
            assert_eq!(run.check, check);
            assert_eq!(run.commands().unwrap(), packets);
        }
    }

    #[test]
    fn routes_return_to_origin_one_packet_at_a_time() {
        for (name, n) in [
            ("switch", 4),
            ("sides", 8),
            ("no-left", 20),
            ("scramble", 20),
            ("session", 20),
        ] {
            let commands = Trial::route(name).unwrap().commands().unwrap();
            let mount = if name == "session" { 4 } else { 0 };
            assert_eq!(commands.len(), 2 * n + mount);
            let mut p = [0; 20];
            p[2..12].copy_from_slice(&[0x53, 0x97, 0, 0, 2, 0x46, 0x8a, 0xcf, 0x13, 0x40]);
            let origin = p;
            for (i, (packet, token)) in commands.iter().enumerate() {
                assert_eq!(*packet, robot::packet(&[token]).unwrap());
                if i < mount {
                    assert_eq!(token, ["R", "R'", "D", "D'"][i]);
                } else if i < mount + n {
                    assert_eq!(token.starts_with('D'), i % 2 == 1);
                }
                p = gan::after(p, token);
                if i + 1 == mount {
                    assert_eq!(p, origin);
                }
                if i + 1 == n + mount {
                    assert_ne!(p, origin);
                }
            }
            assert_eq!(p, origin);
        }
        assert!(Trial::route("R D").is_err());
    }
    #[test]
    fn bounded_same_axis_probes() {
        for (mode, wire) in [
            ("paired", vec![0xce]),
            ("quiet-pair", vec![0xce]),
            ("single", vec![0xcf, 0xef]),
            ("quiet", vec![0xcf, 0xef]),
            ("compound", vec![0xed, 0xcd]),
            ("cw", vec![0xcf]),
            ("ccw", vec![0xef]),
        ] {
            let cmds = test_trial(mode).commands().unwrap();
            assert_eq!(cmds.iter().map(|(b, _)| b[0]).collect::<Vec<_>>(), wire);
            assert!(cmds.iter().all(|(b, _)| b[1..] == [0xff; 17]));
        }
        for (face, mode, n) in [
            ("U", "single", "1"),
            ("R F", "single", "1"),
            ("B", "other", "1"),
            ("F", "paired", "5"),
            ("R", "cw", "2"),
            ("B", "quiet", "0"),
        ] {
            assert!(Trial::parse(&[face.into(), mode.into(), n.into()]).is_err());
        }
    }

    #[test]
    fn reported_turns_must_match_the_entire_packet() {
        let pair = test_trial("paired");
        assert!(pair.matches(0, b'B', &["B".into(), "B'".into()]));
        assert!(!pair.matches(0, b'B', &["B".into()]));
        assert!(!pair.matches(0, b'B', &["B".into(), "B".into()]));
        assert!(!test_trial("single").matches(0, b'B', &["B".into(), "B".into()]));
        assert!(!test_trial("quiet").matches(1, b'B', &["L'".into()]));
        let compound = test_trial("compound");
        assert!(compound.matches(0, b'U', &["U'".into(), "U".into(), "U".into()]));
        assert!(!compound.matches(0, b'U', &["U'".into(), "U".into(), "U'".into()]));
    }
}
