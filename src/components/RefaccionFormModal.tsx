import React, { useEffect, useRef, useState } from 'react';
import {
  Barcode,
  Check,
  Minus,
  Plus,
  Save,
  ScanLine,
  Sparkles,
  Trash2,
  X
} from 'lucide-react';
import { CATEGORIAS_RAPIDAS, type Refaccion } from '../types/models';
import { darDeBajaRefaccion, upsertRefaccion } from '../db/repository';
import { formatMXN } from '../lib/format';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { playScanBeep, useUsbBarcodeScanner } from '../hooks/useUsbBarcodeScanner';
import { hapticTap, useModalBackHandler } from '../hooks/useModalBackHandler';

interface RefaccionFormModalProps {
  isOpen: boolean;
  initialData?: Refaccion | null;
  prefilledCode?: string | null;
  prefilledName?: string | null;
  onClose: () => void;
  onSaved: (saved: Refaccion, scanNext?: boolean) => void;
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
  const nameInputRef = useRef<HTMLInputElement | null>(null);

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

  useModalBackHandler(isOpen, onClose);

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

      if (prefilledCode) {
        window.setTimeout(() => nameInputRef.current?.focus(), 120);
      }
    }
  }, [isOpen, initialData, prefilledCode, prefilledName]);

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

  const saveRecord = async (scanNext: boolean) => {
    if (!nombre.trim()) {
      setError('Escribe el nombre de la refacción.');
      nameInputRef.current?.focus();
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const saved = await upsertRefaccion({
        id: initialData?.id,
        nombre: nombre.trim(),
        codigo: codigo.trim() || null,
        categoria_o_modelo: categoria.trim() || null,
        precio_venta: numVenta,
        costo_unitario: numCosto,
        stock_actual: Number(stockActual || 0),
        stock_minimo: Number(stockMinimo || 0)
      });
      onSaved(saved, scanNext);
      hapticTap(25);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al guardar la refacción');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveRecord(false);
  };

  const handleDeactivate = async () => {
    if (!initialData) return;
    if (!window.confirm(`¿Dar de baja "${initialData.nombre}" del inventario activo?`)) return;
    await darDeBajaRefaccion(initialData.id);
    onClose();
  };

  return (
    <>
      <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-xs p-0 sm:p-4">
        <form
          onSubmit={handleSubmit}
          className="animate-sheet-up w-full max-w-xl max-h-[94dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl overflow-hidden"
        >
          {/* Barra superior móvil */}
          <div className="sm:hidden carbon-header pt-2 flex justify-center shrink-0">
            <span className="h-1.5 w-11 rounded-full bg-white/25" />
          </div>

          {/* Cabecera fija */}
          <div className="flex items-center justify-between carbon-header px-5 py-3.5 text-white border-b border-white/10 shrink-0">
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-black leading-tight">
                {isEditing ? 'Editar Refacción' : 'Alta de Refacción en Stock'}
              </h2>
              <p className="text-xs text-slate-300 mt-0.5 truncate">
                Escanea código de barras / QR o regístrala solo con nombre
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="h-11 w-11 rounded-xl bg-white/10 hover:bg-white/18 text-white flex items-center justify-center shrink-0"
              aria-label="Cerrar formulario"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Cuerpo desplazable */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {error && (
              <div className="rounded-2xl bg-red-50 border-2 border-red-300 p-3.5 text-xs sm:text-sm font-extrabold text-red-800">
                {error}
              </div>
            )}

            {/* 1. Código de Barras / QR */}
            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="h-6 w-6 rounded-lg bg-slate-900 text-orange-400 text-xs font-black flex items-center justify-center">
                    1
                  </span>
                  <span className="font-extrabold text-sm text-slate-900">
                    Código de Barras o QR
                  </span>
                </div>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-200/80 text-slate-600">
                  Opcional
                </span>
              </div>

              {codigo.trim() ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50 border-2 border-emerald-400 px-3.5 py-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="h-8 w-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                      <Check className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="block text-[11px] font-extrabold text-emerald-800">
                        Código vinculado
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
                      className="min-h-10 px-3 rounded-xl bg-white border border-emerald-300 text-xs font-extrabold text-emerald-950 active:scale-95"
                    >
                      Cambiar
                    </button>
                    <button
                      type="button"
                      onClick={() => setCodigo('')}
                      className="min-h-10 px-2.5 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-600"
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
                    className="w-full min-h-13 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black text-sm flex items-center justify-center gap-2 shadow-xs active:scale-[0.99] transition"
                  >
                    <ScanLine className="h-5 w-5 text-orange-400" />
                    <span>Leer Código con Cámara del Celular</span>
                  </button>

                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Barcode className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={codigo}
                        onChange={(e) => setCodigo(e.target.value)}
                        placeholder="O teclea el código manualmente"
                        className="w-full min-h-12 pl-10 pr-3 rounded-xl bg-white border border-slate-300 text-sm font-bold focus:border-slate-900 focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={generarCodigoInterno}
                      className="min-h-12 px-3 rounded-xl bg-white border border-slate-300 text-xs font-extrabold text-slate-700 hover:bg-slate-100 flex items-center gap-1 shrink-0 active:scale-95"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-orange-500" />
                      <span>Generar</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* 2. Nombre y Categoría */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <span className="h-6 w-6 rounded-lg bg-slate-900 text-orange-400 text-xs font-black flex items-center justify-center">
                  2
                </span>
                <label className="font-extrabold text-sm text-slate-900">
                  Nombre y aplicación de la pieza *
                </label>
              </div>

              <input
                ref={nameInputRef}
                type="text"
                required
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Ej. Bujía NGK CR7HSA, Aceite Motul 20W50, Balata FT150..."
                className="w-full min-h-13 px-4 rounded-xl border-2 border-slate-300 font-bold text-slate-900 focus:border-orange-500 focus:outline-none"
              />

              <div className="space-y-1.5">
                <div className="flex gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                  {CATEGORIAS_RAPIDAS.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoria(cat)}
                      className={`shrink-0 min-h-10 px-3.5 rounded-xl text-xs font-extrabold border transition ${
                        categoria === cat
                          ? 'bg-orange-500 text-white border-orange-500'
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
                  placeholder="Familia o modelo compatible (ej. Italika FT150, Honda Cargo...)"
                  className="w-full min-h-11 px-3.5 rounded-xl border border-slate-300 text-sm font-semibold focus:border-slate-900 focus:outline-none"
                />
              </div>
            </div>

            {/* 3. Precio Público y Costo */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="h-6 w-6 rounded-lg bg-slate-900 text-orange-400 text-xs font-black flex items-center justify-center">
                    3
                  </span>
                  <span className="font-extrabold text-sm text-slate-900">
                    Precio y Costo
                  </span>
                </div>
                {gananciaPorPieza !== null && gananciaPorPieza >= 0 && (
                  <span className="text-xs font-black text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-lg tabular-nums">
                    Margen +{formatMXN(gananciaPorPieza)}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl bg-emerald-50/70 border border-emerald-300 p-3">
                  <label className="block text-xs font-extrabold text-emerald-950 mb-1">
                    Precio Venta ($)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    value={precioVenta}
                    onChange={(e) => setPrecioVenta(e.target.value)}
                    placeholder="0.00"
                    className="w-full min-h-12 px-3 rounded-xl bg-white border border-emerald-300 font-black text-lg sm:text-xl tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Costo Compra ($)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    value={costoUnitario}
                    onChange={(e) => setCostoUnitario(e.target.value)}
                    placeholder="Opcional"
                    className="w-full min-h-12 px-3 rounded-xl bg-white border border-slate-300 font-extrabold text-lg sm:text-xl tabular-nums text-slate-800 focus:border-slate-900 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* 4. Stock Actual y Alerta Mínima */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <span className="h-6 w-6 rounded-lg bg-slate-900 text-orange-400 text-xs font-black flex items-center justify-center">
                  4
                </span>
                <span className="font-extrabold text-sm text-slate-900">
                  Existencias y Alerta de Surtido
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3">
                  <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    Piezas disponibles ahora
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

                <div className="rounded-2xl bg-amber-50/70 border border-amber-300 p-3">
                  <label className="block text-xs font-extrabold text-amber-950 mb-1.5">
                    Avisar cuando queden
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
                      className="w-15 min-h-12 px-2 rounded-xl bg-white border border-amber-300 font-black text-center tabular-nums"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Pie de acciones fijo (nunca queda oculto al desplazarse en móvil) */}
          <div className="shrink-0 border-t border-slate-200 bg-white px-4 py-3 pb-[max(0.85rem,env(safe-area-inset-bottom))] flex flex-wrap items-center gap-2">
            {isEditing && (
              <button
                type="button"
                onClick={() => void handleDeactivate()}
                className="min-h-13 px-3.5 rounded-2xl border border-red-200 bg-red-50 text-red-700 font-extrabold text-xs flex items-center justify-center gap-1.5 active:scale-95"
                title="Dar de baja"
              >
                <Trash2 className="h-4.5 w-4.5" />
                <span className="hidden sm:inline">Baja</span>
              </button>
            )}

            {!isEditing && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveRecord(true)}
                className="min-h-13 px-3.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 active:scale-95 disabled:opacity-50"
                title="Guardar esta pieza y abrir cámara para la siguiente"
              >
                <ScanLine className="h-4 w-4 text-orange-400 shrink-0" />
                <span>Guardar + Otra</span>
              </button>
            )}

            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-13 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm sm:text-base flex items-center justify-center gap-2 shadow-md active:scale-[0.99] disabled:opacity-50"
            >
              <Save className="h-5 w-5 shrink-0" />
              <span>{saving ? 'Guardando...' : 'Guardar Refacción'}</span>
            </button>
          </div>
        </form>
      </div>

      <BarcodeScannerModal
        isOpen={scannerOpen}
        title="Asignar Código a Refacción"
        subtitle="Apunta al código de barras de la caja o etiqueta del producto"
        onClose={() => setScannerOpen(false)}
        onDetected={(scanned) => {
          setCodigo(scanned);
          setScannerOpen(false);
          if (!nombre.trim()) {
            window.setTimeout(() => nameInputRef.current?.focus(), 140);
          }
        }}
      />
    </>
  );
};
