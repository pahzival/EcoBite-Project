import mysql from 'mysql2/promise';
import { readFileSync } from 'node:fs';

export const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  decimalNumbers: true,
  ssl: {
    ca: readFileSync(new URL('../../certs/isrgrootx1.pem', import.meta.url)),
    rejectUnauthorized: true
  }
});

export async function checkDB() {
  const c = await pool.getConnection();
  try {
    await c.ping();
  } finally {
    c.release();
  }
}
