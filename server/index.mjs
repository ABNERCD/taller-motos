/**
 * ============================================================================
 * SERVIDOR API + ESTÁTICO — TALLER DE MOTOS Y REFACCIONARIA (RENDER + NEON)
 * ============================================================================
 * Responsabilidades:
 * 1. Conectarse de forma segura mediante SSL a Neon Serverless PostgreSQL.
 * 2. Ejecutar automáticamente las migraciones iniciales (`database/neon_schema.sql`)
 *    al arrancar, garantizando que las tablas y funciones atómicas existan.
 * 3. Exponer endpoints REST ligeros (`/api/*`) para sincronizar dispositivos
 *    (celular del mecánico + PC/laptop de mostrador) sin exponer credenciales.
 * 4. Servir opcionalmente el frontend compilado (`dist/`) cuando corre todo
 *    en un mismo servicio de Render o en producción local.
 */

import 'dotenv/config';
import dns from 'node:dns';
import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

dns.setDefaultResultOrder('ipv4first');

const { Pool } = pg;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const PORT = Number(process.env.PORT || 3001);
const DATABASE_URL = process.env.DATABASE_URL?.trim() || '';
const ACCESS_TOKEN = process.env.TALLER_ACCESS_TOKEN?.trim() || '';

function createDbPool(rawUrl) {
  if (!rawUrl) return null;
  const parsed = new URL(rawUrl);
  parsed.searchParams.delete('channel_binding');
  parsed.searchParams.delete('sslmode');
  return new Pool({
    connectionString: parsed.toString(),
    ssl: rawUrl.includes('localhost') ? false : { rejectUnauthorized: false },
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 15000
  });
}

// Inicializar pool de conexiones hacia Neon (con SSL requerido en la nube)
const pool = createDbPool(DATABASE_URL);

/**
 * Crea automáticamente tablas, índices y funciones transaccionales en Neon
 * si aún no existen.
 */
async function ensureDatabaseSchema() {
  if (!pool) {
    console.warn(
      '[DB] DATABASE_URL no configurada. La API responderá en modo sin base de datos remota.'
    );
    return;
  }

  const schemaPath = path.join(ROOT_DIR, 'database', 'neon_schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  await pool.query(sql);
  console.log('[DB] Esquema Neon PostgreSQL verificado y listo.');
}

const app = express();

app.use(
  cors({
    origin: true,
    credentials: true
  })
);
app.use(express.json({ limit: '2mb' }));

/**
 * Middleware opcional de protección por clave compartida del taller.
 * Si se define TALLER_ACCESS_TOKEN en Render, exige el header `x-taller-token`.
 */
function verifyAccessToken(req, res, next) {
  if (!ACCESS_TOKEN) return next();
  const provided = req.headers['x-taller-token'];
  if (provided !== ACCESS_TOKEN) {
    return res.status(401).json({
      error: 'Clave de sincronización del taller inválida o faltante.'
    });
  }
  return next();
}

function requireDb(_req, res, next) {
  if (!pool) {
    return res.status(503).json({
      error: 'Base de datos Neon aún no vinculada (falta DATABASE_URL).'
    });
  }
  return next();
}

// ----------------------------------------------------------------------------
// 1. Estado de Salud de la API y conexión con Neon
// ----------------------------------------------------------------------------
app.get('/api/health', async (_req, res) => {
  if (!pool) {
    return res.json({
      ok: true,
      dbConnected: false,
      authRequired: Boolean(ACCESS_TOKEN),
      service: 'taller-motos-api'
    });
  }

  try {
    await pool.query('SELECT 1');
    return res.json({
      ok: true,
      dbConnected: true,
      authRequired: Boolean(ACCESS_TOKEN),
      service: 'taller-motos-api'
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      dbConnected: false,
      error: err instanceof Error ? err.message : 'Error de conexión con Neon'
    });
  }
});

// ----------------------------------------------------------------------------
// 2. Descarga completa del estado para sincronizar celular y computadora
// ----------------------------------------------------------------------------
app.get('/api/sync', verifyAccessToken, requireDb, async (_req, res) => {
  try {
    const [refs, movs, dets, resurt] = await Promise.all([
      pool.query('SELECT * FROM refacciones ORDER BY nombre ASC'),
      pool.query(
        'SELECT * FROM movimientos ORDER BY fecha_hora DESC LIMIT 500'
      ),
      pool.query('SELECT * FROM movimiento_refacciones LIMIT 2000'),
      pool.query('SELECT * FROM resurtidos ORDER BY fecha_hora DESC LIMIT 500')
    ]);

    return res.json({
      refacciones: refs.rows,
      movimientos: movs.rows,
      movimiento_refacciones: dets.rows,
      resurtidos: resurt.rows
    });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Error al consultar datos'
    });
  }
});

// ----------------------------------------------------------------------------
// 3. Crear o actualizar refacción (con o sin código QR / barras)
// ----------------------------------------------------------------------------
app.post('/api/refacciones', verifyAccessToken, requireDb, async (req, res) => {
  const r = req.body;
  try {
    await pool.query(
      `INSERT INTO refacciones (
        id, codigo, nombre, categoria_o_modelo, stock_actual, stock_minimo,
        precio_venta, costo_unitario, activo, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, COALESCE($10::timestamptz, NOW()))
      ON CONFLICT (id) DO UPDATE SET
        codigo = EXCLUDED.codigo,
        nombre = EXCLUDED.nombre,
        categoria_o_modelo = EXCLUDED.categoria_o_modelo,
        stock_actual = EXCLUDED.stock_actual,
        stock_minimo = EXCLUDED.stock_minimo,
        precio_venta = EXCLUDED.precio_venta,
        costo_unitario = EXCLUDED.costo_unitario,
        activo = EXCLUDED.activo,
        updated_at = NOW()`,
      [
        r.id,
        r.codigo || null,
        r.nombre,
        r.categoria_o_modelo || null,
        r.stock_actual ?? 0,
        r.stock_minimo ?? 2,
        r.precio_venta ?? null,
        r.costo_unitario ?? null,
        r.activo ?? true,
        r.updated_at || null
      ]
    );
    return res.json({ ok: true, id: r.id });
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'Error al guardar refacción'
    });
  }
});

// ----------------------------------------------------------------------------
// 4. Registrar venta, servicio o gasto (Transacción atómica en Neon)
// ----------------------------------------------------------------------------
app.post('/api/movimientos', verifyAccessToken, requireDb, async (req, res) => {
  const { movimiento: m, items } = req.body;
  try {
    const result = await pool.query(
      `SELECT registrar_movimiento_atomico(
        $1::uuid, $2, $3, $4::numeric, $5::numeric, $6::numeric,
        $7, $8::numeric, $9::numeric, $10::timestamptz, $11, $12::jsonb
      ) AS id`,
      [
        m.id,
        m.tipo,
        m.descripcion_servicio || null,
        m.monto_mano_obra ?? 0,
        m.monto_refacciones ?? 0,
        m.total,
        m.metodo_pago,
        m.monto_efectivo ?? 0,
        m.monto_transferencia ?? 0,
        m.fecha_hora || new Date().toISOString(),
        m.notas || null,
        JSON.stringify(items || [])
      ]
    );
    return res.json({ ok: true, id: result.rows[0]?.id });
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'Error al registrar movimiento'
    });
  }
});

// ----------------------------------------------------------------------------
// 5. Cancelar movimiento y regresar piezas al inventario atómicamente
// ----------------------------------------------------------------------------
app.post(
  '/api/movimientos/:id/cancelar',
  verifyAccessToken,
  requireDb,
  async (req, res) => {
    try {
      await pool.query(
        `SELECT cancelar_movimiento_atomico($1::uuid, $2)`,
        [req.params.id, req.body?.motivo || 'Cancelado desde la aplicación']
      );
      return res.json({ ok: true });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Error al cancelar movimiento'
      });
    }
  }
);

// ----------------------------------------------------------------------------
// 6. Registrar entrada de resurtido o ajuste físico de inventario
// ----------------------------------------------------------------------------
app.post('/api/resurtidos', verifyAccessToken, requireDb, async (req, res) => {
  const { resurtido: r, nuevo_costo_unitario, nuevo_precio_venta } = req.body;
  try {
    const result = await pool.query(
      `SELECT registrar_resurtido_atomico(
        $1::uuid, $2::uuid, $3, $4::numeric, $5::numeric,
        $6::numeric, $7::numeric, $8, $9::timestamptz, $10
      ) AS id`,
      [
        r.id,
        r.refaccion_id,
        r.tipo || 'compra',
        r.cantidad_agregada,
        r.costo_total ?? null,
        nuevo_costo_unitario ?? null,
        nuevo_precio_venta ?? null,
        r.metodo_pago || null,
        r.fecha_hora || new Date().toISOString(),
        r.notas || null
      ]
    );
    return res.json({ ok: true, id: result.rows[0]?.id });
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'Error al registrar resurtido'
    });
  }
});

// ----------------------------------------------------------------------------
// 7. Servir Frontend compilado (PWA) cuando existe la carpeta `dist/`
// ----------------------------------------------------------------------------
const distDir = path.join(ROOT_DIR, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

// Iniciar servidor
ensureDatabaseSchema()
  .catch((err) => {
    console.error('[DB] Error aplicando esquema inicial en Neon:', err.message);
  })
  .finally(() => {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(
        `[Servidor] Taller de Motos activo en http://0.0.0.0:${PORT}`
      );
    });
  });
