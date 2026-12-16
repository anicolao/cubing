use crate::{error, Result};
use rusqlite::Connection;
use tauri::Manager as _;

#[tauri::command]
pub fn history(
    app: tauri::AppHandle,
    value: Option<String>,
    owner: Option<String>,
    claim: bool,
    after: Option<i64>,
) -> Result<String> {
    let path = app.path().app_data_dir().map_err(error)?;
    std::fs::create_dir_all(&path).map_err(error)?;
    let mut db = Connection::open(path.join("practice.sqlite")).map_err(error)?;
    let owner = owner.as_deref().unwrap_or("");
    store_attempt(&mut db, value, owner, claim, after).map_err(error)
}
fn store_attempt(
    db: &mut Connection,
    value: Option<String>,
    owner: &str,
    claim: bool,
    after: Option<i64>,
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
    // Index the migration subset so opening a page never scans every record.
    tx.execute_batch(
        "CREATE INDEX IF NOT EXISTS missing_ids ON attempts(event_id) WHERE event_id IS NULL;
      UPDATE attempts SET event_id=lower(hex(randomblob(16))) WHERE event_id IS NULL;",
    )?;
    if claim && !owner.is_empty() {
        // Claimed attempts may predate this owner's import cursor. Append
        // them in original order, preserving the immutable event IDs.
        tx.execute(
            "INSERT INTO attempts(record, owner, event_id)
             SELECT record, ?1, event_id FROM attempts WHERE owner='' ORDER BY id",
            [owner],
        )?;
        tx.execute("DELETE FROM attempts WHERE owner=''", [])?;
    }
    tx.execute_batch("CREATE INDEX IF NOT EXISTS owner_page ON attempts(owner,id)")?;
    let result = if let Some(record) = value {
        let previous: i64 = tx.query_row(
            "SELECT COALESCE(max(id),0) FROM attempts WHERE owner=?1",
            [owner],
            |r| r.get(0),
        )?;
        let inserted = tx.execute(
            "INSERT INTO attempts(record,owner,event_id) VALUES(?1,?2,json_extract(?1,'$.id'))
             ON CONFLICT(owner,event_id) DO NOTHING",
            rusqlite::params![record, owner],
        )?;
        if inserted == 1 {
            format!("[{},{}]", previous, tx.last_insert_rowid())
        } else {
            "[]".into()
        }
    } else {
        page(&tx, owner, after.unwrap_or(0))?
    };
    tx.commit()?;
    Ok(result)
}
fn page(db: &Connection, owner: &str, after: i64) -> rusqlite::Result<String> {
    db.query_row(
        "SELECT COALESCE('[' || group_concat(row) || ']', '[]') FROM
           (SELECT json_set(record,'$.id',event_id,'$._cursor',id) AS row FROM attempts
            WHERE owner=?1 AND id > ?2 ORDER BY id LIMIT 100)",
        rusqlite::params![owner, after],
        |r| r.get(0),
    )
}

#[test]
fn claim_includes_attempts_older_than_the_import_cursor() {
    let mut db = Connection::open_in_memory().unwrap();
    for (owner, id) in [("", "local"), ("bob", "secret"), ("alice", "previous")] {
        store_attempt(
            &mut db,
            Some(format!(r#"{{"id":"{id}"}}"#)),
            owner,
            false,
            None,
        )
        .unwrap();
    }
    let rows = store_attempt(&mut db, None, "alice", true, Some(3)).unwrap();
    assert!(rows.contains("local") && !rows.contains("previous") && !rows.contains("secret"));
    assert_eq!(store_attempt(&mut db, None, "", false, None).unwrap(), "[]");
}

#[test]
fn migrate_claim_and_isolate_history() {
    let mut db = Connection::open_in_memory().unwrap();
    db.execute_batch(
        r#"CREATE TABLE attempts(id INTEGER PRIMARY KEY,record TEXT NOT NULL);
    INSERT INTO attempts(record) VALUES('{"title":"old"}')"#,
    )
    .unwrap();
    let local = store_attempt(&mut db, None, "", false, None).unwrap();
    assert!(local.contains("old") && local.contains("id"));
    assert_eq!(
        store_attempt(&mut db, None, "alice", true, None).unwrap(),
        local.replace(r#""_cursor":1"#, r#""_cursor":2"#)
    );
    assert_eq!(store_attempt(&mut db, None, "", false, None).unwrap(), "[]");
    assert_eq!(
        store_attempt(&mut db, None, "bob", true, None).unwrap(),
        "[]"
    );
    for _ in 0..2 {
        store_attempt(
            &mut db,
            Some(r#"{"title":"new","id":"abc"}"#.into()),
            "alice",
            false,
            None,
        )
        .unwrap();
    }
    let rows = store_attempt(&mut db, None, "alice", false, None).unwrap();
    assert_eq!(rows.matches("new").count(), 1);
    assert!(rows.find("new") > rows.find("old"));
}

#[test]
fn keyset_pages_include_later_writes_once() {
    let mut db = Connection::open_in_memory().unwrap();
    for i in 1..=102 {
        store_attempt(
            &mut db,
            Some(format!(r#"{{"id":"{i}"}}"#)),
            "a",
            false,
            None,
        )
        .unwrap();
    }
    let first = store_attempt(&mut db, None, "a", false, None).unwrap();
    assert_eq!(first.matches("_cursor").count(), 100);
    store_attempt(&mut db, Some(r#"{"id":"new"}"#.into()), "a", false, None).unwrap();
    let second = store_attempt(&mut db, None, "a", false, Some(100)).unwrap();
    assert_eq!(second.matches("_cursor").count(), 3);
    assert!(second.contains("new"));
}
