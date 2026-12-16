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

pub(super) fn inverse(turn: &str) -> String {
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

    // Preserve the actual position if the correction stalls. A scramble
    // already includes the requested step. A probe starts at the origin,
    // and its return leg should end there, so only the excess remains.
    pub(super) fn record_overrun(&mut self, motor: &str, token: &str) {
        if self.probe.as_deref() == Some(motor) {
            self.record(motor, token);
        }
        self.record(motor, token);
    }

    pub(super) fn corrected(&mut self) {
        if self.probe.is_some() {
            self.steps.clear();
        } else {
            self.steps.pop();
        }
    }

    pub(super) fn record_duplicate(&mut self, motors: &[String], expected: &[String], at: usize) {
        // Keep the first occurrence, then replay the suffix with the duplicate.
        self.steps
            .truncate(self.steps.len() - motors.len() + at + 1);
        for (motor, token) in motors[at..].iter().zip(&expected[at..]) {
            self.record(motor, token);
        }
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
        if let Some(motor) = self.probe.clone().filter(|_| self.steps.is_empty()) {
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
mod tests;
