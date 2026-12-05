import React, { useEffect, useState } from 'react';
import {
  Barcode,
  Camera,
  Check,
  Minus,
  Plus,
  QrCode,
  Save,
  Sparkles,
  Trash2,
  X
} from 'lucide-react';
import { CATEGORIAS_RAPIDAS, type Refaccion } from '../types/models';
import { darDeBajaRefaccion, upsertRefaccion } from '../db/repository';
import { formatMXN } from '../lib/format';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { playScanBeep, useUsbBarcodeScanner } from '../hooks/useUsbBarcodeScanner';

interface RefaccionFormModalProps {
  isOpen: boolean;
  initialData?: Refaccion | null;
  prefilledCode?: string | null;
  prefilledName?: string | null;
  onClose: () => void;
  onSaved: (saved: Refaccion) => void;
}

export const RefaccionFormModal: React.FC<RefaccionFormModalProps> = ({
  isOpen,
  initialData,
  prefilledCode,
  prefilledName,
  onClose,
  onSaved
}) => {
  const isEditing = Boolean(initialData);

  const [nombre, setNombre] = useState('');
  const [codigo, setCodigo] = useState('');
  const [categoria, setCategoria] = useState('');
  const [precioVenta, setPrecioVenta] = useState('');
  const [costoUnitario, setCostoUnitario] = useState('');
  const [stockActual, setStockActual] = useState('1');
  const [stockMinimo, setStockMinimo] = useState('2');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    if (initialData) {
      setNombre(initialData.nombre);
      setCodigo(initialData.codigo ?? '');
      setCategoria(initialData.categoria_o_modelo ?? '');
      setPrecioVenta(initialData.precio_venta !== null ? String(initialData.precio_venta) : '');
      setCostoUnitario(
        initialData.costo_unitario !== null ? String(initialData.costo_unitario) : ''
      );
      setStockActual(String(initialData.stock_actual));
      setStockMinimo(String(initialData.stock_minimo));
    } else {
      setNombre(prefilledName ?? '');
      setCodigo(prefilledCode ?? '');
      setCategoria('');
      setPrecioVenta('');
      setCostoUnitario('');
      setStockActual('1');
      setStockMinimo('2');
    }
  }, [isOpen, initialData, prefilledCode, prefilledName]);

  // Permite disparar el lector láser USB con esta ventana abierta y llenar el código directo
  useUsbBarcodeScanner(
    (scanned) => {
      playScanBeep();
      setCodigo(scanned);
    },
    isOpen && !scannerOpen
  );

  if (!isOpen) return null;

  const numVenta = precioVenta.trim() !== '' ? Number(precioVenta) : null;
  const numCosto = costoUnitario.trim() !== '' ? Number(costoUnitario) : null;
  const gananciaPorPieza =
    numVenta !== null && numCosto !== null && !Number.isNaN(numVenta - numCosto)
      ? numVenta - numCosto
      : null;

  const generarCodigoInterno = () => {
    const random4 = Math.floor(1000 + Math.random() * 9000);
    setCodigo(`REF-${random4}`);
  };

  const adjustStock = (delta: number) => {
    const current = Number(stockActual || 0);
    const next = Math.max(0, Number((current + delta).toFixed(2)));
    setStockActual(String(next));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const saved = await upsertRefaccion({
        id: initialData?.id,
        nombre,
        codigo: codigo.trim() || null,
        categoria_o_modelo: categoria.trim() || null,
        precio_venta: numVenta,
        costo_unitario: numCosto,
        stock_actual: Number(stockActual || 0),
        stock_minimo: Number(stockMinimo || 0)
      });
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al guardar la refacción');
    } finally {
      setSaving(false);
    }
  };

  const handleDeactivate = async () => {
    if (!initialData) return;
    if (!window.confirm(`¿Quitar "${initialData.nombre}" de la lista de refacciones?`)) return;
    await darDeBajaRefaccion(initialData.id);
    onClose();
  };

  return (
    <>
      <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-xs p-0 sm:p-4">
        <div className="w-full max-w-xl max-h-[94vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl overflow-hidden">
          {/* Cabecera */}
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 bg-slate-50">
            <div>
              <h2 className="text-lg sm:text-xl font-black text-slate-900">
                {isEditing ? 'Editar Refacción' : 'Registrar Refacción'}
              </h2>
              <p className="text-xs font-semibold text-slate-500">
                Puedes registrarla con código QR, código de barras o sin código
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-2xl bg-white border border-slate-200 p-2 text-slate-700 hover:bg-slate-100"
            >
              <X className="h-6 w-6" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="overflow-y-auto p-5 space-y-5">
            {error && (
              <div className="rounded-2xl bg-red-50 border-2 border-red-300 p-3.5 text-sm font-bold text-red-800">
                {error}
              </div>
            )}

            {/* PASO 1: CÓDIGO QR O DE BARRAS (MUY VISIBLE Y EXPLICADO) */}
            <div className="rounded-2xl bg-slate-50 border-2 border-slate-200 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="h-6 w-6 rounded-full bg-orange-500 text-white text-xs font-black flex items-center justify-center">
                    1
                  </span>
                  <span className="font-extrabold text-sm text-slate-900">
                    Código QR o Código de Barras
                  </span>
                </div>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                  Opcional
                </span>
              </div>

              {codigo.trim() ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50 border-2 border-emerald-400 px-3.5 py-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <Check className="h-5 w-5 text-emerald-600 shrink-0" />
                    <div className="min-w-0">
                      <span className="block text-[11px] font-bold text-emerald-800">
                        Código asignado a esta pieza:
                      </span>
                      <span className="font-mono font-black text-sm text-slate-900 break-all">
                        {codigo}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setScannerOpen(true)}
                      className="px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-xs font-extrabold text-emerald-900"
                    >
                      Re-escanear
                    </button>
                    <button
                      type="button"
                      onClick={() => setCodigo('')}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-bold text-slate-600"
                    >
                      Quitar
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={() => setScannerOpen(true)}
                    className="w-full min-h-13 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-sm flex items-center justify-center gap-2.5 shadow-xs active:scale-[0.99]"
                  >
                    <Camera className="h-5 w-5 text-orange-400" />
                    <span>Escanear QR o Código de Barras con Cámara</span>
                  </button>

                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <div className="absolute left-3 top-1/2 -translate-y-1/2 flex items-center gap-1 text-slate-400">
                        <QrCode className="h-4 w-4" />
                        <Barcode className="h-4 w-4" />
                      </div>
                      <input
                        type="text"
                        value={codigo}
                        onChange={(e) => setCodigo(e.target.value)}
                        placeholder="O escribe el código / déjalo vacío"
                        className="w-full min-h-11 pl-14 pr-3 rounded-xl bg-white border border-slate-300 text-sm font-semibold focus:border-slate-900 focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={generarCodigoInterno}
                      className="min-h-11 px-3 rounded-xl bg-white border border-slate-300 text-xs font-extrabold text-slate-700 hover:bg-slate-100 flex items-center gap-1 shrink-0"
                      title="Crear un código corto interno"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-orange-500" />
                      <span>Crear código</span>
                    </button>
                  </div>

                  <p className="text-xs text-slate-500 font-medium">
                    💡 Si la pieza viene suelta (ej. balata, chicote o empaque sin caja), déjalo vacío y la encontrarás por nombre.
                  </p>
                </div>
              )}
            </div>

            {/* PASO 2: NOMBRE Y CATEGORÍA */}
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <span className="h-6 w-6 rounded-full bg-orange-500 text-white text-xs font-black flex items-center justify-center">
                  2
                </span>
                <label className="font-extrabold text-sm text-slate-900">
                  Nombre de la pieza y para qué moto es *
                </label>
              </div>

              <input
                type="text"
                required
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Ej. Bujía NGK CR7HSA, Aceite Motul 20W50, Balata FT150..."
                className="w-full min-h-13 px-4 rounded-xl border-2 border-slate-300 font-bold text-slate-900 focus:border-orange-500 focus:outline-none"
              />

              <div>
                <p className="text-xs font-bold text-slate-600 mb-1.5">
                  Familia o modelo (toca una opción o escríbela):
                </p>
                <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1.5">
                  {CATEGORIAS_RAPIDAS.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoria(cat)}
                      className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-extrabold border transition ${
                        categoria === cat
                          ? 'bg-orange-500 text-white border-orange-500 shadow-2xs'
                          : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={categoria}
                  onChange={(e) => setCategoria(e.target.value)}
                  placeholder="Ej. Italika FT125 / 150, Honda Cargo, Eléctrico..."
                  className="w-full min-h-11 px-3.5 rounded-xl border border-slate-300 text-sm font-semibold focus:border-slate-900 focus:outline-none mt-1"
                />
              </div>
            </div>

            {/* PASO 3: PRECIO Y COSTO */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="h-6 w-6 rounded-full bg-orange-500 text-white text-xs font-black flex items-center justify-center">
                    3
                  </span>
                  <span className="font-extrabold text-sm text-slate-900">
                    Precio de Venta y Costo
                  </span>
                </div>
                {gananciaPorPieza !== null && gananciaPorPieza >= 0 && (
                  <span className="text-xs font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full tabular-nums">
                    Ganas +{formatMXN(gananciaPorPieza)} c/u
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-2xl bg-emerald-50/60 border-2 border-emerald-300 p-3">
                  <label className="block text-xs font-extrabold text-emerald-900 mb-1">
                    ¿En cuánto la vendes al cliente? ($)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    value={precioVenta}
                    onChange={(e) => setPrecioVenta(e.target.value)}
                    placeholder="Ej. 150"
                    className="w-full min-h-12 px-3 rounded-xl bg-white border border-emerald-300 font-black text-xl tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    ¿Cuánto te costó a ti? ($) <span className="text-slate-400">(Opcional)</span>
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    value={costoUnitario}
                    onChange={(e) => setCostoUnitario(e.target.value)}
                    placeholder="Ej. 90"
                    className="w-full min-h-12 px-3 rounded-xl bg-white border border-slate-300 font-extrabold text-xl tabular-nums text-slate-800 focus:border-slate-900 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* PASO 4: CANTIDAD ACTUAL Y ALERTA DE SURTIDO */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <span className="h-6 w-6 rounded-full bg-orange-500 text-white text-xs font-black flex items-center justify-center">
                  4
                </span>
                <span className="font-extrabold text-sm text-slate-900">
                  Existencias en estante
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3">
                  <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    ¿Cuántas piezas tienes ahorita?
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => adjustStock(-1)}
                      className="h-12 w-12 rounded-xl bg-white border border-slate-300 flex items-center justify-center active:bg-slate-200 shrink-0"
                    >
                      <Minus className="h-5 w-5" />
                    </button>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      value={stockActual}
                      onChange={(e) => setStockActual(e.target.value)}
                      className="w-full min-h-12 px-2 rounded-xl bg-white border border-slate-300 font-black text-xl text-center tabular-nums focus:border-slate-900 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => adjustStock(1)}
                      className="h-12 w-12 rounded-xl bg-white border border-slate-300 flex items-center justify-center active:bg-slate-200 shrink-0"
                    >
                      <Plus className="h-5 w-5" />
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl bg-amber-50/60 border border-amber-300 p-3">
                  <label className="block text-xs font-extrabold text-amber-950 mb-1.5">
                    Avisarme "Por Surtir" cuando queden:
                  </label>
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setStockMinimo(String(n))}
                        className={`flex-1 min-h-12 rounded-xl font-black text-sm border transition ${
                          Number(stockMinimo) === n
                            ? 'bg-amber-500 text-slate-950 border-amber-600'
                            : 'bg-white text-slate-700 border-amber-200'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      value={stockMinimo}
                      onChange={(e) => setStockMinimo(e.target.value)}
                      className="w-16 min-h-12 px-2 rounded-xl bg-white border border-amber-300 font-black text-center tabular-nums"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Botones de Acción */}
            <div className="pt-2 flex items-center gap-3">
              {isEditing && (
                <button
                  type="button"
                  onClick={() => void handleDeactivate()}
                  className="min-h-14 px-4 rounded-2xl border-2 border-red-200 bg-red-50 text-red-700 font-bold flex items-center gap-1.5 active:scale-95"
                  title="Eliminar refacción"
                >
                  <Trash2 className="h-5 w-5" />
                  <span className="hidden sm:inline text-xs">Dar de baja</span>
                </button>
              )}
              <button
                type="submit"
                disabled={saving}
                className="flex-1 min-h-14 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-base flex items-center justify-center gap-2 shadow-lg active:scale-[0.99] disabled:opacity-50"
              >
                <Save className="h-5 w-5" />
                <span>{saving ? 'Guardando...' : 'Guardar Refacción'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      <BarcodeScannerModal
        isOpen={scannerOpen}
        title="Leer QR o Código de Barras"
        subtitle="Escanea la caja o etiqueta para guardarlo en esta pieza"
        onClose={() => setScannerOpen(false)}
        onDetected={(scanned) => {
          setCodigo(scanned);
          setScannerOpen(false);
        }}
      />
    </>
  );
};
