//! GAN robot wire format. See https://github.com/cubing/cubing.js/blob/main/src/cubing/bluetooth/smart-robot/GanRobot.ts
use btleplug::{
    api::{Characteristic, Peripheral as _, WriteType},
    platform::Peripheral,
};
use tokio::time::{sleep, timeout, Duration};

type Result<T> = std::result::Result<T, String>;
const SERVICE: &str = "0000fff0-0000-1000-8000-00805f9b34fb";
const STATUS: &str = "0000fff2-0000-1000-8000-00805f9b34fb";
const MOTION: &str = "0000fff3-0000-1000-8000-00805f9b34fb";
pub const FACES: &str = "RFDLB";
// Temporary pacing for diagnosing mechanical stalls.
pub const TURN_PAUSE: Duration = Duration::from_secs(1);

pub fn named(name: &str) -> bool {
    name.rsplit('[')
        .next()
        .unwrap_or_default()
        .to_ascii_uppercase()
        .starts_with("GAN-")
}

// Each quarter turn occupies one nibble, with 0xf marking unused space.
// Only the standalone round-trip test queues a turn with its inverse.
// Multi-axis runs have a separate, strictly bounded encoder below.
pub fn packet(moves: &[&str]) -> Result<[u8; 18]> {
    match moves {
        [_] => {}
        [turn, undo] if undo.strip_suffix('\'') == Some(*turn) => {}
        _ => return Err("Expected one motor turn or a turn and its inverse".into()),
    }
    let mut bytes = [0xff; 18];
    for (i, &token) in moves.iter().enumerate() {
        let face = token.strip_suffix('\'').unwrap_or(token);
        let index = FACES
            .find(face)
            .filter(|_| face.len() == 1)
            .ok_or("Invalid motor turn")?;
        let code = index as u8 * 3 + if token == face { 0 } else { 2 };
        if i % 2 == 0 {
            bytes[i / 2] = (code << 4) | 15;
        } else {
            bytes[i / 2] = (bytes[i / 2] & 0xf0) | code;
        }
    }
    Ok(bytes)
}

// Preserve the four-command application limit, including short final groups.
pub fn burst(moves: &[&str]) -> Result<[u8; 18]> {
    if !(1..=4).contains(&moves.len()) {
        return Err("Expected one to four quarter turns.".into());
    }
    let mut bytes = [0xff; 18];
    for (i, token) in moves.iter().enumerate() {
        let code = packet(&[token])?[0];
        if i % 2 == 0 {
            bytes[i / 2] = code;
        } else {
            bytes[i / 2] = (bytes[i / 2] & 0xf0) | (code >> 4);
        }
    }
    Ok(bytes)
}

pub struct Robot {
    link: Peripheral,
    queue: Characteristic,
    motor: Characteristic,
}
impl Robot {
    pub async fn open(link: &Peripheral) -> Result<Self> {
        let name = link
            .properties()
            .await
            .map_err(|e| e.to_string())?
            .and_then(|p| p.local_name)
            .unwrap_or_default();
        if !named(&name) {
            return Err("Choose a GAN robot.".into());
        }
        link.connect().await.map_err(|e| e.to_string())?;
        link.discover_services().await.map_err(|e| e.to_string())?;
        let find = |uuid: &str| {
            link.characteristics()
                .into_iter()
                .find(|c| c.service_uuid.to_string() == SERVICE && c.uuid.to_string() == uuid)
                .ok_or("GAN robot service unavailable")
        };
        Ok(Self {
            link: link.clone(),
            queue: find(STATUS)?,
            motor: find(MOTION)?,
        })
    }
    pub async fn pending(&self) -> Result<u8> {
        self.link
            .read(&self.queue)
            .await
            .map_err(|e| e.to_string())?
            .first()
            .copied()
            .ok_or_else(|| "Empty robot status".into())
    }
    pub async fn send(&self, data: &[u8; 18]) -> Result<()> {
        if self.pending().await? != 0 {
            return Err("Robot busy".into());
        }
        self.link
            .write(&self.motor, data, WriteType::WithResponse)
            .await
            .map_err(|e| e.to_string())
    }
    // FFF3 on the V1 also exposes the last queued packet. Only consult
    // it after a fault. A readback describes the queue, not shaft motion.
    pub async fn last_command(&self) -> Option<String> {
        use btleplug::api::CharPropFlags;
        if !self.motor.properties.contains(CharPropFlags::READ) {
            return None;
        }
        let data = timeout(Duration::from_millis(400), self.link.read(&self.motor))
            .await
            .ok()?
            .ok()?;
        queued_moves(&data)
    }
    pub async fn idle(&self) -> Result<()> {
        timeout(Duration::from_secs(4), async {
            while self.pending().await? != 0 {
                sleep(Duration::from_millis(60)).await;
            }
            Ok(())
        })
        .await
        .map_err(|_| "Robot did not return to idle")?
    }
    pub async fn wake(&self, face: &str) -> Result<()> {
        for motor in [face, &format!("{face}'")] {
            self.send(&packet(&[motor])?).await?;
            // No cube feedback until it wakes and connects.
            sleep(Duration::from_millis(450)).await;
            self.idle().await?;
            if motor == face {
                sleep(TURN_PAUSE).await;
            }
        }
        Ok(())
    }
}

fn queued_moves(data: &[u8]) -> Option<String> {
    let mut moves = vec![];
    for code in data
        .iter()
        .flat_map(|b| [b >> 4, b & 15])
        .take_while(|&n| n != 15)
    {
        let face = FACES.as_bytes()[usize::from(code / 3)] as char;
        moves.push(format!("{face}{}", ["", "2", "'"][usize::from(code % 3)]));
    }
    (!moves.is_empty()).then(|| moves.join(" "))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn up_to_four_mixed_quarters_in_a_burst() {
        assert_eq!(
            burst(&["B", "D", "B'", "D'"]).unwrap()[..3],
            [0xc6, 0xe8, 0xff]
        );
        assert_eq!(
            burst(&["D", "B", "D'", "B'"]).unwrap()[..3],
            [0x6c, 0x8e, 0xff]
        );
        assert_eq!(burst(&["F", "R", "B'"]).unwrap()[..3], [0x30, 0xef, 0xff]);
        assert_eq!(burst(&["B", "B"]).unwrap()[0], 0xcc);
        for invalid in [
            &[][..],
            &["R", "D", "F", "D", "L", "D"],
            &["F", "D", "U", "D"],
            &["B", "D2", "R", "D"],
        ] {
            assert!(burst(invalid).is_err());
        }
    }
    #[test]
    fn base_quarters_have_one_command_and_only_padding() {
        for (motor, first) in [("D", 0x6f), ("D'", 0x8f)] {
            let data = packet(&[motor]).unwrap();
            assert_eq!(data[0], first);
            assert_eq!(data[1..], [0xff; 17]);
        }
        assert!(packet(&["D2"]).is_err());
        assert_eq!(queued_moves(&[0x6f, 0xff]).as_deref(), Some("D"));
        assert_eq!(queued_moves(&[0x7f]).as_deref(), Some("D2"));
        assert_eq!(queued_moves(&[0x66, 0xff]).as_deref(), Some("D D"));
        assert_eq!(queued_moves(&[0x68, 0xff]).as_deref(), Some("D D'"));
        assert_eq!(queued_moves(&[0xff]), None);
    }

    #[test]
    fn only_one_motor_per_packet() {
        assert_eq!(packet(&["R"]).unwrap()[..2], [0x0f, 0xff]);
        assert_eq!(packet(&["B'"]).unwrap()[..2], [0xef, 0xff]);
        assert_eq!(packet(&["R", "R'"]).unwrap()[..2], [0x02, 0xff]);
        assert!(packet(&["R", "F'"]).is_err());
        assert!(packet(&["R", "R"]).is_err());
        assert!(packet(&["R", "R'", "F", "F'"]).is_err());
        for invalid in ["F2", "U", "RF", "R''", ""] {
            assert!(packet(&[invalid]).is_err())
        }
        assert!(packet(&["R"; 6]).is_err());
    }
}
