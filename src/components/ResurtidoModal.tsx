import React, { useEffect, useState } from 'react';
import { Banknote, PackagePlus, ScanLine, Smartphone, X } from 'lucide-react';
import type { MetodoPagoSimple, Refaccion, TipoResurtido } from '../types/models';
import { registrarResurtido } from '../db/repository';
import { formatMXN, formatQty } from '../lib/format';
import { hapticTap, useModalBackHandler } from '../hooks/useModalBackHandler';

interface ResurtidoModalProps {
  isOpen: boolean;
  refaccion: Refaccion | null;
  onClose: () => void;
  onSaved?: (scanNext?: boolean) => void;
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

  useModalBackHandler(isOpen && Boolean(refaccion), onClose);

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

  const saveResurtido = async (scanNext: boolean) => {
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
      hapticTap(25);
      onSaved?.(scanNext);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al registrar entrada');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveResurtido(false);
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-xs p-0 sm:p-4">
      <form
        onSubmit={handleSubmit}
        className="animate-sheet-up w-full max-w-md max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl overflow-hidden"
      >
        <div className="sm:hidden carbon-header pt-2 flex justify-center shrink-0">
          <span className="h-1.5 w-11 rounded-full bg-white/25" />
        </div>

        <div className="flex items-center justify-between carbon-header px-5 py-3.5 text-white border-b border-white/10 shrink-0">
          <div className="min-w-0 pr-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-amber-400 block">
              Entrada / Ajuste de Inventario
            </span>
            <h2 className="text-base sm:text-lg font-black leading-tight truncate">
              {refaccion.nombre}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-11 w-11 rounded-xl bg-white/10 hover:bg-white/18 flex items-center justify-center text-white shrink-0"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between rounded-2xl bg-slate-100 border border-slate-200 px-4 py-2.5 text-sm">
            <span className="font-bold text-slate-600">Nuevo stock proyectado:</span>
            <span className="font-black text-base tabular-nums text-slate-900">
              {formatQty(refaccion.stock_actual)} →{' '}
              <span className="text-emerald-700">
                {formatQty(
                  refaccion.stock_actual + (Number.isNaN(numCantidad) ? 0 : numCantidad)
                )}
              </span>
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1.5">
            <button
              type="button"
              onClick={() => setTipo('compra')}
              className={`min-h-11 rounded-xl font-black text-xs sm:text-sm transition ${
                tipo === 'compra'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-700 hover:bg-slate-200'
              }`}
            >
              Compra / Surtido
            </button>
            <button
              type="button"
              onClick={() => setTipo('ajuste')}
              className={`min-h-11 rounded-xl font-black text-xs sm:text-sm transition ${
                tipo === 'ajuste'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-700 hover:bg-slate-200'
              }`}
            >
              Ajuste Físico
            </button>
          </div>

          {error && (
            <div className="rounded-xl bg-red-50 border-2 border-red-300 p-3 text-xs sm:text-sm font-extrabold text-red-800">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
              {tipo === 'compra'
                ? 'Cantidad de piezas recibidas'
                : 'Diferencia a sumar o restar (ej. -1 o 3)'}
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="any"
              required
              value={cantidad}
              onChange={(e) => setCantidad(e.target.value)}
              className="w-full min-h-14 px-4 rounded-2xl border-2 border-slate-300 text-2xl font-black tabular-nums text-center focus:border-orange-500 focus:outline-none"
            />
            <div className="grid grid-cols-4 gap-2 mt-2">
              {[1, 2, 5, 10].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => addQuickQty(n)}
                  className="min-h-11 rounded-xl bg-slate-100 border border-slate-200 font-black text-xs sm:text-sm text-slate-800 active:scale-95"
                >
                  +{n}
                </button>
              ))}
            </div>
          </div>

          {tipo === 'compra' && (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    Costo Total Lote ($)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    value={costoTotal}
                    onChange={(e) => setCostoTotal(e.target.value)}
                    placeholder="Pagado"
                    className="w-full min-h-12 px-3 rounded-xl border-2 border-slate-300 font-bold tabular-nums focus:border-slate-900 focus:outline-none"
                  />
                  {costoUnitarioCalculado !== null && (
                    <p className="text-[11px] font-bold text-slate-500 mt-1 tabular-nums">
                      Unitario: {formatMXN(costoUnitarioCalculado)}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-emerald-900 mb-1">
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
                    className="w-full min-h-12 px-3 rounded-xl border-2 border-emerald-400 font-black tabular-nums focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                  ¿De dónde se pagó este surtido hoy?
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setMetodoPago('efectivo')}
                    className={`min-h-12 rounded-xl border-2 font-extrabold text-xs px-2 flex flex-col items-center justify-center gap-0.5 ${
                      metodoPago === 'efectivo'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    <Banknote className="h-4 w-4 text-emerald-600" />
                    <span>Efectivo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMetodoPago('transferencia')}
                    className={`min-h-12 rounded-xl border-2 font-extrabold text-xs px-2 flex flex-col items-center justify-center gap-0.5 ${
                      metodoPago === 'transferencia'
                        ? 'border-blue-600 bg-blue-50 text-blue-950'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    <Smartphone className="h-4 w-4 text-blue-600" />
                    <span>Banco</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMetodoPago('ninguno')}
                    className={`min-h-12 rounded-xl border-2 font-extrabold text-xs px-2 flex items-center justify-center text-center leading-tight ${
                      metodoPago === 'ninguno'
                        ? 'border-slate-800 bg-slate-100 text-slate-900'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    No restar de hoy
                  </button>
                </div>
              </div>
            </>
          )}

          <input
            type="text"
            value={notas}
            onChange={(e) => setNotas(e.target.value)}
            placeholder="Nota opcional (proveedor, factura, conteo...)"
            className="w-full min-h-12 px-3.5 rounded-xl border border-slate-300 text-sm font-semibold focus:border-slate-900 focus:outline-none"
          />
        </div>

        {/* Pie fijo para teclado móvil */}
        <div className="shrink-0 border-t border-slate-200 bg-white px-4 py-3 pb-[max(0.85rem,env(safe-area-inset-bottom))] flex items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => void saveResurtido(true)}
            className="min-h-13 px-3.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 active:scale-95 disabled:opacity-50"
            title="Guardar y escanear siguiente producto"
          >
            <ScanLine className="h-4 w-4 text-orange-400 shrink-0" />
            <span>+ Escanear otra</span>
          </button>

          <button
            type="submit"
            disabled={saving}
            className="flex-1 min-h-13 rounded-2xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-sm sm:text-base flex items-center justify-center gap-2 shadow-md active:scale-[0.99] disabled:opacity-50"
          >
            <PackagePlus className="h-5 w-5 shrink-0" />
            <span>{saving ? 'Guardando...' : 'Confirmar Entrada'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
