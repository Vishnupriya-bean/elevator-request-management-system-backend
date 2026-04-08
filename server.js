require("dotenv").config();

const express = require("express");
const cors = require("cors");
const db = require("./db");

const authRoutes = require("./routes/auth");
const elevatorRoutes = require("./routes/elevator");

const app = express();
const PORT = process.env.PORT || 5003;

const ALLOWED_ORIGINS = (process.env.CLIENT_ORIGIN || "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean)
  .concat(
    "http://localhost:5173",
    "https://elevator-request-management-system.vercel.app"
  );

app.use(cors({
  origin: (origin, cb) => {
    // allow requests with no origin (curl, mobile apps, etc.)
    if (!origin || ALLOWED_ORIGINS.includes(origin)) return cb(null, true);
    cb(new Error(`CORS blocked: ${origin}`));
  },
  credentials: true,
}));
app.use(express.json());

// request logger
app.use((req, _res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
  next();
});

app.use("/api/auth", authRoutes);
app.use("/api/elevator", elevatorRoutes);

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

app.use((_req, res) => {
  res.status(404).json({ error: "route not found" });
});

// global error handler
app.use((err, _req, res, _next) => {
  console.error("[error]", err.message || err);
  res.status(500).json({ error: "internal server error" });
});

const { startElevatorEngine } = require("./elevatorEngine");
startElevatorEngine();

app.listen(PORT, () => {
  console.log(`[server] running on http://localhost:${PORT}`);
});

module.exports = app;
