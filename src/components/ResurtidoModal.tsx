import React, { useEffect, useState } from 'react';
import { PackagePlus, X } from 'lucide-react';
import type { MetodoPagoSimple, Refaccion, TipoResurtido } from '../types/models';
import { registrarResurtido } from '../db/repository';
import { formatMXN, formatQty } from '../lib/format';

interface ResurtidoModalProps {
  isOpen: boolean;
  refaccion: Refaccion | null;
  onClose: () => void;
  onSaved?: () => void;
}

export const ResurtidoModal: React.FC<ResurtidoModalProps> = ({
  isOpen,
  refaccion,
  onClose,
  onSaved
}) => {
  const [tipo, setTipo] = useState<TipoResurtido>('compra');
  const [cantidad, setCantidad] = useState('1');
  const [costoTotal, setCostoTotal] = useState('');
  const [precioVenta, setPrecioVenta] = useState('');
  const [metodoPago, setMetodoPago] = useState<MetodoPagoSimple | 'ninguno'>('efectivo');
  const [notas, setNotas] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !refaccion) return;
    setTipo('compra');
    const sugerido = Math.max(1, refaccion.stock_minimo * 2 - refaccion.stock_actual);
    const cantInicial = Number.isFinite(sugerido) && sugerido > 0 ? sugerido : 2;
    setCantidad(String(cantInicial));
    setCostoTotal(
      refaccion.costo_unitario !== null
        ? String(Number((refaccion.costo_unitario * cantInicial).toFixed(2)))
        : ''
    );
    setPrecioVenta(refaccion.precio_venta !== null ? String(refaccion.precio_venta) : '');
    setMetodoPago('efectivo');
    setNotas('');
    setError(null);
  }, [isOpen, refaccion]);

  if (!isOpen || !refaccion) return null;

  const numCantidad = Number(cantidad || 0);
  const numCostoTotal = costoTotal.trim() !== '' ? Number(costoTotal) : null;
  const costoUnitarioCalculado =
    tipo === 'compra' && numCostoTotal !== null && numCantidad > 0
      ? Number((numCostoTotal / numCantidad).toFixed(2))
      : null;

  const addQuickQty = (delta: number) => {
    const next = Math.max(tipo === 'compra' ? 1 : -999, Number(cantidad || 0) + delta);
    setCantidad(String(next));
    if (tipo === 'compra' && refaccion.costo_unitario !== null && next > 0) {
      setCostoTotal(String(Number((refaccion.costo_unitario * next).toFixed(2))));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!numCantidad || Number.isNaN(numCantidad)) {
      setError('Ingresa una cantidad válida distinta de 0.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await registrarResurtido({
        refaccion_id: refaccion.id,
        tipo,
        cantidad_agregada: numCantidad,
        costo_total: tipo === 'compra' ? numCostoTotal : null,
        nuevo_costo_unitario: costoUnitarioCalculado,
        nuevo_precio_venta: precioVenta.trim() !== '' ? Number(precioVenta) : null,
        metodo_pago: tipo === 'compra' && metodoPago !== 'ninguno' ? metodoPago : null,
        notas
      });
      onSaved?.();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al registrar entrada');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-slate-950/75 p-0 sm:p-4">
      <div className="w-full max-w-md max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-amber-600">
              Entrada / Ajuste de Stock
            </p>
            <h2 className="text-lg font-extrabold text-slate-900 leading-tight">
              {refaccion.nombre}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-100 p-2 text-slate-700"
          >
            <X className="h-6 w-6" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-5 space-y-4">
          <div className="flex items-center justify-between rounded-xl bg-slate-100 px-4 py-2.5 text-sm">
            <span className="font-semibold text-slate-600">Stock actual:</span>
            <span className="font-extrabold text-base tabular-nums text-slate-900">
              {formatQty(refaccion.stock_actual)} →{' '}
              <span className="text-emerald-700">
                {formatQty(refaccion.stock_actual + (Number.isNaN(numCantidad) ? 0 : numCantidad))}
              </span>
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setTipo('compra')}
              className={`min-h-11 rounded-lg font-bold text-sm transition ${
                tipo === 'compra'
                  ? 'bg-slate-900 text-white shadow'
                  : 'text-slate-700 hover:bg-slate-200'
              }`}
            >
              📦 Compra / Surtido
            </button>
            <button
              type="button"
              onClick={() => setTipo('ajuste')}
              className={`min-h-11 rounded-lg font-bold text-sm transition ${
                tipo === 'ajuste'
                  ? 'bg-slate-900 text-white shadow'
                  : 'text-slate-700 hover:bg-slate-200'
              }`}
            >
              ⚖️ Ajuste Físico
            </button>
          </div>

          {error && (
            <div className="rounded-xl bg-red-50 border-2 border-red-300 p-3 text-sm font-bold text-red-800">
              {error}
            </div>
          )}

          <div>
            <label className="block text-sm font-bold text-slate-800 mb-1">
              {tipo === 'compra' ? 'Piezas que entraron' : 'Cantidad a sumar o restar (ej. -1 o 3)'}
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="any"
              required
              value={cantidad}
              onChange={(e) => setCantidad(e.target.value)}
              className="w-full min-h-14 px-4 rounded-xl border-2 border-slate-300 text-2xl font-extrabold tabular-nums text-center focus:border-slate-900 focus:outline-none"
            />
            <div className="grid grid-cols-4 gap-2 mt-2">
              {[1, 2, 5, 10].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => addQuickQty(n)}
                  className="min-h-10 rounded-lg bg-slate-100 border border-slate-300 font-bold text-sm text-slate-800 active:bg-slate-200"
                >
                  +{n}
                </button>
              ))}
            </div>
          </div>

          {tipo === 'compra' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-bold text-slate-800 mb-1">
                    Costo Total Lote ($)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    value={costoTotal}
                    onChange={(e) => setCostoTotal(e.target.value)}
                    placeholder="Lo que pagaste"
                    className="w-full min-h-12 px-3 rounded-xl border-2 border-slate-300 font-bold tabular-nums focus:border-slate-900 focus:outline-none"
                  />
                  {costoUnitarioCalculado !== null && (
                    <p className="text-xs font-semibold text-slate-500 mt-1">
                      Sale a {formatMXN(costoUnitarioCalculado)} c/u
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-bold text-slate-800 mb-1">
                    Precio Venta c/u ($)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    value={precioVenta}
                    onChange={(e) => setPrecioVenta(e.target.value)}
                    placeholder="Público"
                    className="w-full min-h-12 px-3 rounded-xl border-2 border-emerald-400 font-bold tabular-nums focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-800 mb-1.5">
                  ¿Con qué dinero se pagó este surtido hoy?
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setMetodoPago('efectivo')}
                    className={`min-h-12 rounded-xl border-2 font-bold text-xs px-2 ${
                      metodoPago === 'efectivo'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    💵 Efectivo de caja
                  </button>
                  <button
                    type="button"
                    onClick={() => setMetodoPago('transferencia')}
                    className={`min-h-12 rounded-xl border-2 font-bold text-xs px-2 ${
                      metodoPago === 'transferencia'
                        ? 'border-blue-600 bg-blue-50 text-blue-900'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    📲 Transferencia
                  </button>
                  <button
                    type="button"
                    onClick={() => setMetodoPago('ninguno')}
                    className={`min-h-12 rounded-xl border-2 font-bold text-xs px-2 ${
                      metodoPago === 'ninguno'
                        ? 'border-slate-800 bg-slate-100 text-slate-900'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    No descontar hoy
                  </button>
                </div>
              </div>
            </>
          )}

          <div>
            <input
              type="text"
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              placeholder="Nota opcional (ej. Proveedor centro, conteo inicial...)"
              className="w-full min-h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-14 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold text-base flex items-center justify-center gap-2 shadow-md active:scale-[0.99]"
          >
            <PackagePlus className="h-5 w-5" />
            <span>{saving ? 'Actualizando...' : 'Confirmar Entrada'}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
