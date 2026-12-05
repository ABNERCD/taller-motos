import Dexie, { type Table } from 'dexie';
import type {
  Movimiento,
  MovimientoRefaccion,
  Refaccion,
  Resurtido,
  SyncQueueItem
} from '../types/models';

export class TallerDatabase extends Dexie {
  refacciones!: Table<Refaccion, string>;
  movimientos!: Table<Movimiento, string>;
  movimiento_refacciones!: Table<MovimientoRefaccion, string>;
  resurtidos!: Table<Resurtido, string>;
  sync_queue!: Table<SyncQueueItem, number>;

  constructor() {
    super('TallerMotosDB');
    this.version(1).stores({
      refacciones: 'id, codigo, nombre, categoria_o_modelo, stock_actual, activo, updated_at',
      movimientos: 'id, tipo, estado, metodo_pago, fecha_hora',
      movimiento_refacciones: 'id, movimiento_id, refaccion_id',
      resurtidos: 'id, refaccion_id, tipo, fecha_hora',
      sync_queue: '++id, action, created_at'
    });
  }
}

export const db = new TallerDatabase();
