# Speedometer — Backend

Node.js server that simulates a vehicle speed sensor, persists every reading in MySQL, and streams live updates to browser clients over WebSockets.

---

## 1. Responsibilities


| Responsibility                  | Handled by                     |
| ------------------------------- | ------------------------------ |
| Serve REST API                  | Express (`/api/speed/history`) |
| Accept WebSocket connections    | Socket.io server               |
| Simulate sensor (1 reading/sec) | `sensorSimulator.js`           |
| Persist readings                | mysql2 connection pool         |
| Broadcast to all clients        | `io.emit('speed_update', ...)` |
| Auto-create DB table on boot    | `db/init.js`                   |


---

## 2. Tech Stack


| Package           | Version | Role                                                  |
| ----------------- | ------- | ----------------------------------------------------- |
| `express`         | 4.19    | HTTP server + REST routing                            |
| `socket.io`       | 4.7     | WebSocket server (attaches to the same HTTP port)     |
| `mysql2`          | 3.9     | MySQL driver — promise API + connection pool          |
| `cors`            | 2.8     | Allow cross-origin requests from the React dev server |
| `dotenv`          | 16.4    | Load `backend/.env` into `process.env`                |
| `nodemon` *(dev)* | 3.1     | Auto-restart on file changes during development       |


---

## 3. Folder Structure

```
backend/
├── .env                  Local config — never committed
├── .env.example          Template for .env
├── package.json
├── server.js             Entry point
├── db/
│   ├── connection.js     mysql2 pool singleton
│   └── init.js           CREATE TABLE IF NOT EXISTS on startup
├── routes/
│   └── speed.js          GET /api/speed/history
└── simulator/
    └── sensorSimulator.js  1-second speed generation + DB insert + emit
```

---

## 4. How to Run

### Prerequisites

- Node.js 18+
- MySQL running locally (`brew services start mysql` on macOS)
- `speedometer_db` database created:
  ```bash
  mysql -u root -e "CREATE DATABASE IF NOT EXISTS speedometer_db;"
  ```

### Steps

```bash
# 1 — Install dependencies (first time only)
npm install

# 2 — Create .env from template
cp .env.example .env
# Edit .env if your MySQL credentials differ

# 3 — Start (development — auto-restarts on changes)
npm run dev

# 3 — Start (production)
npm start
```

### Expected startup output

```
[DB] speed_readings table ready
[Simulator] Started — inserting a speed reading every 1 s
[Server] Listening on http://localhost:4000
```

### Quick health check

```bash
curl http://localhost:4000/health
# → {"status":"ok"}
```

---

## 5. Environment Variables

All variables live in `backend/.env`. Copy `backend/.env.example` to get started.


| Variable      | Default          | Required | Description                                                               |
| ------------- | ---------------- | -------- | ------------------------------------------------------------------------- |
| `PORT`        | `4000`           | No       | Port for HTTP + WebSocket.                                                |
| `DB_HOST`     | `localhost`      | No       | MySQL hostname                                                            |
| `DB_PORT`     | `3306`           | No       | MySQL port                                                                |
| `DB_USER`     | `root`           | No       | MySQL username                                                            |
| `DB_PASSWORD` | *(empty)*        | No       | MySQL password. Homebrew installs with **no** root password — leave blank |
| `DB_NAME`     | `speedometer_db` | No       | Database name                                                             |


---

## 6. Module Breakdown

### `server.js`

The single entry point. Wires all modules together and starts the server.

```
1. Load .env
2. Create Express app
   └── CORS middleware (allow all origins)
   └── Mount /api/speed → routes/speed.js
   └── GET /health → { status: 'ok' }
3. Wrap Express in a raw http.Server
4. Attach Socket.io to the http.Server
   └── Log connect / disconnect events
5. (async bootstrap)
   ├── initDatabase()     — ensure table exists
   ├── startSimulator(io) — begin 1-second loop
   └── httpServer.listen(PORT)
```

---

### `db/connection.js`

Exports a **single shared mysql2 connection pool**.

```js
const pool = mysql.createPool({
  connectionLimit: 10,     // up to 10 open connections reused across queries
  waitForConnections: true // queue instead of error when all 10 are busy
});
```

**Why a pool?**
The simulator runs one `INSERT` per second — forever. Opening a new MySQL TCP connection per insert would cost ~20 ms of handshake overhead every second and would eventually exhaust OS file descriptors. The pool keeps connections open and reuses them at near-zero cost.

All other modules (`init.js`, `speed.js`, `sensorSimulator.js`) import this same pool instance.

---

### `db/init.js`

Runs once during server startup. Ensures the `speed_readings` table exists without requiring any manual SQL execution.

---

### `routes/speed.js`

```
GET /api/speed/history?limit=60
```

Returns the most-recent N rows in **ascending** time order so the frontend chart receives data chronologically.

---

### `simulator/sensorSimulator.js`

The "sensor". Runs a `setInterval` every 1 000 ms.

#### Speed generation — Bounded Random Walk

```js
function nextSpeed() {
  const delta = (Math.random() - 0.5) * 30;
  currentSpeed = Math.max(0, Math.min(200, currentSpeed + delta));
  return parseFloat(currentSpeed.toFixed(2));
}
```


| Expression                        | Result         | Why                                                                      |
| --------------------------------- | -------------- | ------------------------------------------------------------------------ |
| `Math.random()`                   | `[0, 1)`       | Uniformly random                                                         |
| `- 0.5`                           | `[-0.5, +0.5)` | Centre around 0 so speed drifts **both up and down**                     |
| `× 30`                            | `[-15, +15)`   | Max change per second — controls how "aggressive" the acceleration feels |
| `Math.max(0, Math.min(200, ...))` | `[0, 200]`     | Hard clamp — physically impossible values rejected                       |
| `toFixed(2)` + `parseFloat`       | e.g. `87.34`   | Strip floating-point noise before writing to `DECIMAL(6,2)`              |


---

## 7. API Reference

### `GET /api/speed/history`

Seed endpoint — used by the frontend on page load to pre-populate the chart.

**Query parameters**


| Param   | Type      | Default | Max   | Description                    |
| ------- | --------- | ------- | ----- | ------------------------------ |
| `limit` | `integer` | `60`    | `300` | How many recent rows to return |


**Response** — `200 OK`, `application/json`

```json
[
  { "id": 101, "speed": "72.45", "recorded_at": "2026-05-05T08:00:01.000Z" },
  { "id": 102, "speed": "65.12", "recorded_at": "2026-05-05T08:00:02.000Z" }
]
```

Rows are sorted oldest → newest (ascending `recorded_at`).

---

## 8. Socket.io Events

### Emitted by server → all clients


| Event          | When                                  | Payload                      |
| -------------- | ------------------------------------- | ---------------------------- |
| `speed_update` | Every 1 second (after each DB insert) | `{ id, speed, recorded_at }` |


**Payload example**

```json
{
  "id": 4521,
  "speed": 113.47,
  "recorded_at": "2026-05-05T08:00:05.123Z"
}
```

---

## 9. Database Schema

```sql
CREATE TABLE speed_readings (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  speed        DECIMAL(6,2)  NOT NULL,
  recorded_at  TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_recorded_at (recorded_at)
);
```


| Column            | Type                                  | Notes                                                           |
| ----------------- | ------------------------------------- | --------------------------------------------------------------- |
| `id`              | `INT UNSIGNED AUTO_INCREMENT`         | Surrogate PK, included in socket payload                        |
| `speed`           | `DECIMAL(6,2)`                        | Exact fixed-point — avoids float drift, range `0000.00–9999.99` |
| `recorded_at`     | `TIMESTAMP DEFAULT CURRENT_TIMESTAMP` | Set by MySQL at insert time                                     |
| `idx_recorded_at` | Index                                 | Makes `ORDER BY recorded_at DESC LIMIT N` fast                  |


---

## 10. Design Decisions

**Single port for HTTP + WebSocket**
Attaching Socket.io to the `http.Server` instance means both REST and WebSocket share port 4000. This simplifies deployment — one port to expose, one port to configure in firewalls/proxies.

**Push, not pull**  
The simulator emits immediately after each insert. Clients receive data within milliseconds of it being written. HTTP polling would always lag by at least the poll interval and create unnecessary traffic.