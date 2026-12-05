import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Ban,
  Calendar,
  Download,
  MinusCircle,
  RotateCcw,
  TrendingUp,
  Wallet,
  X
} from 'lucide-react';
import { db } from '../db/localDb';
import {
  cancelarMovimiento,
  descargarRespaldoCSV,
  registrarMovimiento
} from '../db/repository';
import type { MetodoPagoSimple } from '../types/models';
import {
  formatMXN,
  formatQty,
  formatTimeShort,
  getLocalDateKey
} from '../lib/format';

export const CorteView: React.FC = () => {
  const todayKey = getLocalDateKey();
  const [selectedDate, setSelectedDate] = useState(todayKey);

  const [gastoOpen, setGastoOpen] = useState(false);
  const [gastoConcepto, setGastoConcepto] = useState('');
  const [gastoMonto, setGastoMonto] = useState('');
  const [gastoMetodo, setGastoMetodo] = useState<MetodoPagoSimple>('efectivo');
  const [savingGasto, setSavingGasto] = useState(false);

  const movimientos = useLiveQuery(
    () => db.movimientos.orderBy('fecha_hora').reverse().toArray(),
    [],
    []
  );
  const detalles = useLiveQuery(() => db.movimiento_refacciones.toArray(), [], []);
  const resurtidos = useLiveQuery(
    () => db.resurtidos.orderBy('fecha_hora').reverse().toArray(),
    [],
    []
  );
  const refaccionesMap = useLiveQuery(async () => {
    const all = await db.refacciones.toArray();
    return new Map(all.map((r) => [r.id, r.nombre]));
  }, [], new Map<string, string>());

  const movsDelDia = useMemo(
    () => movimientos.filter((m) => getLocalDateKey(m.fecha_hora) === selectedDate),
    [movimientos, selectedDate]
  );

  const resurtidosCompraDelDia = useMemo(
    () =>
      resurtidos.filter(
        (r) => r.tipo === 'compra' && getLocalDateKey(r.fecha_hora) === selectedDate
      ),
    [resurtidos, selectedDate]
  );

  const detallesPorMov = useMemo(() => {
    const map = new Map<string, typeof detalles>();
    for (const d of detalles) {
      const arr = map.get(d.movimiento_id) ?? [];
      arr.push(d);
      map.set(d.movimiento_id, arr);
    }
    return map;
  }, [detalles]);

  const metricas = useMemo(() => {
    let entradasEfectivo = 0;
    let entradasTransferencia = 0;
    let gastosEfectivo = 0;
    let gastosTransferencia = 0;
    let totalManoObra = 0;
    let totalVentasRefacciones = 0;
    let costoRefaccionesVendidas = 0;
    let unidadesSalidas = 0;

    for (const m of movsDelDia) {
      if (m.estado === 'cancelado') continue;

      if (m.tipo === 'gasto') {
        gastosEfectivo += m.monto_efectivo;
        gastosTransferencia += m.monto_transferencia;
        continue;
      }

      entradasEfectivo += m.monto_efectivo;
      entradasTransferencia += m.monto_transferencia;
      totalManoObra += m.monto_mano_obra;
      totalVentasRefacciones += m.monto_refacciones;

      const items = detallesPorMov.get(m.id) ?? [];
      for (const it of items) {
        unidadesSalidas += it.cantidad;
        if (it.costo_unitario_snapshot !== null) {
          costoRefaccionesVendidas += it.cantidad * it.costo_unitario_snapshot;
        }
      }
    }

    let surtidoEfectivo = 0;
    let surtidoTransferencia = 0;
    let surtidoTotalCosto = 0;

    for (const r of resurtidosCompraDelDia) {
      const c = r.costo_total ?? 0;
      surtidoTotalCosto += c;
      if (r.metodo_pago === 'efectivo') surtidoEfectivo += c;
      if (r.metodo_pago === 'transferencia') surtidoTransferencia += c;
    }

    const efectivoNetoEnMano = entradasEfectivo - gastosEfectivo - surtidoEfectivo;
    const transferenciaNeta =
      entradasTransferencia - gastosTransferencia - surtidoTransferencia;
    const disponibleTotal = efectivoNetoEnMano + transferenciaNeta;

    const ingresosBrutos = entradasEfectivo + entradasTransferencia;
    const gastosOperativos = gastosEfectivo + gastosTransferencia;
    const utilidadEstimada =
      totalManoObra +
      (totalVentasRefacciones - costoRefaccionesVendidas) -
      gastosOperativos;

    return {
      entradasEfectivo,
      entradasTransferencia,
      gastosEfectivo,
      gastosTransferencia,
      surtidoEfectivo,
      surtidoTransferencia,
      surtidoTotalCosto,
      efectivoNetoEnMano,
      transferenciaNeta,
      disponibleTotal,
      ingresosBrutos,
      totalManoObra,
      totalVentasRefacciones,
      gastosOperativos,
      utilidadEstimada,
      unidadesSalidas
    };
  }, [movsDelDia, resurtidosCompraDelDia, detallesPorMov]);

  const handleGuardarGasto = async (e: React.FormEvent) => {
    e.preventDefault();
    const monto = Number(gastoMonto || 0);
    if (!gastoConcepto.trim() || monto <= 0) return;

    setSavingGasto(true);
    try {
      await registrarMovimiento({
        tipo: 'gasto',
        descripcion_servicio: gastoConcepto.trim(),
        metodo_pago: gastoMetodo,
        monto_efectivo: gastoMetodo === 'efectivo' ? monto : 0,
        monto_transferencia: gastoMetodo === 'transferencia' ? monto : 0,
        total_manual: monto,
        items: []
      });
      setGastoConcepto('');
      setGastoMonto('');
      setGastoOpen(false);
    } finally {
      setSavingGasto(false);
    }
  };

  const handleAnular = async (movId: string, desc: string) => {
    const ok = window.confirm(
      `¿Seguro que deseas cancelar "${desc}"?\n\nLas refacciones usadas regresarán solas a tu inventario.`
    );
    if (!ok) return;
    await cancelarMovimiento(movId, 'Cancelado desde Mi Corte');
  };

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-4 pb-28 space-y-4">
      {/* Cabecera clara */}
      <div className="rounded-3xl bg-white border border-slate-200/90 p-4 sm:p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900">
            💰 Mi Dinero y Corte del Día
          </h1>
          <p className="text-sm font-medium text-slate-600">
            Cuánto debes tener en efectivo en el cajón y cuánto en el banco
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-2xl px-3.5 min-h-12">
            <Calendar className="h-4 w-4 text-orange-600" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="text-sm font-extrabold text-slate-900 bg-transparent focus:outline-none"
            />
            {selectedDate !== todayKey && (
              <button
                type="button"
                onClick={() => setSelectedDate(todayKey)}
                className="text-xs font-black text-orange-800 bg-orange-100 px-2.5 py-1 rounded-lg"
              >
                Ver Hoy
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setGastoOpen(true)}
            className="min-h-12 px-4 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-extrabold text-xs sm:text-sm flex items-center gap-2 shadow-xs active:scale-95"
          >
            <MinusCircle className="h-4 w-4" />
            <span>Anotar Gasto</span>
          </button>

          <button
            type="button"
            onClick={() => void descargarRespaldoCSV()}
            className="min-h-12 px-3.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-extrabold text-xs flex items-center gap-1.5 active:scale-95"
            title="Descargar copia en Excel / CSV"
          >
            <Download className="h-4 w-4" />
            <span>Excel</span>
          </button>
        </div>
      </div>

      {/* 3 TARJETAS GRANDES DE DINERO */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        <div className="rounded-3xl bg-slate-900 text-white p-5 shadow-md flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-300 text-xs font-extrabold uppercase tracking-wider">
            <span>Dinero Total Disponible</span>
            <Wallet className="h-5 w-5 text-orange-400" />
          </div>
          <p className="text-3xl sm:text-4xl font-black tabular-nums my-3">
            {formatMXN(metricas.disponibleTotal)}
          </p>
          <p className="text-xs text-slate-300 font-medium">
            Ventas + servicios cobrados hoy:{' '}
            <strong className="text-white">{formatMXN(metricas.ingresosBrutos)}</strong>
          </p>
        </div>

        <div className="rounded-3xl bg-emerald-50 border-2 border-emerald-300 p-5 space-y-2">
          <span className="text-xs font-black uppercase tracking-wider text-emerald-900 block">
            💵 Efectivo (Billetes y Monedas)
          </span>
          <p className="text-3xl sm:text-4xl font-black tabular-nums text-emerald-950">
            {formatMXN(metricas.efectivoNetoEnMano)}
          </p>
          <div className="text-xs font-bold text-emerald-900/80 space-y-1 pt-2 border-t border-emerald-200/80 tabular-nums">
            <div className="flex justify-between">
              <span>Entró en efectivo:</span>
              <span>+{formatMXN(metricas.entradasEfectivo)}</span>
            </div>
            {(metricas.surtidoEfectivo > 0 || metricas.gastosEfectivo > 0) && (
              <div className="flex justify-between text-red-700">
                <span>Salió en surtido/gastos:</span>
                <span>-{formatMXN(metricas.surtidoEfectivo + metricas.gastosEfectivo)}</span>
              </div>
            )}
          </div>
        </div>

        <div className="rounded-3xl bg-blue-50 border-2 border-blue-300 p-5 space-y-2">
          <span className="text-xs font-black uppercase tracking-wider text-blue-900 block">
            📲 Transferencias (En tu Banco)
          </span>
          <p className="text-3xl sm:text-4xl font-black tabular-nums text-blue-950">
            {formatMXN(metricas.transferenciaNeta)}
          </p>
          <div className="text-xs font-bold text-blue-900/80 space-y-1 pt-2 border-t border-blue-200/80 tabular-nums">
            <div className="flex justify-between">
              <span>Entró por transferencia:</span>
              <span>+{formatMXN(metricas.entradasTransferencia)}</span>
            </div>
            {(metricas.surtidoTransferencia > 0 || metricas.gastosTransferencia > 0) && (
              <div className="flex justify-between text-red-700">
                <span>Salió por transferencia:</span>
                <span>
                  -{formatMXN(metricas.surtidoTransferencia + metricas.gastosTransferencia)}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* RESUMEN RÁPIDO DEL TRABAJO DEL DÍA */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-500">
            <TrendingUp className="h-4 w-4 text-emerald-600" />
            <span>Ganancia Libre Estimada</span>
          </div>
          <p className="text-2xl font-black tabular-nums text-emerald-700 mt-1">
            {formatMXN(metricas.utilidadEstimada)}
          </p>
          <p className="text-[11px] text-slate-400">Descontando costo de piezas y gastos</p>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <span className="text-xs font-extrabold text-slate-500 block">
            Mano de Obra Cobrada
          </span>
          <p className="text-2xl font-black tabular-nums text-slate-900 mt-1">
            {formatMXN(metricas.totalManoObra)}
          </p>
          <p className="text-[11px] text-slate-400">De servicios del día</p>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <span className="text-xs font-extrabold text-slate-500 block">
            Refacciones Salidas
          </span>
          <p className="text-2xl font-black tabular-nums text-slate-900 mt-1">
            {formatQty(metricas.unidadesSalidas)} pzas
          </p>
          <p className="text-[11px] text-slate-400 tabular-nums">
            {formatMXN(metricas.totalVentasRefacciones)} vendido en piezas
          </p>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <span className="text-xs font-extrabold text-slate-500 block">
            Compras para Surtir
          </span>
          <p className="text-2xl font-black tabular-nums text-amber-700 mt-1">
            {formatMXN(metricas.surtidoTotalCosto)}
          </p>
          <p className="text-[11px] text-slate-400">
            {resurtidosCompraDelDia.length} entrada(s) hoy
          </p>
        </div>
      </div>

      {/* LISTA DE OPERACIONES DEL DÍA */}
      <div className="rounded-3xl bg-white border border-slate-200 p-4 sm:p-5 space-y-3 shadow-2xs">
        <h2 className="text-base sm:text-lg font-black text-slate-900">
          Operaciones Registradas ({movsDelDia.length})
        </h2>

        {movsDelDia.length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center">
            Todavía no hay ventas, servicios ni gastos anotados en esta fecha.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {movsDelDia.map((mov) => {
              const items = detallesPorMov.get(mov.id) ?? [];
              const cancelado = mov.estado === 'cancelado';
              const esGasto = mov.tipo === 'gasto';

              return (
                <div
                  key={mov.id}
                  className={`py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    cancelado ? 'opacity-45' : ''
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-400 tabular-nums">
                        {formatTimeShort(mov.fecha_hora)}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase ${
                          cancelado
                            ? 'bg-slate-200 text-slate-600'
                            : esGasto
                              ? 'bg-red-100 text-red-800'
                              : mov.tipo === 'servicio'
                                ? 'bg-orange-100 text-orange-900'
                                : 'bg-emerald-100 text-emerald-900'
                        }`}
                      >
                        {cancelado
                          ? 'Cancelado'
                          : esGasto
                            ? 'Gasto'
                            : mov.tipo === 'servicio'
                              ? 'Servicio'
                              : 'Venta'}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-bold">
                        {mov.metodo_pago === 'mixto'
                          ? `Efec ${formatMXN(mov.monto_efectivo)} + Transf ${formatMXN(mov.monto_transferencia)}`
                          : mov.metodo_pago === 'efectivo'
                            ? '💵 Efectivo'
                            : '📲 Transferencia'}
                      </span>
                    </div>

                    <p
                      className={`font-extrabold text-sm sm:text-base text-slate-900 ${
                        cancelado ? 'line-through' : ''
                      }`}
                    >
                      {mov.descripcion_servicio ||
                        (mov.tipo === 'venta' ? 'Venta de refacción' : 'Movimiento')}
                    </p>

                    {items.length > 0 && (
                      <p className="text-xs font-semibold text-slate-600">
                        {items
                          .map(
                            (it) =>
                              `${formatQty(it.cantidad)}× ${it.nombre_snapshot} (${formatMXN(it.precio_unitario_cobrado)})`
                          )
                          .join(' · ')}
                      </p>
                    )}

                    {mov.notas && (
                      <p className="text-xs text-slate-500">Nota: {mov.notas}</p>
                    )}
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <div className="text-right">
                      <span
                        className={`text-xl font-black tabular-nums ${
                          cancelado
                            ? 'line-through text-slate-400'
                            : esGasto
                              ? 'text-red-600'
                              : 'text-slate-950'
                        }`}
                      >
                        {esGasto ? '-' : ''}
                        {formatMXN(mov.total)}
                      </span>
                      {mov.monto_mano_obra > 0 && !cancelado && (
                        <span className="block text-[11px] font-bold text-slate-500 tabular-nums">
                          Mano de obra: {formatMXN(mov.monto_mano_obra)}
                        </span>
                      )}
                    </div>

                    {!cancelado ? (
                      <button
                        type="button"
                        onClick={() =>
                          void handleAnular(mov.id, mov.descripcion_servicio || mov.tipo)
                        }
                        className="min-h-10 px-3 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 font-bold text-xs flex items-center gap-1 active:scale-95"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Cancelar</span>
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-400">
                        <Ban className="h-3.5 w-3.5" />
                        Cancelado
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* MODAL SENCILLO PARA ANOTAR UN GASTO */}
      {gastoOpen && (
        <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 bg-slate-50">
              <h2 className="text-lg font-black text-slate-900">
                Anotar Gasto o Salida de Dinero
              </h2>
              <button
                type="button"
                onClick={() => setGastoOpen(false)}
                className="rounded-2xl bg-white border border-slate-200 p-2 text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleGuardarGasto} className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-extrabold text-slate-800 mb-1">
                  ¿Qué se compró o pagó? *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={gastoConcepto}
                  onChange={(e) => setGastoConcepto(e.target.value)}
                  placeholder="Ej. Gasolina para lavar piezas, estopa, comida..."
                  className="w-full min-h-12 px-3.5 rounded-xl border-2 border-slate-300 font-bold focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-extrabold text-slate-800 mb-1">
                  ¿Cuánto dinero salió? ($) *
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="1"
                  required
                  value={gastoMonto}
                  onChange={(e) => setGastoMonto(e.target.value)}
                  placeholder="Ej. 80"
                  className="w-full min-h-13 px-3.5 rounded-xl border-2 border-red-300 text-2xl font-black tabular-nums focus:border-red-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-slate-600 mb-1.5">
                  ¿De dónde salió ese dinero?
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setGastoMetodo('efectivo')}
                    className={`min-h-12 rounded-xl border-2 font-black text-sm ${
                      gastoMetodo === 'efectivo'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    💵 Del Efectivo
                  </button>
                  <button
                    type="button"
                    onClick={() => setGastoMetodo('transferencia')}
                    className={`min-h-12 rounded-xl border-2 font-black text-sm ${
                      gastoMetodo === 'transferencia'
                        ? 'border-blue-600 bg-blue-50 text-blue-950'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    📲 De Transferencia
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={savingGasto}
                className="w-full min-h-14 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-black text-base shadow-md"
              >
                {savingGasto ? 'Guardando...' : 'Guardar Salida de Dinero'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
