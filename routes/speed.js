const express = require('express');
const pool = require('../db/connection');

const router = express.Router();

router.get('/history', async (req, res) => {
  // Cap at 300 to avoid accidentally huge payloads.
  const limit = Math.min(parseInt(req.query.limit || '60', 10), 300);

  try {
    const [rows] = await pool.query(
      `SELECT id, speed, recorded_at
       FROM (
         SELECT id, speed, recorded_at
         FROM   speed_readings
         ORDER  BY recorded_at DESC
         LIMIT  ${limit}
       ) sub
       ORDER BY recorded_at ASC`
    );
    res.json(rows);
  } catch (err) {
    console.error('[API] /history error:', err.message);
    res.status(500).json({ error: 'Database error' });
  }
});

module.exports = router;
