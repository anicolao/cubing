use super::{Event, Packet, Reports};
use crate::{
    error, gan,
    radio::{open_cube, request_state},
    robot::{self, Robot},
    Result,
};
use btleplug::{api::Characteristic, platform::Peripheral};
use futures::{Stream, StreamExt};
use std::time::{Duration, Instant};
use tauri::ipc::Channel;
use tokio::time::{sleep, timeout};
pub(super) struct Cube<'a> {
    slot: usize,
    link: &'a Peripheral,
    write: Characteristic,
    protocol: gan::Protocol,
    packets: std::pin::Pin<Box<dyn Stream<Item = Vec<u8>> + Send + 'a>>,
    time: u64,
    last: Instant,
}

impl<'a> Cube<'a> {
    pub(super) async fn open(slot: usize, link: &'a Peripheral, address: String) -> Result<Self> {
        let (protocol, write, packets) = open_cube(link, address).await?;
        let mut cube = Self {
            slot,
            link,
            protocol,
            write,
            packets: Box::pin(packets),
            time: 0,
            last: Instant::now(),
        };
        cube.state(false).await?;
        Ok(cube)
    }
    async fn read(&mut self) -> Result<Packet> {
        loop {
            let bytes = self.packets.next().await.ok_or("Cube disconnected.")?;
            if let Ok(packet) = bytes.try_into() {
                return Ok(self.protocol.decrypt(packet));
            }
        }
    }
    async fn state(&mut self, request: bool) -> Result<Packet> {
        if request {
            request_state(self.link, &self.write, &self.protocol).await?;
        }
        loop {
            let p = self.read().await?;
            if p[0] >> 4 == 4 {
                let expected = self.protocol.counter.take();
                self.protocol.decode(p)?;
                if expected.is_some() && expected != self.protocol.counter {
                    return Err("Cube moved unexpectedly or lost turns.".into());
                }
                return Ok(p);
            }
            if !self.protocol.decode(p)?.is_empty() {
                return Err("Cube moved during the position check.".into());
            }
        }
    }
    pub(super) async fn listen(&mut self, channel: &Channel<Event>) -> Result<()> {
        loop {
            let packet = self.read().await?;
            for (token, delta) in self.protocol.decode(packet)? {
                let now = Instant::now();
                self.time += if delta > 0 {
                    delta as u64
                } else {
                    now.duration_since(self.last).as_millis() as u64
                };
                self.last = now;
                channel
                    .send(Event::Turn {
                        cube: self.slot,
                        token,
                        time: self.time,
                    })
                    .map_err(error)?;
            }
        }
    }
    async fn settled(&mut self, mut turns: Reports, requested: usize) -> Result<Reports> {
        while turns.len() <= requested + 1 {
            if wait_for_settle(&mut turns, self.next_turns()).await? {
                return Ok(turns);
            }
        }
        Err("Extra turns. Check alignment.".into())
    }
    async fn next_turns(&mut self) -> Result<Reports> {
        loop {
            let packet = self.read().await?;
            let turns = self.protocol.decode(packet)?;
            if !turns.is_empty() {
                return Ok(turns);
            }
        }
    }
}

pub(super) trait Station {
    async fn snapshot(&mut self) -> Result<Packet>;
    async fn recovery_snapshot(&mut self) -> Result<Packet> {
        self.snapshot().await
    }
    async fn turn(&mut self, motor: &str) -> Result<Reports>;
    async fn burst(&mut self, _motors: &[String]) -> Result<Reports> {
        Err("Fast mode unavailable.".into())
    }
    async fn last_command(&mut self) -> Option<String> {
        None
    }
}
impl Station for (&mut Cube<'_>, &Robot) {
    async fn snapshot(&mut self) -> Result<Packet> {
        self.0.state(true).await
    }
    async fn recovery_snapshot(&mut self) -> Result<Packet> {
        if self.1.pending().await? != 0 {
            return Err("Robot still busy. Wait for it to stop before recovery.".into());
        }
        // The stalled command may have lost its notification. Require two
        // matching, validated reads and an exact match with a recorded step.
        self.0.protocol.counter = None;
        let first = self.snapshot().await?;
        sleep(Duration::from_millis(150)).await;
        let second = self.snapshot().await?;
        if gan::position(first) != gan::position(second) {
            return Err("Cube is still moving. Wait for it to settle.".into());
        }
        Ok(second)
    }
    async fn last_command(&mut self) -> Option<String> {
        self.1.last_command().await
    }
    async fn burst(&mut self, motors: &[String]) -> Result<Reports> {
        let moves = motors.iter().map(String::as_str).collect::<Vec<_>>();
        self.1.send(&robot::burst(&moves)?).await?;
        let turns = self.0.settled(vec![], motors.len()).await?;
        if self.1.pending().await? != 0 {
            return Err("Robot still busy. Wait for motion to stop.".into());
        }
        Ok(turns)
    }
    async fn turn(&mut self, motor: &str) -> Result<Reports> {
        // Queue depth alone doesn't tell us whether a layer has settled.
        // Never queue a second motor action behind an unverified turn.
        self.1.send(&robot::packet(&[motor])?).await?;
        let turns = self.0.next_turns().await?;
        // A queue read can already say zero while a second turn is in
        // flight. Leave the robot alone until cube feedback has settled.
        let turns = self.0.settled(turns, 1).await?;
        self.1.idle().await?;
        Ok(turns)
    }
}

// A notification can contain several turns from GAN history. Require a
// full quiet interval after the final report, including a possible double.
pub(super) async fn wait_for_settle(
    turns: &mut Reports,
    next: impl std::future::Future<Output = Result<Reports>>,
) -> Result<bool> {
    if let Ok(more) = timeout(robot::TURN_PAUSE, next).await {
        turns.extend(more?);
        return Ok(false);
    }
    Ok(true)
}
