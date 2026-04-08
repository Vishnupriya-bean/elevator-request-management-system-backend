const db = require("./db");

const TICK_MS = 1000;

let engineTimer = null;

function getState() {
  return db.prepare("SELECT current_floor, is_moving FROM elevator_state WHERE id = 1").get();
}

function setFloor(floor) {
  db.prepare("UPDATE elevator_state SET current_floor = ? WHERE id = 1").run(floor);
}

function setMoving(val) {
  db.prepare("UPDATE elevator_state SET is_moving = ? WHERE id = 1").run(val ? 1 : 0);
}

// returns the active in_progress job first, then oldest pending — never loses track
function getActiveJob() {
  return db.prepare(`
    SELECT * FROM elevator_requests
    WHERE status IN ('in_progress', 'pending')
    ORDER BY
      CASE status WHEN 'in_progress' THEN 0 ELSE 1 END,
      created_at ASC
    LIMIT 1
  `).get();
}

function markInProgress(id) {
  db.prepare("UPDATE elevator_requests SET status = 'in_progress' WHERE id = ?").run(id);
}

function markDone(id) {
  db.prepare("UPDATE elevator_requests SET status = 'done' WHERE id = ?").run(id);
}

function tick() {
  const state = getState();
  const job   = getActiveJob();

  if (!job) {
    if (state.is_moving) setMoving(false);
    return;
  }

  const target = job.from_floor;

  // elevator is already at the requested floor
  if (state.current_floor === target) {
    markInProgress(job.id);
    markDone(job.id);
    setMoving(false);
    console.log(`[engine] #${job.id} done — already at floor ${target}`);
    return;
  }

  // first tick for this job: mark it in progress and start moving
  if (job.status === "pending") {
    markInProgress(job.id);
    setMoving(true);
    console.log(`[engine] #${job.id} started — moving to floor ${target} from ${state.current_floor}`);
  }

  // move one floor toward target
  const next = state.current_floor < target
    ? state.current_floor + 1
    : state.current_floor - 1;

  setFloor(next);
  console.log(`[engine] floor ${next}`);

  // arrived
  if (next === target) {
    markDone(job.id);
    setMoving(false);
    console.log(`[engine] #${job.id} done — arrived at floor ${target}`);
  }
}

function startElevatorEngine() {
  if (engineTimer) return;
  console.log("[engine] started");
  engineTimer = setInterval(tick, TICK_MS);
}

function stopElevatorEngine() {
  if (engineTimer) {
    clearInterval(engineTimer);
    engineTimer = null;
  }
}

module.exports = { startElevatorEngine, stopElevatorEngine };
