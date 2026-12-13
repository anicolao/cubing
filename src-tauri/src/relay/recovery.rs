//! Recovery is local to the mounted cube. Include an attempted turn in
//! the route before writing it: a lost acknowledgement does not tell us
//! whether the motor completed it. A fresh position chooses the prefix.
use super::{drive, Packet, Reference, Result, Station};
use crate::gan::position;

use crate::gan::after;

struct Step {
    motor: String,
    token: String,
    end: Packet,
}

pub(super) struct Trail {
    pub(super) origin: Packet,
    probe: Option<String>,
    steps: Vec<Step>,
}

fn inverse(turn: &str) -> String {
    turn.strip_suffix('\'')
        .map(str::to_owned)
        .unwrap_or_else(|| format!("{turn}'"))
}

impl Trail {
    pub(super) fn new(origin: Packet) -> Self {
        Self {
            origin,
            probe: None,
            steps: vec![],
        }
    }

    pub(super) fn probing(&mut self, motor: &str) {
        self.probe = Some(motor.into());
    }

    pub(super) fn end(&self) -> Packet {
        self.steps.last().map_or(self.origin, |s| s.end)
    }

    pub(super) fn record(&mut self, motor: &str, token: &str) -> Packet {
        let previous = self.end();
        self.steps.push(Step {
            motor: motor.into(),
            token: token.into(),
            end: after(previous, token),
        });
        previous
    }

    // A scramble attempt already recorded the requested quarter turn.
    // During a forward mount probe we only just learned its cube face.
    pub(super) fn record_overrun(&mut self, motor: &str, token: &str) {
        if self.probe.take().is_some() {
            self.record(motor, token);
        }
        self.record(motor, token);
    }

    pub(super) fn reconcile(&mut self, motors: &[String], expected: &[String], actual: &[String]) {
        let mut remaining = motors.iter().zip(expected);
        let mut confirmed = vec![];
        for token in actual {
            let Some(step) = remaining.find(|(_, t)| *t == token) else {
                return;
            };
            confirmed.push(step);
        }
        self.steps.truncate(self.steps.len() - motors.len());
        for (motor, token) in confirmed {
            self.record(motor, token);
        }
    }

    pub(super) fn prefix(&mut self, current: Packet) -> Option<usize> {
        if let Some(motor) = self.probe.clone() {
            // Without verified extra feedback only recognize one clockwise turn.
            if let Some(face) = ["U", "R", "F", "D", "L", "B"]
                .into_iter()
                .find(|face| after(self.origin, face) == current)
            {
                self.record(&motor, face);
                self.probe = None;
            }
        }
        self.steps
            .iter()
            .position(|s| s.end == current)
            .map(|i| i + 1)
    }
}

impl Reference {
    // Only unwind from a known position in this scramble. If a second
    // stall interrupts recovery, the next attempt reads the cube again.
    pub(super) async fn rewind(
        &mut self,
        station: &mut impl Station,
        mut progress: impl FnMut(usize) -> Result<()>,
    ) -> Result<()> {
        self.pending = None;
        let trail = self
            .trail
            .as_mut()
            .ok_or("No interrupted scramble for this cube.")?;
        let packet = station.recovery_snapshot().await?;
        let current = position(packet);
        if current == trail.origin {
            return Ok(());
        }
        let Some(length) = trail.prefix(current) else {
            return Err(self.unknown_position(packet));
        };
        trail.steps.truncate(length);
        let mut completed = 0;
        while let Some(step) = trail.steps.last() {
            let motor = inverse(&step.motor);
            drive(
                station,
                &motor,
                &format!("Undo turn {}", completed + 1),
                step.end,
                Some(&inverse(&step.token)),
                None,
            )
            .await?;
            // drive checked the fresh position against the inverse turn.
            trail.steps.pop();
            completed += 1;
            progress(completed)?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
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

    struct Bench {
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
            let token = format!("{}{}", ['L', 'F', 'U', 'R', 'B'][i], &motor[1..]);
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

    struct FastBench {
        bench: Bench,
        packets: Vec<String>,
        skip: Option<usize>,
        bad_readback: bool,
        stale: bool,
    }

    impl FastBench {
        fn new() -> Self {
            Self {
                bench: Bench {
                    state: Reference::default().solved,
                    commands: vec![],
                    stall: None,
                },
                packets: vec![],
                skip: None,
                bad_readback: false,
                stale: false,
            }
        }
    }

    impl Station for FastBench {
        async fn snapshot(&mut self) -> Result<Packet> {
            self.bench.snapshot().await
        }
        async fn turn(&mut self, motor: &str) -> Result<super::super::Reports> {
            self.bench.turn(motor).await
        }
        async fn last_command(&mut self) -> Option<String> {
            if self.bad_readback {
                return None;
            }
            self.packets.last().cloned()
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
                    reports.extend(self.bench.turn(motor).await?);
                }
            }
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
        let mut station = FastBench::new();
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
    async fn missed_turn_in_a_group_stops_before_next_packet_and_undo_only_reverses_confirmed_moves(
    ) {
        for i in 4..8 {
            let mut station = FastBench::new();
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
            let mut station = FastBench::new();
            station.bad_readback = bad_readback;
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
    async fn verified_half_turn_requires_explicit_undo_and_two_verified_quarters() {
        struct Double {
            bench: Bench,
            at: usize,
            queued: &'static str,
            report_only: bool,
        }
        impl Station for Double {
            async fn snapshot(&mut self) -> Result<Packet> {
                self.bench.snapshot().await
            }
            async fn turn(&mut self, motor: &str) -> Result<super::super::Reports> {
                let mut turns = self.bench.turn(motor).await?;
                if self.bench.commands.len() == self.at {
                    let token = turns[0].0.clone();
                    if !self.report_only {
                        self.bench.state = after(self.bench.state, &token);
                    }
                    turns.push((token, 163));
                }
                Ok(turns)
            }
            async fn last_command(&mut self) -> Option<String> {
                Some(self.queued.into())
            }
        }
        let mut request = job();
        request.moves[0] = "B".into();
        for (at, queued, report_only, undo) in [
            (5, "B", false, vec!["B'", "B'"]),
            (3, "D", false, vec!["D'", "D'"]),
            (6, "D'", false, vec!["D", "D", "B'"]),
            (5, "B2", false, vec![]),
            (5, "B", true, vec![]),
        ] {
            let mut reference = Reference::default();
            let home = reference.solved;
            let mut station = Double {
                bench: Bench {
                    state: home,
                    commands: vec![],
                    stall: None,
                },
                at,
                queued,
                report_only,
            };
            let error = prepare(&mut station, &request, &mut reference, |_| Ok(()))
                .await
                .unwrap_err();
            assert!(error.contains("163 ms apart"));
            assert_eq!(station.bench.commands.len(), at);
            if report_only {
                // Even a later position change cannot validate an earlier disagreement.
                station.bench.state = after(station.bench.state, "B");
            }
            assert!(prepare(&mut station, &request, &mut reference, |_| Ok(()))
                .await
                .is_err());
            assert_eq!(station.bench.commands.len(), at);
            let result = reference.rewind(&mut station, |_| Ok(())).await;
            assert_eq!(station.bench.commands[at..], undo);
            assert_eq!(result.is_err(), undo.is_empty());
            if result.is_ok() {
                assert_eq!(station.bench.state, home);
            }
        }

        // If the first inverse also doubles, stop even though it landed
        // at home. The next explicit recovery only needs to read the cube.
        let mut reference = Reference::default();
        let mut station = Double {
            bench: Bench {
                state: reference.solved,
                commands: vec![],
                stall: None,
            },
            at: 5,
            queued: "B",
            report_only: false,
        };
        prepare(&mut station, &request, &mut reference, |_| Ok(()))
            .await
            .unwrap_err();
        station.at = 6;
        station.queued = "B'";
        let error = reference
            .rewind(&mut station, |_| Ok(()))
            .await
            .unwrap_err();
        assert!(error.contains("Undo turn 1"));
        assert_eq!(station.bench.state, reference.solved);
        reference.rewind(&mut station, |_| Ok(())).await.unwrap();
        assert_eq!(station.bench.commands, ["R", "R'", "D", "D'", "B", "B'"]);
    }

    #[tokio::test]
    async fn lost_turn_or_lost_acknowledgement_undo_only_the_actual_prefix() {
        for landed in [false, true] {
            let mut reference = Reference::default();
            reference.solved = after(reference.solved, "B");
            let mut bench = Bench {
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
}
