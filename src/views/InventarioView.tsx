import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  Barcode,
  CheckCircle2,
  Edit3,
  Package,
  PackageCheck,
  PackagePlus,
  PackageX,
  Plus,
  ScanLine,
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
    const clean = code.trim();
    const found = refacciones.find(
      (r) => r.codigo && r.codigo.toLowerCase() === clean.toLowerCase()
    );
    if (found) {
      setResurtirRef(found);
      setBannerMsg(`Código detectado: "${found.nombre}". Ingresa cuántas piezas llegaron.`);
    } else {
      setEditingRef(null);
      setPrefilledCode(clean);
      setFormOpen(true);
      setBannerMsg(`Código nuevo (${clean}): completa nombre y precio para darla de alta.`);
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
      setBannerMsg(`Se cargaron ${added} refacciones de ejemplo listas para probar.`);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-3.5 pb-28 md:pb-12 space-y-3.5">
      {/* Panel Principal de Control de Inventario */}
      <section className="rounded-3xl bg-white border border-slate-200/90 p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
          <div className="space-y-0.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-orange-600">
              <Package className="h-3.5 w-3.5" />
              <span>{onlyLowStockDefault ? 'Reabastecimiento' : 'Control de Almacén'}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
              {onlyLowStockDefault ? 'Refacciones Por Surtir' : 'Inventario y Códigos de Barras'}
            </h1>
            <p className="text-xs sm:text-sm font-medium text-slate-500">
              {onlyLowStockDefault
                ? 'Piezas agotadas o debajo del mínimo. Toca "+ Surtir" o escanea su caja al recibir mercancía.'
                : 'Escanea cualquier código de barras o QR con tu celular para dar de alta o sumar existencias.'}
            </p>
          </div>

          {/* Acciones Primarias Táctiles (>= 52px) */}
          <div className="grid grid-cols-2 gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="min-h-13 px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition"
            >
              <ScanLine className="h-5 w-5 text-orange-400 shrink-0" />
              <span>Escanear Código</span>
            </button>

            <button
              type="button"
              onClick={openNewModal}
              className="min-h-13 px-4 rounded-2xl bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition"
            >
              <Plus className="h-5 w-5 shrink-0" />
              <span>Nueva Pieza</span>
            </button>
          </div>
        </div>

        {/* Filtros Semáforo de Stock (4 tarjetas táctiles compactas) */}
        {refacciones.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => setStatusFilter('todos')}
              className={`min-h-14 rounded-2xl px-3.5 py-2.5 text-left border-2 transition flex items-center justify-between ${
                statusFilter === 'todos'
                  ? 'border-slate-900 bg-slate-900 text-white shadow-xs'
                  : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800'
              }`}
            >
              <div>
                <span className="text-[11px] font-extrabold uppercase tracking-wide opacity-75 block">
                  Total
                </span>
                <span className="text-xl font-black tabular-nums leading-tight">
                  {counts.total}
                </span>
              </div>
              <Package className="h-5 w-5 opacity-60 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('bajo')}
              className={`min-h-14 rounded-2xl px-3.5 py-2.5 text-left border-2 transition flex items-center justify-between ${
                statusFilter === 'bajo'
                  ? 'border-amber-500 bg-amber-500 text-slate-950 shadow-xs'
                  : 'border-amber-200 bg-amber-50/80 hover:bg-amber-100/70 text-amber-950'
              }`}
            >
              <div>
                <span className="text-[11px] font-extrabold uppercase tracking-wide block">
                  Por Surtir
                </span>
                <span className="text-xl font-black tabular-nums leading-tight">
                  {counts.porSurtir}
                </span>
              </div>
              <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('agotado')}
              className={`min-h-14 rounded-2xl px-3.5 py-2.5 text-left border-2 transition flex items-center justify-between ${
                statusFilter === 'agotado'
                  ? 'border-red-600 bg-red-600 text-white shadow-xs'
                  : 'border-red-200 bg-red-50/80 hover:bg-red-100/70 text-red-900'
              }`}
            >
              <div>
                <span className="text-[11px] font-extrabold uppercase tracking-wide block">
                  Agotadas
                </span>
                <span className="text-xl font-black tabular-nums leading-tight">
                  {counts.agotadas}
                </span>
              </div>
              <PackageX className="h-5 w-5 opacity-80 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('ok')}
              className={`min-h-14 rounded-2xl px-3.5 py-2.5 text-left border-2 transition flex items-center justify-between ${
                statusFilter === 'ok'
                  ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                  : 'border-emerald-200 bg-emerald-50/80 hover:bg-emerald-100/70 text-emerald-900'
              }`}
            >
              <div>
                <span className="text-[11px] font-extrabold uppercase tracking-wide block">
                  Buen Stock
                </span>
                <span className="text-xl font-black tabular-nums leading-tight">
                  {counts.bien}
                </span>
              </div>
              <PackageCheck className="h-5 w-5 opacity-80 shrink-0" />
            </button>
          </div>
        )}
      </section>

      {/* Banner de retroalimentación */}
      {bannerMsg && (
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-emerald-950 text-emerald-100 border border-emerald-700 px-4 py-3 text-xs sm:text-sm font-bold shadow-sm">
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
            <span className="leading-snug">{bannerMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setBannerMsg(null)}
            className="h-8 w-8 rounded-xl bg-white/10 flex items-center justify-center text-emerald-200 shrink-0"
            aria-label="Cerrar aviso"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Buscador Táctil con Botón de Escaneo Integrado y Categorías */}
      {refacciones.length > 0 && (
        <div className="space-y-2.5">
          <div className="relative flex items-center">
            <Search className="h-5 w-5 text-slate-400 absolute left-4 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar pieza, modelo (FT150) o código..."
              className="w-full min-h-13 pl-11 pr-22 rounded-2xl bg-white border-2 border-slate-200 font-bold text-slate-900 focus:border-orange-500 focus:outline-none shadow-2xs"
            />
            <div className="absolute right-2 flex items-center gap-1">
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="h-9 w-9 rounded-xl bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600"
                  aria-label="Limpiar búsqueda"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="h-9 px-2.5 rounded-xl bg-slate-900 text-white text-xs font-extrabold flex items-center gap-1 active:scale-95"
                title="Escanear código de barras"
              >
                <ScanLine className="h-4 w-4 text-orange-400" />
                <span className="hidden sm:inline">Leer</span>
              </button>
            </div>
          </div>

          <div className="flex gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            {['Todas', ...CATEGORIAS_RAPIDAS].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`shrink-0 min-h-11 px-4 rounded-xl text-xs font-extrabold border transition active:scale-95 ${
                  selectedCategory === cat
                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Listado de Refacciones o Estado Inicial */}
      {refacciones.length === 0 ? (
        <div className="rounded-3xl bg-white border-2 border-dashed border-slate-300 p-7 sm:p-10 text-center space-y-5">
          <div className="mx-auto h-16 w-16 rounded-2xl bg-slate-900 text-orange-400 flex items-center justify-center shadow-md">
            <Barcode className="h-8 w-8" />
          </div>
          <div className="max-w-md mx-auto space-y-1.5">
            <h2 className="text-xl font-black text-slate-900">
              Comienza a cargar tu stock
            </h2>
            <p className="text-sm text-slate-600">
              Apunta la cámara de tu teléfono al <strong>código de barras o QR</strong> de cualquier refacción para registrarla en segundos, o carga un catálogo de prueba.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row justify-center gap-2.5 max-w-lg mx-auto">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="min-h-13 px-5 rounded-2xl bg-slate-900 text-white font-black text-sm flex items-center justify-center gap-2 shadow-sm"
            >
              <ScanLine className="h-5 w-5 text-orange-400" />
              <span>Escanear primer producto</span>
            </button>
            <button
              type="button"
              onClick={openNewModal}
              className="min-h-13 px-5 rounded-2xl bg-gradient-to-r from-orange-500 to-red-600 text-white font-black text-sm flex items-center justify-center gap-2 shadow-sm"
            >
              <Plus className="h-5 w-5" />
              <span>Alta manual</span>
            </button>
            <button
              type="button"
              onClick={() => void handleLoadSeed()}
              className="min-h-13 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5"
            >
              <Sparkles className="h-4 w-4 text-amber-600" />
              <span>Cargar ejemplos</span>
            </button>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-3xl bg-white border border-slate-200 p-8 text-center space-y-3">
          <PackageCheck className="h-9 w-9 text-emerald-600 mx-auto" />
          <p className="font-extrabold text-slate-800 text-sm sm:text-base">
            {statusFilter === 'bajo' || statusFilter === 'agotado'
              ? 'Sin faltantes en esta categoría. Todo tu stock está al día.'
              : `No se encontró ninguna pieza con "${query}".`}
          </p>
          {query.trim() && (
            <button
              type="button"
              onClick={() => {
                setEditingRef(null);
                setPrefilledCode(null);
                setFormOpen(true);
              }}
              className="min-h-12 px-5 rounded-2xl bg-gradient-to-r from-orange-500 to-red-600 text-white font-black text-sm inline-flex items-center gap-2 shadow-sm"
            >
              <Plus className="h-4 w-4" />
              <span>Dar de alta "{query.trim()}"</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filtered.map((item) => {
            const agotado = item.stock_actual <= 0;
            const bajo = !agotado && item.stock_actual <= item.stock_minimo;

            return (
              <article
                key={item.id}
                className={`rounded-2xl bg-white border border-slate-200/90 border-l-4 p-4 shadow-2xs hover:shadow-sm transition flex flex-col justify-between gap-3 ${
                  agotado
                    ? 'border-l-red-600'
                    : bajo
                      ? 'border-l-amber-500'
                      : 'border-l-emerald-500'
                }`}
              >
                <div className="space-y-2">
                  {/* Estado + Categoría */}
                  <div className="flex items-center justify-between gap-2">
                    {agotado ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-black">
                        Agotada ({formatQty(item.stock_actual)})
                      </span>
                    ) : bajo ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 border border-amber-300 text-amber-950 text-xs font-black">
                        Quedan {formatQty(item.stock_actual)} · mín {formatQty(item.stock_minimo)}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-extrabold">
                        {formatQty(item.stock_actual)} en stock
                      </span>
                    )}

                    {item.categoria_o_modelo && (
                      <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-extrabold truncate max-w-[155px]">
                        {item.categoria_o_modelo}
                      </span>
                    )}
                  </div>

                  {/* Nombre de la pieza */}
                  <h3 className="font-black text-base text-slate-900 leading-snug">
                    {item.nombre}
                  </h3>

                  {/* Código de barras / QR */}
                  <div className="flex items-center gap-2">
                    {item.codigo ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 font-mono font-bold text-xs text-slate-700 max-w-full">
                        <Barcode className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                        <span className="truncate">{item.codigo}</span>
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400 font-semibold">
                        Sin código asignado
                      </span>
                    )}
                  </div>
                </div>

                {/* Precio + Botones grandes (>= 48px) */}
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <div>
                    <span className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                      Público
                    </span>
                    <span className="text-xl font-black tabular-nums text-slate-900">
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
                      className="min-h-12 px-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-extrabold text-xs flex items-center gap-1.5 active:scale-95 transition"
                      title="Editar refacción o código"
                    >
                      <Edit3 className="h-4 w-4" />
                      <span>Editar</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setResurtirRef(item)}
                      className="min-h-12 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black text-xs flex items-center gap-1.5 shadow-2xs active:scale-95 transition"
                    >
                      <PackagePlus className="h-4 w-4 text-amber-400" />
                      <span>+ Surtir</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Botón Flotante de Escaneo Rápido para Pulgar en Móvil */}
      {refacciones.length > 0 && (
        <div className="md:hidden fixed bottom-21 right-3.5 z-20">
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="min-h-13 px-4 rounded-2xl bg-slate-950 text-white border border-orange-500/40 shadow-xl flex items-center gap-2 font-black text-xs active:scale-95"
          >
            <ScanLine className="h-5 w-5 text-orange-400" />
            <span>Escanear Stock</span>
          </button>
        </div>
      )}

      <BarcodeScannerModal
        isOpen={scannerOpen}
        title="Escanear Producto para Stock"
        subtitle="Si el código ya existe sumará piezas; si es nuevo abrirá su registro"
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
        onSaved={(saved, scanNext) => {
          setBannerMsg(`Guardada en inventario: "${saved.nombre}"`);
          if (scanNext) {
            window.setTimeout(() => setScannerOpen(true), 180);
          }
        }}
      />

      <ResurtidoModal
        isOpen={Boolean(resurtirRef)}
        refaccion={resurtirRef}
        onClose={() => setResurtirRef(null)}
        onSaved={(scanNext) => {
          if (resurtirRef) {
            setBannerMsg(`Stock actualizado en "${resurtirRef.nombre}".`);
          }
          if (scanNext) {
            window.setTimeout(() => setScannerOpen(true), 180);
          }
        }}
      />
    </div>
  );
};
