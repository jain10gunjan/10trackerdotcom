import pg from 'pg';

let pool = null;

export function hasLecturePg() {
  return Boolean(process.env.CLOUD_DATABASE_URL);
}

function getPool() {
  if (!hasLecturePg()) return null;
  if (!pool) {
    pool = new pg.Pool({
      connectionString: process.env.CLOUD_DATABASE_URL,
      ssl: { rejectUnauthorized: false },
      max: 4,
    });
  }
  return pool;
}

export async function lectureQuery(text, params = []) {
  const db = getPool();
  if (!db) throw new Error('CLOUD_DATABASE_URL is not set');
  const result = await db.query(text, params);
  return result.rows;
}
