const { DatabaseSync } = require("node:sqlite");
const path = require("path");

const DB_PATH = path.join(__dirname, "elevator.db");
const db = new DatabaseSync(DB_PATH);

// enable wal mode and foreign keys
db.exec("PRAGMA journal_mode = WAL");
db.exec("PRAGMA foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    username      TEXT    NOT NULL UNIQUE,
    password_hash TEXT    NOT NULL
  )
`);



db.exec(`
  CREATE TABLE IF NOT EXISTS elevator_requests (
    id           INTEGER  PRIMARY KEY AUTOINCREMENT,
    user_id      INTEGER  NOT NULL REFERENCES users(id),
    floor        INTEGER  NOT NULL,
    request_type TEXT     NOT NULL DEFAULT 'cabin',
    direction    TEXT,
    status       TEXT     NOT NULL DEFAULT 'pending',
    created_at   DATETIME NOT NULL DEFAULT (datetime('now')),
    served_at    DATETIME
  )
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS elevator_state (
    id            INTEGER PRIMARY KEY CHECK (id = 1),
    current_floor INTEGER NOT NULL DEFAULT 1,
    is_moving     INTEGER NOT NULL DEFAULT 0,
    direction     TEXT     NOT NULL DEFAULT 'idle'
  )
`);

const requestColumns = db.prepare("PRAGMA table_info(elevator_requests)").all().map((row) => row.name);
if (!requestColumns.includes("served_at")) {
  db.exec("ALTER TABLE elevator_requests ADD COLUMN served_at DATETIME");
}

const stateColumns = db.prepare("PRAGMA table_info(elevator_state)").all().map((row) => row.name);
if (!stateColumns.includes("direction")) {
  db.exec("ALTER TABLE elevator_state ADD COLUMN direction TEXT NOT NULL DEFAULT 'idle'");
}

// seed elevator state row if missing
const stateRow = db.prepare("SELECT id FROM elevator_state WHERE id = 1").get();
if (!stateRow) {
  db.prepare("INSERT INTO elevator_state (id, current_floor, is_moving, direction) VALUES (1, 1, 0, 'idle')").run();
}

// clear stale requests from previous session on startup
const stale = db
  .prepare("SELECT COUNT(*) AS n FROM elevator_requests WHERE status IN ('pending','in_progress')")
  .get();
if (stale.n > 0) {
  db.exec(
    "UPDATE elevator_requests SET status = 'done', served_at = datetime('now') " +
    "WHERE status IN ('pending','in_progress')"
  );
  console.log(`[db] cleared ${stale.n} stale request(s) on startup`);
}

// reset motion state so elevator doesn't resume mid-flight
db.prepare("UPDATE elevator_state SET is_moving = 0, direction = 'idle' WHERE id = 1").run();

console.log("[db] connected →", DB_PATH);

module.exports = db;
