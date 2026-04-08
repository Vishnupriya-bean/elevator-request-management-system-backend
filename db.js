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
    id         INTEGER  PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER  NOT NULL REFERENCES users(id),
    from_floor INTEGER  NOT NULL,
    status     TEXT     NOT NULL DEFAULT 'pending',
    created_at DATETIME NOT NULL DEFAULT (datetime('now'))
  )
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS elevator_state (
    id            INTEGER PRIMARY KEY CHECK (id = 1),
    current_floor INTEGER NOT NULL DEFAULT 1,
    is_moving     INTEGER NOT NULL DEFAULT 0
  )
`);

// seed elevator state singleton if missing
const stateRow = db.prepare("SELECT id FROM elevator_state WHERE id = 1").get();
if (!stateRow) {
  db.prepare("INSERT INTO elevator_state (id, current_floor, is_moving) VALUES (1, 1, 0)").run();
}

console.log("[db] connected →", DB_PATH);

module.exports = db;
