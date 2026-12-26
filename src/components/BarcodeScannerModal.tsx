import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  GlobalHistogramBinarizer,
  HybridBinarizer,
  MultiFormatReader,
  RGBLuminanceSource
} from '@zxing/library';
import {
  Barcode,
  Camera,
  CheckCircle2,
  Flashlight,
  ImagePlus,
  Keyboard,
  QrCode,
  RefreshCw,
  ZoomIn,
  X
} from 'lucide-react';
import { playScanBeep } from '../hooks/useUsbBarcodeScanner';
import { hapticTap, useModalBackHandler } from '../hooks/useModalBackHandler';

interface BarcodeScannerModalProps {
  isOpen: boolean;
  title?: string;
  subtitle?: string;
  onClose: () => void;
  onDetected: (code: string) => void;
}

interface NativeDetectedBarcode {
  rawValue: string;
  format?: string;
}

interface NativeBarcodeDetectorInstance {
  detect: (source: ImageBitmapSource) => Promise<NativeDetectedBarcode[]>;
}

interface NativeBarcodeDetectorConstructor {
  new (options?: { formats: string[] }): NativeBarcodeDetectorInstance;
  getSupportedFormats?: () => Promise<string[]>;
}

type ExtendedMediaTrackCapabilities = MediaTrackCapabilities & {
  torch?: boolean;
  zoom?: { min: number; max: number; step: number };
  focusMode?: string[];
};

const NATIVE_DESIRED_FORMATS = [
  'ean_13',
  'ean_8',
  'upc_a',
  'upc_e',
  'code_128',
  'code_39',
  'code_93',
  'itf',
  'codabar',
  'qr_code',
  'data_matrix',
  'pdf417',
  'aztec'
];

const ZXING_FORMATS: BarcodeFormat[] = [
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.CODE_128,
  BarcodeFormat.CODE_39,
  BarcodeFormat.CODE_93,
  BarcodeFormat.ITF,
  BarcodeFormat.CODABAR,
  BarcodeFormat.QR_CODE,
  BarcodeFormat.DATA_MATRIX,
  BarcodeFormat.PDF_417,
  BarcodeFormat.AZTEC
];

const STRONG_CHECKSUM_ZXING_FORMATS = new Set<BarcodeFormat>([
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.CODE_128,
  BarcodeFormat.QR_CODE,
  BarcodeFormat.DATA_MATRIX,
  BarcodeFormat.PDF_417,
  BarcodeFormat.AZTEC
]);

function createZxingReader(): MultiFormatReader {
  const hints = new Map<DecodeHintType, unknown>();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, ZXING_FORMATS);
  hints.set(DecodeHintType.TRY_HARDER, true);
  const reader = new MultiFormatReader();
  reader.setHints(hints);
  return reader;
}

function decodeCanvasWithZxing(
  reader: MultiFormatReader,
  canvas: HTMLCanvasElement,
  useHistogramBinarizer: boolean,
  invert = false
): { text: string; format: BarcodeFormat } | null {
  const width = canvas.width;
  const height = canvas.height;
  if (width < 32 || height < 32) return null;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  const imageData = ctx.getImageData(0, 0, width, height);
  const rgba = imageData.data;
  const len = width * height;
  const luminances = new Uint8ClampedArray(len);

  for (let i = 0, j = 0; i < len; i++, j += 4) {
    luminances[i] = (rgba[j] * 306 + rgba[j + 1] * 601 + rgba[j + 2] * 117) >> 10;
  }

  const baseSource = new RGBLuminanceSource(luminances, width, height);
  const source = invert ? baseSource.invert() : baseSource;
  const binarizer = useHistogramBinarizer
    ? new GlobalHistogramBinarizer(source)
    : new HybridBinarizer(source);
  const bitmap = new BinaryBitmap(binarizer);

  try {
    const result = reader.decodeWithState(bitmap);
    const clean = result.getText()?.trim();
    if (!clean) return null;
    return { text: clean, format: result.getBarcodeFormat() };
  } catch {
    return null;
  } finally {
    reader.reset();
  }
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  isOpen,
  title = 'Escanear Código de Barras o QR',
  subtitle = 'Centra el código dentro del visor a ~15 cm',
  onClose,
  onDetected
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const handledRef = useRef(false);

  const [cameraReady, setCameraReady] = useState(false);
  const [engineLabel, setEngineLabel] = useState<'Nativo HD' | 'Óptico HD'>('Óptico HD');
  const [detectedPreview, setDetectedPreview] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');

  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [cameraIndex, setCameraIndex] = useState(0);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoomRange, setZoomRange] = useState<{
    min: number;
    max: number;
    step: number;
  } | null>(null);
  const [zoomValue, setZoomValue] = useState(1);
  const [photoScanning, setPhotoScanning] = useState(false);

  const stopActiveStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignorar errores al liberar cámara
        }
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const handleSafeClose = useCallback(() => {
    stopActiveStream();
    onClose();
  }, [onClose, stopActiveStream]);

  useModalBackHandler(isOpen, handleSafeClose);

  const triggerDetectionSuccess = useCallback(
    (code: string) => {
      if (handledRef.current) return;
      const clean = code.trim();
      if (!clean) return;

      handledRef.current = true;
      setDetectedPreview(clean);
      hapticTap([55, 30, 65]);
      playScanBeep();
      stopActiveStream();

      window.setTimeout(() => {
        onDetected(clean);
      }, 180);
    },
    [onDetected, stopActiveStream]
  );

  useEffect(() => {
    if (!isOpen) {
      stopActiveStream();
      return;
    }

    let cancelled = false;
    let scanTimer: number | undefined;
    handledRef.current = false;
    setDetectedPreview(null);
    setCameraReady(false);
    setErrorMsg(null);
    setTorchOn(false);
    setTorchSupported(false);
    setZoomRange(null);
    setZoomValue(1);

    const zxingReader = createZxingReader();
    let nativeDetector: NativeBarcodeDetectorInstance | null = null;
    let frameCount = 0;
    let pendingCandidate: { code: string; time: number } | null = null;

    const setupScanner = async () => {
      // 1. Inicializar BarcodeDetector nativo si está disponible
      const DetectorCtor = (
        window as unknown as { BarcodeDetector?: NativeBarcodeDetectorConstructor }
      ).BarcodeDetector;

      if (DetectorCtor) {
        try {
          let formats = NATIVE_DESIRED_FORMATS;
          if (typeof DetectorCtor.getSupportedFormats === 'function') {
            const supported = await DetectorCtor.getSupportedFormats();
            const filtered = NATIVE_DESIRED_FORMATS.filter((f) => supported.includes(f));
            if (filtered.length > 0) formats = filtered;
          }
          if (formats.length > 0) {
            nativeDetector = new DetectorCtor({ formats });
            if (!cancelled) setEngineLabel('Nativo HD');
          }
        } catch {
          nativeDetector = null;
        }
      }

      if (!nativeDetector && !cancelled) {
        setEngineLabel('Óptico HD');
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) {
          setErrorMsg(
            'Tu navegador requiere conexión HTTPS para abrir la cámara en vivo. Usa "Escanear desde foto nítida" o escribe el código abajo.'
          );
        }
        return;
      }

      // 2. Seleccionar cámara: si el usuario cambió de lente manualmente (cameraIndex > 0), usar deviceId;
      //    si es la primera apertura (cameraIndex === 0), usar facingMode: environment para que el SO elija la principal.
      const chosenDevice =
        cameraIndex > 0 && videoDevices.length > 0
          ? videoDevices[cameraIndex % videoDevices.length]
          : undefined;

      const baseTarget: MediaTrackConstraints = chosenDevice?.deviceId
        ? { deviceId: { exact: chosenDevice.deviceId } }
        : { facingMode: { ideal: 'environment' } };

      let stream: MediaStream | null = null;
      const constraintAttempts: MediaStreamConstraints[] = [
        {
          audio: false,
          video: {
            ...baseTarget,
            width: { ideal: 1280 },
            height: { ideal: 720 }
          }
        },
        {
          audio: false,
          video: {
            ...baseTarget,
            width: { ideal: 1920 },
            height: { ideal: 1080 }
          }
        },
        {
          audio: false,
          video: { facingMode: 'environment' }
        },
        {
          audio: false,
          video: true
        }
      ];

      for (const constraints of constraintAttempts) {
        try {
          stream = await navigator.mediaDevices.getUserMedia(constraints);
          break;
        } catch {
          stream = null;
        }
      }

      if (!stream) {
        if (!cancelled) {
          setErrorMsg(
            'No se pudo abrir la cámara (revisa los permisos del navegador). Puedes usar "Escanear desde foto nítida" o escribir el código abajo.'
          );
        }
        return;
      }

      if (cancelled) {
        for (const t of stream.getTracks()) t.stop();
        return;
      }

      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];

      // Listar cámaras disponibles ahora que ya hay permiso
      try {
        const postDevices = await navigator.mediaDevices.enumerateDevices();
        const cams = postDevices.filter((d) => d.kind === 'videoinput');
        if (!cancelled && cams.length > 0) {
          const sorted = [...cams].sort((a, b) => {
            const score = (label: string) => {
              const l = label.toLowerCase();
              let s = 0;
              if (l.includes('back') || l.includes('trasera') || l.includes('rear') || l.includes('environment')) s += 10;
              if (l.includes('ultra') || l.includes('0.5')) s -= 6;
              if (l.includes('front') || l.includes('frontal')) s -= 12;
              return s;
            };
            return score(b.label) - score(a.label);
          });
          setVideoDevices(sorted);
        }
      } catch {
        // Ignorar
      }

      // 3. Autoenfoque continuo, linterna y zoom
      if (track && typeof track.getCapabilities === 'function') {
        try {
          const caps = track.getCapabilities() as ExtendedMediaTrackCapabilities;
          const advanced: Record<string, unknown>[] = [];

          if (Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
            advanced.push({ focusMode: 'continuous' });
          }
          if (caps.torch) {
            setTorchSupported(true);
          }
          if (caps.zoom && caps.zoom.max > caps.zoom.min) {
            const min = Number(caps.zoom.min.toFixed(1));
            const max = Math.min(4, Number(caps.zoom.max.toFixed(1)));
            const step = caps.zoom.step || 0.1;
            setZoomRange({ min, max, step });
            setZoomValue(Math.max(1, min));
          }
          if (advanced.length > 0) {
            await track
              .applyConstraints({
                advanced: advanced as MediaTrackConstraintSet[]
              })
              .catch(() => undefined);
          }
        } catch {
          // Ignorar si el dispositivo no expone capabilities
        }
      }

      const videoEl = videoRef.current;
      if (!videoEl) return;

      videoEl.srcObject = stream;
      await videoEl.play().catch(() => undefined);

      if (cancelled) return;
      setCameraReady(true);

      // 4. Bucle de decodificación continua (Nativo + ZXing sincronizados)
      let busyDecoding = false;
      const offscreen = canvasRef.current ?? document.createElement('canvas');
      canvasRef.current = offscreen;

      const scanFrame = async () => {
        if (cancelled || handledRef.current) return;
        const vid = videoRef.current;
        if (
          !vid ||
          busyDecoding ||
          vid.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
          vid.videoWidth === 0
        ) {
          scanTimer = window.setTimeout(scanFrame, 80);
          return;
        }

        busyDecoding = true;
        frameCount++;

        try {
          const vw = vid.videoWidth;
          const vh = vid.videoHeight;

          // Preparar recorte central amplio en canvas (800px máx para decodificación rápida ~35ms)
          const cropW = Math.floor(vw * 0.9);
          const cropH = Math.floor(vh * 0.78);
          const sx = Math.floor((vw - cropW) / 2);
          const sy = Math.floor((vh - cropH) / 2);

          const scale = cropW > 800 ? 800 / cropW : 1;
          const targetW = Math.max(320, Math.floor(cropW * scale));
          const targetH = Math.max(240, Math.floor(cropH * scale));

          offscreen.width = targetW;
          offscreen.height = targetH;

          const ctx = offscreen.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(vid, sx, sy, cropW, cropH, 0, 0, targetW, targetH);
          }

          // PASO A: Motor Nativo (Hardware Vision en Android / Chrome)
          if (nativeDetector) {
            try {
              const found = await nativeDetector.detect(offscreen);
              const validHit = found?.find((b) => b.rawValue && b.rawValue.trim().length >= 3);
              if (validHit) {
                triggerDetectionSuccess(validHit.rawValue);
                return;
              }
            } catch {
              // Continuar a ZXing
            }
          }

          // PASO B: Motor Óptico ZXing (siempre activo como respaldo o motor principal en iOS)
          if (ctx) {
            const useHistogram = frameCount % 2 === 1;
            const tryInverted = frameCount % 4 === 0;
            const hit = decodeCanvasWithZxing(zxingReader, offscreen, useHistogram, tryInverted);

            if (hit && hit.text.length >= 3) {
              const now = Date.now();
              if (STRONG_CHECKSUM_ZXING_FORMATS.has(hit.format)) {
                triggerDetectionSuccess(hit.text);
                return;
              }
              if (
                pendingCandidate &&
                pendingCandidate.code === hit.text &&
                now - pendingCandidate.time < 950
              ) {
                triggerDetectionSuccess(hit.text);
                return;
              }
              pendingCandidate = { code: hit.text, time: now };
            }
          }
        } finally {
          busyDecoding = false;
        }

        if (!cancelled && !handledRef.current) {
          scanTimer = window.setTimeout(scanFrame, 75);
        }
      };

      scanTimer = window.setTimeout(scanFrame, 120);
    };

    void setupScanner();

    return () => {
      cancelled = true;
      if (scanTimer !== undefined) {
        window.clearTimeout(scanTimer);
      }
      zxingReader.reset();
      stopActiveStream();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, cameraIndex, stopActiveStream, triggerDetectionSuccess]);

  if (!isOpen) return null;

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({
        advanced: [{ torch: next } as unknown as MediaTrackConstraintSet]
      });
      setTorchOn(next);
      hapticTap(12);
    } catch {
      // Ignorar
    }
  };

  const applyZoom = async (nextZoom: number) => {
    if (!zoomRange) return;
    const clamped = Math.min(
      zoomRange.max,
      Math.max(zoomRange.min, Number(nextZoom.toFixed(2)))
    );
    setZoomValue(clamped);
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({
        advanced: [{ zoom: clamped } as unknown as MediaTrackConstraintSet]
      });
    } catch {
      // Ignorar
    }
  };

  const handleTapRefocus = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({
        advanced: [{ focusMode: 'continuous' } as unknown as MediaTrackConstraintSet]
      });
      hapticTap(8);
    } catch {
      // Ignorar
    }
  };

  const handlePhotoScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setPhotoScanning(true);
    setErrorMsg(null);

    try {
      const bitmap = await createImageBitmap(file);

      const DetectorCtor = (
        window as unknown as { BarcodeDetector?: NativeBarcodeDetectorConstructor }
      ).BarcodeDetector;

      if (DetectorCtor) {
        try {
          const detector = new DetectorCtor({ formats: NATIVE_DESIRED_FORMATS });
          const hits = await detector.detect(bitmap);
          const valid = hits.find((h) => h.rawValue && h.rawValue.trim().length >= 3);
          if (valid) {
            bitmap.close();
            triggerDetectionSuccess(valid.rawValue);
            return;
          }
        } catch {
          // Seguir a ZXing
        }
      }

      const reader = createZxingReader();
      const workCanvas = document.createElement('canvas');
      const ctx = workCanvas.getContext('2d', { willReadFrequently: true });

      if (ctx) {
        const maxEdges = [1600, 1000, 700];

        for (const maxEdge of maxEdges) {
          const ratio = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
          const w = Math.max(120, Math.floor(bitmap.width * ratio));
          const h = Math.max(120, Math.floor(bitmap.height * ratio));

          workCanvas.width = w;
          workCanvas.height = h;
          ctx.drawImage(bitmap, 0, 0, w, h);

          const hitA =
            decodeCanvasWithZxing(reader, workCanvas, false) ??
            decodeCanvasWithZxing(reader, workCanvas, true) ??
            decodeCanvasWithZxing(reader, workCanvas, false, true);
          if (hitA) {
            bitmap.close();
            triggerDetectionSuccess(hitA.text);
            return;
          }

          // Rotación 90° por si la etiqueta salió vertical
          workCanvas.width = h;
          workCanvas.height = w;
          ctx.save();
          ctx.translate(h / 2, w / 2);
          ctx.rotate(Math.PI / 2);
          ctx.drawImage(bitmap, -w / 2, -h / 2, w, h);
          ctx.restore();

          const hitRot =
            decodeCanvasWithZxing(reader, workCanvas, false) ??
            decodeCanvasWithZxing(reader, workCanvas, true);
          if (hitRot) {
            bitmap.close();
            triggerDetectionSuccess(hitRot.text);
            return;
          }
        }
      }

      bitmap.close();
      setErrorMsg(
        'No se distinguió el código en la foto. Toma la foto a ~15 cm con buena luz sin que salga borrosa, o escríbelo abajo.'
      );
    } catch {
      setErrorMsg(
        'No se pudo procesar la foto seleccionada. Intenta acercarte con mejor iluminación o escríbelo abajo.'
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
    triggerDetectionSuccess(clean);
  };

  const zoomPresets = zoomRange
    ? [1, 1.5, 2].filter((z) => z >= zoomRange.min && z <= zoomRange.max)
    : [];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/85 backdrop-blur-xs p-0 sm:p-4">
      <div className="animate-sheet-up w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl overflow-hidden max-h-[95dvh] flex flex-col">
        <div className="sm:hidden carbon-header pt-2 flex justify-center">
          <span className="h-1.5 w-11 rounded-full bg-white/25" />
        </div>

        {/* Cabecera */}
        <div className="flex items-center justify-between carbon-header px-5 py-3.5 text-white border-b border-white/10 shrink-0">
          <div className="min-w-0 pr-2">
            <div className="flex items-center gap-2">
              <h3 className="font-black text-base sm:text-lg leading-tight truncate">
                {title}
              </h3>
              <span className="px-2 py-0.5 rounded-md bg-orange-500/20 border border-orange-400/40 text-orange-300 text-[10px] font-black uppercase shrink-0">
                {engineLabel}
              </span>
            </div>
            <p className="text-xs text-slate-300 mt-0.5 truncate">{subtitle}</p>
          </div>

          <button
            type="button"
            onClick={handleSafeClose}
            className="h-12 w-12 rounded-2xl bg-white/10 hover:bg-white/18 text-white flex items-center justify-center active:scale-95 shrink-0 transition"
            aria-label="Cerrar escáner"
          >
            <X className="h-6 w-6" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 space-y-3.5 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {/* Visor de Cámara HD con Marco Balanceado (QR + Barras 1D) */}
          <div
            onClick={() => void handleTapRefocus()}
            className="relative overflow-hidden rounded-2xl bg-slate-950 aspect-[4/3] min-h-[250px] flex items-center justify-center border-2 border-slate-800 shadow-inner"
          >
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="absolute inset-0 w-full h-full object-cover"
            />

            {cameraReady && !errorMsg && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-4">
                <div
                  className={`relative w-[84%] max-w-[290px] h-[185px] rounded-2xl border-2 transition-colors shadow-[0_0_0_9999px_rgba(2,6,23,0.45)] overflow-hidden ${
                    detectedPreview
                      ? 'border-emerald-400 bg-emerald-500/15'
                      : 'border-orange-400/85'
                  }`}
                >
                  <span className="absolute top-0 left-0 w-5 h-5 border-t-4 border-l-4 border-white rounded-tl-lg" />
                  <span className="absolute top-0 right-0 w-5 h-5 border-t-4 border-r-4 border-white rounded-tr-lg" />
                  <span className="absolute bottom-0 left-0 w-5 h-5 border-b-4 border-l-4 border-white rounded-bl-lg" />
                  <span className="absolute bottom-0 right-0 w-5 h-5 border-b-4 border-r-4 border-white rounded-br-lg" />

                  {!detectedPreview ? (
                    <div className="absolute inset-x-2 h-0.5 bg-gradient-to-r from-transparent via-red-500 to-transparent shadow-[0_0_12px_#ef4444] animate-laser" />
                  ) : (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-emerald-950/80 text-emerald-200 px-3 text-center">
                      <CheckCircle2 className="h-8 w-8 text-emerald-400 mb-1" />
                      <span className="font-mono font-black text-sm text-white truncate max-w-full">
                        {detectedPreview}
                      </span>
                    </div>
                  )}
                </div>

                <span className="mt-2 px-3 py-1 rounded-full bg-slate-950/80 text-[11px] font-bold text-slate-200 backdrop-blur-xs">
                  Toca el visor para reenfocar · ~15 cm
                </span>
              </div>
            )}

            {cameraReady && !errorMsg && (
              <div className="pointer-events-none absolute top-2.5 left-2.5 flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-950/75 text-white text-[11px] font-extrabold backdrop-blur-xs border border-white/10">
                  <Barcode className="h-3.5 w-3.5 text-orange-400" />
                  EAN / UPC / 128
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-950/75 text-white text-[11px] font-extrabold backdrop-blur-xs border border-white/10">
                  <QrCode className="h-3.5 w-3.5 text-amber-400" />
                  QR
                </span>
              </div>
            )}

            {cameraReady && !errorMsg && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute bottom-2.5 inset-x-2.5 flex items-center justify-between gap-2"
              >
                {zoomPresets.length > 1 ? (
                  <div className="flex items-center gap-1 bg-slate-950/85 p-1 rounded-xl border border-white/15 backdrop-blur-xs">
                    {zoomPresets.map((z) => (
                      <button
                        key={z}
                        type="button"
                        onClick={() => void applyZoom(z)}
                        className={`min-h-9 min-w-10 px-2 rounded-lg text-xs font-black tabular-nums transition ${
                          Math.abs(zoomValue - z) < 0.2
                            ? 'bg-orange-500 text-white'
                            : 'text-slate-200 hover:bg-white/10'
                        }`}
                      >
                        {z}x
                      </button>
                    ))}
                  </div>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-1.5">
                  {torchSupported && (
                    <button
                      type="button"
                      onClick={() => void toggleTorch()}
                      className={`min-h-11 px-3.5 rounded-xl font-extrabold text-xs flex items-center gap-1.5 shadow-md active:scale-95 transition ${
                        torchOn
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-slate-950/85 text-white border border-white/15'
                      }`}
                    >
                      <Flashlight className="h-4 w-4" />
                      <span>{torchOn ? 'Luz ON' : 'Luz'}</span>
                    </button>
                  )}

                  {videoDevices.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setCameraIndex((idx) => idx + 1)}
                      className="min-h-11 px-3 rounded-xl bg-slate-950/85 text-white border border-white/15 font-extrabold text-xs flex items-center gap-1.5 shadow-md active:scale-95"
                      title="Cambiar lente de cámara"
                    >
                      <RefreshCw className="h-4 w-4" />
                      <span>Lente</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {!cameraReady && !errorMsg && (
              <div className="p-6 text-center text-slate-300 space-y-2">
                <Camera className="h-8 w-8 text-orange-400 mx-auto animate-pulse" />
                <p className="text-xs font-bold">Iniciando cámara HD y autoenfoque...</p>
              </div>
            )}

            {errorMsg && (
              <div className="p-5 text-center space-y-2.5 max-w-xs">
                <Camera className="h-9 w-9 text-amber-400 mx-auto" />
                <p className="text-xs sm:text-sm font-bold text-amber-100 leading-relaxed">
                  {errorMsg}
                </p>
              </div>
            )}
          </div>

          {cameraReady && zoomRange && (
            <div className="flex items-center gap-3 rounded-2xl bg-slate-100 border border-slate-200 px-3.5 py-2">
              <ZoomIn className="h-4 w-4 text-slate-600 shrink-0" />
              <input
                type="range"
                min={zoomRange.min}
                max={zoomRange.max}
                step={zoomRange.step}
                value={zoomValue}
                onChange={(e) => void applyZoom(Number(e.target.value))}
                aria-label="Nivel de zoom de cámara"
                className="flex-1 accent-orange-600 h-2"
              />
              <span className="text-xs font-black text-slate-800 tabular-nums w-10 text-right">
                {zoomValue.toFixed(1)}x
              </span>
            </div>
          )}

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
              className="w-full min-h-12 rounded-2xl border-2 border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-900 font-extrabold text-sm flex items-center justify-center gap-2 active:scale-[0.99] transition"
            >
              <ImagePlus className="h-5 w-5 text-orange-600 shrink-0" />
              <span>
                {photoScanning
                  ? 'Analizando foto en alta definición...'
                  : 'Escanear desde foto nítida'}
              </span>
            </button>
          </div>

          <form onSubmit={handleManualSubmit} className="pt-2.5 border-t border-slate-200">
            <label className="block text-xs font-extrabold text-slate-600 mb-1.5">
              ¿Etiqueta dañada o prefieres teclear el código?
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Keyboard className="h-5 w-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  placeholder="Escribe números o código..."
                  className="w-full min-h-12 pl-11 pr-3 rounded-xl border-2 border-slate-300 font-bold text-slate-900 focus:border-orange-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={!manualCode.trim()}
                className="min-h-12 px-5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black text-sm disabled:opacity-40 active:scale-95 transition"
              >
                Usar
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
