import React, { useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowDown,
  Barcode,
  Camera,
  CheckCircle2,
  Minus,
  Plus,
  PlusCircle,
  QrCode,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  Wrench,
  X
} from 'lucide-react';
import { db } from '../db/localDb';
import { cargarCatalogoEjemploTaller, registrarMovimiento } from '../db/repository';
import {
  CATEGORIAS_RAPIDAS,
  SERVICIOS_FRECUENTES,
  type ItemCarrito,
  type MetodoPago,
  type Refaccion
} from '../types/models';
import { formatMXN, formatQty, generateId, matchesSearch } from '../lib/format';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { RefaccionFormModal } from '../components/RefaccionFormModal';
import { playScanBeep, useUsbBarcodeScanner } from '../hooks/useUsbBarcodeScanner';

interface ItemCarritoConCatalogo extends ItemCarrito {
  guardar_en_catalogo?: boolean;
}

interface CobrarViewProps {
  onGoToInventario?: () => void;
}

export const CobrarView: React.FC<CobrarViewProps> = ({ onGoToInventario }) => {
  const refacciones = useLiveQuery(
    () => db.refacciones.filter((r) => r.activo).toArray(),
    [],
    []
  );

  const ticketRef = useRef<HTMLDivElement | null>(null);

  // Modo claro: Venta de mostrador (refaccionaria) o Servicio de taller
  const [modo, setModo] = useState<'venta' | 'servicio'>('venta');

  // Buscador de refacciones
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>('Todas');

  // Carrito de piezas
  const [carrito, setCarrito] = useState<ItemCarritoConCatalogo[]>([]);

  // Datos cuando es trabajo de taller
  const [descripcionServicio, setDescripcionServicio] = useState('');
  const [manoObra, setManoObra] = useState('');

  // Pago
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('efectivo');
  const [efectivoMixto, setEfectivoMixto] = useState('');
  const [notas, setNotas] = useState('');

  // Pieza suelta sin registrar (al vuelo)
  const [piezaLibreOpen, setPiezaLibreOpen] = useState(false);
  const [libreNombre, setLibreNombre] = useState('');
  const [librePrecio, setLibrePrecio] = useState('');
  const [libreGuardarCatalogo, setLibreGuardarCatalogo] = useState(true);

  // Escáner y modal para registrar pieza nueva desde aquí mismo
  const [scannerOpen, setScannerOpen] = useState(false);
  const [newPieceModalOpen, setNewPieceModalOpen] = useState(false);
  const [unknownCodeModal, setUnknownCodeModal] = useState<string | null>(null);

  // Mensajes claros
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'warn' | 'err';
    text: string;
  } | null>(null);

  const agregarRefaccionAlCarrito = (ref: Refaccion) => {
    setCarrito((prev) => {
      const idx = prev.findIndex((it) => it.refaccion_id === ref.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], cantidad: copy[idx].cantidad + 1 };
        return copy;
      }
      return [
        ...prev,
        {
          uid: generateId(),
          refaccion_id: ref.id,
          nombre: ref.nombre,
          codigo: ref.codigo,
          cantidad: 1,
          precio_unitario: ref.precio_venta ?? 0,
          costo_unitario: ref.costo_unitario,
          stock_disponible: ref.stock_actual
        }
      ];
    });
  };

  const restarRefaccionDesdeCatalogo = (refId: string) => {
    setCarrito((prev) =>
      prev
        .map((it) =>
          it.refaccion_id === refId
            ? { ...it, cantidad: Number((it.cantidad - 1).toFixed(2)) }
            : it
        )
        .filter((it) => it.cantidad > 0)
    );
  };

  const handleCodeDetected = (code: string) => {
    const found = refacciones.find(
      (r) => r.codigo && r.codigo.toLowerCase() === code.toLowerCase()
    );
    if (found) {
      agregarRefaccionAlCarrito(found);
      setFeedback({
        type: 'ok',
        text: `Agregada: ${found.nombre} (${formatMXN(found.precio_venta ?? 0)})`
      });
    } else {
      setUnknownCodeModal(code);
      setNewPieceModalOpen(true);
    }
  };

  useUsbBarcodeScanner(
    (code) => {
      playScanBeep();
      handleCodeDetected(code);
    },
    !scannerOpen && !newPieceModalOpen && !piezaLibreOpen
  );

  const resultadosCatalogo = useMemo(() => {
    const list = refacciones.filter((r) => {
      if (catFilter !== 'Todas' && r.categoria_o_modelo !== catFilter) return false;
      return matchesSearch(search, [r.nombre, r.codigo, r.categoria_o_modelo]);
    });
    return list
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
      .slice(0, search.trim() ? 36 : 16);
  }, [refacciones, catFilter, search]);

  const totalPiezasEnCuenta = useMemo(
    () => carrito.reduce((sum, it) => sum + it.cantidad, 0),
    [carrito]
  );

  const subtotalRefacciones = useMemo(
    () => carrito.reduce((sum, it) => sum + it.cantidad * it.precio_unitario, 0),
    [carrito]
  );

  const numManoObra = modo === 'servicio' ? Number(manoObra || 0) : 0;
  const granTotal = Number((subtotalRefacciones + numManoObra).toFixed(2));

  const numEfectivoMixto = Number(efectivoMixto || 0);
  const numTransferenciaMixto = Math.max(
    0,
    Number((granTotal - numEfectivoMixto).toFixed(2))
  );

  const cambiarCantidad = (uid: string, delta: number) => {
    setCarrito((prev) =>
      prev
        .map((it) =>
          it.uid === uid
            ? { ...it, cantidad: Number((it.cantidad + delta).toFixed(2)) }
            : it
        )
        .filter((it) => it.cantidad > 0)
    );
  };

  const cambiarPrecioUnitario = (uid: string, val: string) => {
    const parsed = val === '' ? 0 : Number(val);
    setCarrito((prev) =>
      prev.map((it) =>
        it.uid === uid
          ? { ...it, precio_unitario: Number.isNaN(parsed) ? 0 : parsed }
          : it
      )
    );
  };

  const eliminarDelCarrito = (uid: string) => {
    setCarrito((prev) => prev.filter((it) => it.uid !== uid));
  };

  const handleAgregarPiezaLibre = (e: React.FormEvent) => {
    e.preventDefault();
    if (!libreNombre.trim()) return;
    const precio = Number(librePrecio || 0);
    setCarrito((prev) => [
      ...prev,
      {
        uid: generateId(),
        refaccion_id: null,
        nombre: libreNombre.trim(),
        codigo: null,
        cantidad: 1,
        precio_unitario: Number.isNaN(precio) ? 0 : precio,
        costo_unitario: null,
        stock_disponible: null,
        guardar_en_catalogo: libreGuardarCatalogo
      }
    ]);
    setLibreNombre('');
    setLibrePrecio('');
    setPiezaLibreOpen(false);
  };

  const sumarManoObra = (monto: number) => {
    const actual = Number(manoObra || 0);
    setManoObra(String(actual + monto));
  };

  const limpiarCuenta = () => {
    setCarrito([]);
    setDescripcionServicio('');
    setManoObra('');
    setMetodoPago('efectivo');
    setEfectivoMixto('');
    setNotas('');
  };

  const scrollToTicket = () => {
    ticketRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleCobrar = async () => {
    if (granTotal <= 0 && carrito.length === 0) {
      setFeedback({
        type: 'err',
        text: 'Primero elige una refacción o escribe cuánto cobrarás de mano de obra.'
      });
      return;
    }

    let montoEfectivo = granTotal;
    let montoTransferencia = 0;

    if (metodoPago === 'transferencia') {
      montoEfectivo = 0;
      montoTransferencia = granTotal;
    } else if (metodoPago === 'mixto') {
      if (numEfectivoMixto <= 0 || numEfectivoMixto >= granTotal) {
        setFeedback({
          type: 'err',
          text: 'Escribe cuánto te dieron en efectivo (debe ser menor al total).'
        });
        return;
      }
      montoEfectivo = numEfectivoMixto;
      montoTransferencia = numTransferenciaMixto;
    }

    setSaving(true);
    setFeedback(null);

    try {
      const { alertasStockNegativo } = await registrarMovimiento({
        tipo: modo,
        descripcion_servicio:
          modo === 'servicio'
            ? descripcionServicio.trim() || 'Trabajo de taller'
            : 'Venta de refacción',
        monto_mano_obra: numManoObra,
        metodo_pago: metodoPago,
        monto_efectivo: montoEfectivo,
        monto_transferencia: montoTransferencia,
        notas: notas.trim() || null,
        items: carrito.map((it) => ({
          refaccion_id: it.refaccion_id,
          nombre_snapshot: it.nombre,
          cantidad: it.cantidad,
          precio_unitario_cobrado: it.precio_unitario,
          costo_unitario_snapshot: it.costo_unitario,
          guardar_en_catalogo: it.guardar_en_catalogo
        }))
      });

      playScanBeep();
      const resumenCobro = formatMXN(granTotal);
      limpiarCuenta();

      if (alertasStockNegativo.length > 0) {
        setFeedback({
          type: 'warn',
          text: `Venta guardada por ${resumenCobro}. Nota: ${alertasStockNegativo.join(', ')} quedó en negativo; recuerda anotar su entrada después.`
        });
      } else {
        setFeedback({
          type: 'ok',
          text: `¡Listo! Se guardó el cobro por ${resumenCobro} en ${metodoPago.toUpperCase()}.`
        });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo guardar el cobro.'
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-4 pb-36 md:pb-12 space-y-4">
      {/* Aviso de éxito o alerta */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 rounded-2xl border-2 px-4 py-3.5 text-sm font-extrabold shadow-2xs ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
              : feedback.type === 'warn'
                ? 'bg-amber-50 border-amber-400 text-amber-950'
                : 'bg-red-50 border-red-400 text-red-900'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1.5 rounded-xl hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* PASO 1: ¿QUÉ VAS A REGISTRAR? (2 tarjetas súper claras) */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={() => setModo('venta')}
          className={`rounded-2xl sm:rounded-3xl border-2 p-3.5 sm:p-4 text-left transition flex items-center gap-3 active:scale-[0.99] ${
            modo === 'venta'
              ? 'border-orange-500 bg-orange-50/90 shadow-xs'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div
            className={`h-11 w-11 sm:h-12 sm:w-12 rounded-2xl flex items-center justify-center shrink-0 ${
              modo === 'venta'
                ? 'bg-orange-500 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            <ShoppingBag className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <span className="block font-black text-sm sm:text-base text-slate-900 leading-tight">
              Venta de Refacción
            </span>
            <span className="hidden sm:block text-xs font-medium text-slate-500 mt-0.5">
              Mostrador: solo vendes piezas
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setModo('servicio')}
          className={`rounded-2xl sm:rounded-3xl border-2 p-3.5 sm:p-4 text-left transition flex items-center gap-3 active:scale-[0.99] ${
            modo === 'servicio'
              ? 'border-orange-500 bg-orange-50/90 shadow-xs'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div
            className={`h-11 w-11 sm:h-12 sm:w-12 rounded-2xl flex items-center justify-center shrink-0 ${
              modo === 'servicio'
                ? 'bg-orange-500 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            <Wrench className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <span className="block font-black text-sm sm:text-base text-slate-900 leading-tight">
              Servicio / Reparación
            </span>
            <span className="hidden sm:block text-xs font-medium text-slate-500 mt-0.5">
              Mano de obra + piezas usadas
            </span>
          </div>
        </button>
      </div>

      {/* Distribución Responsiva: Catálogo a la izquierda + Cuenta fija a la derecha en PC */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* COLUMNA IZQUIERDA: Escanear QR/Barras y Buscar Piezas */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-3xl bg-white border border-slate-200/90 p-4 sm:p-5 shadow-2xs space-y-4">
            {/* Botón Principal de Escaneo QR/Barras + Alta Rápida */}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="flex-1 min-h-14 px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-black text-sm sm:text-base flex items-center justify-center gap-2.5 shadow-sm active:scale-[0.99]"
              >
                <Camera className="h-5 w-5 text-orange-400 shrink-0" />
                <span>Escanear QR o Código de Barras</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setUnknownCodeModal(null);
                  setNewPieceModalOpen(true);
                }}
                className="min-h-14 px-4 rounded-2xl bg-orange-50 hover:bg-orange-100 border-2 border-orange-200 text-orange-900 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 active:scale-[0.99]"
              >
                <Plus className="h-4 w-4 text-orange-600 shrink-0" />
                <span>Registrar pieza nueva</span>
              </button>
            </div>

            {/* Buscador grande y claro */}
            <div className="relative">
              <Search className="h-5 w-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="O busca por nombre o moto (ej. aceite, bujia, ft150)..."
                className="w-full min-h-13 pl-12 pr-11 rounded-2xl bg-slate-50 border-2 border-slate-200 font-bold text-slate-900 focus:bg-white focus:border-orange-500 focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-xl bg-slate-200 p-1.5 text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* Filtros por categoría + Opción de pieza suelta al vuelo */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar py-0.5 flex-1">
                {['Todas', ...CATEGORIAS_RAPIDAS].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCatFilter(cat)}
                    className={`shrink-0 px-3.5 py-1.5 rounded-xl text-xs font-extrabold border transition ${
                      catFilter === cat
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setPiezaLibreOpen((v) => !v)}
                className="shrink-0 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-950 text-xs font-extrabold flex items-center gap-1"
              >
                <PlusCircle className="h-3.5 w-3.5 text-amber-700" />
                <span>Concepto libre</span>
              </button>
            </div>

            {/* Formulario desplegable para concepto libre (ej. tornillos sueltos) */}
            {piezaLibreOpen && (
              <form
                onSubmit={handleAgregarPiezaLibre}
                className="rounded-2xl bg-amber-50/90 border-2 border-amber-300 p-3.5 space-y-3"
              >
                <p className="text-xs font-extrabold text-amber-950">
                  Cobrar pieza rápida que no está en tu lista:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    required
                    value={libreNombre}
                    onChange={(e) => setLibreNombre(e.target.value)}
                    placeholder="Ej. 2 tornillos escape, rondana..."
                    className="sm:col-span-2 min-h-12 px-3.5 rounded-xl bg-white border border-amber-300 font-bold"
                  />
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    required
                    value={librePrecio}
                    onChange={(e) => setLibrePrecio(e.target.value)}
                    placeholder="Precio $"
                    className="min-h-12 px-3.5 rounded-xl bg-white border border-amber-300 font-black tabular-nums"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={libreGuardarCatalogo}
                      onChange={(e) => setLibreGuardarCatalogo(e.target.checked)}
                      className="h-4 w-4 rounded accent-orange-600"
                    />
                    <span>Guardar también en mi inventario</span>
                  </label>
                  <button
                    type="submit"
                    className="min-h-10 px-4 rounded-xl bg-slate-900 text-white text-xs font-black"
                  >
                    Agregar a la cuenta
                  </button>
                </div>
              </form>
            )}

            {/* Cuadrícula de Refacciones para tocar y sumar */}
            {refacciones.length === 0 ? (
              <div className="rounded-2xl border-2 border-dashed border-slate-200 p-6 text-center space-y-3">
                <p className="font-extrabold text-slate-800">
                  Todavía no tienes refacciones guardadas
                </p>
                <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
                  Registra tus piezas con QR, código de barras o nombre, o carga ejemplos para probar cómo se cobra.
                </p>
                <div className="flex flex-wrap justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={async () => {
                      await cargarCatalogoEjemploTaller();
                      setFeedback({
                        type: 'ok',
                        text: 'Se cargaron 8 refacciones de prueba. ¡Toca cualquiera para cobrarla!'
                      });
                    }}
                    className="min-h-11 px-4 rounded-xl bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1.5"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>Cargar 8 piezas de ejemplo</span>
                  </button>
                  {onGoToInventario && (
                    <button
                      type="button"
                      onClick={onGoToInventario}
                      className="min-h-11 px-4 rounded-xl bg-slate-900 text-white font-bold text-xs"
                    >
                      Ir a Inventario
                    </button>
                  )}
                </div>
              </div>
            ) : resultadosCatalogo.length === 0 ? (
              <div className="py-6 text-center space-y-2">
                <p className="text-sm font-bold text-slate-600">
                  No aparece "{search}" en esta categoría.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setUnknownCodeModal(null);
                    setNewPieceModalOpen(true);
                  }}
                  className="min-h-11 px-4 rounded-xl bg-orange-500 text-white font-extrabold text-xs inline-flex items-center gap-1.5"
                >
                  <Plus className="h-4 w-4" />
                  <span>Registrar "{search.trim()}" y agregarla</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[430px] overflow-y-auto pr-0.5">
                {resultadosCatalogo.map((ref) => {
                  const enCarrito = carrito.find((c) => c.refaccion_id === ref.id);
                  const sinStock = ref.stock_actual <= 0;
                  const bajo = !sinStock && ref.stock_actual <= ref.stock_minimo;

                  return (
                    <div
                      key={ref.id}
                      className={`rounded-2xl border-2 p-3.5 transition flex items-center justify-between gap-2 ${
                        enCarrito
                          ? 'border-emerald-500 bg-emerald-50/60 shadow-2xs'
                          : 'border-slate-200/90 hover:border-slate-300 bg-slate-50/50'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => agregarRefaccionAlCarrito(ref)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="font-extrabold text-sm text-slate-900 leading-snug line-clamp-2">
                          {ref.nombre}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 mt-1.5">
                          <span className="text-base font-black text-emerald-700 tabular-nums">
                            {ref.precio_venta !== null ? formatMXN(ref.precio_venta) : '$0'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              sinStock
                                ? 'bg-red-100 text-red-800'
                                : bajo
                                  ? 'bg-amber-100 text-amber-950'
                                  : 'bg-slate-200/80 text-slate-700'
                            }`}
                          >
                            {sinStock
                              ? 'En cero'
                              : `Hay ${formatQty(ref.stock_actual)}`}
                          </span>
                          {ref.codigo && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-mono text-slate-400">
                              <QrCode className="h-3 w-3" />
                              <Barcode className="h-3 w-3" />
                            </span>
                          )}
                        </div>
                      </button>

                      {/* Control directo + / - en la tarjeta */}
                      {enCarrito ? (
                        <div className="flex items-center gap-1 bg-white rounded-xl border border-emerald-300 p-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => restarRefaccionDesdeCatalogo(ref.id)}
                            className="h-9 w-9 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center"
                          >
                            <Minus className="h-4 w-4" />
                          </button>
                          <span className="min-w-6 text-center font-black text-sm text-emerald-800 tabular-nums">
                            {formatQty(enCarrito.cantidad)}
                          </span>
                          <button
                            type="button"
                            onClick={() => agregarRefaccionAlCarrito(ref)}
                            className="h-9 w-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center"
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => agregarRefaccionAlCarrito(ref)}
                          className="h-11 px-3.5 rounded-xl bg-white hover:bg-orange-500 hover:text-white border-2 border-slate-200 hover:border-orange-500 text-slate-800 font-extrabold text-xs flex items-center gap-1 transition shrink-0 active:scale-95"
                        >
                          <Plus className="h-4 w-4" />
                          <span>Sumar</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* COLUMNA DERECHA: Mano de Obra (si es servicio) + Ticket y Cobro Fijo */}
        <div
          ref={ticketRef}
          className="lg:col-span-5 lg:sticky lg:top-20 space-y-4 scroll-mt-20"
        >
          {/* Sección exclusiva cuando eligió Servicio / Reparación */}
          {modo === 'servicio' && (
            <div className="rounded-3xl bg-white border-2 border-orange-200 p-4 sm:p-5 shadow-2xs space-y-3.5">
              <div className="flex items-center gap-2">
                <Wrench className="h-5 w-5 text-orange-600" />
                <h2 className="font-black text-base text-slate-900">
                  Datos del Trabajo / Mano de Obra
                </h2>
              </div>

              <div>
                <input
                  type="text"
                  value={descripcionServicio}
                  onChange={(e) => setDescripcionServicio(e.target.value)}
                  placeholder="¿Qué reparación hiciste? (Ej. Afinación FT150)"
                  className="w-full min-h-12 px-3.5 rounded-xl border-2 border-slate-200 font-bold focus:border-orange-500 focus:outline-none mb-2"
                />
                <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {SERVICIOS_FRECUENTES.map((srv) => (
                    <button
                      key={srv}
                      type="button"
                      onClick={() => setDescripcionServicio(srv)}
                      className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                        descripcionServicio === srv
                          ? 'bg-orange-500 text-white border-orange-500'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {srv}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1">
                  ¿Cuánto cobras de pura Mano de Obra? ($)
                </label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-xl font-black text-slate-400">
                    $
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    value={manoObra}
                    onChange={(e) => setManoObra(e.target.value)}
                    placeholder="0"
                    className="w-full min-h-13 pl-9 pr-16 rounded-2xl border-2 border-amber-300 bg-amber-50/40 text-2xl font-black tabular-nums text-slate-900 focus:border-orange-500 focus:outline-none"
                  />
                  {manoObra && (
                    <button
                      type="button"
                      onClick={() => setManoObra('')}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-extrabold text-slate-500 hover:text-slate-800"
                    >
                      Limpiar
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-5 gap-1.5 mt-2">
                  {[50, 100, 150, 200, 350].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => sumarManoObra(val)}
                      className="min-h-10 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 font-black text-xs text-slate-800 active:scale-95 tabular-nums"
                    >
                      +${val}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TARJETA DE LA CUENTA Y BOTÓN DE COBRAR */}
          <div className="rounded-3xl bg-white border-2 border-slate-200 p-4 sm:p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-black text-base text-slate-900">
                Resumen de la Cuenta
              </h2>
              {(carrito.length > 0 || manoObra) && (
                <button
                  type="button"
                  onClick={limpiarCuenta}
                  className="text-xs font-extrabold text-red-600 hover:underline"
                >
                  Limpiar todo
                </button>
              )}
            </div>

            {/* Lista de piezas agregadas */}
            {carrito.length === 0 ? (
              <div className="rounded-2xl bg-slate-50 border border-dashed border-slate-200 p-4 text-center text-xs sm:text-sm font-medium text-slate-500">
                {modo === 'servicio'
                  ? 'Si usaste refacciones en el trabajo, tócalas o escanéalas para descontarlas del inventario.'
                  : 'Escanea un QR / código de barras o toca una pieza de la lista para cobrar.'}
              </div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-0.5">
                {carrito.map((item) => (
                  <div
                    key={item.uid}
                    className="rounded-2xl bg-slate-50 border border-slate-200/90 p-3 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-extrabold text-sm text-slate-900 truncate">
                        {item.nombre}
                      </p>
                      <div className="flex items-center gap-1.5 mt-1">
                        <span className="text-xs font-bold text-slate-500">Precio $</span>
                        <input
                          type="number"
                          inputMode="decimal"
                          step="any"
                          min="0"
                          value={item.precio_unitario || ''}
                          onChange={(e) => cambiarPrecioUnitario(item.uid, e.target.value)}
                          className="w-20 px-2 py-1 rounded-lg border border-slate-300 bg-white font-black text-xs tabular-nums"
                        />
                        <span className="text-xs font-black text-slate-900 ml-auto tabular-nums">
                          {formatMXN(item.cantidad * item.precio_unitario)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => cambiarCantidad(item.uid, -1)}
                        className="h-9 w-9 rounded-xl bg-white border border-slate-300 flex items-center justify-center"
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <span className="min-w-6 text-center font-black text-sm tabular-nums">
                        {formatQty(item.cantidad)}
                      </span>
                      <button
                        type="button"
                        onClick={() => cambiarCantidad(item.uid, 1)}
                        className="h-9 w-9 rounded-xl bg-white border border-slate-300 flex items-center justify-center"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => eliminarDelCarrito(item.uid)}
                        className="h-9 w-8 rounded-xl text-red-500 hover:text-red-700 flex items-center justify-center"
                        title="Quitar"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Total grande */}
            <div className="rounded-2xl bg-slate-900 text-white p-4 space-y-1.5">
              {modo === 'servicio' && (
                <div className="flex justify-between text-xs text-slate-300 font-semibold tabular-nums">
                  <span>
                    Refacciones ({formatMXN(subtotalRefacciones)}) + Mano de obra ({formatMXN(numManoObra)})
                  </span>
                </div>
              )}
              <div className="flex items-baseline justify-between">
                <span className="text-sm font-extrabold uppercase tracking-wide text-slate-300">
                  Total a cobrar
                </span>
                <span className="text-3xl font-black tabular-nums text-white">
                  {formatMXN(granTotal)}
                </span>
              </div>
            </div>

            {/* ¿Cómo pagó el cliente? */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-slate-700">
                  ¿Cómo te paga el cliente?
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setMetodoPago((m) => (m === 'mixto' ? 'efectivo' : 'mixto'))
                  }
                  className="text-xs font-bold text-orange-700 hover:underline"
                >
                  {metodoPago === 'mixto'
                    ? 'Volver a un solo pago'
                    : 'Mitad efectivo y mitad transferencia'}
                </button>
              </div>

              {metodoPago !== 'mixto' ? (
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setMetodoPago('efectivo')}
                    className={`min-h-14 rounded-2xl border-2 font-black text-base flex items-center justify-center gap-2 transition active:scale-[0.98] ${
                      metodoPago === 'efectivo'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-950 shadow-2xs'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    <span>💵 Efectivo</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMetodoPago('transferencia')}
                    className={`min-h-14 rounded-2xl border-2 font-black text-base flex items-center justify-center gap-2 transition active:scale-[0.98] ${
                      metodoPago === 'transferencia'
                        ? 'border-blue-600 bg-blue-50 text-blue-950 shadow-2xs'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    <span>📲 Transferencia</span>
                  </button>
                </div>
              ) : (
                <div className="rounded-2xl bg-slate-50 p-3.5 border border-slate-200 grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-extrabold text-emerald-800 mb-1">
                      💵 Dio en Efectivo ($)
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      value={efectivoMixto}
                      onChange={(e) => setEfectivoMixto(e.target.value)}
                      placeholder="Ej. 200"
                      className="w-full min-h-11 px-3 rounded-xl bg-white border border-slate-300 font-black tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-blue-800 mb-1">
                      📲 Transfiere el resto
                    </label>
                    <div className="min-h-11 px-3 rounded-xl bg-blue-50 border border-blue-200 font-black tabular-nums flex items-center text-blue-950">
                      {formatMXN(numTransferenciaMixto)}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <input
              type="text"
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              placeholder="Nota opcional (ej. Moto Italika roja, cliente Juan)..."
              className="w-full min-h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium focus:bg-white focus:border-slate-900 focus:outline-none"
            />

            <button
              type="button"
              disabled={saving || (granTotal <= 0 && carrito.length === 0)}
              onClick={() => void handleCobrar()}
              className="w-full min-h-15 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white font-black text-lg shadow-lg active:scale-[0.99] transition flex items-center justify-center gap-2 tabular-nums"
            >
              <span>
                {saving
                  ? 'Guardando cobro...'
                  : `Registrar Cobro ${formatMXN(granTotal)}`}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Barra Flotante Rápida en Celular para bajar directo a Cobrar */}
      {(granTotal > 0 || carrito.length > 0) && (
        <div className="lg:hidden fixed bottom-19 inset-x-3 z-20">
          <button
            type="button"
            onClick={scrollToTicket}
            className="w-full min-h-13 px-4 rounded-2xl bg-emerald-600 text-white shadow-xl flex items-center justify-between font-black text-sm active:scale-[0.99]"
          >
            <span>
              Cuenta: {formatQty(totalPiezasEnCuenta)} pza(s) · {formatMXN(granTotal)}
            </span>
            <span className="inline-flex items-center gap-1 bg-emerald-700 px-3 py-1.5 rounded-xl text-xs">
              Ir a Cobrar <ArrowDown className="h-4 w-4" />
            </span>
          </button>
        </div>
      )}

      {/* Lector de QR y Código de Barras */}
      <BarcodeScannerModal
        isOpen={scannerOpen}
        title="Escanear para Cobrar"
        subtitle="Lee el código QR o de barras de la pieza para sumarla a la cuenta"
        onClose={() => setScannerOpen(false)}
        onDetected={(code) => {
          setScannerOpen(false);
          handleCodeDetected(code);
        }}
      />

      {/* Alta rápida si escanea un código nuevo o toca "Registrar pieza nueva" */}
      <RefaccionFormModal
        isOpen={newPieceModalOpen}
        prefilledCode={unknownCodeModal}
        prefilledName={!unknownCodeModal && search.trim() ? search.trim() : null}
        onClose={() => {
          setNewPieceModalOpen(false);
          setUnknownCodeModal(null);
        }}
        onSaved={(nuevaRef) => {
          setNewPieceModalOpen(false);
          setUnknownCodeModal(null);
          agregarRefaccionAlCarrito(nuevaRef);
          setFeedback({
            type: 'ok',
            text: `Pieza registrada en inventario y sumada a la cuenta: ${nuevaRef.nombre}`
          });
        }}
      />
    </div>
  );
};
