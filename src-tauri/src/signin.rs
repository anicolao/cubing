use std::{
    io::{BufRead, BufReader, Read, Write},
    net::{TcpListener, TcpStream},
    process::Command,
    time::{Duration, Instant},
};

fn reply(socket: &mut TcpStream, kind: &str, body: &str) -> std::io::Result<()> {
    write!(socket,"HTTP/1.1 200 OK\r\nContent-Type: {kind}\r\nCache-Control: no-store\r\nX-Frame-Options: DENY\r\nReferrer-Policy: no-referrer\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",body.len())
}

fn serve(mut socket: TcpStream, host: &str, path: &str) -> std::io::Result<Option<String>> {
    socket.set_nonblocking(false)?;
    socket.set_read_timeout(Some(Duration::from_secs(3)))?;
    socket.set_write_timeout(Some(Duration::from_secs(3)))?;
    let mut input = BufReader::new((&socket).take(32768));
    let mut first = String::new();
    input.read_line(&mut first)?;
    let mut local = false;
    let mut origin = false;
    let mut length = 0;
    loop {
        let mut line = String::new();
        if input.read_line(&mut line)? == 0 {
            return Ok(None);
        }
        if line == "\r\n" {
            break;
        }
        if let Some((header, v)) = line.split_once(':') {
            match header.to_lowercase().as_str() {
                "host" => local = v.trim() == host,
                "origin" => origin = v.trim() == format!("http://{host}"),
                "content-length" => length = v.trim().parse::<usize>().unwrap_or(0),
                _ => (),
            }
        }
    }
    if !local {
        return Ok(None);
    }
    if first == format!("GET /{path} HTTP/1.1\r\n") {
        let html = include_str!("signin.html")
            .replace("__CONFIG__", include_str!("../firebase-config.json"));
        reply(&mut socket, "text/html; charset=utf-8", &html)?;
    } else if first == format!("POST /{path} HTTP/1.1\r\n")
        && origin
        && (1..=16384).contains(&length)
    {
        let mut bytes = vec![0; length];
        input.read_exact(&mut bytes)?;
        if let Ok(token) = String::from_utf8(bytes) {
            reply(&mut socket, "text/plain", "OK")?;
            return Ok(Some(token));
        }
    }
    Ok(None)
}

#[tauri::command]
pub async fn google_login(state_key: String) -> Result<String, String> {
    if state_key.len() != 32 || !state_key.bytes().all(|c| c.is_ascii_hexdigit()) {
        return Err("Invalid login request".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let listener = TcpListener::bind(("127.0.0.1", 0)).map_err(|e| e.to_string())?;
        listener.set_nonblocking(true).map_err(|e| e.to_string())?;
        let host = format!(
            "localhost:{}",
            listener.local_addr().map_err(|e| e.to_string())?.port()
        );
        let opener = if cfg!(target_os = "macos") {
            "open"
        } else {
            "xdg-open"
        };
        let mut child = Command::new(opener)
            .arg(format!("http://{host}/{state_key}"))
            .spawn()
            .map_err(|e| e.to_string())?;
        std::thread::spawn(move || {
            let _ = child.wait();
        });
        let start = Instant::now();
        while start.elapsed() < Duration::from_secs(180) {
            match listener.accept() {
                Ok((socket, _)) => {
                    if let Ok(Some(token)) = serve(socket, &host, &state_key) {
                        return Ok(token);
                    }
                }
                Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                    std::thread::sleep(Duration::from_millis(60))
                }
                Err(e) => return Err(e.to_string()),
            }
        }
        Err("Google sign-in timed out. Please try again.".into())
    })
    .await
    .map_err(|e| e.to_string())?
}
