import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  Barcode,
  Camera,
  CheckCircle2,
  Edit3,
  PackagePlus,
  Plus,
  QrCode,
  Search,
  Sparkles,
  X
} from 'lucide-react';
import { db } from '../db/localDb';
import { cargarCatalogoEjemploTaller } from '../db/repository';
import { CATEGORIAS_RAPIDAS, type Refaccion } from '../types/models';
import { formatMXN, formatQty, matchesSearch } from '../lib/format';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { RefaccionFormModal } from '../components/RefaccionFormModal';
import { ResurtidoModal } from '../components/ResurtidoModal';
import { playScanBeep, useUsbBarcodeScanner } from '../hooks/useUsbBarcodeScanner';

interface InventarioViewProps {
  onlyLowStockDefault?: boolean;
}

type StockStatusFilter = 'todos' | 'ok' | 'bajo' | 'agotado';

export const InventarioView: React.FC<InventarioViewProps> = ({
  onlyLowStockDefault = false
}) => {
  const refacciones = useLiveQuery(
    () => db.refacciones.filter((r) => r.activo).toArray(),
    [],
    []
  );

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Todas');
  const [statusFilter, setStatusFilter] = useState<StockStatusFilter>(
    onlyLowStockDefault ? 'bajo' : 'todos'
  );

  const [scannerOpen, setScannerOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingRef, setEditingRef] = useState<Refaccion | null>(null);
  const [prefilledCode, setPrefilledCode] = useState<string | null>(null);
  const [resurtirRef, setResurtirRef] = useState<Refaccion | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  React.useEffect(() => {
    setStatusFilter(onlyLowStockDefault ? 'bajo' : 'todos');
  }, [onlyLowStockDefault]);

  const handleBarcodeLookup = (code: string) => {
    const found = refacciones.find(
      (r) => r.codigo && r.codigo.toLowerCase() === code.toLowerCase()
    );
    if (found) {
      setResurtirRef(found);
      setBannerMsg(`Código reconocido: "${found.nombre}". Suma aquí las piezas que llegaron.`);
    } else {
      setEditingRef(null);
      setPrefilledCode(code);
      setFormOpen(true);
      setBannerMsg(`Código nuevo (${code}): llena el nombre y precio para registrarla.`);
    }
  };

  useUsbBarcodeScanner(
    (code) => {
      playScanBeep();
      handleBarcodeLookup(code);
    },
    !formOpen && !resurtirRef && !scannerOpen
  );

  const counts = useMemo(() => {
    let agotadas = 0;
    let porSurtir = 0;
    let bien = 0;
    for (const r of refacciones) {
      if (r.stock_actual <= 0) {
        agotadas++;
        porSurtir++;
      } else if (r.stock_actual <= r.stock_minimo) {
        porSurtir++;
      } else {
        bien++;
      }
    }
    return {
      total: refacciones.length,
      agotadas,
      porSurtir,
      bien
    };
  }, [refacciones]);

  const filtered = useMemo(() => {
    return refacciones
      .filter((r) => {
        if (statusFilter === 'agotado' && r.stock_actual > 0) return false;
        if (statusFilter === 'bajo' && r.stock_actual > r.stock_minimo) return false;
        if (statusFilter === 'ok' && r.stock_actual <= r.stock_minimo) return false;

        if (selectedCategory !== 'Todas' && r.categoria_o_modelo !== selectedCategory) {
          return false;
        }
        return matchesSearch(query, [r.nombre, r.codigo, r.categoria_o_modelo]);
      })
      .sort((a, b) => {
        const aRank = a.stock_actual <= 0 ? 0 : a.stock_actual <= a.stock_minimo ? 1 : 2;
        const bRank = b.stock_actual <= 0 ? 0 : b.stock_actual <= b.stock_minimo ? 1 : 2;
        if (aRank !== bRank) return aRank - bRank;
        return a.nombre.localeCompare(b.nombre, 'es');
      });
  }, [refacciones, statusFilter, selectedCategory, query]);

  const openNewModal = () => {
    setEditingRef(null);
    setPrefilledCode(null);
    setFormOpen(true);
  };

  const handleLoadSeed = async () => {
    const added = await cargarCatalogoEjemploTaller();
    if (added > 0) {
      setBannerMsg(`¡Listo! Se cargaron ${added} refacciones de muestra para practicar.`);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-4 pb-28 space-y-4">
      {/* Cabecera Principal con 2 Botones Grandes y Claros */}
      <div className="rounded-3xl bg-white border border-slate-200/90 p-4 sm:p-5 shadow-2xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900">
              {onlyLowStockDefault
                ? '⚠️ Lista de Piezas Por Surtir'
                : '📦 Refacciones e Inventario'}
            </h1>
            <p className="text-sm font-medium text-slate-600 mt-0.5">
              {onlyLowStockDefault
                ? 'Estas piezas ya se acabaron o están por terminarse. Toca "+ Surtir" cuando compres más.'
                : 'Registra piezas con código QR, código de barras o por puro nombre.'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="min-h-13 px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-sm flex items-center justify-center gap-2.5 shadow-sm active:scale-[0.98]"
            >
              <Camera className="h-5 w-5 text-orange-400 shrink-0" />
              <span>Escanear QR / Barras</span>
            </button>

            <button
              type="button"
              onClick={openNewModal}
              className="min-h-13 px-5 rounded-2xl bg-orange-500 hover:bg-orange-600 text-white font-black text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.98]"
            >
              <Plus className="h-5 w-5 shrink-0" />
              <span>Registrar Nueva Pieza</span>
            </button>
          </div>
        </div>

        {/* Resumen visual clicable en 4 tarjetas */}
        {refacciones.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => setStatusFilter('todos')}
              className={`rounded-2xl p-3 text-left border-2 transition ${
                statusFilter === 'todos'
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800'
              }`}
            >
              <span className="text-xs font-bold opacity-80 block">Todas</span>
              <span className="text-xl font-black tabular-nums">{counts.total}</span>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('bajo')}
              className={`rounded-2xl p-3 text-left border-2 transition ${
                statusFilter === 'bajo'
                  ? 'border-amber-500 bg-amber-500 text-slate-950'
                  : 'border-amber-200 bg-amber-50/70 hover:bg-amber-100/70 text-amber-950'
              }`}
            >
              <span className="text-xs font-extrabold block">⚠️ Por Surtir</span>
              <span className="text-xl font-black tabular-nums">{counts.porSurtir}</span>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('agotado')}
              className={`rounded-2xl p-3 text-left border-2 transition ${
                statusFilter === 'agotado'
                  ? 'border-red-600 bg-red-600 text-white'
                  : 'border-red-200 bg-red-50/70 hover:bg-red-100/70 text-red-900'
              }`}
            >
              <span className="text-xs font-extrabold block">🚨 En Cero</span>
              <span className="text-xl font-black tabular-nums">{counts.agotadas}</span>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('ok')}
              className={`rounded-2xl p-3 text-left border-2 transition ${
                statusFilter === 'ok'
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100/70 text-emerald-900'
              }`}
            >
              <span className="text-xs font-extrabold block">✅ Buen Stock</span>
              <span className="text-xl font-black tabular-nums">{counts.bien}</span>
            </button>
          </div>
        )}
      </div>

      {/* Mensaje de confirmación */}
      {bannerMsg && (
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-emerald-50 border-2 border-emerald-300 px-4 py-3 text-sm font-extrabold text-emerald-950 shadow-2xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
            <span>{bannerMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setBannerMsg(null)}
            className="p-1 text-emerald-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Buscador Claro y Categorías */}
      {refacciones.length > 0 && (
        <div className="space-y-2.5">
          <div className="relative">
            <Search className="h-5 w-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar refacción por nombre, modelo de moto o código..."
              className="w-full min-h-14 pl-12 pr-12 rounded-2xl bg-white border-2 border-slate-200 font-bold text-slate-900 focus:border-orange-500 focus:outline-none shadow-2xs"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 rounded-xl bg-slate-200 p-1.5 text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex gap-2 overflow-x-auto no-scrollbar py-0.5">
            {['Todas', ...CATEGORIAS_RAPIDAS].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`shrink-0 min-h-10 px-4 rounded-xl text-xs font-extrabold border transition ${
                  selectedCategory === cat
                    ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Lista de Tarjetas o Bienvenida Guiada */}
      {refacciones.length === 0 ? (
        <div className="rounded-3xl bg-white border-2 border-dashed border-slate-300 p-7 sm:p-10 text-center space-y-5">
          <div className="mx-auto h-16 w-16 rounded-3xl bg-orange-100 text-orange-600 flex items-center justify-center">
            <QrCode className="h-8 w-8" />
          </div>
          <div className="max-w-md mx-auto space-y-1.5">
            <h2 className="text-xl font-black text-slate-900">
              Tu inventario está listo para empezar
            </h2>
            <p className="text-sm text-slate-600">
              Puedes escanear el <strong>QR o código de barras</strong> de tus productos, registrar piezas sin código o cargar ejemplos reales de refaccionaria para ver cómo funciona.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="min-h-13 px-5 rounded-2xl bg-slate-900 text-white font-extrabold text-sm flex items-center gap-2"
            >
              <Camera className="h-5 w-5 text-orange-400" />
              <span>Escanear primera pieza</span>
            </button>
            <button
              type="button"
              onClick={openNewModal}
              className="min-h-13 px-5 rounded-2xl bg-orange-500 text-white font-black text-sm flex items-center gap-2"
            >
              <Plus className="h-5 w-5" />
              <span>Registrar manual</span>
            </button>
            <button
              type="button"
              onClick={() => void handleLoadSeed()}
              className="min-h-13 px-5 rounded-2xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 font-extrabold text-sm flex items-center gap-2"
            >
              <Sparkles className="h-5 w-5 text-amber-600" />
              <span>Cargar 8 piezas de ejemplo</span>
            </button>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-3xl bg-white border border-slate-200 p-8 text-center space-y-3">
          <AlertTriangle className="h-8 w-8 text-amber-500 mx-auto" />
          <p className="font-extrabold text-slate-800">
            {statusFilter === 'bajo' || statusFilter === 'agotado'
              ? '¡Todo en orden! No tienes refacciones faltantes en esta categoría.'
              : `No encontramos ninguna pieza con "${query}".`}
          </p>
          {query.trim() && (
            <button
              type="button"
              onClick={() => {
                setEditingRef(null);
                setPrefilledCode(null);
                setFormOpen(true);
              }}
              className="min-h-12 px-5 rounded-2xl bg-orange-500 text-white font-black text-sm inline-flex items-center gap-2"
            >
              <Plus className="h-4 w-4" />
              <span>Registrar "{query.trim()}" como nueva pieza</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filtered.map((item) => {
            const agotado = item.stock_actual <= 0;
            const bajo = !agotado && item.stock_actual <= item.stock_minimo;

            return (
              <div
                key={item.id}
                className={`rounded-3xl border-2 p-4 transition flex flex-col justify-between gap-3 bg-white shadow-2xs ${
                  agotado
                    ? 'border-red-400 ring-2 ring-red-100'
                    : bajo
                      ? 'border-amber-400 ring-2 ring-amber-100'
                      : 'border-slate-200/90 hover:border-slate-300'
                }`}
              >
                <div className="space-y-2">
                  {/* Fila superior: Estado de Stock + Categoría */}
                  <div className="flex items-center justify-between gap-2">
                    {agotado ? (
                      <span className="px-2.5 py-1 rounded-full bg-red-600 text-white text-xs font-black">
                        🚨 Agotada ({formatQty(item.stock_actual)})
                      </span>
                    ) : bajo ? (
                      <span className="px-2.5 py-1 rounded-full bg-amber-400 text-slate-950 text-xs font-black">
                        ⚠️ Quedan {formatQty(item.stock_actual)} (mín. {formatQty(item.stock_minimo)})
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-900 text-xs font-extrabold">
                        ✅ {formatQty(item.stock_actual)} disponibles
                      </span>
                    )}

                    {item.categoria_o_modelo && (
                      <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-600 text-xs font-bold truncate max-w-[150px]">
                        {item.categoria_o_modelo}
                      </span>
                    )}
                  </div>

                  {/* Nombre grande */}
                  <h3 className="font-black text-base sm:text-lg text-slate-900 leading-snug">
                    {item.nombre}
                  </h3>

                  {/* Etiqueta clara de QR / Código de barras vs Sin Código */}
                  <div className="flex items-center gap-2 text-xs">
                    {item.codigo ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 font-mono font-bold text-slate-700">
                        <QrCode className="h-3.5 w-3.5 text-orange-600 shrink-0" />
                        <Barcode className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                        <span className="truncate max-w-[180px]">{item.codigo}</span>
                      </span>
                    ) : (
                      <span className="text-slate-400 font-semibold">
                        Sin código (búsqueda por nombre)
                      </span>
                    )}
                  </div>
                </div>

                {/* Fila inferior: Precio grande + Botones de acción */}
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <div>
                    <span className="block text-[11px] font-bold uppercase text-slate-400">
                      Precio venta
                    </span>
                    <span className="text-xl font-black tabular-nums text-emerald-700">
                      {item.precio_venta !== null ? formatMXN(item.precio_venta) : 'Sin precio'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingRef(item);
                        setFormOpen(true);
                      }}
                      className="min-h-11 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-xs flex items-center gap-1.5 active:scale-95"
                      title="Editar datos o código"
                    >
                      <Edit3 className="h-4 w-4" />
                      <span>Editar</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setResurtirRef(item)}
                      className="min-h-11 px-4 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-2xs active:scale-95"
                    >
                      <PackagePlus className="h-4 w-4" />
                      <span>+ Surtir</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <BarcodeScannerModal
        isOpen={scannerOpen}
        title="Escanear Refacción (QR o Barras)"
        subtitle="Si ya existe podrás sumar piezas; si es nueva se abrirá su registro"
        onClose={() => setScannerOpen(false)}
        onDetected={(code) => {
          setScannerOpen(false);
          handleBarcodeLookup(code);
        }}
      />

      <RefaccionFormModal
        isOpen={formOpen}
        initialData={editingRef}
        prefilledCode={prefilledCode}
        prefilledName={!editingRef && query.trim() ? query.trim() : null}
        onClose={() => setFormOpen(false)}
        onSaved={(saved) => {
          setBannerMsg(`Refacción guardada: "${saved.nombre}"`);
        }}
      />

      <ResurtidoModal
        isOpen={Boolean(resurtirRef)}
        refaccion={resurtirRef}
        onClose={() => setResurtirRef(null)}
        onSaved={() => {
          if (resurtirRef) {
            setBannerMsg(`Existencias actualizadas en "${resurtirRef.nombre}".`);
          }
        }}
      />
    </div>
  );
};
