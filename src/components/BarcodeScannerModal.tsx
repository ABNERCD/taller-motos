import React, { useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  Barcode,
  Camera,
  Flashlight,
  ImagePlus,
  Keyboard,
  QrCode,
  RefreshCw,
  X
} from 'lucide-react';
import { playScanBeep } from '../hooks/useUsbBarcodeScanner';

interface BarcodeScannerModalProps {
  isOpen: boolean;
  title?: string;
  subtitle?: string;
  onClose: () => void;
  onDetected: (code: string) => void;
}

const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.DATA_MATRIX,
  Html5QrcodeSupportedFormats.AZTEC,
  Html5QrcodeSupportedFormats.PDF_417,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.CODE_93,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.CODABAR
];

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  isOpen,
  title = 'Escanear QR o Código de Barras',
  subtitle = 'Apunta la cámara a la etiqueta de la refacción o caja',
  onClose,
  onDetected
}) => {
  const rawId = useId().replace(/:/g, '');
  const containerId = `qr-scanner-viewport-${rawId}`;
  const fileReaderId = `qr-file-reader-${rawId}`;
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const handledRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraReady, setCameraReady] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [useFrontCamera, setUseFrontCamera] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [photoScanning, setPhotoScanning] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    handledRef.current = false;
    setCameraReady(false);
    setErrorMsg(null);
    setTorchOn(false);
    setTorchSupported(false);

    const scanner = new Html5Qrcode(containerId, {
      formatsToSupport: SUPPORTED_FORMATS,
      verbose: false
    });
    scannerRef.current = scanner;

    let mounted = true;

    scanner
      .start(
        { facingMode: useFrontCamera ? 'user' : 'environment' },
        {
          fps: 15,
          qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
            const minEdge = Math.min(viewfinderWidth, viewfinderHeight);
            const size = Math.max(200, Math.floor(minEdge * 0.78));
            return { width: Math.min(viewfinderWidth - 24, Math.floor(size * 1.15)), height: size };
          }
        },
        (decodedText: string) => {
          if (handledRef.current || !mounted) return;
          const clean = decodedText.trim();
          if (!clean) return;
          handledRef.current = true;
          playScanBeep();
          scanner
            .stop()
            .catch(() => undefined)
            .finally(() => {
              onDetected(clean);
            });
        },
        () => {
          // Ignorar cuadros vacíos
        }
      )
      .then(() => {
        if (!mounted) return;
        setCameraReady(true);
        try {
          const caps = scanner.getRunningTrackCameraCapabilities();
          if (caps && caps.torchFeature && caps.torchFeature().isSupported()) {
            setTorchSupported(true);
          }
        } catch {
          setTorchSupported(false);
        }
      })
      .catch(() => {
        if (!mounted) return;
        setErrorMsg(
          'No se pudo abrir el video en vivo (revisa permisos o conexión segura). Puedes usar el botón "Tomar foto del código" o escribirlo abajo.'
        );
      });

    return () => {
      mounted = false;
      if (scanner.isScanning) {
        scanner.stop().catch(() => undefined);
      }
    };
  }, [isOpen, containerId, onDetected, useFrontCamera]);

  if (!isOpen) return null;

  const toggleTorch = async () => {
    const scanner = scannerRef.current;
    if (!scanner || !torchSupported) return;
    try {
      const next = !torchOn;
      await scanner.getRunningTrackCameraCapabilities().torchFeature().apply(next);
      setTorchOn(next);
    } catch {
      // Ignorar si el dispositivo falla al encender el flash
    }
  };

  const handlePhotoScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoScanning(true);
    setErrorMsg(null);

    try {
      // Detener cámara en vivo si estaba encendida antes de escanear foto fija
      if (scannerRef.current?.isScanning) {
        await scannerRef.current.stop().catch(() => undefined);
      }
      const fileScanner = new Html5Qrcode(fileReaderId, {
        formatsToSupport: SUPPORTED_FORMATS,
        verbose: false
      });
      const decoded = await fileScanner.scanFile(file, false);
      fileScanner.clear();
      const clean = decoded.trim();
      if (clean) {
        playScanBeep();
        onDetected(clean);
      }
    } catch {
      setErrorMsg(
        'No se distinguió ningún QR ni código de barras en la foto. Acércate un poco más con buena luz o escríbelo abajo.'
      );
    } finally {
      setPhotoScanning(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = manualCode.trim();
    if (!clean) return;
    playScanBeep();
    onDetected(clean);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl overflow-hidden max-h-[95vh] flex flex-col">
        {/* Encabezado claro */}
        <div className="flex items-center justify-between bg-slate-900 px-5 py-4 text-white">
          <div className="min-w-0">
            <h3 className="font-black text-base sm:text-lg leading-tight truncate">
              {title}
            </h3>
            <p className="text-xs text-slate-300 mt-0.5 truncate">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-2xl bg-slate-800 p-2.5 text-slate-200 hover:bg-slate-700 active:scale-95 shrink-0"
            aria-label="Cerrar lector"
          >
            <X className="h-6 w-6" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Indicadores visuales de compatibilidad dual */}
          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-center justify-center gap-2 rounded-xl bg-orange-50 border border-orange-200 py-2 px-3 text-xs font-extrabold text-orange-900">
              <QrCode className="h-4 w-4 text-orange-600 shrink-0" />
              <span>Lee Códigos QR</span>
            </div>
            <div className="flex items-center justify-center gap-2 rounded-xl bg-blue-50 border border-blue-200 py-2 px-3 text-xs font-extrabold text-blue-900">
              <Barcode className="h-4 w-4 text-blue-600 shrink-0" />
              <span>Lee Código de Barras</span>
            </div>
          </div>

          {/* Visor de Cámara con marco guía */}
          <div className="relative overflow-hidden rounded-2xl bg-slate-950 min-h-[250px] flex items-center justify-center border-2 border-slate-800">
            <div id={containerId} className="w-full h-full" />
            <div id={fileReaderId} className="hidden" />

            {cameraReady && !errorMsg && (
              <div className="pointer-events-none absolute inset-4 flex items-center justify-center">
                <div className="relative w-full max-w-[260px] h-[190px] rounded-2xl border-2 border-orange-400/80 shadow-[0_0_0_9999px_rgba(2,6,23,0.35)] overflow-hidden">
                  <div className="w-full h-0.5 bg-orange-400 shadow-[0_0_12px_#fb923c] animate-scanline" />
                </div>
              </div>
            )}

            {/* Controles flotantes de cámara y linterna */}
            {cameraReady && (
              <div className="absolute bottom-3 right-3 flex items-center gap-2">
                {torchSupported && (
                  <button
                    type="button"
                    onClick={() => void toggleTorch()}
                    className={`h-10 px-3 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow ${
                      torchOn
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-900/85 text-white border border-slate-700'
                    }`}
                  >
                    <Flashlight className="h-4 w-4" />
                    <span>{torchOn ? 'Luz ON' : 'Luz'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setUseFrontCamera((v) => !v)}
                  className="h-10 px-3 rounded-xl bg-slate-900/85 text-white border border-slate-700 font-bold text-xs flex items-center gap-1.5 shadow"
                  title="Cambiar cámara"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>Girar</span>
                </button>
              </div>
            )}

            {errorMsg && (
              <div className="p-5 text-center space-y-3">
                <Camera className="h-9 w-9 text-amber-400 mx-auto" />
                <p className="text-xs sm:text-sm font-semibold text-amber-100 leading-relaxed">
                  {errorMsg}
                </p>
              </div>
            )}
          </div>

          {/* Botón alternativo: Tomar foto o elegir imagen (Funciona incluso sin HTTPS en red Wi-Fi local) */}
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => void handlePhotoScan(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={photoScanning}
              onClick={() => fileInputRef.current?.click()}
              className="w-full min-h-12 rounded-2xl border-2 border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 font-extrabold text-sm flex items-center justify-center gap-2 active:scale-[0.99]"
            >
              <ImagePlus className="h-5 w-5 text-orange-600" />
              <span>
                {photoScanning
                  ? 'Leyendo código de la foto...'
                  : 'Tomar foto al QR / Código de Barras'}
              </span>
            </button>
          </div>

          {/* Entrada manual si la etiqueta está rota */}
          <form onSubmit={handleManualSubmit} className="pt-3 border-t border-slate-200">
            <label className="block text-xs font-extrabold text-slate-600 mb-1.5">
              ¿Etiqueta manchada o prefieres escribir los números?
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Keyboard className="h-5 w-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  placeholder="Escribe el código aquí..."
                  className="w-full min-h-12 pl-11 pr-3 rounded-xl border-2 border-slate-300 font-bold focus:border-slate-900 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={!manualCode.trim()}
                className="min-h-12 px-5 rounded-xl bg-slate-900 text-white font-extrabold text-sm disabled:opacity-40 active:scale-95"
              >
                Aceptar
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
