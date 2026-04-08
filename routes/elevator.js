const express = require("express");
const db = require("../db");
const verifyToken = require("../middleware/auth");

const router = express.Router();

const MIN_FLOOR = 1;
const MAX_FLOOR = 10;

// all elevator routes require a valid jwt token
router.use(verifyToken);

// POST /api/elevator/request
router.post("/request", (req, res) => {
  const { floor, requestType, direction } = req.body;
  const parsedFloor = parseInt(floor, 10);

  if (isNaN(parsedFloor) || parsedFloor < MIN_FLOOR || parsedFloor > MAX_FLOOR) {
    return res.status(400).json({ error: `floor must be between ${MIN_FLOOR} and ${MAX_FLOOR}` });
  }

  if (!['hall', 'cabin'].includes(requestType)) {
    return res.status(400).json({ error: 'requestType must be "hall" or "cabin"' });
  }

  if (requestType === 'hall') {
    if (!['up', 'down'].includes(direction)) {
      return res.status(400).json({ error: 'direction must be "up" or "down" for hall requests' });
    }
  } else {
    // cabin requests do not need a direction
  }

  // skip duplicate pending requests
  let existing;
  if (requestType === 'hall') {
    existing = db
      .prepare("SELECT id FROM elevator_requests WHERE user_id = ? AND floor = ? AND request_type = 'hall' AND direction = ? AND status IN ('pending', 'in_progress')")
      .get(req.user.id, parsedFloor, direction);
  } else {
    existing = db
      .prepare("SELECT id FROM elevator_requests WHERE user_id = ? AND floor = ? AND request_type = 'cabin' AND status IN ('pending', 'in_progress')")
      .get(req.user.id, parsedFloor);
  }

  if (existing) {
    return res.status(409).json({ error: "request already exists" });
  }

  const result = db
    .prepare("INSERT INTO elevator_requests (user_id, floor, request_type, direction) VALUES (?, ?, ?, ?)")
    .run(req.user.id, parsedFloor, requestType, requestType === 'hall' ? direction : null);

  console.log(`[elevator] user "${req.user.username}" requested ${requestType} ${direction ? direction + ' ' : ''}at floor ${parsedFloor}`);
  res.status(201).json({ message: "request queued", requestId: result.lastInsertRowid });
});

// GET /api/elevator/status
router.get("/status", (_req, res) => {
  const state = db
    .prepare("SELECT current_floor, is_moving, direction FROM elevator_state WHERE id = 1")
    .get();

  const queue = db
    .prepare(`
      SELECT er.id, er.floor, er.request_type, er.direction, er.status, er.created_at, u.username
      FROM elevator_requests er
      JOIN users u ON u.id = er.user_id
      WHERE er.status IN ('pending', 'in_progress')
      ORDER BY er.created_at ASC
    `)
    .all();

  // find next stop in current direction
  let nextStop = null;
  const direction = state.direction;
  const currentFloor = state.current_floor;
  if (direction === 'up') {
    const next = db.prepare(`
      SELECT floor FROM elevator_requests
      WHERE status IN ('pending') AND floor > ?
      ORDER BY floor ASC
      LIMIT 1
    `).get(currentFloor);
    nextStop = next ? next.floor : null;
  } else if (direction === 'down') {
    const next = db.prepare(`
      SELECT floor FROM elevator_requests
      WHERE status IN ('pending') AND floor < ?
      ORDER BY floor DESC
      LIMIT 1
    `).get(currentFloor);
    nextStop = next ? next.floor : null;
  } else {
    // idle: find the next pending floor
    if (queue.length > 0) {
      nextStop = queue[0].floor;
    }
  }

  res.json({
    currentFloor: state.current_floor,
    isMoving: state.is_moving === 1,
    direction: state.direction,
    nextStop,
    queueCount: queue.length,
    queue,
  });
});

// GET /api/elevator/history
router.get("/history", (_req, res) => {
  const history = db
    .prepare(`
      SELECT er.id, er.floor, er.request_type, er.direction, er.status, er.created_at, er.served_at, u.username
      FROM elevator_requests er
      JOIN users u ON u.id = er.user_id
      WHERE er.status = 'done'
      ORDER BY er.served_at DESC
    `)
    .all();

  res.json(history);
});


module.exports = router;
