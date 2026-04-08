const express     = require("express");
const db          = require("../db");
const verifyToken = require("../middleware/auth");

const router = express.Router();

const MIN_FLOOR = 1;
const MAX_FLOOR = 10;

// all elevator routes require a valid jwt
router.use(verifyToken);

// POST /api/elevator/request
router.post("/request", (req, res) => {
  const floor = parseInt(req.body.floor, 10);

  if (isNaN(floor) || floor < MIN_FLOOR || floor > MAX_FLOOR) {
    return res.status(400).json({ error: `floor must be between ${MIN_FLOOR} and ${MAX_FLOOR}` });
  }

  const result = db
    .prepare("INSERT INTO elevator_requests (user_id, from_floor, status) VALUES (?, ?, 'pending')")
    .run(req.user.id, floor);

  console.log(`[elevator] user "${req.user.username}" requested floor ${floor}`);
  res.status(201).json({ message: "request queued", requestId: result.lastInsertRowid });
});

// GET /api/elevator/status
router.get("/status", (_req, res) => {
  const state = db
    .prepare("SELECT current_floor, is_moving FROM elevator_state WHERE id = 1")
    .get();

  const queue = db
    .prepare(`
      SELECT er.id, er.from_floor, er.status, er.created_at, u.username
      FROM elevator_requests er
      JOIN users u ON u.id = er.user_id
      WHERE er.status IN ('pending', 'in_progress')
      ORDER BY er.created_at ASC
    `)
    .all();

  res.json({
    currentFloor: state.current_floor,
    isMoving:     state.is_moving === 1,
    queue,
  });
});

// GET /api/elevator/history
router.get("/history", (_req, res) => {
  const history = db
    .prepare(`
      SELECT er.id, er.from_floor, er.status, er.created_at, u.username
      FROM elevator_requests er
      JOIN users u ON u.id = er.user_id
      ORDER BY er.created_at DESC
      LIMIT 50
    `)
    .all();

  res.json(history);
});

module.exports = router;
