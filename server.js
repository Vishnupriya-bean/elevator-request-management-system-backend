require("dotenv").config();

const express = require("express");
const cors    = require("cors");
const db      = require("./db");

const authRoutes     = require("./routes/auth");
const elevatorRoutes = require("./routes/elevator");

const app  = express();
const PORT = process.env.PORT || 5000;

app.use(cors({
  origin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
  credentials: true,
}));
app.use(express.json());

// request logger
app.use((req, _res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
  next();
});

app.use("/api/auth",     authRoutes);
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
