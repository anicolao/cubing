use crate::{error, gan, moyu, robot, Result};
use btleplug::{
    api::{
        Central, CentralEvent, CentralState, CharPropFlags, Characteristic, Manager as _,
        Peripheral as _, ScanFilter, WriteType,
    },
    platform::{Adapter, Manager, Peripheral},
};
use futures::StreamExt;

use serde::Serialize;
use std::{
    collections::HashMap,
    sync::Mutex,
    time::{Duration, Instant},
};
use tauri::{ipc::Channel, State};
use tokio::{
    sync::{oneshot, watch},
    time::{sleep, timeout},
};
#[derive(Default)]
pub struct Radio {
    adapter: tokio::sync::Mutex<Option<Adapter>>,
    devices: Mutex<HashMap<String, Peripheral>>,
    scan_stop: Mutex<Option<oneshot::Sender<()>>>,
    pub(crate) sessions: Sessions,
}

// The native process outlives a webview reload. A new scan or connection
// takes ownership even if the previous webview never called disconnect.
#[derive(Default)]
pub(crate) struct Sessions(tokio::sync::Mutex<Option<watch::Sender<bool>>>);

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

    pub(crate) async fn begin(&self) -> watch::Receiver<bool> {
        let (tx, rx) = watch::channel(false);
        self.replace(Some(tx)).await;
        rx
    }

    async fn stop(&self) {
        self.replace(None).await;
    }
}
#[derive(Serialize)]
pub struct Device {
    id: String,
    name: String,
}
#[derive(Clone, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Update {
    Ready {
        position: [u8; 20],
        // A turn-only sensor has a relative position but no solved reference.
        solved: Option<[u8; 20]>,
    },
    Activity,
    Turn {
        token: String,
        time: u64,
        position: [u8; 20],
    },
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

fn cube_name(name: &str, robots: bool) -> bool {
    // CoreBluetooth may report both a cached name and the live name in brackets.
    if name
        .split('[')
        .any(|part| part.trim_start().to_ascii_uppercase().starts_with("MHC"))
    {
        return !robots;
    }
    (robots || !robot::named(name))
        && name.split('[').any(|part| {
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
            let Some(name) = props.local_name.filter(|name| cube_name(name, robots)) else {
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
pub async fn scan(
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
pub fn stop_scan(radio: State<Radio>) {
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
        assert!(cube_name(name, false));
        assert!(cube_name(name, true));
    }
    for name in ["MHC-1234", "Cube [mhc-1234]", "MHC123"] {
        assert!(cube_name(name, false));
        assert!(!cube_name(name, true));
    }
    assert!(cube_name("GAN-901e", true));
    for name in ["Headphones", "Some GAN accessory", "GAN-901e", "WCU_MY32"] {
        assert!(!cube_name(name, false));
    }
}

// CoreBluetooth removes a disconnected peripheral. btleplug can leave a
// status query on that handle pending forever, even before connect() runs.
pub async fn connected(
    status: impl std::future::Future<Output = btleplug::Result<bool>>,
) -> Result<bool> {
    timeout(Duration::from_secs(2), status)
        .await
        .map_err(|_| "Cube is no longer reachable. Turn it and scan again.")?
        .map_err(error)
}

pub async fn request_state(
    link: &Peripheral,
    write: &Characteristic,
    protocol: &gan::Protocol,
) -> Result<()> {
    let mode = if write.properties.contains(CharPropFlags::WRITE) {
        WriteType::WithResponse
    } else {
        WriteType::WithoutResponse
    };
    link.write(write, &protocol.request(), mode)
        .await
        .map_err(error)
}

pub async fn open_cube(
    p: &Peripheral,
    address: String,
) -> Result<(
    gan::Protocol,
    Characteristic,
    impl futures::Stream<Item = Vec<u8>> + Unpin,
)> {
    match open_sensor(p, address).await? {
        (Sensor::Gan(protocol, write), packets) => Ok((*protocol, write, packets)),
        _ => Err("Robot sessions require GAN Gen 2 position reports.".into()),
    }
}

enum Sensor {
    Gan(Box<gan::Protocol>, Characteristic),
    Moyu(moyu::Decoder),
}

// The original WeiLong AI can acknowledge a turn-only subscription but stay
// silent. Enable all three channels before Ready, then decode only the first.
fn moyu_channels(
    characteristics: &std::collections::BTreeSet<Characteristic>,
) -> Result<Option<[&Characteristic; 3]>> {
    let find = |id: &str| {
        characteristics
            .iter()
            .find(|c| c.service_uuid.to_string() == moyu::SERVICE && c.uuid.to_string() == id)
    };
    let Some(turn) = find(moyu::TURN) else {
        return Ok(None);
    };
    Ok(Some([
        turn,
        find(moyu::GYRO).ok_or("Missing MoYu gyro channel (1004).")?,
        find(moyu::READ).ok_or("Missing MoYu read channel (1002).")?,
    ]))
}

#[test]
fn moyu_needs_all_three_notifications_and_decodes_turns_first() {
    let channel = |uuid: &str| Characteristic {
        uuid: uuid.parse().unwrap(),
        service_uuid: moyu::SERVICE.parse().unwrap(),
        properties: CharPropFlags::NOTIFY,
        descriptors: Default::default(),
    };
    let mut chars = std::collections::BTreeSet::new();
    assert!(moyu_channels(&chars).unwrap().is_none());
    chars.insert(channel(moyu::TURN));
    assert!(moyu_channels(&chars).is_err());
    chars.insert(channel(moyu::GYRO));
    assert!(moyu_channels(&chars).is_err());
    chars.insert(channel(moyu::READ));
    assert_eq!(
        moyu_channels(&chars)
            .unwrap()
            .unwrap()
            .map(|c| c.uuid.to_string()),
        [moyu::TURN, moyu::GYRO, moyu::READ]
    );
}

async fn open_sensor(
    p: &Peripheral,
    address: String,
) -> Result<(Sensor, impl futures::Stream<Item = Vec<u8>> + Unpin)> {
    if !connected(p.is_connected()).await? {
        p.connect().await.map_err(error)?;
    }
    p.discover_services().await.map_err(error)?;
    let characteristics = p.characteristics();
    let packets = p.notifications().await.map_err(error)?;
    let (sensor, notify) = if let Some(channels) = moyu_channels(&characteristics)? {
        for channel in channels {
            p.subscribe(channel)
                .await
                .map_err(|e| format!("Could not enable MoYu channel {}: {e}", channel.uuid))?;
        }
        (Sensor::Moyu(moyu::Decoder::default()), channels[0])
    } else {
        let find = |id: &str| {
            characteristics
                .iter()
                .find(|c| c.uuid.to_string() == id)
                .ok_or("No supported turn service. Expected GAN Gen 2 or original MoYu WeiLong AI.")
        };
        let notify = find(gan::NOTIFY)?;
        let write = find(gan::WRITE)?;
        let protocol = Box::new(gan_protocol(p, address).await?);
        p.subscribe(notify).await.map_err(error)?;
        request_state(p, write, &protocol).await?;
        (Sensor::Gan(protocol, write.clone()), notify)
    };
    let id = notify.uuid;
    let packets =
        packets.filter_map(move |msg| std::future::ready((msg.uuid == id).then_some(msg.value)));
    Ok((sensor, packets))
}

async fn gan_protocol(p: &Peripheral, address: String) -> Result<gan::Protocol> {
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
    Ok(gan::Protocol::new(salt))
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
    let (mut sensor, mut packets) = timeout(Duration::from_secs(15), open_sensor(p, address))
        .await
        .map_err(|_| {
            "Connection timed out. Turn the cube and scan again. Close other cube apps."
        })??;
    let start = Instant::now();
    let mut time = 0;
    let mut last = None;
    let mut activity = ActivityLight::default();
    // Use the same cubie encoding for both sensors. For MoYu the identity
    // means "as connected" until the user supplies a solved reference.
    let mut position = gan::SOLVED;
    let mut waiting = matches!(sensor, Sensor::Gan(..));
    if !waiting {
        channel
            .send(Update::Ready {
                position,
                solved: None,
            })
            .map_err(error)?;
    }
    let mut health = tokio::time::interval(Duration::from_secs(1));
    loop {
        let msg = tokio::select! {
            _ = health.tick() => {
                if waiting && start.elapsed().as_secs() > 5 {
                    return Err("Cube did not respond. Check its Bluetooth address.".into())
                }
                if !connected(p.is_connected()).await? { break; }
                continue;
            }
            packet = packets.next() => match packet {
                Some(msg) => msg,
                None => break,
            }
        };
        let turns = match &mut sensor {
            Sensor::Moyu(decoder) => decoder.decode(&msg)?,
            Sensor::Gan(protocol, _) => {
                let moves = if let Ok(data) = msg.try_into() {
                    let packet = protocol.decrypt(data);
                    let moves = protocol.decode(packet)?;
                    if waiting && protocol.counter.is_some() {
                        waiting = false;
                        position = gan::position(packet);
                        channel
                            .send(Update::Ready {
                                position,
                                solved: Some(gan::SOLVED),
                            })
                            .map_err(error)?;
                        continue;
                    }
                    moves
                } else {
                    Vec::new()
                };
                if waiting {
                    continue;
                }
                moves
                    .into_iter()
                    .map(|(token, elapsed)| {
                        let now = start.elapsed().as_millis() as u64;
                        time += if elapsed > 0 {
                            elapsed as u64
                        } else {
                            now - last.unwrap_or(now)
                        };
                        last = Some(now);
                        (token, time)
                    })
                    .collect()
            }
        };
        if turns.is_empty() && activity.due(Instant::now()) {
            channel.send(Update::Activity).map_err(error)?;
        }
        for (token, time) in turns {
            position = gan::after(position, &token);
            channel
                .send(Update::Turn {
                    token,
                    time,
                    position,
                })
                .map_err(error)?;
        }
    }
    Err("Cube disconnected. Reconnect to start a fresh attempt.".into())
}

#[tauri::command]
pub async fn connect(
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
pub async fn disconnect(radio: State<'_, Radio>) -> Result<()> {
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

impl Radio {
    pub(crate) fn take(&self, ids: &[String]) -> Result<Vec<Peripheral>> {
        let mut devices = self.devices.lock().unwrap();
        if ids
            .iter()
            .enumerate()
            .any(|(i, id)| ids[..i].contains(id) || !devices.contains_key(id))
        {
            return Err("Scan again and select three different devices.".into());
        }
        Ok(ids.iter().map(|id| devices.remove(id).unwrap()).collect())
    }
}
