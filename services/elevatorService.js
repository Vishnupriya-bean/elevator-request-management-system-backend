const db = require("../db");

const TICK_MS = 1000;

let engineTimer = null;

function getState() {
    return db.prepare("SELECT current_floor, is_moving, direction FROM elevator_state WHERE id = 1").get();
}

function setFloor(floor) {
    const validFloor = Math.max(1, Math.min(10, floor));
    db.prepare("UPDATE elevator_state SET current_floor = ? WHERE id = 1").run(validFloor);
}

function setMoving(val) {
    db.prepare("UPDATE elevator_state SET is_moving = ? WHERE id = 1").run(val ? 1 : 0);
}

function setDirection(dir) {
    db.prepare("UPDATE elevator_state SET direction = ? WHERE id = 1").run(dir);
}

// mark all pending requests at this floor as done
function markDone(floor) {
    db.prepare(`
        UPDATE elevator_requests
        SET status = 'done', served_at = datetime('now')
        WHERE floor = ? AND status = 'pending'
    `).run(floor);

    const done = db.prepare("SELECT changes() AS count").get();
    if (done.count > 0) {
        console.log(`[engine] served ${done.count} request(s) at floor ${floor}`);
    }
}

// determine the next target floor using the SCAN algorithm
function getActiveJob() {
    const hasRequests = db
        .prepare("SELECT 1 FROM elevator_requests WHERE status = 'pending' LIMIT 1")
        .get();
    if (!hasRequests) return null;

    const state = getState();
    const { direction, current_floor: cur } = state;

    // idle: pick the closest pending request
    if (direction === "idle") {
        const closest = db.prepare(`
            SELECT floor FROM elevator_requests
            WHERE status = 'pending'
            ORDER BY ABS(floor - ?) ASC, created_at ASC
            LIMIT 1
        `).get(cur);

        if (!closest) return null;

        // set direction so markDone and SCAN logic stay consistent
        if (closest.floor > cur) setDirection("up");
        else if (closest.floor < cur) setDirection("down");
        // if already at target floor, stay idle — tick() will serve it

        return closest.floor;
    }

    // moving up: find the next pending floor above
    if (direction === "up") {
        const next = db.prepare(`
            SELECT floor FROM elevator_requests
            WHERE status = 'pending' AND floor >= ?
            ORDER BY floor ASC LIMIT 1
        `).get(cur);

        if (next) return next.floor;

        // no more requests above — flip direction
        const below = db.prepare(`
            SELECT floor FROM elevator_requests
            WHERE status = 'pending' AND floor < ?
            ORDER BY floor DESC LIMIT 1
        `).get(cur);

        if (below) { setDirection("down"); return below.floor; }
        return null;
    }

    // moving down: find the next pending floor below
    if (direction === "down") {
        const next = db.prepare(`
            SELECT floor FROM elevator_requests
            WHERE status = 'pending' AND floor <= ?
            ORDER BY floor DESC LIMIT 1
        `).get(cur);

        if (next) return next.floor;

        // no more requests below — flip direction
        const above = db.prepare(`
            SELECT floor FROM elevator_requests
            WHERE status = 'pending' AND floor > ?
            ORDER BY floor ASC LIMIT 1
        `).get(cur);

        if (above) { setDirection("up"); return above.floor; }
        return null;
    }

    return null;
}

// called every TICK_MS by the engine timer
function tick() {
    const state = getState();
    const target = getActiveJob();

    // re-read state after getActiveJob() may have changed direction
    const freshState = getState();

    // no pending work
    if (target === null) {
        if (state.is_moving) setMoving(false);
        if (freshState.direction !== "idle") setDirection("idle");
        return;
    }

    // already at target floor — serve immediately
    if (state.current_floor === target) {
        markDone(target);
        setMoving(false);
        setDirection("idle");
        console.log(`[engine] served floor ${target} (already there)`);
        return;
    }

    // start moving if not already
    if (!state.is_moving) {
        setMoving(true);
        console.log(`[engine] moving toward floor ${target} (${freshState.direction})`);
    }

    // move one floor toward target
    const next = state.current_floor < target
        ? state.current_floor + 1
        : state.current_floor - 1;

    setFloor(next);
    console.log(`[engine] at floor ${next} -> target ${target} (${freshState.direction})`);

    // arrived at target
    if (next === target) {
        markDone(target);
        setMoving(false);
        console.log(`[engine] arrived at floor ${target}`);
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