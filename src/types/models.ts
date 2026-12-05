export type TipoMovimiento = 'venta' | 'servicio' | 'gasto';
export type EstadoMovimiento = 'activo' | 'cancelado';
export type MetodoPago = 'efectivo' | 'transferencia' | 'mixto';
export type MetodoPagoSimple = 'efectivo' | 'transferencia';
export type TipoResurtido = 'compra' | 'ajuste';

export interface Refaccion {
  id: string;
  codigo: string | null;
  nombre: string;
  categoria_o_modelo: string | null;
  stock_actual: number;
  stock_minimo: number;
  precio_venta: number | null;
  costo_unitario: number | null;
  activo: boolean;
  updated_at: string;
}

export interface Movimiento {
  id: string;
  tipo: TipoMovimiento;
  estado: EstadoMovimiento;
  descripcion_servicio: string | null;
  monto_mano_obra: number;
  monto_refacciones: number;
  total: number;
  metodo_pago: MetodoPago;
  monto_efectivo: number;
  monto_transferencia: number;
  fecha_hora: string;
  notas: string | null;
  cancelado_en?: string | null;
  motivo_cancelacion?: string | null;
}

export interface MovimientoRefaccion {
  id: string;
  movimiento_id: string;
  refaccion_id: string | null;
  nombre_snapshot: string;
  cantidad: number;
  precio_unitario_cobrado: number;
  costo_unitario_snapshot: number | null;
}

export interface Resurtido {
  id: string;
  refaccion_id: string;
  tipo: TipoResurtido;
  cantidad_agregada: number;
  costo_total: number | null;
  metodo_pago: MetodoPagoSimple | null;
  fecha_hora: string;
  notas: string | null;
}

export interface SyncQueueItem {
  id?: number;
  action:
    | 'upsert_refaccion'
    | 'registrar_movimiento'
    | 'cancelar_movimiento'
    | 'registrar_resurtido';
  payload: Record<string, unknown>;
  created_at: string;
  last_error?: string | null;
}

export interface ItemCarrito {
  uid: string;
  refaccion_id: string | null;
  nombre: string;
  codigo: string | null;
  cantidad: number;
  precio_unitario: number;
  costo_unitario: number | null;
  stock_disponible: number | null;
}

export const CATEGORIAS_RAPIDAS = [
  'Afinación',
  'Aceites y Químicos',
  'Eléctrico y Focos',
  'Frenos y Balatas',
  'Llantas y Cámaras',
  'Chicotes y Mandos',
  'Transmisión / Kit Arrastre',
  'Motor y Empaques',
  'General'
] as const;

export const SERVICIOS_FRECUENTES = [
  'Afinación completa',
  'Cambio de aceite',
  'Cambio de balatas',
  'Parchado / Cámara',
  'Revisión eléctrica',
  'Ajuste de cadena / frenos',
  'Limpieza de carburador',
  'Cambio de kit de arrastre'
] as const;
