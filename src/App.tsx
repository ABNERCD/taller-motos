import React, { useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  CloudUpload,
  Lock,
  Package,
  RefreshCw,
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
import { InstallAppBanner } from './components/InstallAppBanner';
import {
  MotoBrandLogo,
  getWorkshopBrand,
  type WorkshopBrand
} from './components/MotoBrandLogo';
import { hapticTap } from './hooks/useModalBackHandler';

export type TabKey = 'cobrar' | 'inventario' | 'surtir' | 'corte';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabKey>('cobrar');
  const [configOpen, setConfigOpen] = useState(false);
  const [brand, setBrand] = useState<WorkshopBrand>(() => getWorkshopBrand());
  const [syncingNow, setSyncingNow] = useState(false);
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

  const runQuickSync = useCallback(async () => {
    if (syncingNow) return;
    setSyncingNow(true);
    try {
      await flushSyncQueue();
      await pullFromSupabase();
    } catch {
      // Silencioso en modo offline o sin DATABASE_URL
    } finally {
      setSyncingNow(false);
    }
  }, [syncingNow]);

  useEffect(() => {
    const goOnline = () => {
      setIsOnline(true);
      void runQuickSync();
    };
    const goOffline = () => setIsOnline(false);

    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);

    void runQuickSync();

    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const refreshSettingsState = () => {
    const nextPin = getStoredPin();
    setStoredPin(nextPin);
    if (!nextPin) setLocked(false);
    setBrand(getWorkshopBrand());
  };

  const handleTabChange = (nextTab: TabKey) => {
    if (nextTab === activeTab) return;
    hapticTap(12);
    setActiveTab(nextTab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (pinAttempt === storedPin) {
      hapticTap(25);
      setLocked(false);
      setPinAttempt('');
      setPinError(false);
    } else {
      hapticTap([40, 30, 40]);
      setPinError(true);
      setPinAttempt('');
    }
  };

  if (locked && storedPin) {
    return (
      <div className="min-h-dvh carbon-header text-white flex items-center justify-center p-4">
        <form
          onSubmit={handleUnlock}
          className="animate-sheet-up w-full max-w-sm rounded-3xl bg-slate-900/95 border border-orange-500/25 p-7 text-center space-y-5 shadow-2xl"
        >
          <div className="flex flex-col items-center gap-3">
            <MotoBrandLogo size="lg" />
            <div>
              <span className="text-xs font-black uppercase tracking-[0.2em] text-orange-400">
                {brand.name}
              </span>
              <h1 className="text-2xl font-black text-white mt-0.5">
                Pantalla Protegida
              </h1>
              <p className="text-xs text-slate-400 mt-1">
                Ingresa tu PIN de 4 dígitos para operar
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
            className="w-full min-h-15 rounded-2xl bg-slate-950 border-2 border-slate-700 text-center text-3xl font-black tracking-[0.5em] text-white focus:border-orange-500 focus:outline-none transition"
          />

          {pinError && (
            <p className="text-xs font-extrabold text-red-300 bg-red-950/60 border border-red-800/60 rounded-xl py-2 px-3 animate-fade-slide">
              PIN incorrecto, intenta de nuevo.
            </p>
          )}

          <button
            type="submit"
            className="w-full min-h-14 rounded-2xl bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white font-black text-base shadow-lg active:scale-[0.98] transition"
          >
            Abrir {brand.name}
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
      label: 'Corte y Finanzas',
      mobileLabel: 'Mi Corte',
      icon: <Wallet className="h-5 w-5" />
    }
  ];

  return (
    <div className="min-h-dvh flex flex-col text-slate-900">
      {/* Cabecera Superior Deus Bruce (Respeta notch superior en modo PWA standalone) */}
      <header className="sticky top-0 z-30 carbon-header text-white shadow-[0_4px_20px_rgba(9,13,22,0.28)] pt-[env(safe-area-inset-top)]">
        <div className="h-1 w-full bg-gradient-to-r from-amber-400 via-orange-500 to-red-600" />
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2">
          {/* Identidad Deus Bruce */}
          <div className="flex items-center gap-3 min-w-0">
            <MotoBrandLogo size="md" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-black text-base sm:text-lg tracking-tight text-white truncate">
                  {brand.name}
                </span>
                <span className="hidden xl:inline-flex items-center px-2 py-0.5 rounded-md bg-orange-500/15 border border-orange-400/25 text-orange-300 text-[11px] font-extrabold truncate max-w-[200px]">
                  {brand.subtitle}
                </span>
              </div>

              <div className="text-[11px] font-bold flex items-center gap-1.5 mt-0.5">
                {!isOnline ? (
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <WifiOff className="h-3 w-3 shrink-0" />
                    <span className="truncate">Offline · Guardado seguro en teléfono</span>
                  </span>
                ) : pendingSyncCount > 0 || syncingNow ? (
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <CloudUpload className="h-3 w-3 shrink-0 animate-pulse" />
                    <span className="truncate">
                      {syncingNow
                        ? 'Sincronizando nube...'
                        : `${pendingSyncCount} cambio(s) por subir`}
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

          {/* Navegación Escritorio / Laptop Admin */}
          <nav
            aria-label="Navegación escritorio"
            className="hidden md:flex items-center gap-1 bg-white/6 p-1.5 rounded-2xl border border-white/10"
          >
            {navItems.map((item) => {
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleTabChange(item.key)}
                  className={`relative min-h-11 px-4 rounded-xl text-xs lg:text-sm font-extrabold flex items-center gap-2 transition active:scale-[0.98] ${
                    active
                      ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-md'
                      : 'text-slate-300 hover:text-white hover:bg-white/8'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[11px] font-black tabular-nums leading-none animate-pop ${
                        active ? 'bg-white text-red-700' : 'bg-red-500 text-white'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Controles Rápidos: Sincronizar, Bloquear y Ajustes */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={!isOnline || syncingNow}
              onClick={() => {
                hapticTap(15);
                void runQuickSync();
              }}
              className="h-11 w-11 rounded-xl border border-white/12 bg-white/8 hover:bg-white/14 disabled:opacity-45 flex items-center justify-center text-slate-200 active:scale-95 transition"
              title="Sincronizar teléfono y laptop ahora"
              aria-label="Sincronizar ahora"
            >
              <RefreshCw
                className={`h-4 w-4 ${
                  syncingNow ? 'animate-spin text-orange-400' : 'text-slate-200'
                }`}
              />
            </button>

            {storedPin && (
              <button
                type="button"
                onClick={() => {
                  hapticTap(15);
                  setLocked(true);
                }}
                className="h-11 w-11 rounded-xl border border-white/12 bg-white/8 hover:bg-white/14 flex items-center justify-center text-slate-200 active:scale-95 transition"
                title="Bloquear pantalla"
                aria-label="Bloquear pantalla"
              >
                <Lock className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                hapticTap(15);
                setConfigOpen(true);
              }}
              className="relative h-11 px-3 rounded-xl border border-white/12 bg-white/8 hover:bg-white/14 flex items-center gap-2 text-xs sm:text-sm font-extrabold text-white active:scale-95 transition"
              title="Ajustes, Instalación App y Nube"
            >
              <Settings className="h-4.5 w-4.5 text-orange-400" />
              <span className="hidden sm:inline">Ajustes</span>
              {pendingSyncCount > 0 && (
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400 absolute top-1.5 right-1.5" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Banner inteligente para instalar Deus Bruce como App Nativa en Android / iOS */}
      <InstallAppBanner />

      {/* Área de Trabajo con Transición Suave */}
      <main key={activeTab} className="flex-1 w-full animate-fade-slide">
        {activeTab === 'cobrar' && (
          <CobrarView onGoToInventario={() => handleTabChange('inventario')} />
        )}
        {activeTab === 'inventario' && <InventarioView onlyLowStockDefault={false} />}
        {activeTab === 'surtir' && <InventarioView onlyLowStockDefault={true} />}
        {activeTab === 'corte' && <CorteView />}
      </main>

      {/* Dock Inferior Nativo para Android / iOS (Zona del pulgar >= 54px) */}
      <nav
        aria-label="Navegación móvil"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[#090d16]/97 backdrop-blur-md border-t border-white/12 shadow-[0_-10px_28px_rgba(2,6,23,0.38)] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-4 px-1.5 py-1.5 gap-1">
          {navItems.map((item) => {
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => handleTabChange(item.key)}
                className={`relative min-h-14 flex flex-col items-center justify-center gap-1 rounded-2xl transition active:scale-95 ${
                  active
                    ? 'bg-gradient-to-b from-orange-500/24 to-red-600/14 text-orange-400 font-black ring-1 ring-orange-500/40'
                    : 'text-slate-400 hover:text-slate-200 font-bold'
                }`}
              >
                {active && (
                  <span className="absolute top-0 inset-x-5 h-0.5 rounded-full bg-gradient-to-r from-amber-400 via-orange-500 to-red-500" />
                )}
                <div className="relative">
                  {item.icon}
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="absolute -top-1.5 -right-3.5 min-w-5 h-5 px-1 rounded-full bg-red-600 text-white text-[11px] font-black flex items-center justify-center tabular-nums shadow animate-pop">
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
