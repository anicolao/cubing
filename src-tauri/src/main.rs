mod gan;
use btleplug::{
    api::{Central, CharPropFlags, Manager as _, Peripheral as _, ScanFilter, WriteType},
    platform::{Adapter, Manager, Peripheral},
};
use futures::StreamExt;
use rusqlite::Connection;
use serde::Serialize;
use std::{
    collections::HashMap,
    sync::Mutex,
    time::{Duration, Instant},
};
use tauri::{ipc::Channel, Manager as _, State};
use tokio::{
    sync::oneshot,
    time::{sleep, timeout},
};
type Result<T> = std::result::Result<T, String>;
fn error(e: impl ToString) -> String {
    e.to_string()
}

#[derive(Default)]
struct Radio {
    adapter: tokio::sync::Mutex<Option<Adapter>>,
    devices: Mutex<HashMap<String, Peripheral>>,
    stop: Mutex<Option<oneshot::Sender<()>>>,
}
#[derive(Serialize)]
struct Device {
    id: String,
    name: String,
}
#[derive(Clone, Serialize)]
struct Update {
    token: String,
    time: u64,
}

#[tauri::command]
async fn scan(radio: State<'_, Radio>) -> Result<Vec<Device>> {
    let mut slot = radio.adapter.lock().await;
    if slot.is_none() {
        let manager = Manager::new().await.map_err(error)?;
        *slot = manager.adapters().await.map_err(error)?.into_iter().next();
    }
    let a = slot
        .as_ref()
        .ok_or("No Bluetooth adapter. Enable Bluetooth and check permissions.")?;
    a.start_scan(ScanFilter::default()).await.map_err(error)?;
    sleep(Duration::from_secs(3)).await;
    a.stop_scan().await.map_err(error)?;
    let mut list = vec![];
    for p in a.peripherals().await.map_err(error)? {
        if let Some(props) = p.properties().await.map_err(error)? {
            let name = props.local_name.unwrap_or_default();
            if name.starts_with("GAN") || name.starts_with("MG") {
                let id = p.id().to_string();
                radio.devices.lock().unwrap().insert(id.clone(), p);
                list.push(Device { id, name });
            }
        }
    }
    Ok(list)
}

async fn stream(p: &Peripheral, address: String, channel: Channel<Update>) -> Result<()> {
    if !p.is_connected().await.map_err(error)? {
        p.connect().await.map_err(error)?;
    }
    p.discover_services().await.map_err(error)?;
    let props = p
        .properties()
        .await
        .map_err(error)?
        .ok_or("No advertisement")?;
    let salt = if !address.trim().is_empty() {
        let raw = address.trim().replace([':', '-'], "");
        if raw.len() != 12 || !raw.is_ascii() {
            return Err("Enter six address bytes.".into());
        }
        let mut data = [0; 6];
        for i in 0..6 {
            data[5 - i] = u8::from_str_radix(&raw[i * 2..i * 2 + 2], 16).map_err(error)?;
        }
        data
    } else if let Some(data) = props.manufacturer_data.values().find(|d| d.len() >= 6) {
        data[data.len() - 6..].try_into().unwrap()
    } else {
        #[cfg(target_os = "macos")]
        {
            return Err(
                "Missing Bluetooth address. Wake the cube and rescan, or enter its address.".into(),
            );
        }
        #[cfg(not(target_os = "macos"))]
        {
            let mut data = props.address.into_inner();
            data.reverse();
            data
        }
    };
    let mut protocol = gan::Protocol::new(salt);
    let find = |id: &str| {
        p.characteristics()
            .into_iter()
            .find(|c| c.uuid.to_string() == id)
            .ok_or("GAN Gen 2 service unavailable")
    };
    let notify = find(gan::NOTIFY)?;
    let write = find(gan::WRITE)?;
    let mut packets = p.notifications().await.map_err(error)?;
    p.subscribe(&notify).await.map_err(error)?;
    let mode = if write.properties.contains(CharPropFlags::WRITE) {
        WriteType::WithResponse
    } else {
        WriteType::WithoutResponse
    };
    p.write(&write, &protocol.request(), mode)
        .await
        .map_err(error)?;
    let start = Instant::now();
    let mut time = 0;
    let mut last = None;
    let mut health = tokio::time::interval(Duration::from_secs(1));
    loop {
        tokio::select! {
            _ = health.tick() => {
                if protocol.counter.is_none() && start.elapsed().as_secs() > 5 {
                    return Err("Cube did not respond. Check its Bluetooth address.".into())
                }
                if !p.is_connected().await.map_err(error)? { break; }
            }
            packet = packets.next() => {
                let Some(msg) = packet else { break };
                if msg.uuid != notify.uuid { continue }
                let Ok(data) = msg.value.try_into() else { continue };
                let waiting = protocol.counter.is_none();
                let turns = protocol.decode(protocol.decrypt(data))?;
                if waiting && protocol.counter.is_some() {
                    channel.send(Update {token:String::new(), time:0}).map_err(error)?;
                }
                for (token,elapsed) in turns {
                    let now = start.elapsed().as_millis() as u64;
                    time += if elapsed > 0 { elapsed as u64 } else { now - last.unwrap_or(now) };
                    last = Some(now);
                    channel.send(Update {token,time}).map_err(error)?;
                }
            }
        }
    }
    Err("Cube disconnected. Reconnect to start a fresh attempt.".into())
}

#[tauri::command]
async fn connect(
    radio: State<'_, Radio>,
    id: String,
    address: String,
    channel: Channel<Update>,
) -> Result<()> {
    let p = radio
        .devices
        .lock()
        .unwrap()
        .get(&id)
        .cloned()
        .ok_or("Scan again")?;
    let (tx, rx) = oneshot::channel();
    {
        let mut stop = radio.stop.lock().unwrap();
        if stop.is_some() {
            return Err("Previous connection is closing. Try again.".into());
        }
        *stop = Some(tx);
    }
    let result = tokio::select! {
        _ = rx => Ok(()),
        res = stream(&p,address,channel) => res
    };
    let _ = timeout(Duration::from_secs(2), p.disconnect()).await;
    *radio.stop.lock().unwrap() = None;
    result
}
#[tauri::command]
fn disconnect(radio: State<Radio>) {
    if let Some(sender) = radio.stop.lock().unwrap().take() {
        let _ = sender.send(());
    }
}
#[tauri::command]
fn history(app: tauri::AppHandle, value: Option<String>) -> Result<String> {
    let path = app.path().app_data_dir().map_err(error)?;
    std::fs::create_dir_all(&path).map_err(error)?;
    let db = Connection::open(path.join("practice.sqlite")).map_err(error)?;
    store_attempt(&db, value)
}
fn store_attempt(db: &Connection, value: Option<String>) -> Result<String> {
    db.execute_batch(
        "CREATE TABLE IF NOT EXISTS attempts (id INTEGER PRIMARY KEY, record TEXT NOT NULL)",
    )
    .map_err(error)?;
    if let Some(record) = value {
        db.execute("INSERT INTO attempts (record) VALUES (?1)", [record])
            .map_err(error)?;
        return Ok("[]".into());
    }
    db.query_row("SELECT COALESCE('[' || group_concat(record) || ']', '[]') FROM (SELECT record FROM attempts ORDER BY id DESC)",[],|r| r.get(0)).map_err(error)
}
#[test]
fn local_history_is_newest_first() {
    let db = Connection::open_in_memory().unwrap();
    assert_eq!(store_attempt(&db, None).unwrap(), "[]");
    store_attempt(&db, Some("1".into())).unwrap();
    store_attempt(&db, Some("2".into())).unwrap();
    assert_eq!(store_attempt(&db, None).unwrap(), "[2,1]");
}
fn main() {
    tauri::Builder::default()
        .manage(Radio::default())
        .invoke_handler(tauri::generate_handler![scan, connect, disconnect, history])
        .run(tauri::generate_context!())
        .expect("failed to start Cubing");
}
