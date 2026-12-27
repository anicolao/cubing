mod gan;
mod history;
mod moyu;
mod radio;
mod relay;
mod robot;
mod signin;
type Result<T> = std::result::Result<T, String>;
fn error(e: impl ToString) -> String {
    e.to_string()
}

fn main() {
    tauri::Builder::default()
        .manage(radio::Radio::default())
        .manage(relay::Control::default())
        .invoke_handler(tauri::generate_handler![
            radio::scan,
            radio::stop_scan,
            radio::connect,
            relay::robot_connect,
            relay::robot_wake,
            relay::robot_prepare,
            relay::robot_route,
            radio::disconnect,
            history::history,
            signin::google_login
        ])
        .run(tauri::generate_context!())
        .expect("failed to start Cubing");
}
