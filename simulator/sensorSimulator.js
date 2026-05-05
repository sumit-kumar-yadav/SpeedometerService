const pool = require('../db/connection');

let currentSpeed = 60; // km/h — starting point
let intervalId = null;

/**
 * Computes the next speed value using a bounded random walk:
 *   • Each tick the speed shifts by a random amount in [-15, +15] km/h.
 *   • Result is clamped to [0, 200] so we never exceed sensor range.
 */
function nextSpeed() {
  const delta = (Math.random() - 0.5) * 30;
  currentSpeed = Math.max(0, Math.min(200, currentSpeed + delta));
  return parseFloat(currentSpeed.toFixed(2));
}

function startSimulator(io) {
  if (intervalId) return;

  console.log('[Simulator] Started — inserting a speed reading every 1 s');

  intervalId = setInterval(async () => {
    const speed = nextSpeed();

    try {
      const [result] = await pool.execute(
        'INSERT INTO speed_readings (speed) VALUES (?)',
        [speed]
      );

      const payload = {
        id: result.insertId,
        speed,
        recorded_at: new Date().toISOString(),
      };

      // Emit to every connected client so the UI updates
      io.emit('speed_update', payload);

    } catch (err) {
      console.error('[Simulator] Insert failed:', err.message);
    }
  }, 1000);
}

function stopSimulator() {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
    console.log('[Simulator] Stopped');
  }
}

module.exports = { startSimulator, stopSimulator };
