const pool = require('./connection');

async function initDatabase() {
  const sql = `
    CREATE TABLE IF NOT EXISTS speed_readings (
      id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      speed        DECIMAL(6,2)  NOT NULL,
      recorded_at  TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_recorded_at (recorded_at)
    )
  `;

  try {
    await pool.execute(sql);
    console.log('[DB] speed_readings table ready');
  } catch (err) {
    console.error('[DB] Failed to initialise table:', err);
    process.exit(1);
  }
}

module.exports = initDatabase;
