use super::{
    recovery::{inverse, Trail},
    station::Station,
    Packet, Reports,
};
use crate::{gan, robot, Result};
use std::time::Duration;
use tokio::time::timeout;

async fn issue(station: &mut impl Station, motor: &str) -> Result<Reports> {
    timeout(
        Duration::from_secs(3) + robot::TURN_PAUSE,
        station.turn(motor),
    )
    .await
    .unwrap_or_else(|_| Err("Timed out waiting for the robot and cube.".into()))
}

// One isolated inverse only. Neither the correction itself nor an explicit
// rewind can enter this path again. Recovery keeps the overrun until the
// cube confirms the exact position the original command should have reached.
async fn correct(
    station: &mut impl Station,
    trail: &mut Trail,
    motor: &str,
    token: &str,
    target: Packet,
) -> Result<()> {
    trail.record_overrun(motor, token);
    let undo = inverse(motor);
    let want = inverse(token);
    let turns = issue(station, &undo)
        .await
        .map_err(|e| format!("Correction {undo} failed. {e}"))?;
    if !matches!(turns.as_slice(), [(t, _)] if t == &want) {
        let seen = turns
            .iter()
            .map(|(t, _)| t.as_str())
            .collect::<Vec<_>>()
            .join(" ");
        return Err(format!(
            "Correction {undo} expected {want}. Cube reported {seen}."
        ));
    }
    if station.last_command().await.as_deref() != Some(undo.as_str()) {
        return Err(format!(
            "Correction {undo} could not be confirmed by robot readback."
        ));
    }
    let position = timeout(Duration::from_secs(2), station.snapshot())
        .await
        .map_err(|_| format!("Correction {undo} position check timed out."))?
        .map_err(|e| format!("Correction {undo} position check failed. {e}"))?;
    if gan::position(position) != target {
        return Err(format!(
            "Correction {undo} did not reach the intended position."
        ));
    }
    trail.corrected();
    Ok(())
}

pub(super) async fn drive(
    station: &mut impl Station,
    motor: &str,
    step: &str,
    before: Packet,
    expected: Option<&str>,
    preparation: Option<&mut Trail>,
) -> Result<String> {
    let stopped = |error: String| {
        format!("{step} (motor {motor}) · {error} Check alignment before retrying.")
    };
    let turns = issue(station, motor).await.map_err(stopped)?;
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
    // A double requires the exact single command and an independent position check.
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
        match timeout(Duration::from_secs(2), station.snapshot()).await {
            Ok(Ok(p)) if gan::position(p) == predicted => {
                error.push_str(" Cube position matches the reports.");
                if let (Some(trail), [(a, _), (b, _)]) = (preparation, turns.as_slice()) {
                    if a == b && matches_request(a) && queued == motor {
                        correct(station, trail, motor, a, gan::after(before, a))
                            .await
                            .map_err(|e| stopped(format!("{error} {e}")))?;
                        return Ok(a.clone());
                    }
                }
            }
            Ok(Ok(_)) => error.push_str(" Cube position disagrees with the reports."),
            _ => error.push_str(" Cube position unavailable."),
        }
    }
    Err(stopped(error))
}

// A missed turn can be followed by later turns from the same write. Only
// reconcile a subsequence confirmed by the counter, state and robot readback.
pub(super) async fn drive_burst(
    station: &mut impl Station,
    trail: &mut Trail,
    motors: &[String],
    expected: &[String],
) -> Result<()> {
    let before = trail.end();
    for (motor, token) in motors.iter().zip(expected) {
        trail.record(motor, token);
    }
    let (reports, readback, state) = timeout(Duration::from_secs(6), async {
        let reports = station.burst(motors).await?;
        let readback = station.last_command().await;
        let state = gan::position(station.snapshot().await?);
        Ok::<_, String>((reports, readback, state))
    })
    .await
    .map_err(|_| "Timed out. Wait for all motion to stop.")??;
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
    // Later moves in a packet can change the effect of an earlier double.
    // Only send one inverse if it still restores the exact packet target.
    if actual.len() == expected.len() + 1 {
        for (i, token) in expected.iter().enumerate() {
            if actual[..=i] == expected[..=i] && actual[i + 1..] == expected[i..] {
                let target = trail.end();
                if gan::after(state, &inverse(token)) == target {
                    return correct(station, trail, &motors[i], token, target).await;
                }
                // This duplicate is verified but cannot be undone in place.
                // Keep the real sequence for an explicit rewind.
                trail.record_duplicate(motors, expected, i);
                return Err(format!(
                    "Extra {token} before later moves. Check alignment before undo."
                ));
            }
        }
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
