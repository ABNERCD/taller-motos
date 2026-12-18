import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Download,
  Lock,
  RefreshCw,
  Server,
  Store,
  X
} from 'lucide-react';
import {
  checkApiHealth,
  getAccessToken,
  getApiBaseUrl,
  saveCloudSettings
} from '../lib/cloudApi';
import {
  descargarRespaldoCSV,
  flushSyncQueue,
  pullFromCloud
} from '../db/repository';
import {
  MotoBrandLogo,
  getWorkshopBrand,
  saveWorkshopBrand
} from './MotoBrandLogo';

const PIN_STORAGE_KEY = 'taller_pin_code';

export function getStoredPin(): string | null {
  if (typeof localStorage === 'undefined') return null;
  const val = localStorage.getItem(PIN_STORAGE_KEY)?.trim();
  return val || null;
}

interface ConfigSyncModalProps {
  isOpen: boolean;
  pendingCount: number;
  onClose: () => void;
  onPinUpdated: () => void;
}

export const ConfigSyncModal: React.FC<ConfigSyncModalProps> = ({
  isOpen,
  pendingCount,
  onClose,
  onPinUpdated
}) => {
  const [brandName, setBrandName] = useState(() => getWorkshopBrand().name);
  const [brandSubtitle, setBrandSubtitle] = useState(() => getWorkshopBrand().subtitle);

  const [apiUrl, setApiUrl] = useState(() => getApiBaseUrl());
  const [accessToken, setAccessToken] = useState(() => getAccessToken());
  const [dbConnected, setDbConnected] = useState<boolean | null>(null);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [pinInput, setPinInput] = useState(getStoredPin() ?? '');

  useEffect(() => {
    if (!isOpen) return;
    setSyncMsg(null);
    const currentBrand = getWorkshopBrand();
    setBrandName(currentBrand.name);
    setBrandSubtitle(currentBrand.subtitle);
    setPinInput(getStoredPin() ?? '');
    setApiUrl(getApiBaseUrl());
    setAccessToken(getAccessToken());

    void checkApiHealth().then((status) => {
      setDbConnected(status.dbConnected);
    });
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSaveBrand = (e: React.FormEvent) => {
    e.preventDefault();
    saveWorkshopBrand(brandName, brandSubtitle);
    onPinUpdated();
    setSyncMsg('Identidad del taller actualizada en la barra principal.');
  };

  const handleSaveCloud = async (e: React.FormEvent) => {
    e.preventDefault();
    saveCloudSettings(apiUrl, accessToken);
    setBusy(true);
    try {
      const health = await checkApiHealth();
      setDbConnected(health.dbConnected);
      if (health.dbConnected) {
        await flushSyncQueue();
        await pullFromCloud();
        setSyncMsg('Conectado y sincronizado con Neon PostgreSQL.');
      } else {
        setSyncMsg(
          'Configuración guardada. Cuando el servidor tenga DATABASE_URL activa sincronizará automáticamente.'
        );
      }
    } catch (err) {
      setSyncMsg(err instanceof Error ? err.message : 'Error al verificar servidor');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncNow = async () => {
    setBusy(true);
    setSyncMsg(null);
    try {
      const health = await checkApiHealth();
      setDbConnected(health.dbConnected);
      if (!health.dbConnected) {
        setSyncMsg(
          'El servidor aún no reporta conexión activa con Neon (operando en modo local seguro).'
        );
        return;
      }
      await flushSyncQueue();
      await pullFromCloud();
      setSyncMsg('Sincronización completada con Neon PostgreSQL.');
    } catch (err) {
      setSyncMsg(err instanceof Error ? err.message : 'Error al sincronizar');
    } finally {
      setBusy(false);
    }
  };

  const handleSavePin = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = pinInput.trim();
    if (!clean) {
      localStorage.removeItem(PIN_STORAGE_KEY);
      setSyncMsg('Bloqueo por PIN desactivado.');
    } else if (!/^\d{4}$/.test(clean)) {
      setSyncMsg('El PIN debe tener exactamente 4 números.');
      return;
    } else {
      localStorage.setItem(PIN_STORAGE_KEY, clean);
      setSyncMsg('PIN de 4 dígitos activado.');
    }
    onPinUpdated();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-xs p-0 sm:p-4">
      <div className="animate-sheet-up w-full max-w-lg max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl overflow-hidden">
        <div className="sm:hidden carbon-header pt-2 flex justify-center shrink-0">
          <span className="h-1.5 w-11 rounded-full bg-white/25" />
        </div>

        <div className="flex items-center justify-between carbon-header px-5 py-3.5 text-white border-b border-white/10 shrink-0">
          <h2 className="text-base sm:text-lg font-black">
            Ajustes, Identidad y Nube
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="h-11 w-11 rounded-xl bg-white/10 hover:bg-white/18 flex items-center justify-center text-white"
            aria-label="Cerrar ajustes"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 sm:p-5 space-y-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {syncMsg && (
            <div className="rounded-2xl bg-emerald-950 border border-emerald-700 p-3.5 text-xs font-extrabold text-emerald-100 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>{syncMsg}</span>
            </div>
          )}

          {/* 1. Personalizar Nombre del Taller */}
          <form
            onSubmit={handleSaveBrand}
            className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3"
          >
            <div className="flex items-center gap-3">
              <MotoBrandLogo size="sm" />
              <div>
                <div className="flex items-center gap-1.5 font-extrabold text-sm text-slate-900">
                  <Store className="h-4 w-4 text-orange-600" />
                  <span>Identidad del Taller</span>
                </div>
                <p className="text-xs text-slate-500">
                  Personaliza el nombre que aparece en la cabecera
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                maxLength={28}
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                placeholder="Ej. MOTO TALLER"
                className="min-h-11 px-3 rounded-xl bg-white border border-slate-300 text-sm font-black text-slate-900 focus:border-orange-500 focus:outline-none"
              />
              <input
                type="text"
                maxLength={34}
                value={brandSubtitle}
                onChange={(e) => setBrandSubtitle(e.target.value)}
                placeholder="Ej. Refaccionaria & Servicio"
                className="min-h-11 px-3 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-700 focus:border-orange-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="min-h-11 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs active:scale-95 transition"
            >
              Guardar Nombre del Taller
            </button>
          </form>

          {/* 2. Respaldo Excel / CSV */}
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 flex items-center justify-between gap-3">
            <div>
              <p className="font-extrabold text-sm text-slate-900">
                Respaldo en Excel / CSV
              </p>
              <p className="text-xs text-slate-600">
                Descarga inventario y ventas al teléfono o PC.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void descargarRespaldoCSV()}
              className="min-h-12 px-4 rounded-xl bg-slate-900 text-white font-extrabold text-xs flex items-center gap-1.5 shrink-0 active:scale-95"
            >
              <Download className="h-4 w-4 text-orange-400" />
              <span>Descargar</span>
            </button>
          </div>

          {/* 3. Estado de Conexión con Neon PostgreSQL + Render */}
          <div className="rounded-2xl border border-slate-200 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-extrabold text-sm text-slate-900">
                <Cloud className="h-4 w-4 text-blue-600" />
                <span>Sincronización Nube (Render + Neon)</span>
              </div>
              {dbConnected ? (
                <span className="inline-flex items-center gap-1 text-xs font-black bg-emerald-100 text-emerald-900 px-2.5 py-0.5 rounded-full">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  Conectado
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-bold bg-slate-100 text-slate-700 px-2.5 py-0.5 rounded-full">
                  <Server className="h-3.5 w-3.5 text-slate-500" />
                  Local
                </span>
              )}
            </div>

            {pendingCount > 0 && (
              <p className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                {pendingCount} cambio(s) pendientes listos para subir a Neon.
              </p>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSyncNow()}
              className="w-full min-h-12 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-xs flex items-center justify-center gap-2 active:scale-[0.99]"
            >
              <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} />
              <span>Sincronizar Ahora</span>
            </button>

            <form
              onSubmit={(e) => void handleSaveCloud(e)}
              className="pt-2.5 border-t border-slate-100 space-y-2"
            >
              <p className="text-[11px] font-semibold text-slate-500">
                Conexión avanzada (vacío si usas la URL directa de Render):
              </p>
              <input
                type="url"
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                placeholder="https://tu-servicio.onrender.com"
                className="w-full min-h-11 px-3 rounded-xl border border-slate-200 text-xs font-mono"
              />
              <input
                type="password"
                value={accessToken}
                onChange={(e) => setAccessToken(e.target.value)}
                placeholder="Clave opcional (TALLER_ACCESS_TOKEN)"
                className="w-full min-h-11 px-3 rounded-xl border border-slate-200 text-xs font-mono"
              />
              <button
                type="submit"
                disabled={busy}
                className="min-h-11 px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-extrabold text-xs"
              >
                Guardar servidor
              </button>
            </form>
          </div>

          {/* 4. Bloqueo rápido por PIN */}
          <form
            onSubmit={handleSavePin}
            className="rounded-2xl border border-slate-200 p-4 space-y-2.5"
          >
            <div className="flex items-center gap-2 font-extrabold text-sm text-slate-900">
              <Lock className="h-4 w-4 text-slate-700" />
              <span>PIN de 4 Dígitos (Opcional)</span>
            </div>
            <p className="text-xs text-slate-600">
              Protege la pantalla en mostrador. Déjalo vacío para entrar sin PIN.
            </p>
            <div className="flex gap-2">
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Ej. 1234"
                className="flex-1 min-h-12 px-3 rounded-xl border border-slate-300 font-mono font-bold tracking-widest"
              />
              <button
                type="submit"
                className="min-h-12 px-4 rounded-xl bg-slate-900 text-white font-extrabold text-xs active:scale-95"
              >
                Guardar PIN
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
