use crate::{error, Result};
use rusqlite::Connection;
use tauri::Manager as _;

#[tauri::command]
pub fn history(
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
