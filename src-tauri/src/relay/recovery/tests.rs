use super::super::{prepare, Job};
use super::*;

#[test]
fn gen2_projection_matches_sticker_model() {
    // Independently encoded from the URFDLB stickers in cube.ts.
    let origin = Reference::default().solved;
    let moves = "R F U B' L D' R' U' F' B D L'";
    let end = moves.split_whitespace().fold(origin, after);
    assert_eq!(
        end[..13],
        [0, 1, 242, 102, 137, 37, 6, 225, 40, 67, 109, 72, 188]
    );
    let restored = moves
        .split_whitespace()
        .rev()
        .fold(end, |p, t| after(p, &inverse(t)));
    assert_eq!(restored, origin);
}

// Sensor faces in motor order (R F D L B).
const ROTATED: &str = "LFURB";
struct Bench {
    faces: &'static str,
    state: Packet,
    commands: Vec<String>,
    stall: Option<(usize, bool)>,
}
impl Station for Bench {
    async fn snapshot(&mut self) -> Result<Packet> {
        Ok(self.state)
    }
    async fn turn(&mut self, motor: &str) -> Result<super::super::Reports> {
        self.commands.push(motor.into());
        let stalled = self.stall.filter(|(n, _)| *n == self.commands.len());
        let i = crate::robot::FACES.find(&motor[..1]).unwrap();
        let token = format!("{}{}", self.faces.as_bytes()[i] as char, &motor[1..]);
        if !matches!(stalled, Some((_, false))) {
            self.state = after(self.state, &token);
        }
        if stalled.is_some() {
            return Err("Feedback lost".into());
        }
        Ok(vec![(token, 0)])
    }
}

fn job() -> Job {
    Job {
        enabled: crate::robot::FACES.into(),
        cube: 0,
        moves: ["R", "D'", "F", "D", "L", "D'", "B'", "D", "F'", "D"]
            .repeat(2)
            .into_iter()
            .map(str::to_owned)
            .collect(),
        confirm: false,
        recover: false,
        burst: false,
    }
}

struct FeedbackBench {
    bench: Bench,
    packets: Vec<String>,
    skip: Option<usize>,
    bad_readback: Option<usize>,
    last: String,
    doubles: Vec<usize>,
    report_only: Option<usize>,
    stale: bool,
}

impl FeedbackBench {
    fn new() -> Self {
        Self {
            bench: Bench {
                faces: ROTATED,
                state: Reference::default().solved,
                commands: vec![],
                stall: None,
            },
            packets: vec![],
            skip: None,
            bad_readback: None,
            last: String::new(),
            doubles: vec![],
            report_only: None,
            stale: false,
        }
    }
}

impl Station for FeedbackBench {
    async fn snapshot(&mut self) -> Result<Packet> {
        self.bench.snapshot().await
    }
    async fn turn(&mut self, motor: &str) -> Result<super::super::Reports> {
        self.last = motor.into();
        let before = self.bench.state;
        let mut reports = self.bench.turn(motor).await?;
        let at = self.bench.commands.len();
        if self.doubles.contains(&at) {
            let token = reports[0].0.clone();
            if self.report_only != Some(at) {
                self.bench.state = after(self.bench.state, &token);
            }
            reports.push((token, 154));
        } else if self.report_only == Some(at) {
            self.bench.state = before;
        }
        Ok(reports)
    }
    async fn last_command(&mut self) -> Option<String> {
        if self.bad_readback == Some(self.bench.commands.len()) {
            return Some("B2".into());
        }
        Some(self.last.clone())
    }
    async fn burst(&mut self, motors: &[String]) -> Result<super::super::Reports> {
        assert_eq!(motors.len(), 4);
        assert!(motors.iter().all(|m| !m.starts_with('L')));
        let start = self.bench.state;
        let offset = self.packets.len() * 4;
        self.packets.push(motors.join(" "));
        let mut reports = vec![];
        for (i, motor) in motors.iter().enumerate() {
            if self.skip != Some(offset + i) {
                reports.extend(self.turn(motor).await?);
            }
        }
        self.last = motors.join(" ");
        if self.stale {
            self.bench.state = start;
        }
        Ok(reports)
    }
}
fn fast_job() -> Job {
    let mut request = job();
    request.burst = true;
    request.moves = "B D R' D F D' R D B' D' F' D R D' F' D' B D F' D"
        .split_whitespace()
        .map(str::to_owned)
        .collect();
    request
}
#[tokio::test]
async fn fast_scramble_accepts_five_verified_groups_in_the_mounted_frame() {
    let mut station = FeedbackBench::new();
    let mut reference = Reference::default();
    let mut progress = vec![];
    let (turns, _) = prepare(&mut station, &fast_job(), &mut reference, |n| {
        progress.push(n.len());
        Ok(())
    })
    .await
    .unwrap();
    assert_eq!(&station.bench.commands[..4], ["R", "R'", "D", "D'"]);
    assert_eq!(station.packets.len(), 5);
    assert_eq!(progress, [4, 8, 12, 16, 20]);
    assert_eq!(&turns[..4], ["B", "U", "L'", "U"]);
    assert_eq!(
        turns.iter().fold(reference.solved, |p, t| after(p, t)),
        station.bench.state
    );
    assert!(reference.trail.is_none());
}
#[tokio::test]
async fn missed_turn_in_a_group_stops_before_next_packet_and_undo_only_reverses_confirmed_moves() {
    for i in 4..8 {
        let mut station = FeedbackBench::new();
        station.skip = Some(i);
        let mut reference = Reference::default();
        let request = fast_job();
        let error = prepare(&mut station, &request, &mut reference, |n| {
            assert_eq!(n.len(), 4);
            Ok(())
        })
        .await
        .unwrap_err();
        assert!(error.contains("Scramble turns 5–8"));
        assert_eq!(station.packets.len(), 2);
        assert_eq!(station.bench.commands.len(), 11);
        reference.rewind(&mut station, |_| Ok(())).await.unwrap();
        let mut sent = request.moves[..8].to_vec();
        sent.remove(i);
        if i == 6 {
            // Skipping R in F D' R D leaves D' D. The position
            // already matches step five, so undo omits that pair.
            assert_eq!(sent[5..], ["D'", "D"]);
            sent.truncate(5);
        }
        let undo = sent.iter().rev().map(|m| inverse(m)).collect::<Vec<_>>();
        assert_eq!(station.bench.commands[11..], undo);
        assert_eq!(station.packets.len(), 2);
        assert_eq!(station.bench.state, reference.solved);
    }
}
#[tokio::test]
async fn burst_requires_readback_and_fresh_position_before_progress() {
    for bad_readback in [true, false] {
        let mut station = FeedbackBench::new();
        station.bad_readback = bad_readback.then_some(8);
        station.stale = !bad_readback;
        assert!(prepare(
            &mut station,
            &fast_job(),
            &mut Reference::default(),
            |_| panic!("unverified progress")
        )
        .await
        .is_err());
        assert_eq!(station.packets.len(), 1);
    }
}

#[tokio::test]
async fn one_inverse_repairs_either_probe_leg_or_a_scramble_turn_in_the_mounted_frame() {
    let request = job();
    let mut commands = vec!["R".to_string(), "R'".into(), "D".into(), "D'".into()];
    commands.extend(request.moves.clone());
    for at in 1..=commands.len() {
        let mut station = FeedbackBench::new();
        station.doubles.push(at);
        let mut reference = Reference::default();
        let mut progress = vec![];
        let (turns, _) = prepare(&mut station, &request, &mut reference, |p| {
            progress.push(p.len());
            Ok(())
        })
        .await
        .unwrap();
        let mut expected = commands.clone();
        expected.insert(at, inverse(&commands[at - 1]));
        assert_eq!(station.bench.commands, expected);
        assert_eq!(progress, (1..=request.moves.len()).collect::<Vec<_>>());
        assert_eq!(turns.len(), request.moves.len());
        assert_eq!(
            turns.iter().fold(reference.solved, |p, t| after(p, t)),
            station.bench.state
        );
        assert!(reference.trail.is_none());
    }
}

#[tokio::test]
async fn double_d_prime_at_mount_check_four_corrects_with_d_then_starts_scramble() {
    let mut station = FeedbackBench::new();
    station.bench.faces = crate::robot::FACES;
    station.doubles = vec![4, 6]; // D' D' 154 ms apart, then B B on the first scramble turn.
    let mut request = job();
    request.moves[0] = "B".into();
    let mut reference = Reference::default();
    let (turns, frame) = prepare(&mut station, &request, &mut reference, |_| Ok(()))
        .await
        .unwrap();
    assert_eq!(frame, "URFDLB");
    assert_eq!(
        &station.bench.commands[..7],
        ["R", "R'", "D", "D'", "D", "B", "B'"]
    );
    assert_eq!(station.bench.commands[7..], request.moves[1..]);
    assert_eq!(turns, request.moves);
    assert_eq!(
        station.bench.state,
        turns.iter().fold(reference.solved, |p, t| after(p, t))
    );
}

#[tokio::test]
async fn later_stall_rewinds_only_intended_steps_and_never_auto_corrects_undo() {
    for double_undo in [false, true] {
        let mut station = FeedbackBench::new();
        station.doubles.push(5);
        station.bench.stall = Some((8, false));
        let mut reference = Reference::default();
        assert!(prepare(&mut station, &job(), &mut reference, |_| Ok(()))
            .await
            .is_err());
        if double_undo {
            station.doubles.push(9);
        }
        let result = reference.rewind(&mut station, |_| Ok(())).await;
        if double_undo {
            assert!(result.unwrap_err().contains("Undo turn 1"));
            assert_eq!(station.bench.commands[8..], ["D"]);
        } else {
            result.unwrap();
            assert_eq!(station.bench.commands[8..], ["D", "R'"]);
            assert_eq!(station.bench.state, reference.solved);
        }
    }
}

#[tokio::test]
async fn fast_packet_corrects_only_if_one_inverse_restores_the_packet_target() {
    for at in [5, 8] {
        let mut station = FeedbackBench::new();
        station.doubles = vec![4, at + 1]; // Correct mount check 4, then a turn inside the packet.
        let mut reference = Reference::default();
        let mut progress = vec![];
        let result = prepare(&mut station, &fast_job(), &mut reference, |p| {
            progress.push(p.len());
            Ok(())
        })
        .await;
        assert_eq!(&station.bench.commands[..5], ["R", "R'", "D", "D'", "D"]);
        if at == 8 {
            let (turns, _) = result.unwrap();
            assert_eq!(station.bench.commands[9], "D'");
            assert_eq!(progress, [4, 8, 12, 16, 20]);
            assert_eq!(
                turns.iter().fold(reference.solved, |p, t| after(p, t)),
                station.bench.state
            );
        } else {
            assert!(result.unwrap_err().contains("before later moves"));
            assert!(progress.is_empty());
            assert_eq!(station.bench.commands.len(), 9);
            reference.rewind(&mut station, |_| Ok(())).await.unwrap();
            assert_eq!(station.bench.state, reference.solved);
        }
    }
}

#[tokio::test]
async fn conflicting_readback_or_position_stops_before_correction_or_progress() {
    for at in [5, 6] {
        for stale in [false, true] {
            let mut station = FeedbackBench::new();
            station.doubles.push(5);
            station.bad_readback = (!stale).then_some(at);
            station.report_only = stale.then_some(at);
            let mut reference = Reference::default();
            let error = prepare(&mut station, &job(), &mut reference, |_| {
                panic!("unverified progress")
            })
            .await
            .unwrap_err();
            assert!(error.contains("154 ms apart"));
            assert_eq!(station.bench.commands.len(), at);
            assert_eq!(error.contains("Correction"), at == 6);
            if at == 5 {
                // Even a later position change cannot validate an earlier disagreement.
                if stale {
                    station.bench.state = after(station.bench.state, "L");
                }
                assert!(reference.rewind(&mut station, |_| Ok(())).await.is_err());
                assert_eq!(station.bench.commands.len(), at);
            }
        }
    }
}

#[tokio::test]
async fn doubled_correction_stops_without_retry_even_when_cube_is_home() {
    let mut station = FeedbackBench::new();
    station.doubles = vec![5, 6];
    let mut reference = Reference::default();
    let error = prepare(&mut station, &job(), &mut reference, |_| {
        panic!("unverified progress")
    })
    .await
    .unwrap_err();
    assert!(error.contains("Correction R' expected L'. Cube reported L' L'."));
    assert_eq!(station.bench.state, reference.solved);
    reference.rewind(&mut station, |_| Ok(())).await.unwrap();
    assert_eq!(station.bench.commands, ["R", "R'", "D", "D'", "R", "R'"]);
}

#[tokio::test]
async fn failed_correction_keeps_the_actual_prefix_for_explicit_recovery() {
    for (at, landed, undo) in [
        (3, false, vec!["D'", "D'"]),
        (3, true, vec!["D'"]),
        (4, false, vec!["D"]),
        (4, true, vec![]),
        (6, false, vec!["D", "D", "R'"]),
        (6, true, vec!["D", "R'"]),
    ] {
        let mut station = FeedbackBench::new();
        station.doubles.push(at);
        station.bench.stall = Some((at + 1, landed));
        let mut reference = Reference::default();
        let error = prepare(&mut station, &job(), &mut reference, |_| Ok(()))
            .await
            .unwrap_err();
        assert!(error.contains("Correction"));
        assert_eq!(station.bench.commands.len(), at + 1);
        reference.rewind(&mut station, |_| Ok(())).await.unwrap();
        assert_eq!(station.bench.commands[at + 1..], undo);
        assert_eq!(station.bench.state, reference.solved);
    }
}

#[tokio::test]
async fn lost_turn_or_lost_acknowledgement_undo_only_the_actual_prefix() {
    for landed in [false, true] {
        let mut reference = Reference::default();
        reference.solved = after(reference.solved, "B");
        let mut bench = Bench {
            faces: ROTATED,
            state: reference.solved,
            commands: vec![],
            stall: Some((7, landed)),
        };
        assert!(prepare(&mut bench, &job(), &mut reference, |_| Ok(()))
            .await
            .is_err());
        // A normal retry must not calibrate or move a partial scramble.
        assert!(prepare(&mut bench, &job(), &mut reference, |_| Ok(()))
            .await
            .is_err());
        assert_eq!(bench.commands.len(), 7);
        assert!(reference.pending.is_none());
        reference.rewind(&mut bench, |_| Ok(())).await.unwrap();
        let expected = if landed {
            vec!["F'", "D", "R'"]
        } else {
            vec!["D", "R'"]
        };
        assert_eq!(bench.commands[7..], expected);
        assert_eq!(bench.state, reference.solved);
        prepare(&mut bench, &job(), &mut reference, |_| Ok(()))
            .await
            .unwrap();
        assert!(reference.trail.is_none());
    }
}

#[tokio::test]
async fn off_route_solved_cube_can_recalibrate_from_either_recovery_action() {
    for undo in [true, false] {
        let mut reference = Reference::default();
        let original = reference.solved;
        let mut bench = Bench {
            faces: ROTATED,
            state: original,
            commands: vec![],
            stall: Some((7, false)),
        };
        let mut request = job();
        assert!(prepare(&mut bench, &request, &mut reference, |_| Ok(()))
            .await
            .is_err());

        // Stickers are solved, but the electronics lost the reference during the jam.
        let drift = after(original, "B");
        bench.state = drift;
        if undo {
            assert!(reference.rewind(&mut bench, |_| Ok(())).await.is_err());
        } else {
            assert!(prepare(&mut bench, &request, &mut reference, |_| Ok(()))
                .await
                .is_err());
        }
        assert_eq!(reference.pending, Some((drift, 0)));
        assert_eq!(reference.solved, original);
        assert_eq!(bench.commands.len(), 7);

        // A stale confirmation must not move the robot, even if the stickers
        // return to the same position with a different counter.
        bench.state[1] |= 0x20;
        request.confirm = true;
        assert!(prepare(&mut bench, &request, &mut reference, |_| Ok(()))
            .await
            .is_err());
        assert_eq!(bench.commands.len(), 7);
        assert!(reference.trail.is_some());
        assert!(reference.pending.is_none());

        assert!(reference.rewind(&mut bench, |_| Ok(())).await.is_err());
        assert_eq!(reference.pending, Some((drift, 2)));
        prepare(&mut bench, &request, &mut reference, |_| Ok(()))
            .await
            .unwrap();
        assert_eq!(reference.solved, drift);
        assert_eq!(bench.commands[7..11], ["R", "R'", "D", "D'"]);
        assert_eq!(bench.commands[11..], request.moves);
        assert!(reference.trail.is_none());
        assert!(reference.pending.is_none());
    }
}

#[tokio::test]
async fn stall_during_undo_rechecks_before_moving_and_never_repeats_a_completed_turn() {
    let mut reference = Reference::default();
    let mut bench = Bench {
        faces: ROTATED,
        state: reference.solved,
        commands: vec![],
        stall: Some((7, false)),
    };
    assert!(prepare(&mut bench, &job(), &mut reference, |_| Ok(()))
        .await
        .is_err());
    let partial = bench.state;
    bench.state = after(partial, "B");
    assert!(reference.rewind(&mut bench, |_| Ok(())).await.is_err());
    assert_eq!(bench.commands.len(), 7);
    bench.state = partial;
    bench.stall = Some((8, true));
    assert!(reference.rewind(&mut bench, |_| Ok(())).await.is_err());
    reference.rewind(&mut bench, |_| Ok(())).await.unwrap();
    reference.rewind(&mut bench, |_| Ok(())).await.unwrap();
    assert_eq!(bench.commands[7..], ["D", "R'"]);
    assert_eq!(bench.state, reference.solved);
}

#[tokio::test]
async fn interrupted_mount_probe_can_return_to_solved_or_restart_without_undo() {
    for (n, landed, undo) in [
        (1, true, Some("R'")),
        (4, false, Some("D'")),
        (2, true, None),
    ] {
        let mut reference = Reference::default();
        let mut bench = Bench {
            faces: ROTATED,
            state: reference.solved,
            commands: vec![],
            stall: Some((n, landed)),
        };
        assert!(prepare(&mut bench, &job(), &mut reference, |_| Ok(()))
            .await
            .is_err());
        if let Some(motor) = undo {
            reference.rewind(&mut bench, |_| Ok(())).await.unwrap();
            assert_eq!(bench.commands[n..], [motor]);
        }
        assert_eq!(bench.state, reference.solved);
        prepare(&mut bench, &job(), &mut reference, |_| Ok(()))
            .await
            .unwrap();
        assert_eq!(bench.commands.len(), n + usize::from(undo.is_some()) + 24);
    }
}
