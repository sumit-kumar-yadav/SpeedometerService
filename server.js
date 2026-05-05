require('dotenv').config();

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

const initDatabase = require('./db/init');
const speedRoutes = require('./routes/speed');
const { startSimulator } = require('./simulator/sensorSimulator');

const PORT = parseInt(process.env.PORT || '5000', 10);

const app = express();

app.use(cors({ origin: '*' }));
app.use(express.json());

app.use('/api/speed', speedRoutes);

app.get('/health', (_req, res) => res.json({ status: 'ok' }));

const httpServer = http.createServer(app);

const io = new Server(httpServer, {
  cors: { origin: '*' },
  // Prefer WebSocket; fall back to polling only if the client forces it.
  transports: ['websocket', 'polling'],
});

io.on('connection', (socket) => {
  console.log(`[Socket.io] Client connected    → ${socket.id}`);
  socket.on('disconnect', (reason) => {
    console.log(`[Socket.io] Client disconnected ← ${socket.id} (${reason})`);
  });
});

(async () => {
  await initDatabase();
  startSimulator(io);

  httpServer.listen(PORT, () => {
    console.log(`[Server] Listening on http://localhost:${PORT}`);
  });
})();
