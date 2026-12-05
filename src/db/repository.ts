/**
 * ============================================================================
 * REPOSITORIO HÍBRIDO LOCAL-FIRST + SINCRONIZACIÓN NEON POSTGRESQL
 * ============================================================================
 * Todas las operaciones de mostrador y taller se guardan primero en milisegundos
 * dentro de IndexedDB (`Dexie.js`) para tolerar fallos de internet y ofrecer
 * respuesta instantánea. Inmediatamente se encolan en `sync_queue` y se envían
 * a la API de Render conectada a Neon PostgreSQL.
 */

import { db } from './localDb';
import { generateId } from '../lib/format';
import { apiRequest, checkApiHealth } from '../lib/cloudApi';
import type {
  MetodoPago,
  MetodoPagoSimple,
  Movimiento,
  MovimientoRefaccion,
  Refaccion,
  Resurtido,
  TipoMovimiento,
  TipoResurtido
} from '../types/models';

export interface CrearRefaccionInput {
  id?: string;
  codigo?: string | null;
  nombre: string;
  categoria_o_modelo?: string | null;
  stock_actual?: number;
  stock_minimo?: number;
  precio_venta?: number | null;
  costo_unitario?: number | null;
  activo?: boolean;
}

export interface RegistrarMovimientoInput {
  tipo: TipoMovimiento;
  descripcion_servicio?: string | null;
  monto_mano_obra?: number;
  metodo_pago: MetodoPago;
  monto_efectivo: number;
  monto_transferencia: number;
  total_manual?: number;
  notas?: string | null;
  items: Array<{
    refaccion_id: string | null;
    nombre_snapshot: string;
    cantidad: number;
    precio_unitario_cobrado: number;
    costo_unitario_snapshot: number | null;
    guardar_en_catalogo?: boolean;
    categoria_catalogo?: string | null;
  }>;
}

export interface RegistrarResurtidoInput {
  refaccion_id: string;
  tipo: TipoResurtido;
  cantidad_agregada: number;
  costo_total: number | null;
  nuevo_costo_unitario?: number | null;
  nuevo_precio_venta?: number | null;
  metodo_pago: MetodoPagoSimple | null;
  notas?: string | null;
}

/**
 * Registra cada mutación en la cola de salida para sincronizarla con Neon
 * cuando el servidor API esté en línea.
 */
async function enqueueForCloudSync(
  action:
    | 'upsert_refaccion'
    | 'registrar_movimiento'
    | 'cancelar_movimiento'
    | 'registrar_resurtido',
  payload: Record<string, unknown>
): Promise<void> {
  await db.sync_queue.add({
    action,
    payload,
    created_at: new Date().toISOString(),
    last_error: null
  });

  void flushSyncQueue();
}

export async function upsertRefaccion(input: CrearRefaccionInput): Promise<Refaccion> {
  const cleanCode = input.codigo?.trim() ? input.codigo.trim() : null;
  const cleanName = input.nombre.trim();
  if (!cleanName) {
    throw new Error('El nombre de la refacción es obligatorio.');
  }

  // Validar unicidad de código QR o de barras entre refacciones activas
  if (cleanCode) {
    const existingWithCode = await db.refacciones
      .where('codigo')
      .equals(cleanCode)
      .filter((r) => r.activo && r.id !== input.id)
      .first();

    if (existingWithCode) {
      throw new Error(
        `El código "${cleanCode}" ya está asignado a "${existingWithCode.nombre}".`
      );
    }
  }

  const now = new Date().toISOString();
  const prev = input.id ? await db.refacciones.get(input.id) : undefined;

  const record: Refaccion = {
    id: input.id ?? generateId(),
    codigo: cleanCode,
    nombre: cleanName,
    categoria_o_modelo: input.categoria_o_modelo?.trim() || null,
    stock_actual: input.stock_actual ?? prev?.stock_actual ?? 0,
    stock_minimo: input.stock_minimo ?? prev?.stock_minimo ?? 2,
    precio_venta:
      input.precio_venta !== undefined ? input.precio_venta : (prev?.precio_venta ?? null),
    costo_unitario:
      input.costo_unitario !== undefined
        ? input.costo_unitario
        : (prev?.costo_unitario ?? null),
    activo: input.activo ?? prev?.activo ?? true,
    updated_at: now
  };

  await db.refacciones.put(record);
  await enqueueForCloudSync('upsert_refaccion', { record });
  return record;
}

export async function darDeBajaRefaccion(id: string): Promise<void> {
  const ref = await db.refacciones.get(id);
  if (!ref) return;
  const updated: Refaccion = {
    ...ref,
    activo: false,
    updated_at: new Date().toISOString()
  };
  await db.refacciones.put(updated);
  await enqueueForCloudSync('upsert_refaccion', { record: updated });
}

export async function registrarMovimiento(input: RegistrarMovimientoInput): Promise<{
  movimiento: Movimiento;
  alertasStockNegativo: string[];
}> {
  const now = new Date().toISOString();
  const movId = generateId();
  const alertasStockNegativo: string[] = [];

  const montoManoObra = input.tipo === 'servicio' ? Number(input.monto_mano_obra ?? 0) : 0;
  const montoRefacciones =
    input.tipo === 'gasto'
      ? 0
      : input.items.reduce((acc, it) => acc + it.cantidad * it.precio_unitario_cobrado, 0);

  const total =
    input.tipo === 'gasto'
      ? Number(input.total_manual ?? 0)
      : Number((montoManoObra + montoRefacciones).toFixed(2));

  if (total <= 0 && input.items.length === 0) {
    throw new Error('Ingresa al menos una refacción o un monto mayor a $0.');
  }

  const movRecord: Movimiento = {
    id: movId,
    tipo: input.tipo,
    estado: 'activo',
    descripcion_servicio: input.descripcion_servicio?.trim() || null,
    monto_mano_obra: montoManoObra,
    monto_refacciones: montoRefacciones,
    total,
    metodo_pago: input.metodo_pago,
    monto_efectivo: Number(input.monto_efectivo.toFixed(2)),
    monto_transferencia: Number(input.monto_transferencia.toFixed(2)),
    fecha_hora: now,
    notas: input.notas?.trim() || null,
    cancelado_en: null,
    motivo_cancelacion: null
  };

  const detailRecords: MovimientoRefaccion[] = [];
  const nuevasCatalogadas: Refaccion[] = [];

  await db.transaction(
    'rw',
    [db.refacciones, db.movimientos, db.movimiento_refacciones],
    async () => {
      await db.movimientos.add(movRecord);

      for (const item of input.items) {
        let refId = item.refaccion_id;

        if (!refId && item.guardar_en_catalogo) {
          const newRef: Refaccion = {
            id: generateId(),
            codigo: null,
            nombre: item.nombre_snapshot.trim(),
            categoria_o_modelo: item.categoria_catalogo || 'General',
            stock_actual: 0,
            stock_minimo: 1,
            precio_venta: item.precio_unitario_cobrado,
            costo_unitario: item.costo_unitario_snapshot,
            activo: true,
            updated_at: now
          };
          await db.refacciones.add(newRef);
          nuevasCatalogadas.push(newRef);
          refId = newRef.id;
        }

        const det: MovimientoRefaccion = {
          id: generateId(),
          movimiento_id: movId,
          refaccion_id: refId,
          nombre_snapshot: item.nombre_snapshot.trim(),
          cantidad: item.cantidad,
          precio_unitario_cobrado: item.precio_unitario_cobrado,
          costo_unitario_snapshot: item.costo_unitario_snapshot
        };
        await db.movimiento_refacciones.add(det);
        detailRecords.push(det);

        if (refId) {
          const existingRef = await db.refacciones.get(refId);
          if (existingRef) {
            const fueCreadaAlVuelo = nuevasCatalogadas.some((n) => n.id === refId);
            const nuevoStock = fueCreadaAlVuelo
              ? 0
              : Number((existingRef.stock_actual - item.cantidad).toFixed(2));

            await db.refacciones.update(refId, {
              stock_actual: nuevoStock,
              updated_at: now
            });

            if (!fueCreadaAlVuelo && nuevoStock < 0) {
              alertasStockNegativo.push(`${existingRef.nombre} (${nuevoStock})`);
            }
          }
        }
      }
    }
  );

  for (const nueva of nuevasCatalogadas) {
    await enqueueForCloudSync('upsert_refaccion', { record: nueva });
  }

  await enqueueForCloudSync('registrar_movimiento', {
    movimiento: movRecord,
    items: detailRecords
  });

  return { movimiento: movRecord, alertasStockNegativo };
}

export async function cancelarMovimiento(
  movimientoId: string,
  motivo = 'Anulado desde Mi Corte'
): Promise<void> {
  const now = new Date().toISOString();

  await db.transaction(
    'rw',
    [db.movimientos, db.movimiento_refacciones, db.refacciones],
    async () => {
      const mov = await db.movimientos.get(movimientoId);
      if (!mov || mov.estado === 'cancelado') return;

      await db.movimientos.update(movimientoId, {
        estado: 'cancelado',
        cancelado_en: now,
        motivo_cancelacion: motivo
      });

      const items = await db.movimiento_refacciones
        .where('movimiento_id')
        .equals(movimientoId)
        .toArray();

      for (const item of items) {
        if (item.refaccion_id) {
          const ref = await db.refacciones.get(item.refaccion_id);
          if (ref) {
            await db.refacciones.update(ref.id, {
              stock_actual: Number((ref.stock_actual + item.cantidad).toFixed(2)),
              updated_at: now
            });
          }
        }
      }
    }
  );

  await enqueueForCloudSync('cancelar_movimiento', {
    movimiento_id: movimientoId,
    motivo
  });
}

export async function registrarResurtido(
  input: RegistrarResurtidoInput
): Promise<Resurtido> {
  if (input.cantidad_agregada === 0) {
    throw new Error('La cantidad debe ser distinta de 0.');
  }

  const now = new Date().toISOString();
  const resRecord: Resurtido = {
    id: generateId(),
    refaccion_id: input.refaccion_id,
    tipo: input.tipo,
    cantidad_agregada: Number(input.cantidad_agregada.toFixed(2)),
    costo_total: input.tipo === 'compra' ? input.costo_total : null,
    metodo_pago: input.tipo === 'compra' ? input.metodo_pago : null,
    fecha_hora: now,
    notas: input.notas?.trim() || null
  };

  await db.transaction('rw', [db.refacciones, db.resurtidos], async () => {
    const ref = await db.refacciones.get(input.refaccion_id);
    if (!ref) throw new Error('Refacción no encontrada.');

    await db.resurtidos.add(resRecord);

    const updates: Partial<Refaccion> = {
      stock_actual: Number((ref.stock_actual + input.cantidad_agregada).toFixed(2)),
      updated_at: now
    };

    if (input.nuevo_costo_unitario !== undefined && input.nuevo_costo_unitario !== null) {
      updates.costo_unitario = input.nuevo_costo_unitario;
    }
    if (input.nuevo_precio_venta !== undefined && input.nuevo_precio_venta !== null) {
      updates.precio_venta = input.nuevo_precio_venta;
    }

    await db.refacciones.update(ref.id, updates);
  });

  await enqueueForCloudSync('registrar_resurtido', {
    resurtido: resRecord,
    nuevo_costo_unitario: input.nuevo_costo_unitario ?? null,
    nuevo_precio_venta: input.nuevo_precio_venta ?? null
  });

  return resRecord;
}

// ============================================================================
// MOTOR DE SINCRONIZACIÓN HACIA API RENDER + NEON POSTGRESQL
// ============================================================================
let isFlushing = false;

export async function flushSyncQueue(): Promise<{ synced: number; errors: number }> {
  if (isFlushing || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return { synced: 0, errors: 0 };
  }

  const health = await checkApiHealth();
  if (!health.ok || !health.dbConnected) {
    return { synced: 0, errors: 0 };
  }

  isFlushing = true;
  let synced = 0;
  let errors = 0;

  try {
    const pending = await db.sync_queue.orderBy('id').toArray();

    for (const item of pending) {
      try {
        if (item.action === 'upsert_refaccion') {
          await apiRequest('/api/refacciones', {
            method: 'POST',
            body: JSON.stringify(item.payload.record)
          });
        } else if (item.action === 'registrar_movimiento') {
          await apiRequest('/api/movimientos', {
            method: 'POST',
            body: JSON.stringify({
              movimiento: item.payload.movimiento,
              items: item.payload.items
            })
          });
        } else if (item.action === 'cancelar_movimiento') {
          const movId = String(item.payload.movimiento_id);
          await apiRequest(`/api/movimientos/${movId}/cancelar`, {
            method: 'POST',
            body: JSON.stringify({ motivo: item.payload.motivo })
          });
        } else if (item.action === 'registrar_resurtido') {
          await apiRequest('/api/resurtidos', {
            method: 'POST',
            body: JSON.stringify(item.payload)
          });
        }

        if (item.id !== undefined) {
          await db.sync_queue.delete(item.id);
        }
        synced++;
      } catch (err) {
        errors++;
        const msg = err instanceof Error ? err.message : 'Error de sincronización';
        if (item.id !== undefined) {
          await db.sync_queue.update(item.id, { last_error: msg });
        }
      }
    }
  } finally {
    isFlushing = false;
  }

  return { synced, errors };
}

interface SyncResponsePayload {
  refacciones: Refaccion[];
  movimientos: Movimiento[];
  movimiento_refacciones: MovimientoRefaccion[];
  resurtidos: Resurtido[];
}

/**
 * Descarga el estado consolidado desde Neon PostgreSQL una vez que la cola
 * local haya sido vaciada.
 */
export async function pullFromCloud(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;

  const health = await checkApiHealth();
  if (!health.ok || !health.dbConnected) return false;

  await flushSyncQueue();
  const remainingQueue = await db.sync_queue.count();
  if (remainingQueue > 0) return false;

  const remote = await apiRequest<SyncResponsePayload>('/api/sync');

  await db.transaction(
    'rw',
    [db.refacciones, db.movimientos, db.movimiento_refacciones, db.resurtidos],
    async () => {
      await db.refacciones.clear();
      await db.refacciones.bulkPut(
        remote.refacciones.map((r) => ({
          ...r,
          stock_actual: Number(r.stock_actual),
          stock_minimo: Number(r.stock_minimo),
          precio_venta: r.precio_venta !== null ? Number(r.precio_venta) : null,
          costo_unitario: r.costo_unitario !== null ? Number(r.costo_unitario) : null
        }))
      );

      await db.movimientos.clear();
      await db.movimientos.bulkPut(
        remote.movimientos.map((m) => ({
          ...m,
          monto_mano_obra: Number(m.monto_mano_obra),
          monto_refacciones: Number(m.monto_refacciones),
          total: Number(m.total),
          monto_efectivo: Number(m.monto_efectivo),
          monto_transferencia: Number(m.monto_transferencia)
        }))
      );

      await db.movimiento_refacciones.clear();
      await db.movimiento_refacciones.bulkPut(
        remote.movimiento_refacciones.map((d) => ({
          ...d,
          cantidad: Number(d.cantidad),
          precio_unitario_cobrado: Number(d.precio_unitario_cobrado),
          costo_unitario_snapshot:
            d.costo_unitario_snapshot !== null
              ? Number(d.costo_unitario_snapshot)
              : null
        }))
      );

      await db.resurtidos.clear();
      await db.resurtidos.bulkPut(
        remote.resurtidos.map((rs) => ({
          ...rs,
          cantidad_agregada: Number(rs.cantidad_agregada),
          costo_total: rs.costo_total !== null ? Number(rs.costo_total) : null
        }))
      );
    }
  );

  return true;
}

// Alias de compatibilidad
export const pullFromSupabase = pullFromCloud;

// ============================================================================
// DATOS SEMILLA REALISTAS DE TALLER DE MOTOS
// ============================================================================
export async function cargarCatalogoEjemploTaller(): Promise<number> {
  const existing = await db.refacciones.count();
  if (existing > 0) return 0;

  const ejemplos: CrearRefaccionInput[] = [
    {
      codigo: '7501023498121',
      nombre: 'Aceite Motul 3000 20W50 1L',
      categoria_o_modelo: 'Aceites y Químicos',
      stock_actual: 8,
      stock_minimo: 4,
      costo_unitario: 125,
      precio_venta: 185
    },
    {
      codigo: '087295145494',
      nombre: 'Bujía NGK CR7HSA',
      categoria_o_modelo: 'Afinación',
      stock_actual: 2,
      stock_minimo: 5,
      costo_unitario: 42,
      precio_venta: 80
    },
    {
      codigo: '087295121283',
      nombre: 'Bujía NGK D8EA (FT125 / Cargo)',
      categoria_o_modelo: 'Afinación',
      stock_actual: 0,
      stock_minimo: 4,
      costo_unitario: 38,
      precio_venta: 75
    },
    {
      codigo: null,
      nombre: 'Balata Trasera Tambor Italika FT125 / FT150',
      categoria_o_modelo: 'Frenos y Balatas',
      stock_actual: 1,
      stock_minimo: 3,
      costo_unitario: 55,
      precio_venta: 120
    },
    {
      codigo: null,
      nombre: 'Chicote de Acelerador Italika 125Z / FT150',
      categoria_o_modelo: 'Chicotes y Mandos',
      stock_actual: 4,
      stock_minimo: 2,
      costo_unitario: 35,
      precio_venta: 85
    },
    {
      codigo: null,
      nombre: 'Cámara 2.75 / 3.00 - 18 Reforzada',
      categoria_o_modelo: 'Llantas y Cámaras',
      stock_actual: 2,
      stock_minimo: 3,
      costo_unitario: 75,
      precio_venta: 145
    },
    {
      codigo: '7506110602117',
      nombre: 'Limpiador de Carburador (Carbuklin)',
      categoria_o_modelo: 'Aceites y Químicos',
      stock_actual: 5,
      stock_minimo: 2,
      costo_unitario: 52,
      precio_venta: 95
    },
    {
      codigo: null,
      nombre: 'Foco Faro Principal LED H4 / BA20D',
      categoria_o_modelo: 'Eléctrico y Focos',
      stock_actual: 3,
      stock_minimo: 2,
      costo_unitario: 65,
      precio_venta: 150
    }
  ];

  for (const item of ejemplos) {
    await upsertRefaccion(item);
  }
  return ejemplos.length;
}

// ============================================================================
// EXPORTAR RESPALDO EN CSV / EXCEL
// ============================================================================
export async function descargarRespaldoCSV(): Promise<void> {
  const [refs, movs] = await Promise.all([
    db.refacciones.toArray(),
    db.movimientos.orderBy('fecha_hora').reverse().toArray()
  ]);

  const escapeCsv = (val: unknown) => {
    const str = val === null || val === undefined ? '' : String(val);
    return `"${str.replace(/"/g, '""')}"`;
  };

  const invHeader = [
    'ID',
    'Codigo',
    'Nombre',
    'Categoria_o_Modelo',
    'Stock_Actual',
    'Stock_Minimo',
    'Costo_Unitario',
    'Precio_Venta',
    'Activo'
  ].join(',');

  const invRows = refs.map((r) =>
    [
      r.id,
      r.codigo ?? '',
      r.nombre,
      r.categoria_o_modelo ?? '',
      r.stock_actual,
      r.stock_minimo,
      r.costo_unitario ?? '',
      r.precio_venta ?? '',
      r.activo ? 'SI' : 'NO'
    ]
      .map(escapeCsv)
      .join(',')
  );

  const movHeader = [
    'ID',
    'Fecha_Hora',
    'Tipo',
    'Estado',
    'Descripcion',
    'Mano_Obra',
    'Refacciones',
    'Total',
    'Metodo_Pago',
    'Efectivo',
    'Transferencia',
    'Notas'
  ].join(',');

  const movRows = movs.map((m) =>
    [
      m.id,
      m.fecha_hora,
      m.tipo,
      m.estado,
      m.descripcion_servicio ?? '',
      m.monto_mano_obra,
      m.monto_refacciones,
      m.total,
      m.metodo_pago,
      m.monto_efectivo,
      m.monto_transferencia,
      m.notas ?? ''
    ]
      .map(escapeCsv)
      .join(',')
  );

  const content = [
    '\uFEFF=== INVENTARIO DE REFACCIONES ===',
    invHeader,
    ...invRows,
    '',
    '=== HISTORIAL DE MOVIMIENTOS ===',
    movHeader,
    ...movRows
  ].join('\r\n');

  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const today = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `respaldo-taller-motos-${today}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
