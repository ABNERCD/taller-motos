import React, { useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Banknote,
  Barcode,
  CheckCircle2,
  ChevronUp,
  Minus,
  Plus,
  PlusCircle,
  ScanLine,
  Search,
  ShoppingBag,
  Smartphone,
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
import { hapticTap, useModalBackHandler } from '../hooks/useModalBackHandler';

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

  // Modo: Venta de mostrador vs Servicio mecánico
  const [modo, setModo] = useState<'venta' | 'servicio'>('venta');

  // Buscador y categoría
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>('Todas');

  // Carrito
  const [carrito, setCarrito] = useState<ItemCarritoConCatalogo[]>([]);

  // Datos de servicio mecánico
  const [descripcionServicio, setDescripcionServicio] = useState('');
  const [manoObra, setManoObra] = useState('');

  // Pago
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('efectivo');
  const [efectivoMixto, setEfectivoMixto] = useState('');
  const [billeteRecibido, setBilleteRecibido] = useState('');
  const [notas, setNotas] = useState('');

  // Concepto libre al vuelo
  const [piezaLibreOpen, setPiezaLibreOpen] = useState(false);
  const [libreNombre, setLibreNombre] = useState('');
  const [librePrecio, setLibrePrecio] = useState('');
  const [libreGuardarCatalogo, setLibreGuardarCatalogo] = useState(true);

  // Drawer de cuenta rápida en móvil + Escáner + Alta rápida
  const [mobileTicketOpen, setMobileTicketOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [newPieceModalOpen, setNewPieceModalOpen] = useState(false);
  const [unknownCodeModal, setUnknownCodeModal] = useState<string | null>(null);

  useModalBackHandler(mobileTicketOpen, () => setMobileTicketOpen(false));

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'warn' | 'err';
    text: string;
  } | null>(null);

  const agregarRefaccionAlCarrito = (ref: Refaccion) => {
    hapticTap(14);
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
    const clean = code.trim();
    const found = refacciones.find(
      (r) => r.codigo && r.codigo.toLowerCase() === clean.toLowerCase()
    );
    if (found) {
      agregarRefaccionAlCarrito(found);
      setFeedback({
        type: 'ok',
        text: `Sumada a la cuenta: ${found.nombre} (${formatMXN(found.precio_venta ?? 0)})`
      });
    } else {
      setUnknownCodeModal(clean);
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
      .slice(0, search.trim() ? 40 : 20);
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
    setBilleteRecibido('');
    setNotas('');
    setMobileTicketOpen(false);
  };

  const handleCobrar = async () => {
    if (granTotal <= 0 && carrito.length === 0) {
      setFeedback({
        type: 'err',
        text: 'Agrega al menos una refacción o captura el monto de mano de obra.'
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
          text: 'Indica cuánto recibiste en efectivo (debe ser menor al total).'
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
            ? descripcionServicio.trim() || 'Servicio mecánico'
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

      hapticTap([35, 25, 65]);
      playScanBeep();
      const resumenCobro = formatMXN(granTotal);
      limpiarCuenta();

      if (alertasStockNegativo.length > 0) {
        setFeedback({
          type: 'warn',
          text: `Cobro registrado por ${resumenCobro}. ${alertasStockNegativo.join(', ')} quedó en negativo; recuerda registrar su entrada.`
        });
      } else {
        setFeedback({
          type: 'ok',
          text: `Cobro guardado: ${resumenCobro} (${metodoPago.toUpperCase()}).`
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

  // Contenido reutilizable del panel de cobro (columna fija en PC y bottom-sheet rápido en celular)
  const renderCheckoutContent = () => (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-black text-base text-slate-900">
          Cuenta Actual ({formatQty(totalPiezasEnCuenta)} pzas)
        </h2>
        {(carrito.length > 0 || manoObra) && (
          <button
            type="button"
            onClick={limpiarCuenta}
            className="min-h-9 px-2.5 rounded-lg text-xs font-extrabold text-red-600 hover:bg-red-50 transition"
          >
            Vaciar cuenta
          </button>
        )}
      </div>

      {/* Lista de productos en la cuenta */}
      {carrito.length === 0 ? (
        <div className="rounded-2xl bg-slate-50 border border-dashed border-slate-200 p-4 text-center text-xs sm:text-sm font-semibold text-slate-500">
          {modo === 'servicio'
            ? 'Si instalaste refacciones del stock, escanéalas o tócalas para descontarlas.'
            : 'Escanea un código de barras o toca una refacción para iniciar la venta.'}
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
                <div className="flex items-center gap-1.5 mt-1.5">
                  <span className="text-[11px] font-bold text-slate-500">c/u $</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    value={item.precio_unitario || ''}
                    onChange={(e) => cambiarPrecioUnitario(item.uid, e.target.value)}
                    className="w-20 min-h-9 px-2 rounded-lg border border-slate-300 bg-white font-black text-xs tabular-nums focus:border-orange-500 focus:outline-none"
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
                  className="h-10 w-10 rounded-xl bg-white border border-slate-300 flex items-center justify-center active:scale-95"
                  aria-label="Restar uno"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="min-w-6 text-center font-black text-sm tabular-nums">
                  {formatQty(item.cantidad)}
                </span>
                <button
                  type="button"
                  onClick={() => cambiarCantidad(item.uid, 1)}
                  className="h-10 w-10 rounded-xl bg-white border border-slate-300 flex items-center justify-center active:scale-95"
                  aria-label="Sumar uno"
                >
                  <Plus className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => eliminarDelCarrito(item.uid)}
                  className="h-10 w-9 rounded-xl text-red-500 hover:bg-red-50 flex items-center justify-center"
                  aria-label="Eliminar partida"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Bloque Total */}
      <div className="rounded-2xl carbon-header text-white p-4 space-y-1.5 shadow-sm">
        {modo === 'servicio' && (
          <div className="flex justify-between text-xs text-slate-300 font-bold tabular-nums">
            <span>Refacciones: {formatMXN(subtotalRefacciones)}</span>
            <span>M. Obra: {formatMXN(numManoObra)}</span>
          </div>
        )}
        <div className="flex items-baseline justify-between">
          <span className="text-xs font-extrabold uppercase tracking-wider text-orange-400">
            Total a Cobrar
          </span>
          <span className="text-3xl font-black tabular-nums text-white">
            {formatMXN(granTotal)}
          </span>
        </div>
      </div>

      {/* Selección de método de pago */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-extrabold text-slate-700">
            Método de pago
          </span>
          <button
            type="button"
            onClick={() =>
              setMetodoPago((m) => (m === 'mixto' ? 'efectivo' : 'mixto'))
            }
            className="text-xs font-extrabold text-orange-700 hover:underline py-1"
          >
            {metodoPago === 'mixto' ? 'Pago único' : 'Pago mixto (Efec + Transf)'}
          </button>
        </div>

        {metodoPago !== 'mixto' ? (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  hapticTap(12);
                  setMetodoPago('efectivo');
                }}
                className={`min-h-13 rounded-2xl border-2 font-black text-sm flex items-center justify-center gap-2 transition active:scale-[0.98] ${
                  metodoPago === 'efectivo'
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-950 shadow-2xs'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                <Banknote className="h-5 w-5 text-emerald-600 shrink-0" />
                <span>Efectivo</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  hapticTap(12);
                  setMetodoPago('transferencia');
                }}
                className={`min-h-13 rounded-2xl border-2 font-black text-sm flex items-center justify-center gap-2 transition active:scale-[0.98] ${
                  metodoPago === 'transferencia'
                    ? 'border-blue-600 bg-blue-50 text-blue-950 shadow-2xs'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                <Smartphone className="h-5 w-5 text-blue-600 shrink-0" />
                <span>Transferencia</span>
              </button>
            </div>

            {metodoPago === 'efectivo' && granTotal > 0 && (
              <div className="rounded-2xl bg-slate-50 border border-slate-200 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-extrabold text-slate-500">
                    Paga con $
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    value={billeteRecibido}
                    onChange={(e) => setBilleteRecibido(e.target.value)}
                    placeholder={String(Math.ceil(granTotal / 50) * 50)}
                    className="w-20 min-h-9 px-2 rounded-lg bg-white border border-slate-300 text-xs font-black tabular-nums focus:border-emerald-600 focus:outline-none"
                  />
                  {[100, 200, 500]
                    .filter((b) => b >= granTotal)
                    .slice(0, 2)
                    .map((b) => (
                      <button
                        key={b}
                        type="button"
                        onClick={() => setBilleteRecibido(String(b))}
                        className="min-h-9 px-2 rounded-lg bg-white border border-slate-200 text-[11px] font-black text-slate-700 active:scale-95 tabular-nums"
                      >
                        ${b}
                      </button>
                    ))}
                </div>

                {Number(billeteRecibido) >= granTotal && (
                  <span className="text-xs font-black text-emerald-700 bg-emerald-100/80 px-2.5 py-1 rounded-lg tabular-nums">
                    Cambio: {formatMXN(Number(billeteRecibido) - granTotal)}
                  </span>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-2xl bg-slate-50 p-3.5 border border-slate-200 grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-extrabold text-emerald-800 mb-1">
                Efectivo recibido ($)
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={efectivoMixto}
                onChange={(e) => setEfectivoMixto(e.target.value)}
                placeholder="Ej. 200"
                className="w-full min-h-12 px-3 rounded-xl bg-white border border-slate-300 font-black tabular-nums focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-extrabold text-blue-800 mb-1">
                Resto Transferencia
              </label>
              <div className="min-h-12 px-3 rounded-xl bg-blue-50 border border-blue-200 font-black tabular-nums flex items-center text-blue-950">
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
        placeholder="Nota opcional (cliente, placa o modelo de moto)..."
        className="w-full min-h-12 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold focus:bg-white focus:border-slate-900 focus:outline-none"
      />

      <button
        type="button"
        disabled={saving || (granTotal <= 0 && carrito.length === 0)}
        onClick={() => void handleCobrar()}
        className="w-full min-h-14 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white font-black text-base sm:text-lg shadow-lg active:scale-[0.99] transition flex items-center justify-center gap-2 tabular-nums"
      >
        <CheckCircle2 className="h-5 w-5 shrink-0" />
        <span>
          {saving ? 'Registrando cobro...' : `Confirmar Cobro ${formatMXN(granTotal)}`}
        </span>
      </button>
    </div>
  );

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-3.5 pb-36 md:pb-12 space-y-3.5">
      {/* Notificación superior */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs sm:text-sm font-extrabold shadow-xs ${
            feedback.type === 'ok'
              ? 'bg-emerald-950 border-emerald-700 text-emerald-100'
              : feedback.type === 'warn'
                ? 'bg-amber-50 border-amber-400 text-amber-950'
                : 'bg-red-50 border-red-400 text-red-900'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2
              className={`h-5 w-5 shrink-0 ${
                feedback.type === 'ok' ? 'text-emerald-400' : ''
              }`}
            />
            <span className="leading-snug">{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="h-8 w-8 rounded-xl flex items-center justify-center hover:bg-black/10 shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Selector Compacto de Modo (1 sola mano, sin desperdiciar pantalla en móvil) */}
      <div className="deus-card p-1.5 rounded-2xl grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => setModo('venta')}
          className={`min-h-12 px-3 rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition active:scale-[0.99] ${
            modo === 'venta'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <ShoppingBag
            className={`h-4.5 w-4.5 shrink-0 ${
              modo === 'venta' ? 'text-orange-400' : 'text-slate-500'
            }`}
          />
          <span>Venta Mostrador</span>
        </button>

        <button
          type="button"
          onClick={() => setModo('servicio')}
          className={`min-h-12 px-3 rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition active:scale-[0.99] ${
            modo === 'servicio'
              ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Wrench className="h-4.5 w-4.5 shrink-0" />
          <span>Servicio / Taller</span>
        </button>
      </div>

      {/* Si es Servicio / Taller, mostrar captura de Mano de Obra arriba en móvil para flujo natural */}
      {modo === 'servicio' && (
        <section className="rounded-3xl bg-white border-2 border-orange-200 p-4 sm:p-5 shadow-2xs space-y-3">
          <div className="flex items-center gap-2">
            <Wrench className="h-5 w-5 text-orange-600" />
            <h2 className="font-black text-sm sm:text-base text-slate-900">
              Trabajo Mecánico y Mano de Obra
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="space-y-2">
              <input
                type="text"
                value={descripcionServicio}
                onChange={(e) => setDescripcionServicio(e.target.value)}
                placeholder="¿Qué trabajo realizaste? (Ej. Afinación FT150)"
                className="w-full min-h-12 px-3.5 rounded-xl border-2 border-slate-200 font-bold focus:border-orange-500 focus:outline-none"
              />
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {SERVICIOS_FRECUENTES.map((srv) => (
                  <button
                    key={srv}
                    type="button"
                    onClick={() => setDescripcionServicio(srv)}
                    className={`shrink-0 min-h-9 px-3 rounded-xl text-xs font-extrabold border transition ${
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
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-lg font-black text-slate-400">
                  $
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  value={manoObra}
                  onChange={(e) => setManoObra(e.target.value)}
                  placeholder="Mano de obra ($0)"
                  className="w-full min-h-12 pl-9 pr-18 rounded-xl border-2 border-amber-300 bg-amber-50/40 text-xl font-black tabular-nums text-slate-900 focus:border-orange-500 focus:outline-none"
                />
                {manoObra && (
                  <button
                    type="button"
                    onClick={() => setManoObra('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-extrabold text-slate-500 hover:text-slate-800 py-1 px-2"
                  >
                    Borrar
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
        </section>
      )}

      {/* Distribución Responsiva: Catálogo + Ticket lateral en Escritorio */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* COLUMNA IZQUIERDA: Escáner, Búsqueda y Catálogo */}
        <div className="lg:col-span-7 space-y-3.5">
          <div className="deus-card rounded-3xl p-4 sm:p-5 space-y-3.5">
            {/* Barra de Escaneo Principal + Acciones Rápidas */}
            <div className="grid grid-cols-12 gap-2">
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="col-span-7 sm:col-span-7 min-h-13 px-3.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition"
              >
                <ScanLine className="h-5 w-5 text-orange-400 shrink-0" />
                <span className="truncate">Escanear Código</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setUnknownCodeModal(null);
                  setNewPieceModalOpen(true);
                }}
                className="col-span-5 sm:col-span-3 min-h-13 px-2.5 rounded-2xl bg-orange-50 hover:bg-orange-100 border border-orange-200 text-orange-950 font-extrabold text-xs flex items-center justify-center gap-1 active:scale-[0.98] transition"
              >
                <Plus className="h-4 w-4 text-orange-600 shrink-0" />
                <span className="truncate">Pieza nueva</span>
              </button>

              <button
                type="button"
                onClick={() => setPiezaLibreOpen((v) => !v)}
                className="col-span-12 sm:col-span-2 min-h-11 sm:min-h-13 px-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800 font-extrabold text-xs flex items-center justify-center gap-1 active:scale-[0.98] transition"
                title="Cobrar concepto suelto sin código"
              >
                <PlusCircle className="h-4 w-4 text-amber-600 shrink-0" />
                <span>Concepto libre</span>
              </button>
            </div>

            {/* Concepto libre desplegable */}
            {piezaLibreOpen && (
              <form
                onSubmit={handleAgregarPiezaLibre}
                className="rounded-2xl bg-amber-50/90 border-2 border-amber-300 p-3.5 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs font-black text-amber-950">
                    Agregar pieza o cargo suelto al instante:
                  </p>
                  <button
                    type="button"
                    onClick={() => setPiezaLibreOpen(false)}
                    className="text-amber-900 p-1"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    required
                    value={libreNombre}
                    onChange={(e) => setLibreNombre(e.target.value)}
                    placeholder="Ej. Tornillería, soldadura, rondana..."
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
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer min-h-10">
                    <input
                      type="checkbox"
                      checked={libreGuardarCatalogo}
                      onChange={(e) => setLibreGuardarCatalogo(e.target.checked)}
                      className="h-4 w-4 rounded accent-orange-600"
                    />
                    <span>Guardar también en inventario</span>
                  </label>
                  <button
                    type="submit"
                    className="min-h-11 px-4 rounded-xl bg-slate-900 text-white text-xs font-black"
                  >
                    Sumar a cuenta
                  </button>
                </div>
              </form>
            )}

            {/* Buscador */}
            <div className="relative">
              <Search className="h-5 w-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar pieza por nombre, moto o código..."
                className="w-full min-h-13 pl-11 pr-11 rounded-2xl bg-slate-50 border-2 border-slate-200 font-bold text-slate-900 focus:bg-white focus:border-orange-500 focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 h-9 w-9 rounded-xl bg-slate-200 flex items-center justify-center text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* Categorías táctiles */}
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar py-0.5">
              {['Todas', ...CATEGORIAS_RAPIDAS].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCatFilter(cat)}
                  className={`shrink-0 min-h-10 px-3.5 rounded-xl text-xs font-extrabold border transition active:scale-95 ${
                    catFilter === cat
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Lista de Refacciones (sin doble scroll molesto en celular) */}
            {refacciones.length === 0 ? (
              <div className="rounded-2xl border-2 border-dashed border-slate-200 p-6 text-center space-y-3">
                <p className="font-extrabold text-slate-800">
                  Tu catálogo aún está vacío
                </p>
                <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
                  Escanea tus primeras refacciones o carga el catálogo de demostración para empezar a cobrar.
                </p>
                <div className="flex flex-wrap justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={async () => {
                      await cargarCatalogoEjemploTaller();
                      setFeedback({
                        type: 'ok',
                        text: '8 refacciones de ejemplo listas para vender.'
                      });
                    }}
                    className="min-h-12 px-4 rounded-xl bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1.5"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>Cargar ejemplos</span>
                  </button>
                  {onGoToInventario && (
                    <button
                      type="button"
                      onClick={onGoToInventario}
                      className="min-h-12 px-4 rounded-xl bg-slate-900 text-white font-bold text-xs"
                    >
                      Abrir Inventario
                    </button>
                  )}
                </div>
              </div>
            ) : resultadosCatalogo.length === 0 ? (
              <div className="py-6 text-center space-y-2.5">
                <p className="text-sm font-bold text-slate-600">
                  No se encontró "{search}" en esta categoría.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setUnknownCodeModal(null);
                    setNewPieceModalOpen(true);
                  }}
                  className="min-h-12 px-4 rounded-xl bg-gradient-to-r from-orange-500 to-red-600 text-white font-black text-xs inline-flex items-center gap-1.5 shadow-xs"
                >
                  <Plus className="h-4 w-4" />
                  <span>Registrar "{search.trim()}" y cobrarla</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 lg:max-h-[500px] lg:overflow-y-auto lg:pr-0.5">
                {resultadosCatalogo.map((ref) => {
                  const enCarrito = carrito.find((c) => c.refaccion_id === ref.id);
                  const sinStock = ref.stock_actual <= 0;
                  const bajo = !sinStock && ref.stock_actual <= ref.stock_minimo;

                  return (
                    <div
                      key={ref.id}
                      className={`rounded-2xl border-2 p-3 transition flex items-center justify-between gap-2.5 ${
                        enCarrito
                          ? 'border-emerald-500 bg-emerald-50/50 shadow-2xs'
                          : 'border-slate-200/90 hover:border-slate-300 bg-white'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => agregarRefaccionAlCarrito(ref)}
                        className="min-w-0 flex-1 text-left py-0.5"
                      >
                        <p className="font-extrabold text-sm text-slate-900 leading-snug line-clamp-2">
                          {ref.nombre}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          <span className="text-base font-black text-emerald-700 tabular-nums">
                            {ref.precio_venta !== null ? formatMXN(ref.precio_venta) : '$0'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold ${
                              sinStock
                                ? 'bg-red-100 text-red-800'
                                : bajo
                                  ? 'bg-amber-100 text-amber-950'
                                  : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {sinStock ? 'Agotada' : `Stock: ${formatQty(ref.stock_actual)}`}
                          </span>
                          {ref.codigo && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-mono text-slate-400">
                              <Barcode className="h-3.5 w-3.5" />
                            </span>
                          )}
                        </div>
                      </button>

                      {/* Controles táctiles amplios (>= 44-48px) */}
                      {enCarrito ? (
                        <div className="flex items-center gap-1 bg-white rounded-xl border border-emerald-300 p-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => restarRefaccionDesdeCatalogo(ref.id)}
                            className="h-10 w-10 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center active:scale-95"
                            aria-label="Quitar una pieza"
                          >
                            <Minus className="h-4 w-4" />
                          </button>
                          <span className="min-w-6 text-center font-black text-sm text-emerald-800 tabular-nums">
                            {formatQty(enCarrito.cantidad)}
                          </span>
                          <button
                            type="button"
                            onClick={() => agregarRefaccionAlCarrito(ref)}
                            className="h-10 w-10 rounded-lg bg-emerald-600 text-white flex items-center justify-center active:scale-95"
                            aria-label="Sumar otra pieza"
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => agregarRefaccionAlCarrito(ref)}
                          className="min-h-12 px-3.5 rounded-xl bg-slate-900 hover:bg-orange-600 text-white font-black text-xs flex items-center gap-1 transition shrink-0 active:scale-95"
                        >
                          <Plus className="h-4 w-4 text-orange-400" />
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

        {/* COLUMNA DERECHA: Resumen de Cuenta y Cobro */}
        <div
          ref={ticketRef}
          className="lg:col-span-5 lg:sticky lg:top-20 scroll-mt-20"
        >
          <div className="deus-card rounded-3xl p-4 sm:p-5">
            {renderCheckoutContent()}
          </div>
        </div>
      </div>

      {/* Barra Flotante Inferior en Móvil: Abre el Cobro en 1 Toque sin hacer scroll largo */}
      {(granTotal > 0 || carrito.length > 0) && !mobileTicketOpen && (
        <div className="lg:hidden fixed bottom-19 inset-x-3 z-20">
          <button
            type="button"
            onClick={() => setMobileTicketOpen(true)}
            className="w-full min-h-14 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-[0_10px_28px_rgba(5,150,105,0.38)] border border-emerald-400/30 flex items-center justify-between font-black text-sm active:scale-[0.99] transition"
          >
            <div className="text-left">
              <span className="block text-[11px] font-bold text-emerald-100">
                {formatQty(totalPiezasEnCuenta)} pieza(s){modo === 'servicio' && numManoObra > 0 ? ' + Mano de obra' : ''}
              </span>
              <span className="text-lg font-black tabular-nums leading-tight">
                Total: {formatMXN(granTotal)}
              </span>
            </div>
            <span className="inline-flex items-center gap-1.5 bg-slate-950/25 px-3.5 py-2 rounded-xl text-xs font-black">
              <span>Cobrar ahora</span>
              <ChevronUp className="h-4 w-4" />
            </span>
          </button>
        </div>
      )}

      {/* Bottom-Sheet de Cobro Rápido en Móvil */}
      {mobileTicketOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex items-end justify-center bg-slate-950/80 backdrop-blur-xs">
          <div className="animate-sheet-up w-full rounded-t-3xl bg-white shadow-2xl max-h-[90dvh] flex flex-col overflow-hidden">
            <div className="pt-2.5 pb-1 flex justify-center bg-slate-50">
              <span className="h-1.5 w-11 rounded-full bg-slate-300" />
            </div>
            <div className="flex items-center justify-between px-5 py-3 bg-slate-50 border-b border-slate-200">
              <span className="font-black text-base text-slate-900">
                Finalizar Cobro
              </span>
              <button
                type="button"
                onClick={() => setMobileTicketOpen(false)}
                className="h-11 w-11 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-700"
                aria-label="Cerrar resumen"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="overflow-y-auto p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
              {renderCheckoutContent()}
            </div>
          </div>
        </div>
      )}

      <BarcodeScannerModal
        isOpen={scannerOpen}
        title="Escanear para Cobrar"
        subtitle="Apunta al código de barras o QR para agregar la pieza a la venta"
        onClose={() => setScannerOpen(false)}
        onDetected={(code) => {
          setScannerOpen(false);
          handleCodeDetected(code);
        }}
      />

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
            text: `Registrada en stock y agregada a la cuenta: ${nuevaRef.nombre}`
          });
        }}
      />
    </div>
  );
};
