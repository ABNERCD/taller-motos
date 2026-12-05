/**
 * Script independiente para aplicar manualmente el esquema SQL sobre Neon:
 * Uso: `npm run db:migrate` (requiere DATABASE_URL en .env o entorno).
 */
import 'dotenv/config';
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

dns.setDefaultResultOrder('ipv4first');

const { Pool } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const schemaPath = path.resolve(__dirname, '..', 'database', 'neon_schema.sql');

const rawUrl = process.env.DATABASE_URL?.trim();
if (!rawUrl) {
  console.error('Error: Define DATABASE_URL con tu cadena de conexión de Neon.');
  process.exit(1);
}

// Limpiar parámetros de libpq (channel_binding / sslmode) para que pg controle SSL directamente
const parsedUrl = new URL(rawUrl);
parsedUrl.searchParams.delete('channel_binding');
parsedUrl.searchParams.delete('sslmode');

const pool = new Pool({
  connectionString: parsedUrl.toString(),
  ssl: rawUrl.includes('localhost') ? false : { rejectUnauthorized: false },
  connectionTimeoutMillis: 15000
});

try {
  const sql = fs.readFileSync(schemaPath, 'utf8');
  await pool.query(sql);
  const check = await pool.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name`
  );
  console.log(
    '✅ Migración aplicada exitosamente en Neon PostgreSQL. Tablas activas:',
    check.rows.map((r) => r.table_name).join(', ')
  );
} catch (err) {
  console.error('❌ Error en migración:', err);
  process.exit(1);
} finally {
  await pool.end();
}
