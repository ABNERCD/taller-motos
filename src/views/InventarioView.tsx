import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  ArrowUpDown,
  Barcode,
  CheckCircle2,
  Coins,
  Edit3,
  LayoutGrid,
  Package,
  PackageCheck,
  PackagePlus,
  PackageX,
  Plus,
  ScanLine,
  Search,
  Sparkles,
  Table2,
  TrendingUp,
  Wallet,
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
import { hapticTap } from '../hooks/useModalBackHandler';

interface InventarioViewProps {
  onlyLowStockDefault?: boolean;
}

type StockStatusFilter = 'todos' | 'ok' | 'bajo' | 'agotado';
type DesktopViewMode = 'cards' | 'table';
type SortKey = 'prioridad' | 'nombre' | 'stock' | 'precio';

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
  const [desktopView, setDesktopView] = useState<DesktopViewMode>('cards');
  const [sortKey, setSortKey] = useState<SortKey>('prioridad');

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
      setBannerMsg(`Código reconocido: "${found.nombre}". Suma las piezas recibidas.`);
    } else {
      setEditingRef(null);
      setPrefilledCode(clean);
      setFormOpen(true);
      setBannerMsg(`Código nuevo (${clean}): completa nombre y precio para registrarla.`);
    }
  };

  useUsbBarcodeScanner(
    (code) => {
      playScanBeep();
      handleBarcodeLookup(code);
    },
    !formOpen && !resurtirRef && !scannerOpen
  );

  const resumen = useMemo(() => {
    let agotadas = 0;
    let porSurtir = 0;
    let bien = 0;
    let unidadesFisicas = 0;
    let valorVentaTotal = 0;
    let capitalCostoTotal = 0;

    for (const r of refacciones) {
      if (r.stock_actual <= 0) {
        agotadas++;
        porSurtir++;
      } else if (r.stock_actual <= r.stock_minimo) {
        porSurtir++;
      } else {
        bien++;
      }

      const qtyPositiva = Math.max(0, r.stock_actual);
      unidadesFisicas += qtyPositiva;
      if (r.precio_venta !== null) {
        valorVentaTotal += qtyPositiva * r.precio_venta;
      }
      if (r.costo_unitario !== null) {
        capitalCostoTotal += qtyPositiva * r.costo_unitario;
      }
    }

    return {
      total: refacciones.length,
      agotadas,
      porSurtir,
      bien,
      unidadesFisicas,
      valorVentaTotal,
      capitalCostoTotal,
      utilidadPotencial: Math.max(0, valorVentaTotal - capitalCostoTotal)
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
        if (sortKey === 'nombre') {
          return a.nombre.localeCompare(b.nombre, 'es');
        }
        if (sortKey === 'stock') {
          return a.stock_actual - b.stock_actual;
        }
        if (sortKey === 'precio') {
          return (b.precio_venta ?? 0) - (a.precio_venta ?? 0);
        }
        const aRank = a.stock_actual <= 0 ? 0 : a.stock_actual <= a.stock_minimo ? 1 : 2;
        const bRank = b.stock_actual <= 0 ? 0 : b.stock_actual <= b.stock_minimo ? 1 : 2;
        if (aRank !== bRank) return aRank - bRank;
        return a.nombre.localeCompare(b.nombre, 'es');
      });
  }, [refacciones, statusFilter, selectedCategory, query, sortKey]);

  const openNewModal = () => {
    hapticTap(15);
    setEditingRef(null);
    setPrefilledCode(null);
    setFormOpen(true);
  };

  const handleLoadSeed = async () => {
    const added = await cargarCatalogoEjemploTaller();
    if (added > 0) {
      setBannerMsg(`Se cargaron ${added} refacciones de muestra en Deus Bruce.`);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-3.5 pb-28 md:pb-12 space-y-3.5">
      {/* Cabecera de Inventario */}
      <section className="deus-card rounded-3xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
          <div className="space-y-0.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-orange-600">
              <Package className="h-3.5 w-3.5" />
              <span>
                {onlyLowStockDefault ? 'Alertas de Reabastecimiento' : 'Almacén Deus Bruce'}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
              {onlyLowStockDefault ? 'Refacciones Por Surtir' : 'Inventario y Lector de Stock'}
            </h1>
            <p className="text-xs sm:text-sm font-medium text-slate-500">
              {onlyLowStockDefault
                ? 'Piezas agotadas o en nivel mínimo. Escanea su caja al recibir pedido o toca "+ Surtir".'
                : 'Escanea códigos de barras o QR desde tu Android para dar de alta productos o sumar stock.'}
            </p>
          </div>

          {/* Botones Primarios Táctiles */}
          <div className="grid grid-cols-2 gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                hapticTap(18);
                setScannerOpen(true);
              }}
              className="min-h-13 px-4 rounded-2xl bg-slate-950 hover:bg-slate-800 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.97] transition"
            >
              <ScanLine className="h-5 w-5 text-orange-400 shrink-0" />
              <span>Escanear Código</span>
            </button>

            <button
              type="button"
              onClick={openNewModal}
              className="min-h-13 px-4 rounded-2xl bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.97] transition"
            >
              <Plus className="h-5 w-5 shrink-0" />
              <span>Nueva Pieza</span>
            </button>
          </div>
        </div>

        {/* Panel Exclusivo Laptop / PC Admin: Valuación Financiera del Inventario */}
        {refacciones.length > 0 && !onlyLowStockDefault && (
          <div className="hidden lg:grid grid-cols-3 gap-3 pt-1">
            <div className="rounded-2xl bg-slate-950 text-white px-4 py-3 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 block">
                  Valor de Stock (Público)
                </span>
                <span className="text-xl font-black tabular-nums text-white">
                  {formatMXN(resumen.valorVentaTotal)}
                </span>
                <span className="text-[11px] text-slate-400 block">
                  {formatQty(resumen.unidadesFisicas)} unidades físicas en estante
                </span>
              </div>
              <Wallet className="h-6 w-6 text-orange-400 opacity-85" />
            </div>

            <div className="rounded-2xl bg-slate-50 border border-slate-200 px-4 py-3 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 block">
                  Capital Invertido (Costo)
                </span>
                <span className="text-xl font-black tabular-nums text-slate-900">
                  {formatMXN(resumen.capitalCostoTotal)}
                </span>
                <span className="text-[11px] text-slate-500 block">
                  Según costos unitarios registrados
                </span>
              </div>
              <Coins className="h-6 w-6 text-slate-400" />
            </div>

            <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200 px-4 py-3 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800 block">
                  Utilidad Potencial en Stock
                </span>
                <span className="text-xl font-black tabular-nums text-emerald-800">
                  +{formatMXN(resumen.utilidadPotencial)}
                </span>
                <span className="text-[11px] text-emerald-700/80 block">
                  Margen bruto proyectado
                </span>
              </div>
              <TrendingUp className="h-6 w-6 text-emerald-600" />
            </div>
          </div>
        )}

        {/* Semáforo Táctil en 4 Tarjetas */}
        {refacciones.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => {
                hapticTap(10);
                setStatusFilter('todos');
              }}
              className={`min-h-14 rounded-2xl px-3.5 py-2.5 text-left border-2 transition flex items-center justify-between active:scale-[0.98] ${
                statusFilter === 'todos'
                  ? 'border-slate-950 bg-slate-950 text-white shadow-xs'
                  : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800'
              }`}
            >
              <div>
                <span className="text-[11px] font-extrabold uppercase tracking-wide opacity-75 block">
                  Todas
                </span>
                <span className="text-xl font-black tabular-nums leading-tight">
                  {resumen.total}
                </span>
              </div>
              <Package className="h-5 w-5 opacity-60 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                hapticTap(10);
                setStatusFilter('bajo');
              }}
              className={`min-h-14 rounded-2xl px-3.5 py-2.5 text-left border-2 transition flex items-center justify-between active:scale-[0.98] ${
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
                  {resumen.porSurtir}
                </span>
              </div>
              <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                hapticTap(10);
                setStatusFilter('agotado');
              }}
              className={`min-h-14 rounded-2xl px-3.5 py-2.5 text-left border-2 transition flex items-center justify-between active:scale-[0.98] ${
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
                  {resumen.agotadas}
                </span>
              </div>
              <PackageX className="h-5 w-5 opacity-80 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                hapticTap(10);
                setStatusFilter('ok');
              }}
              className={`min-h-14 rounded-2xl px-3.5 py-2.5 text-left border-2 transition flex items-center justify-between active:scale-[0.98] ${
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
                  {resumen.bien}
                </span>
              </div>
              <PackageCheck className="h-5 w-5 opacity-80 shrink-0" />
            </button>
          </div>
        )}
      </section>

      {/* Aviso de confirmación */}
      {bannerMsg && (
        <div className="animate-fade-slide flex items-center justify-between gap-2 rounded-2xl bg-emerald-950 text-emerald-100 border border-emerald-700 px-4 py-3 text-xs sm:text-sm font-bold shadow-sm">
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

      {/* Buscador, Categorías y Controles de Vista Laptop (Tarjetas / Tabla) */}
      {refacciones.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex gap-2">
            <div className="relative flex-1 flex items-center">
              <Search className="h-5 w-5 text-slate-400 absolute left-4 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar pieza, modelo (FT150) o código..."
                className="w-full min-h-13 pl-11 pr-24 rounded-2xl bg-white border-2 border-slate-200 font-bold text-slate-900 focus:border-orange-500 focus:outline-none shadow-2xs"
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
                  onClick={() => {
                    hapticTap(15);
                    setScannerOpen(true);
                  }}
                  className="h-9 px-2.5 rounded-xl bg-slate-950 text-white text-xs font-extrabold flex items-center gap-1 active:scale-95"
                  title="Escanear código con cámara"
                >
                  <ScanLine className="h-4 w-4 text-orange-400" />
                  <span className="hidden sm:inline">Leer</span>
                </button>
              </div>
            </div>

            {/* Controles exclusivos Tablet / Laptop Admin: Ordenar + Vista Tabla */}
            <div className="hidden md:flex items-center gap-2 shrink-0">
              <div className="relative flex items-center bg-white border-2 border-slate-200 rounded-2xl px-3 min-h-13">
                <ArrowUpDown className="h-4 w-4 text-slate-500 mr-1.5 shrink-0" />
                <select
                  value={sortKey}
                  onChange={(e) => setSortKey(e.target.value as SortKey)}
                  aria-label="Ordenar inventario"
                  className="text-xs font-extrabold text-slate-800 bg-transparent focus:outline-none pr-1"
                >
                  <option value="prioridad">Orden: Urgencia stock</option>
                  <option value="nombre">Orden: Nombre A–Z</option>
                  <option value="stock">Orden: Menor stock</option>
                  <option value="precio">Orden: Mayor precio</option>
                </select>
              </div>

              <div className="flex items-center bg-white border-2 border-slate-200 rounded-2xl p-1 min-h-13">
                <button
                  type="button"
                  onClick={() => setDesktopView('cards')}
                  className={`h-10 px-3 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition ${
                    desktopView === 'cards'
                      ? 'bg-slate-950 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                  title="Vista de tarjetas"
                >
                  <LayoutGrid className="h-4 w-4" />
                  <span>Tarjetas</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDesktopView('table')}
                  className={`h-10 px-3 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition ${
                    desktopView === 'table'
                      ? 'bg-slate-950 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                  title="Vista de tabla administrativa para Laptop"
                >
                  <Table2 className="h-4 w-4" />
                  <span>Tabla</span>
                </button>
              </div>
            </div>
          </div>

          <div className="flex gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            {['Todas', ...CATEGORIAS_RAPIDAS].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  hapticTap(10);
                  setSelectedCategory(cat);
                }}
                className={`shrink-0 min-h-11 px-4 rounded-xl text-xs font-extrabold border transition active:scale-95 ${
                  selectedCategory === cat
                    ? 'bg-slate-950 text-white border-slate-950 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Contenido: Estado Vacío, Tabla Admin (en Laptop) o Tarjetas Mobile-First */}
      {refacciones.length === 0 ? (
        <div className="deus-card rounded-3xl border-2 border-dashed border-slate-300 p-7 sm:p-10 text-center space-y-5">
          <div className="mx-auto h-16 w-16 rounded-2xl bg-slate-950 text-orange-400 flex items-center justify-center shadow-md">
            <Barcode className="h-8 w-8" />
          </div>
          <div className="max-w-md mx-auto space-y-1.5">
            <h2 className="text-xl font-black text-slate-900">
              Inventario Deus Bruce listo para iniciar
            </h2>
            <p className="text-sm text-slate-600">
              Apunta la cámara de tu teléfono al <strong>código de barras o QR</strong> de tus productos para cargarlos al stock en segundos.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row justify-center gap-2.5 max-w-lg mx-auto">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="min-h-13 px-5 rounded-2xl bg-slate-950 text-white font-black text-sm flex items-center justify-center gap-2 shadow-sm"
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
        <div className="deus-card rounded-3xl p-8 text-center space-y-3">
          <PackageCheck className="h-9 w-9 text-emerald-600 mx-auto" />
          <p className="font-extrabold text-slate-800 text-sm sm:text-base">
            {statusFilter === 'bajo' || statusFilter === 'agotado'
              ? 'Excelente: no tienes refacciones faltantes en esta categoría.'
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
        <>
          {/* VISTA TABLA ADMINISTRATIVA (Solo visible en Tablet/Laptop cuando se elige "Tabla") */}
          {desktopView === 'table' && (
            <div className="hidden md:block deus-card rounded-3xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-950 text-slate-200 text-[11px] font-black uppercase tracking-wider">
                      <th className="py-3.5 px-4">Estado</th>
                      <th className="py-3.5 px-3">Código</th>
                      <th className="py-3.5 px-3">Refacción</th>
                      <th className="py-3.5 px-3">Familia / Moto</th>
                      <th className="py-3.5 px-3 text-right">Stock / Mín</th>
                      <th className="py-3.5 px-3 text-right">Costo</th>
                      <th className="py-3.5 px-3 text-right">P. Venta</th>
                      <th className="py-3.5 px-3 text-right">Margen</th>
                      <th className="py-3.5 px-4 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filtered.map((item) => {
                      const agotado = item.stock_actual <= 0;
                      const bajo = !agotado && item.stock_actual <= item.stock_minimo;
                      const ganancia =
                        item.precio_venta !== null && item.costo_unitario !== null
                          ? item.precio_venta - item.costo_unitario
                          : null;

                      return (
                        <tr
                          key={item.id}
                          className="hover:bg-slate-50/90 transition-colors"
                        >
                          <td className="py-3 px-4 whitespace-nowrap">
                            {agotado ? (
                              <span className="px-2.5 py-1 rounded-md bg-red-600 text-white text-xs font-black">
                                Agotada
                              </span>
                            ) : bajo ? (
                              <span className="px-2.5 py-1 rounded-md bg-amber-100 text-amber-950 border border-amber-300 text-xs font-black">
                                Por surtir
                              </span>
                            ) : (
                              <span className="px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-900 border border-emerald-200 text-xs font-extrabold">
                                OK
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 font-mono text-xs font-bold text-slate-600 whitespace-nowrap">
                            {item.codigo || '—'}
                          </td>
                          <td className="py-3 px-3 font-extrabold text-slate-900 max-w-[260px] truncate">
                            {item.nombre}
                          </td>
                          <td className="py-3 px-3 text-xs font-bold text-slate-600 whitespace-nowrap">
                            {item.categoria_o_modelo || '—'}
                          </td>
                          <td className="py-3 px-3 text-right font-black tabular-nums whitespace-nowrap">
                            <span
                              className={
                                agotado
                                  ? 'text-red-600'
                                  : bajo
                                    ? 'text-amber-700'
                                    : 'text-slate-900'
                              }
                            >
                              {formatQty(item.stock_actual)}
                            </span>
                            <span className="text-xs font-semibold text-slate-400">
                              {' '}
                              / {formatQty(item.stock_minimo)}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right text-xs font-bold text-slate-500 tabular-nums whitespace-nowrap">
                            {item.costo_unitario !== null
                              ? formatMXN(item.costo_unitario)
                              : '—'}
                          </td>
                          <td className="py-3 px-3 text-right font-black text-slate-900 tabular-nums whitespace-nowrap">
                            {item.precio_venta !== null
                              ? formatMXN(item.precio_venta)
                              : '—'}
                          </td>
                          <td className="py-3 px-3 text-right text-xs font-extrabold text-emerald-700 tabular-nums whitespace-nowrap">
                            {ganancia !== null ? `+${formatMXN(ganancia)}` : '—'}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingRef(item);
                                  setFormOpen(true);
                                }}
                                className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs inline-flex items-center gap-1"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                <span>Editar</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setResurtirRef(item)}
                                className="h-9 px-3 rounded-lg bg-slate-950 hover:bg-slate-800 text-white font-extrabold text-xs inline-flex items-center gap-1"
                              >
                                <PackagePlus className="h-3.5 w-3.5 text-amber-400" />
                                <span>Surtir</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* VISTA TARJETAS MOBILE-FIRST (Siempre activa en Android/iOS, y en PC cuando elige Tarjetas) */}
          <div
            className={`grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 ${
              desktopView === 'table' ? 'md:hidden' : ''
            }`}
          >
            {filtered.map((item) => {
              const agotado = item.stock_actual <= 0;
              const bajo = !agotado && item.stock_actual <= item.stock_minimo;

              return (
                <article
                  key={item.id}
                  className={`deus-card rounded-2xl border-l-4 p-4 hover:shadow-md transition flex flex-col justify-between gap-3 ${
                    agotado
                      ? 'border-l-red-600'
                      : bajo
                        ? 'border-l-amber-500'
                        : 'border-l-emerald-500'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      {agotado ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-black">
                          Agotada ({formatQty(item.stock_actual)})
                        </span>
                      ) : bajo ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 border border-amber-300 text-amber-950 text-xs font-black">
                          Quedan {formatQty(item.stock_actual)} · mín{' '}
                          {formatQty(item.stock_minimo)}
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

                    <h3 className="font-black text-base text-slate-900 leading-snug">
                      {item.nombre}
                    </h3>

                    <div className="flex items-center gap-2">
                      {item.codigo ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 font-mono font-bold text-xs text-slate-700 max-w-full">
                          <Barcode className="h-3.5 w-3.5 text-orange-600 shrink-0" />
                          <span className="truncate">{item.codigo}</span>
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400 font-semibold">
                          Sin código asignado
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <div>
                      <span className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                        Precio Público
                      </span>
                      <span className="text-xl font-black tabular-nums text-slate-900">
                        {item.precio_venta !== null
                          ? formatMXN(item.precio_venta)
                          : 'Sin precio'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          hapticTap(12);
                          setEditingRef(item);
                          setFormOpen(true);
                        }}
                        className="min-h-12 px-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-extrabold text-xs flex items-center gap-1.5 active:scale-95 transition"
                      >
                        <Edit3 className="h-4 w-4" />
                        <span>Editar</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          hapticTap(15);
                          setResurtirRef(item);
                        }}
                        className="min-h-12 px-4 rounded-xl bg-slate-950 hover:bg-slate-800 text-white font-black text-xs flex items-center gap-1.5 shadow-2xs active:scale-95 transition"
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
        </>
      )}

      {/* Botón Flotante de Escaneo para Pulgar Derecho en Android / iOS */}
      {refacciones.length > 0 && (
        <div className="md:hidden fixed bottom-21 right-3.5 z-20">
          <button
            type="button"
            onClick={() => {
              hapticTap(20);
              setScannerOpen(true);
            }}
            className="min-h-13 px-4 rounded-2xl bg-slate-950 text-white border border-orange-500/45 shadow-[0_10px_24px_rgba(9,13,22,0.4)] flex items-center gap-2 font-black text-xs active:scale-95 transition"
          >
            <ScanLine className="h-5 w-5 text-orange-400" />
            <span>Escanear Stock</span>
          </button>
        </div>
      )}

      <BarcodeScannerModal
        isOpen={scannerOpen}
        title="Escanear Producto — Deus Bruce"
        subtitle="Si existe podrás sumar stock; si es nuevo abrirá su alta inmediata"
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
          setBannerMsg(`Guardada en stock Deus Bruce: "${saved.nombre}"`);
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
