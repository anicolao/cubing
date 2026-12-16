use crate::Result;

pub(super) fn probes(enabled: &str) -> Vec<&'static str> {
    let mut out = vec![];
    for motor in ["R", "D", "F", "B", "L"] {
        if enabled.contains(motor) && out.iter().all(|&other| axis(other) != axis(motor)) {
            out.push(motor);
            if out.len() == 2 {
                break;
            }
        }
    }
    out
}
pub(super) fn axis(face: &str) -> usize {
    "URFDLB".find(face).unwrap() % 3
}

// Compute the same orthonormal basis in motor and sensor labels, then
// translate all six faces, including the unpowered top, for the handoff.
pub(super) fn sensor_frame(probes: &[&str], check: &[String]) -> Result<String> {
    let names = "URFDLB";
    if probes.len() == 1 {
        if check[0] != probes[0] {
            return Err("Only one axis available. Mount white up and green front.".into());
        }
        return Ok(names.into());
    }
    let motor = mount(
        &probes
            .iter()
            .flat_map(|f| [f.to_string(), format!("{f}'")])
            .collect::<Vec<_>>(),
    )?;
    let sensor = mount(check)?;
    let mut result = [b' '; 6];
    for (m, s) in motor.into_iter().zip(sensor) {
        let i = names.find(m).unwrap();
        let j = names.find(s).unwrap();
        result[i] = s as u8;
        result[(i + 3) % 6] = names.as_bytes()[(j + 3) % 6];
    }
    Ok(String::from_utf8(result.to_vec()).unwrap())
}

// In the cube's URFDLB coordinate frame, down × right = front.
pub(super) fn mount(check: &[String]) -> Result<[char; 5]> {
    let invalid = "Mount check failed. Check the cube and grippers.";
    if check.len() != 4
        || check
            .chunks_exact(2)
            .any(|pair| pair[0].len() != 1 || pair[1] != format!("{}'", pair[0]))
    {
        return Err(invalid.into());
    }
    let coordinates = [
        [0, 1, 0],
        [1, 0, 0],
        [0, 0, 1],
        [0, -1, 0],
        [-1, 0, 0],
        [0, 0, -1],
    ];
    let names = b"URFDLB";
    let index = |s: &str| {
        names
            .iter()
            .position(|&b| b == s.as_bytes()[0])
            .ok_or(invalid)
    };
    let r = index(&check[0])?;
    let d = index(&check[2])?;
    let [a, b, c] = coordinates[d];
    let [x, y, z] = coordinates[r];
    let f = coordinates
        .iter()
        .position(|v| *v == [b * z - c * y, c * x - a * z, a * y - b * x])
        .ok_or(invalid)?;
    Ok([r, f, d, (r + 3) % 6, (f + 3) % 6].map(|i| names[i] as char))
}
