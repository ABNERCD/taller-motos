/**
 * Script independiente para aplicar manualmente el esquema SQL sobre Neon:
 * Uso: `npm run db:migrate` (requiere DATABASE_URL en .env o entorno).
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Pool } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const schemaPath = path.resolve(__dirname, '..', 'database', 'neon_schema.sql');

if (!process.env.DATABASE_URL) {
  console.error('Error: Define DATABASE_URL con tu cadena de conexión de Neon.');
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL.includes('localhost')
    ? false
    : { rejectUnauthorized: false }
});

try {
  const sql = fs.readFileSync(schemaPath, 'utf8');
  await pool.query(sql);
  console.log('✅ Migración aplicada exitosamente en Neon PostgreSQL.');
} catch (err) {
  console.error('❌ Error en migración:', err);
  process.exit(1);
} finally {
  await pool.end();
}
