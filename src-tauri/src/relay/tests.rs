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
    let mut turns = vec![("F".into(), 0)];
    for count in 1..=2 {
        let before = Instant::now();
        assert!(wait_for_settle(&mut turns, std::future::pending())
            .await
            .unwrap());
        assert_eq!(turns.len(), count);
        assert!(before.elapsed() >= robot::TURN_PAUSE);
        let extra = async {
            sleep(Duration::from_millis(154)).await;
            Ok(vec![("F".into(), 154)])
        };
        assert!(!wait_for_settle(&mut turns, extra).await.unwrap());
        assert_eq!(turns[count], ("F".into(), 154));
    }
}

#[tokio::test]
async fn unverified_extra_base_feedback_stops_before_the_inverse_and_explains_the_motion() {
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
        ("U", None, "Half turn (U2, 180°)", "matches"),
        ("U", Some("D2"), "Half turn (U2, 180°)", "matches"),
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
