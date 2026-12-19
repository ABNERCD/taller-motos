import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Ban,
  Banknote,
  Calendar,
  Download,
  MinusCircle,
  Package,
  RotateCcw,
  Smartphone,
  TrendingUp,
  Wallet,
  Wrench,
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
import { hapticTap, useModalBackHandler } from '../hooks/useModalBackHandler';

type PeriodMode = 'dia' | '7dias' | 'mes';

function subtractDaysKey(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return getLocalDateKey(d.toISOString());
}

export const CorteView: React.FC = () => {
  const todayKey = getLocalDateKey();
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [periodMode, setPeriodMode] = useState<PeriodMode>('dia');

  const [gastoOpen, setGastoOpen] = useState(false);
  const [gastoConcepto, setGastoConcepto] = useState('');
  const [gastoMonto, setGastoMonto] = useState('');
  const [gastoMetodo, setGastoMetodo] = useState<MetodoPagoSimple>('efectivo');
  const [savingGasto, setSavingGasto] = useState(false);

  // Cerrar modal de gasto con gesto Atrás en Android o Esc en Laptop
  useModalBackHandler(gastoOpen, () => setGastoOpen(false));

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

  const rangeFilter = useMemo(() => {
    const sevenDaysStart = subtractDaysKey(6);
    const monthPrefix = todayKey.slice(0, 7); // YYYY-MM

    return (isoDate: string): boolean => {
      const key = getLocalDateKey(isoDate);
      if (periodMode === 'dia') return key === selectedDate;
      if (periodMode === '7dias') return key >= sevenDaysStart && key <= todayKey;
      return key.startsWith(monthPrefix);
    };
  }, [periodMode, selectedDate, todayKey]);

  const movsFiltrados = useMemo(
    () => movimientos.filter((m) => rangeFilter(m.fecha_hora)),
    [movimientos, rangeFilter]
  );

  const resurtidosFiltrados = useMemo(
    () =>
      resurtidos.filter((r) => r.tipo === 'compra' && rangeFilter(r.fecha_hora)),
    [resurtidos, rangeFilter]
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

    for (const m of movsFiltrados) {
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

    for (const r of resurtidosFiltrados) {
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

    const pctManoObra =
      ingresosBrutos > 0 ? Math.round((totalManoObra / ingresosBrutos) * 100) : 0;
    const pctRefacciones = ingresosBrutos > 0 ? Math.max(0, 100 - pctManoObra) : 0;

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
      unidadesSalidas,
      pctManoObra,
      pctRefacciones
    };
  }, [movsFiltrados, resurtidosFiltrados, detallesPorMov]);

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
      hapticTap(25);
      setGastoConcepto('');
      setGastoMonto('');
      setGastoOpen(false);
    } finally {
      setSavingGasto(false);
    }
  };

  const handleAnular = async (movId: string, desc: string) => {
    const ok = window.confirm(
      `¿Cancelar "${desc}"?\n\nLas refacciones regresarán automáticamente al stock de Deus Bruce.`
    );
    if (!ok) return;
    await cancelarMovimiento(movId, 'Cancelado desde Corte');
  };

  const periodLabel =
    periodMode === 'dia'
      ? selectedDate === todayKey
        ? 'Hoy'
        : selectedDate
      : periodMode === '7dias'
        ? 'Últimos 7 días'
        : 'Mes actual';

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-3.5 pb-28 md:pb-12 space-y-3.5">
      {/* Cabecera de Corte y Finanzas */}
      <section className="deus-card rounded-3xl p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-orange-600">
              <Wallet className="h-3.5 w-3.5" />
              <span>Finanzas · {periodLabel}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
              Corte de Caja y Reporte Deus Bruce
            </h1>
            <p className="text-xs sm:text-sm font-medium text-slate-500">
              Efectivo neto en cajón, transferencias en banco y ganancia real libre.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Selector de Periodo (útil tanto en móvil como análisis semanal/mensual en Laptop) */}
            <div className="flex items-center bg-slate-100 p-1 rounded-2xl border border-slate-200">
              {(
                [
                  { key: 'dia', label: 'Día' },
                  { key: '7dias', label: '7 Días' },
                  { key: 'mes', label: 'Mes' }
                ] as const
              ).map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => {
                    hapticTap(10);
                    setPeriodMode(p.key);
                  }}
                  className={`min-h-10 px-3 rounded-xl text-xs font-black transition ${
                    periodMode === p.key
                      ? 'bg-slate-950 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {periodMode === 'dia' && (
              <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-2xl px-3.5 min-h-12 flex-1 sm:flex-initial">
                <Calendar className="h-4 w-4 text-orange-600 shrink-0" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="text-sm font-extrabold text-slate-900 bg-transparent focus:outline-none w-full"
                />
                {selectedDate !== todayKey && (
                  <button
                    type="button"
                    onClick={() => setSelectedDate(todayKey)}
                    className="text-xs font-black text-orange-800 bg-orange-100 px-2.5 py-1 rounded-lg shrink-0"
                  >
                    Hoy
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                hapticTap(15);
                setGastoOpen(true);
              }}
              className="min-h-12 px-4 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-xs active:scale-95 transition"
            >
              <MinusCircle className="h-4 w-4 shrink-0" />
              <span>Registrar Gasto</span>
            </button>

            <button
              type="button"
              onClick={() => void descargarRespaldoCSV()}
              className="min-h-12 px-3.5 rounded-2xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800 font-extrabold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition"
              title="Descargar reporte completo en Excel / CSV"
            >
              <Download className="h-4 w-4 shrink-0" />
              <span>Excel / CSV</span>
            </button>
          </div>
        </div>
      </section>

      {/* 3 Tarjetas Principales de Dinero */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="rounded-3xl carbon-header text-white p-5 shadow-md flex flex-col justify-between border border-orange-500/20">
          <div className="flex items-center justify-between text-slate-300 text-xs font-extrabold uppercase tracking-wider">
            <span>Disponible Neto ({periodLabel})</span>
            <Wallet className="h-5 w-5 text-orange-400" />
          </div>
          <p className="text-3xl sm:text-4xl font-black tabular-nums my-2.5">
            {formatMXN(metricas.disponibleTotal)}
          </p>
          <p className="text-xs text-slate-300 font-medium">
            Ingresos brutos cobrados:{' '}
            <strong className="text-white tabular-nums">
              {formatMXN(metricas.ingresosBrutos)}
            </strong>
          </p>
        </div>

        <div className="deus-card rounded-3xl border-l-4 border-l-emerald-500 p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-emerald-800">
              Efectivo en Cajón
            </span>
            <Banknote className="h-5 w-5 text-emerald-600" />
          </div>
          <p className="text-3xl font-black tabular-nums text-slate-900">
            {formatMXN(metricas.efectivoNetoEnMano)}
          </p>
          <div className="text-xs font-bold text-slate-600 space-y-1 pt-2 border-t border-slate-100 tabular-nums">
            <div className="flex justify-between">
              <span>Entradas efectivo:</span>
              <span className="text-emerald-700">
                +{formatMXN(metricas.entradasEfectivo)}
              </span>
            </div>
            {(metricas.surtidoEfectivo > 0 || metricas.gastosEfectivo > 0) && (
              <div className="flex justify-between text-red-600">
                <span>Salidas / surtido:</span>
                <span>
                  -{formatMXN(metricas.surtidoEfectivo + metricas.gastosEfectivo)}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="deus-card rounded-3xl border-l-4 border-l-blue-500 p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-blue-800">
              Transferencias Banco
            </span>
            <Smartphone className="h-5 w-5 text-blue-600" />
          </div>
          <p className="text-3xl font-black tabular-nums text-slate-900">
            {formatMXN(metricas.transferenciaNeta)}
          </p>
          <div className="text-xs font-bold text-slate-600 space-y-1 pt-2 border-t border-slate-100 tabular-nums">
            <div className="flex justify-between">
              <span>Entradas banco:</span>
              <span className="text-blue-700">
                +{formatMXN(metricas.entradasTransferencia)}
              </span>
            </div>
            {(metricas.surtidoTransferencia > 0 || metricas.gastosTransferencia > 0) && (
              <div className="flex justify-between text-red-600">
                <span>Salidas banco:</span>
                <span>
                  -
                  {formatMXN(
                    metricas.surtidoTransferencia + metricas.gastosTransferencia
                  )}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 4 Indicadores de Desempeño + Barra de Composición en Laptop */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="deus-card rounded-2xl p-4">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-500">
            <TrendingUp className="h-4 w-4 text-emerald-600 shrink-0" />
            <span className="truncate">Ganancia Libre</span>
          </div>
          <p className="text-xl sm:text-2xl font-black tabular-nums text-emerald-700 mt-1">
            {formatMXN(metricas.utilidadEstimada)}
          </p>
          <p className="text-[11px] text-slate-400">Menos costo piezas y gastos</p>
        </div>

        <div className="deus-card rounded-2xl p-4">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-500">
            <Wrench className="h-4 w-4 text-orange-500 shrink-0" />
            <span className="truncate">Mano de Obra</span>
          </div>
          <p className="text-xl sm:text-2xl font-black tabular-nums text-slate-900 mt-1">
            {formatMXN(metricas.totalManoObra)}
          </p>
          <p className="text-[11px] text-slate-400">
            {metricas.pctManoObra}% de los ingresos
          </p>
        </div>

        <div className="deus-card rounded-2xl p-4">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-500">
            <Package className="h-4 w-4 text-slate-600 shrink-0" />
            <span className="truncate">Piezas Vendidas</span>
          </div>
          <p className="text-xl sm:text-2xl font-black tabular-nums text-slate-900 mt-1">
            {formatQty(metricas.unidadesSalidas)} pzas
          </p>
          <p className="text-[11px] text-slate-400 tabular-nums">
            {formatMXN(metricas.totalVentasRefacciones)} ({metricas.pctRefacciones}%)
          </p>
        </div>

        <div className="deus-card rounded-2xl p-4">
          <span className="text-xs font-extrabold text-slate-500 block truncate">
            Compras de Stock
          </span>
          <p className="text-xl sm:text-2xl font-black tabular-nums text-amber-700 mt-1">
            {formatMXN(metricas.surtidoTotalCosto)}
          </p>
          <p className="text-[11px] text-slate-400">
            {resurtidosFiltrados.length} entrada(s) registrada(s)
          </p>
        </div>
      </div>

      {/* Barra visual de mezcla de ingresos (Mano de Obra vs Refacciones) cuando hay ventas */}
      {metricas.ingresosBrutos > 0 && (
        <div className="hidden sm:block deus-card rounded-2xl px-4 py-3 space-y-2">
          <div className="flex items-center justify-between text-xs font-extrabold text-slate-600">
            <span>
              Composición de ingresos: Mano de Obra ({metricas.pctManoObra}%) vs.
              Refacciones ({metricas.pctRefacciones}%)
            </span>
            <span className="tabular-nums text-slate-900">
              Gastos operativos: {formatMXN(metricas.gastosOperativos)}
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden flex">
            <div
              style={{ width: `${metricas.pctManoObra}%` }}
              className="bg-gradient-to-r from-orange-500 to-amber-500 transition-all duration-300"
            />
            <div
              style={{ width: `${metricas.pctRefacciones}%` }}
              className="bg-emerald-500 transition-all duration-300"
            />
          </div>
        </div>
      )}

      {/* Historial de Operaciones */}
      <section className="deus-card rounded-3xl p-4 sm:p-5 space-y-3">
        <h2 className="text-base sm:text-lg font-black text-slate-900">
          Operaciones Registradas ({movsFiltrados.length})
        </h2>

        {movsFiltrados.length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center font-medium">
            No hay ventas, servicios ni gastos registrados en este periodo.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {movsFiltrados.map((mov) => {
              const items = detallesPorMov.get(mov.id) ?? [];
              const cancelado = mov.estado === 'cancelado';
              const esGasto = mov.tipo === 'gasto';
              const movDateKey = getLocalDateKey(mov.fecha_hora);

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
                        {periodMode !== 'dia' ? `${movDateKey} · ` : ''}
                        {formatTimeShort(mov.fecha_hora)}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-md text-[11px] font-black uppercase ${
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
                      <span className="px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-bold">
                        {mov.metodo_pago === 'mixto'
                          ? `Efec ${formatMXN(mov.monto_efectivo)} + Transf ${formatMXN(mov.monto_transferencia)}`
                          : mov.metodo_pago === 'efectivo'
                            ? 'Efectivo'
                            : 'Transferencia'}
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
                          M. Obra: {formatMXN(mov.monto_mano_obra)}
                        </span>
                      )}
                    </div>

                    {!cancelado ? (
                      <button
                        type="button"
                        onClick={() =>
                          void handleAnular(
                            mov.id,
                            mov.descripcion_servicio || mov.tipo
                          )
                        }
                        className="min-h-11 px-3.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 font-extrabold text-xs flex items-center gap-1.5 active:scale-95 transition"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Anular</span>
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-400">
                        <Ban className="h-3.5 w-3.5" />
                        Anulado
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Bottom-Sheet Modal para Registrar Gasto */}
      {gastoOpen && (
        <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-xs p-0 sm:p-4">
          <div className="animate-sheet-up w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col">
            <div className="sm:hidden carbon-header pt-2 flex justify-center">
              <span className="h-1.5 w-11 rounded-full bg-white/25" />
            </div>
            <div className="flex items-center justify-between carbon-header px-5 py-3.5 text-white shrink-0">
              <h2 className="text-base sm:text-lg font-black">
                Registrar Salida o Gasto
              </h2>
              <button
                type="button"
                onClick={() => setGastoOpen(false)}
                className="h-11 w-11 rounded-xl bg-white/10 hover:bg-white/18 flex items-center justify-center text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleGuardarGasto}
              className="overflow-y-auto p-5 space-y-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
            >
              <div>
                <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
                  Concepto del gasto *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={gastoConcepto}
                  onChange={(e) => setGastoConcepto(e.target.value)}
                  placeholder="Ej. Gasolina lavado, estopa, insumos..."
                  className="w-full min-h-12 px-3.5 rounded-xl border-2 border-slate-300 font-bold focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
                  Monto ($) *
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="1"
                  required
                  value={gastoMonto}
                  onChange={(e) => setGastoMonto(e.target.value)}
                  placeholder="0.00"
                  className="w-full min-h-13 px-3.5 rounded-xl border-2 border-red-300 text-2xl font-black tabular-nums focus:border-red-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
                  Origen del dinero
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setGastoMetodo('efectivo')}
                    className={`min-h-12 rounded-xl border-2 font-black text-sm flex items-center justify-center gap-1.5 ${
                      gastoMetodo === 'efectivo'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    <Banknote className="h-4 w-4 text-emerald-600" />
                    <span>Efectivo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setGastoMetodo('transferencia')}
                    className={`min-h-12 rounded-xl border-2 font-black text-sm flex items-center justify-center gap-1.5 ${
                      gastoMetodo === 'transferencia'
                        ? 'border-blue-600 bg-blue-50 text-blue-950'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    <Smartphone className="h-4 w-4 text-blue-600" />
                    <span>Transferencia</span>
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={savingGasto}
                className="w-full min-h-14 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-black text-base shadow-md active:scale-[0.99]"
              >
                {savingGasto ? 'Guardando...' : 'Confirmar Gasto'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
