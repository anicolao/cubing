//! Interactive motor keys for the standalone GAN bench. No cube or app session.
use super::*;
use std::io::{self, IsTerminal, Read, Write};
use std::time::Instant;

const HELP: &str = "Motor            Front  Right  Back  Left  Down
Clockwise          f      r      b     l     d
                   1      2      3     4     5
Counterclockwise   F      R      B     L     D
                   !      @      #     $     %
Tap one key without Enter. Wait for Ready.  ? help  q quit";

fn turn(key: u8) -> Option<&'static str> {
    Some(match key {
        b'f' | b'1' => "F",
        b'r' | b'2' => "R",
        b'b' | b'3' => "B",
        b'l' | b'4' => "L",
        b'd' | b'5' => "D",
        b'F' | b'!' => "F'",
        b'R' | b'@' => "R'",
        b'B' | b'#' => "B'",
        b'L' | b'$' => "L'",
        b'D' | b'%' => "D'",
        _ => return None,
    })
}

// Keep the original terminal settings until every exit path, including errors.
// Noncanonical reads return available bytes immediately. Treat Ctrl-C as a key
// so it cannot bypass cleanup or interrupt the queue check after a write.
struct Keyboard(libc::termios);

impl Keyboard {
    fn open() -> io::Result<Self> {
        let mut original = std::mem::MaybeUninit::uninit();
        // SAFETY: tcgetattr initializes the termios on success.
        if unsafe { libc::tcgetattr(libc::STDIN_FILENO, original.as_mut_ptr()) } != 0 {
            return Err(io::Error::last_os_error());
        }
        let original = unsafe { original.assume_init() };
        let mut mode = original;
        mode.c_lflag &= !(libc::ICANON | libc::ECHO | libc::ISIG | libc::IEXTEN);
        mode.c_iflag &= !libc::IXON;
        mode.c_cc[libc::VMIN] = 0;
        mode.c_cc[libc::VTIME] = 0;
        // SAFETY: mode comes from the same terminal. Discard pre-connection keys.
        if unsafe { libc::tcsetattr(libc::STDIN_FILENO, libc::TCSAFLUSH, &mode) } != 0 {
            return Err(io::Error::last_os_error());
        }
        let keyboard = Self(original);
        print!("\x1b[?2004h"); // Bracketed paste starts with Escape, which exits.
        io::stdout().flush()?;
        Ok(keyboard)
    }

    async fn next(&self) -> io::Result<Option<u8>> {
        let mut buf = [0; 256];
        let mut ready = false;
        let mut quiet = Instant::now();
        let mut ignored = false;
        loop {
            sleep(Duration::from_millis(25)).await;
            let n = io::stdin().read(&mut buf)?;
            if n == 0 {
                if !ready && quiet.elapsed() >= Duration::from_millis(150) {
                    println!(
                        "Ready{}",
                        if ignored {
                            " (buffered input ignored)"
                        } else {
                            ""
                        }
                    );
                    ready = true;
                }
                continue;
            }
            if buf[..n]
                .iter()
                .any(|b| matches!(b, 3 | 4 | 26 | 27 | b'q' | b'Q'))
            {
                return Ok(None);
            }
            if ready && n == 1 {
                return Ok(Some(buf[0]));
            }
            // Drain key repeats and input received during the previous move.
            ready = false;
            ignored = true;
            quiet = Instant::now();
        }
    }
}

impl Drop for Keyboard {
    fn drop(&mut self) {
        // SAFETY: restore the settings captured from stdin before enabling keys.
        unsafe { libc::tcsetattr(libc::STDIN_FILENO, libc::TCSAFLUSH, &self.0) };
        let _ = io::stdout().write_all(b"\x1b[?2004l\n");
    }
}

fn verify_motor(expected: &str, pending: u8, last: Option<&str>) -> Result<()> {
    if pending != 0 {
        return Err(format!(
            "{pending} pending after {expected}. Disconnecting cannot cancel a queued turn."
        )
        .into());
    }
    if last != Some(expected) {
        return Err(format!("Expected {expected}, robot readback {last:?}.").into());
    }
    Ok(())
}

async fn step(robot: &Robot, bytes: &[u8; 18], motor: &str) -> Result<()> {
    robot.send(bytes).await?;
    sleep(robot::TURN_PAUSE).await;
    let pending = robot.pending().await?;
    let last = if pending == 0 {
        robot.last_command().await
    } else {
        None
    };
    verify_motor(motor, pending, last.as_deref())
}

async fn keys(robot: Option<&Robot>) -> Result<()> {
    println!("{HELP}");
    let keyboard = Keyboard::open()?;
    while let Some(key) = keyboard.next().await? {
        let Some(motor) = turn(key) else {
            if key == b'?' {
                println!("{HELP}")
            } else {
                println!("Unmapped key. No move.")
            }
            continue;
        };
        let bytes = robot::packet(&[motor])?;
        println!("{} → {motor}  0x{:02X}", key as char, bytes[0]);
        if let Some(robot) = robot {
            timeout(Duration::from_secs(5), step(robot, &bytes, motor))
                .await
                .map_err(|_| "Motor check timed out. Queue unknown.")??;
            println!("Readback {motor} · queue empty");
        } else {
            sleep(robot::TURN_PAUSE).await;
            println!("Dry run · no write");
        }
    }
    Ok(())
}

pub async fn run(args: &[String]) -> Result<()> {
    let [name] = args else {
        return Err(USAGE.into());
    };
    if !io::stdin().is_terminal() || !io::stdout().is_terminal() {
        return Err("Manual mode requires an interactive terminal.".into());
    }
    if name == "--dry-run" {
        println!("Dry run · Bluetooth disabled");
        return keys(None).await;
    }
    if kind(name) != Some("robot") {
        return Err("Use the exact advertised robot name or --dry-run.".into());
    }
    println!("Connecting to {name}. No automatic turns.");
    let devices = timeout(Duration::from_secs(22), find(args)).await??;
    let device = &devices[0];
    let result: Result<()> = async {
        let robot = timeout(Duration::from_secs(20), Robot::open(device)).await??;
        if timeout(Duration::from_secs(3), robot.pending()).await?? != 0 {
            return Err("Robot has pending moves.".into());
        }
        println!("LIVE · {name} · robot only, no cube feedback");
        println!("Keep clear. Check alignment before each tap. Power off before handling.");
        keys(Some(&robot)).await
    }
    .await;
    if result.is_err() {
        eprintln!("Stopped. Keep clear and switch off power at the source. No retries.");
    }
    let _ = timeout(Duration::from_secs(2), device.disconnect()).await;
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn all_aliases_match_the_motor_packet() {
        for (keys, motor, byte) in [
            (b"f1", "F", 0x3f),
            (b"r2", "R", 0x0f),
            (b"b3", "B", 0xcf),
            (b"l4", "L", 0x9f),
            (b"d5", "D", 0x6f),
            (b"F!", "F'", 0x5f),
            (b"R@", "R'", 0x2f),
            (b"B#", "B'", 0xef),
            (b"L$", "L'", 0xbf),
            (b"D%", "D'", 0x8f),
        ] {
            for &key in keys {
                assert_eq!(turn(key), Some(motor));
                let packet = robot::packet(&[turn(key).unwrap()]).unwrap();
                assert_eq!(packet[0], byte);
                assert_eq!(packet[1..], [0xff; 17]);
            }
        }
        assert_eq!((0..=255).filter(|&k| turn(k).is_some()).count(), 20);
    }

    #[test]
    fn requires_idle_and_exact_readback() {
        assert!(verify_motor("L", 0, Some("L")).is_ok());
        assert!(verify_motor("L", 1, Some("L")).is_err());
        assert!(verify_motor("L", 0, Some("L'")).is_err());
        assert!(verify_motor("L", 0, None).is_err());
    }
}
