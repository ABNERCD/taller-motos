import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePwaInstall } from '../hooks/usePwaInstall';
import { hapticTap } from '../hooks/useModalBackHandler';

const DISMISS_KEY = 'deus_bruce_install_dismissed';

export const InstallAppBanner: React.FC = () => {
  const { isStandalone, canInstallNative, isAndroid, isIOS, triggerInstall } =
    usePwaInstall();
  const [dismissed, setDismissed] = useState<boolean>(() => {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(DISMISS_KEY) === '1';
  });
  const [showIosGuide, setShowIosGuide] = useState(false);

  if (isStandalone || dismissed) return null;
  if (!canInstallNative && !isIOS && !isAndroid) return null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Ignorar
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-3">
      <div className="rounded-2xl carbon-surface text-white border border-orange-500/30 p-3.5 shadow-md flex flex-col gap-2.5 animate-fade-slide">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-orange-500 to-red-600 flex items-center justify-center shrink-0 shadow">
              <Smartphone className="h-5 w-5 text-white" />
            </div>
            <div className="min-w-0">
              <p className="font-black text-xs sm:text-sm text-white leading-tight truncate">
                Instalar App Deus Bruce
              </p>
              <p className="text-[11px] text-slate-300 leading-snug">
                {isAndroid
                  ? 'Ábrela directo desde tu pantalla Android a pantalla completa y sin internet'
                  : isIOS
                    ? 'Agrégala a tu pantalla de inicio en iPhone como app nativa'
                    : 'Instala el acceso directo nativo en tu dispositivo'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {canInstallNative ? (
              <button
                type="button"
                onClick={() => {
                  hapticTap(25);
                  void triggerInstall();
                }}
                className="min-h-10 px-3.5 rounded-xl bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white font-black text-xs flex items-center gap-1.5 shadow active:scale-95 transition"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Instalar</span>
              </button>
            ) : isIOS ? (
              <button
                type="button"
                onClick={() => setShowIosGuide((v) => !v)}
                className="min-h-10 px-3 rounded-xl bg-white/12 hover:bg-white/20 text-white font-extrabold text-xs active:scale-95 transition"
              >
                {showIosGuide ? 'Ocultar' : 'Cómo instalar'}
              </button>
            ) : (
              <span className="text-[11px] font-bold text-amber-300 px-2">
                Menú ⋮ → Instalar app
              </span>
            )}

            <button
              type="button"
              onClick={handleDismiss}
              className="h-9 w-9 rounded-xl bg-white/8 hover:bg-white/15 flex items-center justify-center text-slate-300"
              aria-label="Ocultar aviso de instalación"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {showIosGuide && isIOS && (
          <div className="rounded-xl bg-white/8 border border-white/10 px-3.5 py-2.5 text-xs text-slate-200 flex items-center gap-2.5">
            <Share className="h-4 w-4 text-orange-400 shrink-0" />
            <span>
              En Safari toca el botón <strong>Compartir</strong> abajo y elige{' '}
              <strong>"Agregar a pantalla de inicio"</strong>.
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
