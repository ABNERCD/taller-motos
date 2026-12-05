import React, { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  Lock,
  Package,
  QrCode,
  Settings,
  ShoppingCart,
  Wallet,
  WifiOff,
  Wrench
} from 'lucide-react';
import { db } from './db/localDb';
import { flushSyncQueue, pullFromSupabase } from './db/repository';
import { CobrarView } from './views/CobrarView';
import { InventarioView } from './views/InventarioView';
import { CorteView } from './views/CorteView';
import { ConfigSyncModal, getStoredPin } from './components/ConfigSyncModal';

export type TabKey = 'cobrar' | 'inventario' | 'surtir' | 'corte';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabKey>('cobrar');
  const [configOpen, setConfigOpen] = useState(false);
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

  const refreshPinState = () => {
    const nextPin = getStoredPin();
    setStoredPin(nextPin);
    if (!nextPin) setLocked(false);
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
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
        <form
          onSubmit={handleUnlock}
          className="w-full max-w-sm rounded-3xl bg-slate-900 border border-slate-800 p-7 text-center space-y-5 shadow-2xl"
        >
          <div className="mx-auto h-16 w-16 rounded-2xl bg-orange-500/20 text-orange-400 flex items-center justify-center">
            <Lock className="h-8 w-8" />
          </div>
          <div>
            <h1 className="text-2xl font-black">Pantalla Bloqueada</h1>
            <p className="text-sm text-slate-400 mt-1">
              Escribe tu PIN de 4 números para continuar
            </p>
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
            className="w-full min-h-15 rounded-2xl bg-slate-950 border-2 border-slate-700 text-center text-3xl font-black tracking-[0.5em] focus:border-orange-500 focus:outline-none"
          />
          {pinError && (
            <p className="text-sm font-bold text-red-400">
              Ese PIN no es correcto, intenta otra vez.
            </p>
          )}
          <button
            type="submit"
            className="w-full min-h-14 rounded-2xl bg-orange-500 hover:bg-orange-600 text-white font-black text-base shadow-lg"
          >
            Desbloquear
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
      label: 'Inventario y QR',
      mobileLabel: 'Refacciones',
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
      label: 'Mi Dinero Hoy',
      mobileLabel: 'Mi Corte',
      icon: <Wallet className="h-5 w-5" />
    }
  ];

  return (
    <div className="min-h-screen bg-[#f3f5f8] text-slate-900 flex flex-col">
      {/* Cabecera Superior Clara y Responsiva */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/90 shadow-2xs">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2">
          {/* Identidad del Negocio */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-orange-500 to-amber-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <Wrench className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-black text-base sm:text-lg text-slate-900 truncate">
                  Taller y Refaccionaria
                </span>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-orange-50 border border-orange-200 text-orange-800 text-[11px] font-bold">
                  <QrCode className="h-3 w-3" />
                  QR + Barras
                </span>
              </div>
              <div className="text-xs font-semibold flex items-center gap-1.5">
                {!isOnline ? (
                  <span className="inline-flex items-center gap-1 text-amber-700">
                    <WifiOff className="h-3.5 w-3.5" />
                    Modo sin internet (guardado seguro aquí)
                  </span>
                ) : pendingSyncCount > 0 ? (
                  <span className="text-amber-700">
                    Sincronizando {pendingSyncCount} cambio(s)...
                  </span>
                ) : (
                  <span className="text-emerald-700 flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-emerald-500 inline-block" />
                    Guardado automático activo
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Navegación Principal en Tablet / PC / Laptop */}
          <nav className="hidden md:flex items-center gap-1 bg-slate-100 p-1.5 rounded-2xl border border-slate-200/80">
            {navItems.map((item) => {
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`relative px-4 py-2 rounded-xl text-sm font-extrabold flex items-center gap-2 transition ${
                    active
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-black tabular-nums ${
                        active
                          ? 'bg-orange-500 text-white'
                          : 'bg-red-600 text-white'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Botones de bloqueo y ajustes */}
          <div className="flex items-center gap-1.5 shrink-0">
            {storedPin && (
              <button
                type="button"
                onClick={() => setLocked(true)}
                className="h-11 w-11 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700"
                title="Bloquear pantalla con PIN"
              >
                <Lock className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setConfigOpen(true)}
              className="h-11 px-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-700"
              title="Respaldo, Nube y PIN"
            >
              <Settings className="h-4 w-4 text-slate-600" />
              <span className="hidden sm:inline">Ajustes</span>
            </button>
          </div>
        </div>
      </header>

      {/* Área Principal de Trabajo */}
      <main className="flex-1 w-full">
        {activeTab === 'cobrar' && (
          <CobrarView onGoToInventario={() => setActiveTab('inventario')} />
        )}
        {activeTab === 'inventario' && <InventarioView onlyLowStockDefault={false} />}
        {activeTab === 'surtir' && <InventarioView onlyLowStockDefault={true} />}
        {activeTab === 'corte' && <CorteView />}
      </main>

      {/* Navegación Inferior Móvil (Zona del Pulgar) */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 shadow-[0_-4px_20px_rgba(15,23,42,0.06)] pb-[env(safe-area-inset-bottom)]">
        <div className="grid grid-cols-4 h-17 px-1">
          {navItems.map((item) => {
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`relative flex flex-col items-center justify-center gap-1 rounded-2xl my-1 transition ${
                  active
                    ? 'text-orange-600 font-black bg-orange-50/90'
                    : 'text-slate-500 font-bold'
                }`}
              >
                <div className="relative">
                  {item.icon}
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="absolute -top-1.5 -right-3.5 min-w-5 h-5 px-1 rounded-full bg-red-600 text-white text-[11px] font-black flex items-center justify-center tabular-nums shadow-xs">
                      {item.badge}
                    </span>
                  )}
                </div>
                <span className="text-[11px] leading-none">{item.mobileLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <ConfigSyncModal
        isOpen={configOpen}
        pendingCount={pendingSyncCount}
        onClose={() => setConfigOpen(false)}
        onPinUpdated={refreshPinState}
      />
    </div>
  );
};

export default App;
