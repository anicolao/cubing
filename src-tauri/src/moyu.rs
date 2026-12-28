// Original WeiLong AI (MHC). Wire format and signed rotation convention:
// https://github.com/D0ntPanic/tpscube/blob/master/lib/src/bluetooth/moyu.rs
// https://github.com/cs0x7f/cstimer/blob/master/src/js/hardware/moyucube.js
use crate::Result;

pub const SERVICE: &str = "00001000-0000-1000-8000-00805f9b34fb";
pub const READ: &str = "00001002-0000-1000-8000-00805f9b34fb";
pub const TURN: &str = "00001003-0000-1000-8000-00805f9b34fb";
pub const GYRO: &str = "00001004-0000-1000-8000-00805f9b34fb";
const INVALID: &str = "Lost turns. Invalid MoYu turn data. Reconnect with the layers aligned.";

#[derive(Default)]
pub struct Decoder {
    // Nine encoder steps per quarter turn. Keep each layer's offset from
    // the nearest aligned position, even across notification boundaries.
    offset: [i8; 6],
    last: Option<u32>,
    ticks: u64,
}

impl Decoder {
    // The stream contains deltas, with no absolute state or recovery counter.
    // Discard the connection on a malformed report.
    pub fn decode(&mut self, bytes: &[u8]) -> Result<Vec<(String, u64)>> {
        let (&count, body) = bytes.split_first().ok_or(INVALID)?;
        let (reports, _) = body.as_chunks::<6>();
        let reports = reports.get(..usize::from(count)).ok_or(INVALID)?;
        let mut turns = Vec::new();
        for report in reports {
            let face = usize::from(report[4]);
            let offset = self.offset.get_mut(face).ok_or(INVALID)?;
            let delta = report[5] as i8;
            if delta % 36 != 0 {
                return Err(INVALID.into());
            }
            *offset += delta / 36;
            if offset.abs() < 5 {
                continue;
            }
            let direction = offset.signum();
            *offset -= direction * 9;
            let mut token = char::from(b"DLBRFU"[face]).to_string();
            if direction < 0 {
                token.push('\'');
            }

            // Two little-endian words, seconds followed by 1/65536 s.
            // Accumulate before rounding so fast batches don't drift.
            let stamp = u32::from_be_bytes([report[1], report[0], report[3], report[2]]);
            if let Some(previous) = self.last.replace(stamp) {
                let elapsed = stamp.wrapping_sub(previous);
                if elapsed > i32::MAX as u32 {
                    return Err(INVALID.into());
                }
                self.ticks += u64::from(elapsed);
            }
            turns.push((token, (self.ticks * 1000 + 32768) >> 16));
        }
        Ok(turns)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn packet(face: u8, delta: i8, count: u8) -> Vec<u8> {
        let mut bytes = vec![count];
        for _ in 0..count {
            bytes.extend([0, 0, 0, 0, face, delta as u8]);
        }
        bytes
    }

    #[test]
    fn weilong_ai_white_turn_and_undo() {
        // Hardware capture. Each 20-byte notification repeats its six-byte
        // report count times, then pads with zeros.
        let mut cube = Decoder::default();
        let mut turns = Vec::new();
        for (count, seconds, fraction, delta) in [
            (3, 0xc0, 0x05d6u16, 0x24),
            (1, 0xc0, 0x0748, 0x24),
            (1, 0xc0, 0x0a14, 0x24),
            (1, 0xc0, 0x0ce3, 0x24),
            (3, 0xc0, 0x1036, 0x24),
            (3, 0xc1, 0x91e5, 0xdc),
            (1, 0xc1, 0x95c0, 0xdc),
            (1, 0xc1, 0x9915, 0xdc),
            (1, 0xc1, 0x9f8e, 0xdc),
            (3, 0xc1, 0xa1c1, 0xdc),
        ] {
            let mut bytes = [0; 20];
            bytes[0] = count;
            let [lo, hi] = fraction.to_le_bytes();
            for chunk in bytes[1..].chunks_exact_mut(6).take(count as usize) {
                chunk.copy_from_slice(&[seconds, 0x12, lo, hi, 5, delta]);
            }
            turns.extend(cube.decode(&bytes).unwrap());
        }
        assert_eq!(turns, [("U".into(), 0), ("U'".into(), 1559)]);
    }

    #[test]
    fn every_face_in_both_directions_and_double_turns() {
        for (face, letter) in "DLBRFU".chars().enumerate() {
            let mut cube = Decoder::default();
            for delta in [36, -36] {
                let token = format!("{letter}{}", if delta > 0 { "" } else { "'" });
                for _ in 0..2 {
                    assert_eq!(
                        cube.decode(&packet(face as u8, delta, 9)).unwrap(),
                        [(token.clone(), 0)]
                    );
                }
            }
        }
    }

    #[test]
    fn independent_partial_layers_reversal_and_padding() {
        let mut cube = Decoder::default();
        assert!(cube.decode(&packet(3, 36, 4)).unwrap().is_empty());
        assert!(cube.decode(&packet(0, -72, 2)).unwrap().is_empty());
        assert!(cube.decode(&packet(3, -36, 4)).unwrap().is_empty());
        assert_eq!(
            cube.decode(&[1, 0, 0, 0, 0, 0, 220, 0, 0]).unwrap(),
            [("D'".into(), 0)]
        );
        assert_eq!(cube.decode(&packet(0, 36, 1)).unwrap(), [("D".into(), 0)]);
        assert!(cube.decode(&[0]).unwrap().is_empty());
    }

    #[test]
    fn batch_timing_across_clock_wrap_and_notifications() {
        let mut cube = Decoder::default();
        cube.decode(&packet(4, 36, 4)).unwrap();
        cube.decode(&packet(5, -36, 4)).unwrap();
        let turns = cube
            .decode(&[2, 255, 255, 0, 192, 4, 36, 0, 0, 0, 32, 5, 220])
            .unwrap();
        assert_eq!(turns, [("F".into(), 0), ("U'".into(), 375)]);
        assert_eq!(
            cube.decode(&[1, 1, 0, 0, 32, 4, 220]).unwrap(),
            [("F'".into(), 1375)]
        );
        assert!(cube.decode(&[1, 0, 0, 0, 0, 4, 36]).is_err());
    }

    #[test]
    fn reject_truncated_or_invalid_reports() {
        for data in [
            &[][..],
            &[2, 1, 2, 3, 4, 5, 36],
            &[1, 0, 0, 0, 0, 6, 36],
            &[1, 0, 0, 0, 0, 0, 255],
        ] {
            assert!(Decoder::default().decode(data).is_err());
        }
    }
}
