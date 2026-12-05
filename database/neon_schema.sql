-- ============================================================================
-- TALLER DE MOTOS Y REFACCIONARIA — ESQUEMA POSTGRESQL PURO PARA NEON
-- ============================================================================
-- Compatible 100% con Neon Serverless PostgreSQL (sin dependencias externas).
-- Este script es idempotente: puede ejecutarse varias veces de forma segura.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. TABLA: refacciones
-- Almacena piezas con código QR, código de barras o piezas sueltas sin código.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS refacciones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo TEXT NULL,
  nombre TEXT NOT NULL CHECK (char_length(trim(nombre)) > 0),
  categoria_o_modelo TEXT NULL,
  stock_actual NUMERIC(10,2) NOT NULL DEFAULT 0,
  stock_minimo NUMERIC(10,2) NOT NULL DEFAULT 2,
  precio_venta NUMERIC(10,2) NULL,
  costo_unitario NUMERIC(10,2) NULL,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Índice único parcial: permite múltiples piezas con codigo = NULL, pero impide
-- duplicar un código QR o de barras entre refacciones activas.
CREATE UNIQUE INDEX IF NOT EXISTS idx_refacciones_codigo_unico
  ON refacciones (codigo)
  WHERE codigo IS NOT NULL AND activo = TRUE;

CREATE INDEX IF NOT EXISTS idx_refacciones_busqueda
  ON refacciones (activo, nombre, categoria_o_modelo);

-- Trigger que limpia espacios en blanco y convierte "" en NULL automáticamente
CREATE OR REPLACE FUNCTION fn_normalizar_refaccion()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.codigo IS NOT NULL AND trim(NEW.codigo) = '' THEN
    NEW.codigo := NULL;
  ELSIF NEW.codigo IS NOT NULL THEN
    NEW.codigo := trim(NEW.codigo);
  END IF;
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_normalizar_refaccion ON refacciones;
CREATE TRIGGER trg_normalizar_refaccion
  BEFORE INSERT OR UPDATE ON refacciones
  FOR EACH ROW EXECUTE FUNCTION fn_normalizar_refaccion();


-- ----------------------------------------------------------------------------
-- 2. TABLA: movimientos
-- Registra ventas de mostrador, servicios mecánicos y salidas/gastos de caja.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS movimientos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo TEXT NOT NULL CHECK (tipo IN ('venta', 'servicio', 'gasto')),
  estado TEXT NOT NULL DEFAULT 'activo' CHECK (estado IN ('activo', 'cancelado')),
  descripcion_servicio TEXT NULL,
  monto_mano_obra NUMERIC(10,2) NOT NULL DEFAULT 0,
  monto_refacciones NUMERIC(10,2) NOT NULL DEFAULT 0,
  total NUMERIC(10,2) NOT NULL CHECK (total >= 0),
  metodo_pago TEXT NOT NULL CHECK (metodo_pago IN ('efectivo', 'transferencia', 'mixto')),
  monto_efectivo NUMERIC(10,2) NOT NULL DEFAULT 0,
  monto_transferencia NUMERIC(10,2) NOT NULL DEFAULT 0,
  fecha_hora TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notas TEXT NULL,
  cancelado_en TIMESTAMPTZ NULL,
  motivo_cancelacion TEXT NULL
);

CREATE INDEX IF NOT EXISTS idx_movimientos_fecha
  ON movimientos (fecha_hora DESC, estado);


-- ----------------------------------------------------------------------------
-- 3. TABLA: movimiento_refacciones
-- Guarda el detalle congelado (snapshot) de piezas vendidas o instaladas.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS movimiento_refacciones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  movimiento_id UUID NOT NULL REFERENCES movimientos(id) ON DELETE CASCADE,
  refaccion_id UUID NULL REFERENCES refacciones(id) ON DELETE SET NULL,
  nombre_snapshot TEXT NOT NULL,
  cantidad NUMERIC(10,2) NOT NULL CHECK (cantidad > 0),
  precio_unitario_cobrado NUMERIC(10,2) NOT NULL DEFAULT 0,
  costo_unitario_snapshot NUMERIC(10,2) NULL
);

CREATE INDEX IF NOT EXISTS idx_mov_refacciones_movimiento
  ON movimiento_refacciones (movimiento_id);


-- ----------------------------------------------------------------------------
-- 4. TABLA: resurtidos
-- Historial de compras de mercancía y ajustes físicos de inventario.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS resurtidos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  refaccion_id UUID NOT NULL REFERENCES refacciones(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL DEFAULT 'compra' CHECK (tipo IN ('compra', 'ajuste')),
  cantidad_agregada NUMERIC(10,2) NOT NULL CHECK (cantidad_agregada <> 0),
  costo_total NUMERIC(10,2) NULL,
  metodo_pago TEXT NULL CHECK (metodo_pago IN ('efectivo', 'transferencia')),
  fecha_hora TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notas TEXT NULL
);

CREATE INDEX IF NOT EXISTS idx_resurtidos_fecha
  ON resurtidos (fecha_hora DESC);


-- ============================================================================
-- FUNCIÓN TRANSACCIONAL 1: Registrar venta/servicio/gasto y descontar stock
-- ============================================================================
CREATE OR REPLACE FUNCTION registrar_movimiento_atomico(
  p_id UUID,
  p_tipo TEXT,
  p_descripcion_servicio TEXT,
  p_monto_mano_obra NUMERIC,
  p_monto_refacciones NUMERIC,
  p_total NUMERIC,
  p_metodo_pago TEXT,
  p_monto_efectivo NUMERIC,
  p_monto_transferencia NUMERIC,
  p_fecha_hora TIMESTAMPTZ,
  p_notas TEXT,
  p_items JSONB DEFAULT '[]'::JSONB
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
  v_mov_id UUID := COALESCE(p_id, gen_random_uuid());
  v_item JSONB;
  v_ref_id UUID;
BEGIN
  -- Idempotencia para evitar duplicados en reintentos de red móvil
  IF EXISTS (SELECT 1 FROM movimientos WHERE id = v_mov_id) THEN
    RETURN v_mov_id;
  END IF;

  INSERT INTO movimientos (
    id, tipo, estado, descripcion_servicio, monto_mano_obra, monto_refacciones,
    total, metodo_pago, monto_efectivo, monto_transferencia, fecha_hora, notas
  ) VALUES (
    v_mov_id, p_tipo, 'activo', p_descripcion_servicio, COALESCE(p_monto_mano_obra, 0),
    COALESCE(p_monto_refacciones, 0), p_total, p_metodo_pago,
    COALESCE(p_monto_efectivo, 0), COALESCE(p_monto_transferencia, 0),
    COALESCE(p_fecha_hora, NOW()), p_notas
  );

  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_items, '[]'::JSONB))
  LOOP
    v_ref_id := NULLIF(v_item->>'refaccion_id', '')::UUID;

    INSERT INTO movimiento_refacciones (
      movimiento_id, refaccion_id, nombre_snapshot, cantidad,
      precio_unitario_cobrado, costo_unitario_snapshot
    ) VALUES (
      v_mov_id,
      v_ref_id,
      v_item->>'nombre_snapshot',
      (v_item->>'cantidad')::NUMERIC,
      (v_item->>'precio_unitario_cobrado')::NUMERIC,
      NULLIF(v_item->>'costo_unitario_snapshot', '')::NUMERIC
    );

    -- Descuento automático de inventario (permite negativo sin bloquear mostrador)
    IF v_ref_id IS NOT NULL THEN
      UPDATE refacciones
      SET stock_actual = stock_actual - (v_item->>'cantidad')::NUMERIC,
          updated_at = NOW()
      WHERE id = v_ref_id;
    END IF;
  END LOOP;

  RETURN v_mov_id;
END;
$$;


-- ============================================================================
-- FUNCIÓN TRANSACCIONAL 2: Cancelar movimiento y regresar refacciones al stock
-- ============================================================================
CREATE OR REPLACE FUNCTION cancelar_movimiento_atomico(
  p_movimiento_id UUID,
  p_motivo TEXT DEFAULT 'Cancelado por el usuario'
)
RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
DECLARE
  v_estado_actual TEXT;
  r_item RECORD;
BEGIN
  SELECT estado INTO v_estado_actual
  FROM movimientos
  WHERE id = p_movimiento_id
  FOR UPDATE;

  IF NOT FOUND OR v_estado_actual = 'cancelado' THEN
    RETURN FALSE;
  END IF;

  UPDATE movimientos
  SET estado = 'cancelado',
      cancelado_en = NOW(),
      motivo_cancelacion = p_motivo
  WHERE id = p_movimiento_id;

  FOR r_item IN
    SELECT refaccion_id, cantidad
    FROM movimiento_refacciones
    WHERE movimiento_id = p_movimiento_id AND refaccion_id IS NOT NULL
  LOOP
    UPDATE refacciones
    SET stock_actual = stock_actual + r_item.cantidad,
        updated_at = NOW()
    WHERE id = r_item.refaccion_id;
  END LOOP;

  RETURN TRUE;
END;
$$;


-- ============================================================================
-- FUNCIÓN TRANSACCIONAL 3: Registrar entrada de mercancía o ajuste físico
-- ============================================================================
CREATE OR REPLACE FUNCTION registrar_resurtido_atomico(
  p_id UUID,
  p_refaccion_id UUID,
  p_tipo TEXT,
  p_cantidad_agregada NUMERIC,
  p_costo_total NUMERIC,
  p_nuevo_costo_unitario NUMERIC,
  p_nuevo_precio_venta NUMERIC,
  p_metodo_pago TEXT,
  p_fecha_hora TIMESTAMPTZ,
  p_notas TEXT
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
  v_res_id UUID := COALESCE(p_id, gen_random_uuid());
BEGIN
  IF EXISTS (SELECT 1 FROM resurtidos WHERE id = v_res_id) THEN
    RETURN v_res_id;
  END IF;

  INSERT INTO resurtidos (
    id, refaccion_id, tipo, cantidad_agregada, costo_total, metodo_pago, fecha_hora, notas
  ) VALUES (
    v_res_id, p_refaccion_id, COALESCE(p_tipo, 'compra'), p_cantidad_agregada,
    p_costo_total, p_metodo_pago, COALESCE(p_fecha_hora, NOW()), p_notas
  );

  UPDATE refacciones
  SET stock_actual = stock_actual + p_cantidad_agregada,
      costo_unitario = COALESCE(p_nuevo_costo_unitario, costo_unitario),
      precio_venta = COALESCE(p_nuevo_precio_venta, precio_venta),
      updated_at = NOW()
  WHERE id = p_refaccion_id;

  RETURN v_res_id;
END;
$$;
