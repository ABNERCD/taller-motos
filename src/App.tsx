import React, { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  CloudUpload,
  Lock,
  Package,
  Settings,
  ShoppingCart,
  Wallet,
  WifiOff
} from 'lucide-react';
import { db } from './db/localDb';
import { flushSyncQueue, pullFromSupabase } from './db/repository';
import { CobrarView } from './views/CobrarView';
import { InventarioView } from './views/InventarioView';
import { CorteView } from './views/CorteView';
import { ConfigSyncModal, getStoredPin } from './components/ConfigSyncModal';
import {
  MotoBrandLogo,
  getWorkshopBrand,
  type WorkshopBrand
} from './components/MotoBrandLogo';

export type TabKey = 'cobrar' | 'inventario' | 'surtir' | 'corte';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabKey>('cobrar');
  const [configOpen, setConfigOpen] = useState(false);
  const [brand, setBrand] = useState<WorkshopBrand>(() => getWorkshopBrand());
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  // Bloqueo opcional por PIN de 4 dígitos
  const [storedPin, setStoredPin] = useState<string | null>(() => getStoredPin());
  const [locked, setLocked] = useState<boolean>(() => Boolean(getStoredPin()));
  const [pinAttempt, setPinAttempt] = useState('');
  const [pinError, setPinError] = useState(false);

  const lowStockCount = useLiveQuery(
    () =>
      db.refacciones
        .filter((r) => r.activo && r.stock_actual <= r.stock_minimo)
        .count(),
    [],
    0
  );

  const pendingSyncCount = useLiveQuery(() => db.sync_queue.count(), [], 0);

  useEffect(() => {
    const goOnline = () => {
      setIsOnline(true);
      void flushSyncQueue()
        .then(() => pullFromSupabase())
        .catch(() => undefined);
    };
    const goOffline = () => setIsOnline(false);

    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);

    void flushSyncQueue()
      .then(() => pullFromSupabase())
      .catch(() => undefined);

    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  const refreshSettingsState = () => {
    const nextPin = getStoredPin();
    setStoredPin(nextPin);
    if (!nextPin) setLocked(false);
    setBrand(getWorkshopBrand());
  };

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (pinAttempt === storedPin) {
      setLocked(false);
      setPinAttempt('');
      setPinError(false);
    } else {
      setPinError(true);
      setPinAttempt('');
    }
  };

  if (locked && storedPin) {
    return (
      <div className="min-h-screen carbon-header text-white flex items-center justify-center p-4">
        <form
          onSubmit={handleUnlock}
          className="w-full max-w-sm rounded-3xl bg-slate-900/95 border border-white/10 p-7 text-center space-y-5 shadow-2xl"
        >
          <div className="flex flex-col items-center gap-3">
            <MotoBrandLogo size="lg" />
            <div>
              <span className="text-[11px] font-extrabold uppercase tracking-widest text-orange-400">
                {brand.name}
              </span>
              <h1 className="text-2xl font-black text-white mt-0.5">
                Acceso con PIN
              </h1>
              <p className="text-xs text-slate-400 mt-1">
                Ingresa tu código de 4 dígitos para abrir caja
              </p>
            </div>
          </div>

          <input
            type="password"
            inputMode="numeric"
            maxLength={4}
            autoFocus
            value={pinAttempt}
            onChange={(e) => {
              setPinError(false);
              setPinAttempt(e.target.value);
            }}
            placeholder="••••"
            className="w-full min-h-15 rounded-2xl bg-slate-950 border-2 border-slate-700 text-center text-3xl font-black tracking-[0.5em] text-white focus:border-orange-500 focus:outline-none"
          />

          {pinError && (
            <p className="text-xs font-extrabold text-red-400 bg-red-950/50 border border-red-800/60 rounded-xl py-2 px-3">
              PIN incorrecto, intenta nuevamente.
            </p>
          )}

          <button
            type="submit"
            className="w-full min-h-14 rounded-2xl bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white font-black text-base shadow-lg active:scale-[0.98] transition"
          >
            Desbloquear Taller
          </button>
        </form>
      </div>
    );
  }

  const navItems: Array<{
    key: TabKey;
    label: string;
    mobileLabel: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    {
      key: 'cobrar',
      label: 'Cobrar / Vender',
      mobileLabel: 'Cobrar',
      icon: <ShoppingCart className="h-5 w-5" />
    },
    {
      key: 'inventario',
      label: 'Inventario',
      mobileLabel: 'Inventario',
      icon: <Package className="h-5 w-5" />
    },
    {
      key: 'surtir',
      label: 'Por Surtir',
      mobileLabel: 'Por Surtir',
      icon: <AlertTriangle className="h-5 w-5" />,
      badge: lowStockCount
    },
    {
      key: 'corte',
      label: 'Corte Diario',
      mobileLabel: 'Mi Corte',
      icon: <Wallet className="h-5 w-5" />
    }
  ];

  return (
    <div className="min-h-screen flex flex-col text-slate-900">
      {/* Cabecera Superior Estilo Motorsport Industrial */}
      <header className="sticky top-0 z-30 carbon-header text-white shadow-md">
        <div className="h-1 w-full bg-gradient-to-r from-orange-500 via-red-500 to-amber-400" />
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2">
          {/* Emblema y Marca del Taller */}
          <div className="flex items-center gap-3 min-w-0">
            <MotoBrandLogo size="md" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-black text-base sm:text-lg tracking-tight text-white truncate">
                  {brand.name}
                </span>
                <span className="hidden lg:inline-flex items-center px-2 py-0.5 rounded-md bg-white/10 border border-white/10 text-slate-200 text-[11px] font-bold truncate max-w-[180px]">
                  {brand.subtitle}
                </span>
              </div>

              <div className="text-[11px] font-bold flex items-center gap-1.5 mt-0.5">
                {!isOnline ? (
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <WifiOff className="h-3 w-3 shrink-0" />
                    <span className="truncate">Sin red · Guardado local activo</span>
                  </span>
                ) : pendingSyncCount > 0 ? (
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <CloudUpload className="h-3 w-3 shrink-0 animate-pulse" />
                    <span className="truncate">
                      Subiendo {pendingSyncCount} cambio(s)...
                    </span>
                  </span>
                ) : (
                  <span className="text-emerald-400 inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
                    <span className="truncate">{brand.subtitle}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Navegación Principal en Tablet / PC */}
          <nav className="hidden md:flex items-center gap-1 bg-white/6 p-1.5 rounded-2xl border border-white/10">
            {navItems.map((item) => {
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`relative min-h-11 px-4 rounded-xl text-xs lg:text-sm font-extrabold flex items-center gap-2 transition ${
                    active
                      ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-md'
                      : 'text-slate-300 hover:text-white hover:bg-white/8'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[11px] font-black tabular-nums leading-none ${
                        active
                          ? 'bg-white text-red-700'
                          : 'bg-red-500 text-white'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Acciones Rápidas: Bloqueo PIN y Ajustes */}
          <div className="flex items-center gap-1.5 shrink-0">
            {storedPin && (
              <button
                type="button"
                onClick={() => setLocked(true)}
                className="h-12 w-12 rounded-xl border border-white/12 bg-white/8 hover:bg-white/14 flex items-center justify-center text-slate-200 active:scale-95 transition"
                title="Bloquear pantalla"
                aria-label="Bloquear pantalla"
              >
                <Lock className="h-4.5 w-4.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setConfigOpen(true)}
              className="relative h-12 px-3.5 rounded-xl border border-white/12 bg-white/8 hover:bg-white/14 flex items-center gap-2 text-xs sm:text-sm font-extrabold text-white active:scale-95 transition"
              title="Marca, Nube, Respaldo y PIN"
            >
              <Settings className="h-4.5 w-4.5 text-orange-400" />
              <span className="hidden sm:inline">Ajustes</span>
              {pendingSyncCount > 0 && (
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400 absolute top-2 right-2" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Contenido Principal */}
      <main className="flex-1 w-full">
        {activeTab === 'cobrar' && (
          <CobrarView onGoToInventario={() => setActiveTab('inventario')} />
        )}
        {activeTab === 'inventario' && <InventarioView onlyLowStockDefault={false} />}
        {activeTab === 'surtir' && <InventarioView onlyLowStockDefault={true} />}
        {activeTab === 'corte' && <CorteView />}
      </main>

      {/* Barra Inferior Móvil (Optimizada para pulgar, áreas táctiles >= 48px) */}
      <nav
        aria-label="Navegación principal móvil"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-slate-950/96 backdrop-blur-md border-t border-white/10 shadow-[0_-8px_24px_rgba(2,6,23,0.28)] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-4 px-1.5 py-1.5 gap-1">
          {navItems.map((item) => {
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`relative min-h-14 flex flex-col items-center justify-center gap-1 rounded-2xl transition active:scale-95 ${
                  active
                    ? 'bg-gradient-to-b from-orange-500/22 to-red-600/15 text-orange-400 font-black ring-1 ring-orange-500/40'
                    : 'text-slate-400 hover:text-slate-200 font-bold'
                }`}
              >
                {active && (
                  <span className="absolute top-0 inset-x-5 h-0.5 rounded-full bg-gradient-to-r from-orange-400 to-red-500" />
                )}
                <div className="relative">
                  {item.icon}
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="absolute -top-1.5 -right-3.5 min-w-5 h-5 px-1 rounded-full bg-red-600 text-white text-[11px] font-black flex items-center justify-center tabular-nums shadow">
                      {item.badge}
                    </span>
                  )}
                </div>
                <span className="text-[11px] leading-none tracking-tight">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      <ConfigSyncModal
        isOpen={configOpen}
        pendingCount={pendingSyncCount}
        onClose={() => setConfigOpen(false)}
        onPinUpdated={refreshSettingsState}
      />
    </div>
  );
};

export default App;
