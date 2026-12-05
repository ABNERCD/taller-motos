import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Download,
  Lock,
  RefreshCw,
  Server,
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
  const [apiUrl, setApiUrl] = useState(() => getApiBaseUrl());
  const [accessToken, setAccessToken] = useState(() => getAccessToken());
  const [dbConnected, setDbConnected] = useState<boolean | null>(null);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [pinInput, setPinInput] = useState(getStoredPin() ?? '');

  useEffect(() => {
    if (!isOpen) return;
    setSyncMsg(null);
    setPinInput(getStoredPin() ?? '');
    setApiUrl(getApiBaseUrl());
    setAccessToken(getAccessToken());

    void checkApiHealth().then((status) => {
      setDbConnected(status.dbConnected);
    });
  }, [isOpen]);

  if (!isOpen) return null;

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
        setSyncMsg('¡Conectado y sincronizado con Neon PostgreSQL!');
      } else {
        setSyncMsg(
          'Configuración guardada. Cuando el servidor tenga DATABASE_URL de Neon sincronizará en automático.'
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
          'El servidor aún no reporta conexión activa con Neon ( operando en modo local seguro ).'
        );
        return;
      }
      await flushSyncQueue();
      await pullFromCloud();
      setSyncMsg('¡Sincronización completada con Neon PostgreSQL!');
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
      setSyncMsg('PIN de pantalla desactivado.');
    } else if (!/^\d{4}$/.test(clean)) {
      setSyncMsg('El PIN debe tener exactamente 4 números.');
      return;
    } else {
      localStorage.setItem(PIN_STORAGE_KEY, clean);
      setSyncMsg('PIN de 4 dígitos guardado.');
    }
    onPinUpdated();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full max-w-lg max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 bg-slate-50">
          <h2 className="text-lg font-black text-slate-900">
            Ajustes, Respaldo y Nube (Render + Neon)
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-2xl bg-white border border-slate-200 p-2 text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 space-y-5">
          {syncMsg && (
            <div className="rounded-2xl bg-emerald-50 border border-emerald-300 p-3.5 text-xs font-extrabold text-emerald-950">
              {syncMsg}
            </div>
          )}

          {/* 1. Descargar Respaldo Excel / CSV */}
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 flex items-center justify-between gap-3">
            <div>
              <p className="font-extrabold text-sm text-slate-900">
                Descargar Respaldo en Excel / CSV
              </p>
              <p className="text-xs text-slate-600">
                Guarda una copia de todas tus piezas y ventas en tu dispositivo.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void descargarRespaldoCSV()}
              className="min-h-11 px-4 rounded-xl bg-slate-900 text-white font-bold text-xs flex items-center gap-1.5 shrink-0"
            >
              <Download className="h-4 w-4 text-orange-400" />
              <span>Descargar</span>
            </button>
          </div>

          {/* 2. Estado de Conexión con Neon PostgreSQL */}
          <div className="rounded-2xl border border-slate-200 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-extrabold text-sm text-slate-900">
                <Cloud className="h-4 w-4 text-blue-600" />
                <span>Base de Datos en la Nube (Neon + Render)</span>
              </div>
              {dbConnected ? (
                <span className="inline-flex items-center gap-1 text-xs font-black bg-emerald-100 text-emerald-900 px-2.5 py-0.5 rounded-full">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  Conectado
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-bold bg-slate-100 text-slate-700 px-2.5 py-0.5 rounded-full">
                  <Server className="h-3.5 w-3.5 text-slate-500" />
                  Modo Local
                </span>
              )}
            </div>

            {pendingCount > 0 && (
              <p className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                Hay {pendingCount} movimiento(s) guardados en el dispositivo listos para subir a Neon.
              </p>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSyncNow()}
              className="w-full min-h-11 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-xs flex items-center justify-center gap-2"
            >
              <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} />
              <span>Sincronizar Celular y Computadora Ahora</span>
            </button>

            <form
              onSubmit={(e) => void handleSaveCloud(e)}
              className="pt-2 border-t border-slate-100 space-y-2"
            >
              <p className="text-[11px] font-semibold text-slate-500">
                Opciones avanzadas (déjalo vacío si abres el link directo de Render):
              </p>
              <input
                type="url"
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                placeholder="URL de API opcional (ej. https://taller-motos-service.onrender.com)"
                className="w-full min-h-10 px-3 rounded-xl border border-slate-200 text-xs font-mono"
              />
              <input
                type="password"
                value={accessToken}
                onChange={(e) => setAccessToken(e.target.value)}
                placeholder="Clave de acceso opcional (TALLER_ACCESS_TOKEN)"
                className="w-full min-h-10 px-3 rounded-xl border border-slate-200 text-xs font-mono"
              />
              <button
                type="submit"
                disabled={busy}
                className="min-h-10 px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs"
              >
                Guardar ajustes de servidor
              </button>
            </form>
          </div>

          {/* 3. Bloqueo rápido por PIN */}
          <form
            onSubmit={handleSavePin}
            className="rounded-2xl border border-slate-200 p-4 space-y-2.5"
          >
            <div className="flex items-center gap-2 font-extrabold text-sm text-slate-900">
              <Lock className="h-4 w-4 text-slate-700" />
              <span>PIN de 4 Números en Pantalla (Opcional)</span>
            </div>
            <p className="text-xs text-slate-600">
              Útil en la computadora del mostrador si dejas abierta la página. Déjalo vacío para entrar directo.
            </p>
            <div className="flex gap-2">
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="4 dígitos (ej. 1234)"
                className="flex-1 min-h-11 px-3 rounded-xl border border-slate-300 font-mono font-bold tracking-widest"
              />
              <button
                type="submit"
                className="min-h-11 px-4 rounded-xl bg-slate-800 text-white font-bold text-xs"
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
