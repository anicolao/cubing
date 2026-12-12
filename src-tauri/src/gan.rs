// GAN Gen 2 packet format and test vector from BlueRoux (GPLv3).
// https://github.com/anicolao/blueroux/tree/main/src/lib/bluetooth/gan
use aes::{
    cipher::{BlockDecrypt, BlockEncrypt, KeyInit},
    Aes128,
};
pub const NOTIFY: &str = "28be4cb6-cd67-11e9-a32f-2a2ae2dbcce4";
pub const WRITE: &str = "28be4a4a-cd67-11e9-a32f-2a2ae2dbcce4";
type Packet = [u8; 20];

pub struct Protocol {
    aes: Aes128,
    iv: [u8; 16],
    pub counter: Option<u8>,
}
impl Protocol {
    pub fn new(salt: [u8; 6]) -> Self {
        let mut key = [1, 2, 66, 40, 49, 145, 22, 7, 32, 5, 24, 84, 66, 17, 18, 83];
        let mut iv = [
            17, 3, 50, 40, 33, 1, 118, 39, 32, 149, 120, 20, 50, 18, 2, 67,
        ];
        for buf in [&mut key, &mut iv] {
            for i in 0..6 {
                buf[i] = ((buf[i] as u16 + salt[i] as u16) % 255) as u8;
            }
        }
        Self {
            aes: Aes128::new(&key.into()),
            iv,
            counter: None,
        }
    }
    fn mask(&self, block: &mut [u8]) {
        for (x, y) in block.iter_mut().zip(self.iv) {
            *x ^= y;
        }
    }
    pub fn request(&self) -> Packet {
        let mut msg = [0; 20];
        msg[0] = 4;
        for start in [0, 4] {
            let b = &mut msg[start..start + 16];
            self.mask(b);
            self.aes.encrypt_block(b.into());
        }
        msg
    }
    pub fn decrypt(&self, mut msg: Packet) -> Packet {
        for start in [4, 0] {
            let b = &mut msg[start..start + 16];
            self.aes.decrypt_block(b.into());
            self.mask(b);
        }
        msg
    }
    pub fn decode(&mut self, msg: Packet) -> Result<Vec<(String, u16)>, String> {
        let bits = |pos: usize, len: usize| {
            (pos..pos + len).fold(0u16, |acc, i| {
                acc * 2 + ((msg[i / 8] >> (7 - i % 8)) & 1) as u16
            })
        };
        let count = bits(4, 8) as u8;
        match bits(0, 4) {
            4 if self.counter.is_none() => {
                // Wrong addresses can decrypt a gyro packet to a plausible header.
                // Check the seven explicit corners and eleven explicit edges.
                let unique = |start, width, size| {
                    let mut seen = 0u16;
                    for i in 0..size - 1 {
                        let piece = bits(start + i * width, width) as usize;
                        if piece >= size || seen & (1 << piece) != 0 {
                            return false;
                        }
                        seen |= 1 << piece;
                    }
                    true
                };
                if !unique(12, 3, 8)
                    || !unique(47, 4, 12)
                    || (0..7).any(|i| bits(33 + i * 2, 2) == 3)
                {
                    return Err("Invalid cube state. Check your Bluetooth address.".into());
                }
                self.counter = Some(count);
                Ok(vec![])
            }
            2 if self.counter.is_some() => {
                let delta = count.wrapping_sub(self.counter.unwrap()) as usize;
                if delta > 7 {
                    return Err("Lost turns. Reconnect and retry this exercise.".into());
                }
                let mut result = vec![];
                for i in (0..delta).rev() {
                    let code = bits(12 + i * 5, 5) as usize;
                    let face = b"URFDLB"
                        .get(code / 2)
                        .ok_or("Unexpected turn data. Check the cube address.")?;
                    result.push((
                        format!("{}{}", *face as char, if code % 2 == 0 { "" } else { "'" }),
                        bits(47 + i * 16, 16),
                    ));
                }
                self.counter = Some(count);
                Ok(result)
            }
            _ => Ok(vec![]),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn known_packet() {
        let p = Protocol::new([155, 113, 2, 52, 18, 171]);
        assert_eq!(
            p.decrypt([
                31, 128, 98, 243, 8, 28, 167, 21, 106, 111, 213, 153, 178, 88, 210, 218, 37, 102,
                241, 6
            ]),
            [
                29, 35, 33, 217, 250, 35, 221, 112, 176, 0, 210, 46, 29, 161, 162, 66, 215, 12, 0,
                10
            ]
        );
        assert_eq!(p.decrypt(p.request())[0], 4);
    }
    #[test]
    fn rollover_recovery_duplicate_and_gap() {
        let mut p = Protocol::new([0; 6]);
        let mut msg = [0u8; 20];
        msg[0] = 0x40;
        assert!(p.decode(msg).is_err());
        assert_eq!(p.counter, None);
        msg[..12].copy_from_slice(&[
            0x4f, 0xf0, 0x53, 0x97, 0x00, 0x00, 0x02, 0x46, 0x8a, 0xcf, 0x13, 0x40,
        ]);
        p.decode(msg).unwrap();
        msg = [0; 20];
        msg[7] = 240; // latest turn took 120 ms
        msg[8] = 1;
        msg[9] = 44; // previous turn took 150 ms
        msg[0] = 0x20;
        msg[1] = 0x11;
        msg[2] = 0x94; // count 1, newest R', older F'
        assert_eq!(
            p.decode(msg).unwrap(),
            vec![("F'".into(), 150), ("R'".into(), 120)]
        );
        assert!(p.decode(msg).unwrap().is_empty());
        msg[1] = 0x90;
        assert!(p.decode(msg).is_err());
    }
}
