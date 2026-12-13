mod gan;
mod relay;
mod robot;
mod signin;
use btleplug::{
    api::{
        Central, CentralEvent, CentralState, CharPropFlags, Manager as _, Peripheral as _,
        ScanFilter, WriteType,
    },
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
    sync::{oneshot, watch},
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
    scan_stop: Mutex<Option<oneshot::Sender<()>>>,
    sessions: Sessions,
    relay: relay::Control,
}

// The native process outlives a webview reload. A new scan or connection
// takes ownership even if the previous webview never called disconnect.
#[derive(Default)]
struct Sessions(tokio::sync::Mutex<Option<watch::Sender<bool>>>);

impl Sessions {
    async fn replace(&self, next: Option<watch::Sender<bool>>) {
        let mut current = self.0.lock().await;
        if let Some(previous) = current.as_ref() {
            let _ = previous.send(true);
            // The receiver lives through the bounded peripheral disconnect.
            // If the old task already exited or was aborted this is immediate.
            previous.closed().await;
        }
        *current = next;
    }

    async fn begin(&self) -> watch::Receiver<bool> {
        let (tx, rx) = watch::channel(false);
        self.replace(Some(tx)).await;
        rx
    }

    async fn stop(&self) {
        self.replace(None).await;
    }
}
#[derive(Serialize)]
struct Device {
    id: String,
    name: String,
}
#[derive(Clone, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
enum Update {
    Ready,
    Activity,
    Turn { token: String, time: u64 },
}

const SCAN_WINDOW: Duration = Duration::from_secs(15);

// A second macOS build can have a powered-on adapter yet receive no
// advertisements at all. Distinguish that from a sleeping or absent cube.
fn scan_timeout(saw_advertisement: bool) -> Result<()> {
    if cfg!(target_os = "macos") && !saw_advertisement {
        return Err("macOS sent no Bluetooth advertisements. Quit all copies of Cubing, reopen one, then turn your cube and scan again.".into());
    }
    Ok(())
}

fn cube_name(name: &str) -> bool {
    // CoreBluetooth may report both a cached name and the live name in brackets.
    name.split('[').any(|part| {
        let part = part.trim_start().to_ascii_uppercase();
        part.starts_with("GAN") || part.starts_with("MG")
    })
}

async fn discover(
    radio: &Radio,
    channel: Channel<Device>,
    stop: oneshot::Receiver<()>,
    robots: bool,
) -> Result<()> {
    let mut slot = radio.adapter.lock().await;
    if slot.is_none() {
        let manager = Manager::new().await.map_err(error)?;
        *slot = manager.adapters().await.map_err(error)?.into_iter().next();
    }
    let a = slot
        .as_ref()
        .ok_or("No Bluetooth adapter. Enable Bluetooth and check permissions.")?;
    match a.adapter_state().await.map_err(error)? {
        CentralState::PoweredOn => (),
        CentralState::PoweredOff => {
            return Err("Bluetooth is off. Turn it on and scan again.".into())
        }
        _ => {
            return Err(
                "Bluetooth is unavailable. Check the app’s Bluetooth permission and try again."
                    .into(),
            )
        }
    }
    // Subscribe first. Names and manufacturer data may arrive in separate advertisements.
    let mut events = a.events().await.map_err(error)?;
    a.start_scan(ScanFilter::default()).await.map_err(error)?;
    radio.devices.lock().unwrap().clear();
    let mut saw_advertisement = false;
    let listen = async {
        while let Some(event) = events.next().await {
            let id = match event {
                CentralEvent::DeviceDiscovered(id)
                | CentralEvent::DeviceUpdated(id)
                | CentralEvent::ManufacturerDataAdvertisement { id, .. }
                | CentralEvent::ServiceDataAdvertisement { id, .. }
                | CentralEvent::ServicesAdvertisement { id, .. } => id,
                CentralEvent::StateUpdate(CentralState::PoweredOff) => {
                    return Err("Bluetooth was turned off.".to_owned())
                }
                _ => continue,
            };
            saw_advertisement = true;
            let key = id.to_string();
            if radio.devices.lock().unwrap().contains_key(&key) {
                continue;
            }
            let Ok(p) = a.peripheral(&id).await else {
                continue;
            };
            let Ok(Some(props)) = p.properties().await else {
                continue;
            };
            let Some(name) = props
                .local_name
                .filter(|name| cube_name(name) && (robots || !robot::named(name)))
            else {
                continue;
            };
            radio.devices.lock().unwrap().insert(key.clone(), p);
            channel.send(Device { id: key, name }).map_err(error)?;
        }
        Err("Bluetooth discovery stopped unexpectedly.".to_owned())
    };
    let result = tokio::select! {
        _ = stop => Ok(()),
        _ = sleep(SCAN_WINDOW) => scan_timeout(saw_advertisement),
        outcome = listen => outcome
    };
    a.stop_scan().await.map_err(error)?;
    result
}

#[tauri::command]
async fn scan(
    radio: State<'_, Radio>,
    channel: Channel<Device>,
    robots: Option<bool>,
) -> Result<()> {
    let (tx, rx) = oneshot::channel();
    let active = radio.scan_stop.lock().unwrap().replace(tx);
    if let Some(previous) = active {
        let _ = previous.send(());
    }
    // A connected cube may not advertise until its old link is released.
    radio.sessions.stop().await;
    discover(&radio, channel, rx, robots.unwrap_or(false)).await
}

#[tauri::command]
fn stop_scan(radio: State<Radio>) {
    if let Some(tx) = radio.scan_stop.lock().unwrap().take() {
        let _ = tx.send(());
    }
}

#[test]
fn silent_mac_scan_reports_recovery_only_without_radio_traffic() {
    assert!(scan_timeout(true).is_ok());
    assert_eq!(scan_timeout(false).is_err(), cfg!(target_os = "macos"));
}

#[test]
fn advertised_cube_names() {
    for name in [
        "MG3iXXX",
        "MG3iXXX [MG3iabc]",
        "Cube [MG3iabc]",
        "mg3i",
        "GANiCarry",
        "GANicXXX [GANicabc]",
        "GANi3",
    ] {
        assert!(cube_name(name));
    }
    assert!(!cube_name("Headphones"));
    assert!(!cube_name("Some GAN accessory"));
}

// CoreBluetooth removes a disconnected peripheral. btleplug can leave a
// status query on that handle pending forever, even before connect() runs.
async fn connected(
    status: impl std::future::Future<Output = btleplug::Result<bool>>,
) -> Result<bool> {
    timeout(Duration::from_secs(2), status)
        .await
        .map_err(|_| "Cube is no longer reachable. Turn it and scan again.")?
        .map_err(error)
}

async fn open_cube(
    p: &Peripheral,
    address: String,
) -> Result<(gan::Protocol, impl futures::Stream<Item = Vec<u8>> + Unpin)> {
    if !connected(p.is_connected()).await? {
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
    let protocol = gan::Protocol::new(salt);
    let find = |id: &str| {
        p.characteristics()
            .into_iter()
            .find(|c| c.uuid.to_string() == id)
            .ok_or("GAN Gen 2 service unavailable")
    };
    let notify = find(gan::NOTIFY)?;
    let write = find(gan::WRITE)?;
    let packets = p.notifications().await.map_err(error)?;
    p.subscribe(&notify).await.map_err(error)?;
    let mode = if write.properties.contains(CharPropFlags::WRITE) {
        WriteType::WithResponse
    } else {
        WriteType::WithoutResponse
    };
    p.write(&write, &protocol.request(), mode)
        .await
        .map_err(error)?;
    let packets = packets
        .filter_map(move |msg| std::future::ready((msg.uuid == notify.uuid).then_some(msg.value)));
    Ok((protocol, packets))
}

// Keep the light on during a continuous gyro stream without forwarding every
// sample to the webview. Decoded turns always bypass this limit.
#[derive(Default)]
struct ActivityLight(Option<Instant>);

impl ActivityLight {
    fn due(&mut self, now: Instant) -> bool {
        if self
            .0
            .is_some_and(|last| now.duration_since(last) < Duration::from_millis(150))
        {
            return false;
        }
        self.0 = Some(now);
        true
    }
}

#[test]
fn activity_coalesces_gyro_bursts() {
    let mut light = ActivityLight::default();
    let start = Instant::now();
    assert!(light.due(start));
    assert!(!light.due(start + Duration::from_millis(100)));
    assert!(light.due(start + Duration::from_millis(150)));
}

async fn stream(p: &Peripheral, address: String, channel: Channel<Update>) -> Result<()> {
    // Bound all setup calls, including discovery, subscription and the state request.
    let (mut protocol, mut packets) = timeout(Duration::from_secs(15), open_cube(p, address))
        .await
        .map_err(|_| {
            "Connection timed out. Turn the cube and scan again. Close other cube apps."
        })??;
    let start = Instant::now();
    let mut time = 0;
    let mut last = None;
    let mut activity = ActivityLight::default();
    let mut health = tokio::time::interval(Duration::from_secs(1));
    loop {
        tokio::select! {
            _ = health.tick() => {
                if protocol.counter.is_none() && start.elapsed().as_secs() > 5 {
                    return Err("Cube did not respond. Check its Bluetooth address.".into())
                }
                if !connected(p.is_connected()).await? { break; }
            }
            packet = packets.next() => {
                let Some(msg) = packet else { break };
                let waiting = protocol.counter.is_none();
                let turns = match msg.try_into() {
                    Ok(data) => protocol.decode(protocol.decrypt(data))?,
                    Err(_) => Vec::new(),
                };
                if protocol.counter.is_none() { continue; }
                if waiting {
                    channel.send(Update::Ready).map_err(error)?;
                } else if turns.is_empty() && activity.due(Instant::now()) {
                    channel.send(Update::Activity).map_err(error)?;
                }
                for (token,elapsed) in turns {
                    let now = start.elapsed().as_millis() as u64;
                    time += if elapsed > 0 { elapsed as u64 } else { now - last.unwrap_or(now) };
                    last = Some(now);
                    channel.send(Update::Turn {token,time}).map_err(error)?;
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
    // Consume a fresh advertisement before replacing any active connection.
    let p = radio
        .devices
        .lock()
        .unwrap()
        .remove(&id)
        .ok_or("Turn the cube and scan again.")?;
    let mut rx = radio.sessions.begin().await;
    let result = tokio::select! {
        biased;
        _ = rx.changed() => Ok(()),
        res = stream(&p,address,channel) => res
    };
    let _ = timeout(Duration::from_secs(2), p.disconnect()).await;
    drop(rx);
    result
}
#[tauri::command]
async fn disconnect(radio: State<'_, Radio>) -> Result<()> {
    radio.sessions.stop().await;
    Ok(())
}

#[tokio::test]
async fn scan_releases_an_orphaned_connection_before_discovery() {
    let sessions = Sessions::default();
    let mut orphan = sessions.begin().await;
    let stop = sessions.stop();
    tokio::pin!(stop);
    assert!(futures::poll!(&mut stop).is_pending());
    assert!(orphan.has_changed().unwrap());
    orphan.borrow_and_update();
    assert!(futures::poll!(&mut stop).is_pending());
    drop(orphan);
    assert!(futures::poll!(&mut stop).is_ready());
    let new_cube = sessions.begin().await;
    assert!(!*new_cube.borrow());
}

#[tokio::test]
async fn selecting_another_cube_waits_for_cleanup_and_skips_dead_connections() {
    let sessions = Sessions::default();
    let first = sessions.begin().await;
    let next = sessions.begin();
    tokio::pin!(next);
    assert!(futures::poll!(&mut next).is_pending());
    assert!(*first.borrow());
    drop(first);
    let second = next.await;
    assert!(!*second.borrow());
    drop(second); // A dropped task cannot permanently reserve the radio.
    let third = sessions.begin().await;
    assert!(!*third.borrow());
}

#[tokio::test]
async fn stale_radio_status_expires() {
    assert!(connected(std::future::pending())
        .await
        .unwrap_err()
        .contains("scan again"));
    assert!(connected(std::future::ready(Ok(true))).await.unwrap());
    assert!(!connected(std::future::ready(Ok(false))).await.unwrap());
}

#[tauri::command]
fn history(
    app: tauri::AppHandle,
    value: Option<String>,
    owner: Option<String>,
    claim: bool,
) -> Result<String> {
    let path = app.path().app_data_dir().map_err(error)?;
    std::fs::create_dir_all(&path).map_err(error)?;
    let mut db = Connection::open(path.join("practice.sqlite")).map_err(error)?;
    store_attempt(&mut db, value, owner.as_deref().unwrap_or(""), claim).map_err(error)
}
fn store_attempt(
    db: &mut Connection,
    value: Option<String>,
    owner: &str,
    claim: bool,
) -> rusqlite::Result<String> {
    let tx = db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    tx.execute_batch(
        "CREATE TABLE IF NOT EXISTS attempts (id INTEGER PRIMARY KEY, record TEXT NOT NULL)",
    )?;
    if !tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('attempts') WHERE name='owner')",
        [],
        |r| r.get::<_, bool>(0),
    )? {
        tx.execute_batch(
            "ALTER TABLE attempts ADD COLUMN owner TEXT NOT NULL DEFAULT '';
            ALTER TABLE attempts ADD COLUMN event_id TEXT;
            CREATE UNIQUE INDEX event_ids ON attempts(owner,event_id);",
        )?;
    }
    tx.execute(
        "UPDATE attempts SET event_id=lower(hex(randomblob(16))) WHERE event_id IS NULL",
        [],
    )?;
    if claim && !owner.is_empty() {
        tx.execute("UPDATE attempts SET owner=?1 WHERE owner=''", [owner])?;
    }
    let result = if let Some(record) = value {
        tx.execute("INSERT INTO attempts(record,owner,event_id) VALUES(?1,?2,json_extract(?1,'$.id')) ON CONFLICT(owner,event_id) DO NOTHING",rusqlite::params![record,owner])?;
        "[]".into()
    } else {
        tx.query_row("SELECT COALESCE('[' || group_concat(row) || ']', '[]') FROM
          (SELECT json_set(record,'$.id',event_id) AS row FROM attempts WHERE owner=?1 ORDER BY id DESC)",[owner],|r|r.get(0))?
    };
    tx.commit()?;
    Ok(result)
}
#[test]
fn migrate_claim_and_isolate_history() {
    let mut db = Connection::open_in_memory().unwrap();
    db.execute_batch(
        r#"CREATE TABLE attempts(id INTEGER PRIMARY KEY,record TEXT NOT NULL);
    INSERT INTO attempts(record) VALUES('{"title":"old"}')"#,
    )
    .unwrap();
    let local = store_attempt(&mut db, None, "", false).unwrap();
    assert!(local.contains("old") && local.contains("id"));
    assert_eq!(store_attempt(&mut db, None, "alice", true).unwrap(), local);
    assert_eq!(store_attempt(&mut db, None, "", false).unwrap(), "[]");
    assert_eq!(store_attempt(&mut db, None, "bob", true).unwrap(), "[]");
    for _ in 0..2 {
        store_attempt(
            &mut db,
            Some(r#"{"title":"new","id":"abc"}"#.into()),
            "alice",
            false,
        )
        .unwrap();
    }
    let rows = store_attempt(&mut db, None, "alice", false).unwrap();
    assert_eq!(rows.matches("new").count(), 1);
    assert!(rows.find("new") < rows.find("old"));
}
fn main() {
    tauri::Builder::default()
        .manage(Radio::default())
        .invoke_handler(tauri::generate_handler![
            scan,
            stop_scan,
            connect,
            relay::robot_connect,
            relay::robot_wake,
            relay::robot_prepare,
            relay::robot_route,
            disconnect,
            history,
            signin::google_login
        ])
        .run(tauri::generate_context!())
        .expect("failed to start Cubing");
}
