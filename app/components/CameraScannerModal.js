'use client';

import { useEffect, useRef, useState } from 'react';
import { Camera, Image as ImageIcon, Loader2, RefreshCw, X } from 'lucide-react';

export function resizeImageFileToBase64(file, maxDimension = 1600, quality = 0.85) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Lecture du fichier impossible'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Image invalide'));
      img.onload = () => {
        const ratio = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * ratio));
        const h = Math.max(1, Math.round(img.height * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export default function CameraScannerModal({ open, onClose, onCapture }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const nativeCameraInputRef = useRef(null);
  const pcFileInputRef = useRef(null);

  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [busy, setBusy] = useState(false);

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraReady(false);
  };

  const startStream = async () => {
    stopStream();
    setCameraError('');
    if (!navigator?.mediaDevices?.getUserMedia) {
      setCameraError(
        'Flux caméra direct indisponible sur ce navigateur. Utilisez la caméra mobile ou une photo PC ci-dessous.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCameraReady(true);
    } catch {
      setCameraError(
        'Caméra arrière non détectée ou autorisation refusée. Utilisez la caméra native ou testez avec une photo (PC).'
      );
    }
  };

  useEffect(() => {
    if (open) {
      startStream();
    } else {
      stopStream();
    }
    return () => stopStream();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const captureFromVideo = async () => {
    if (!videoRef.current || !cameraReady) return;
    setBusy(true);
    try {
      const video = videoRef.current;
      const vw = video.videoWidth || 1280;
      const vh = video.videoHeight || 720;
      const ratio = Math.min(1, 1600 / Math.max(vw, vh));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(vw * ratio));
      canvas.height = Math.max(1, Math.round(vh * ratio));
      const ctx = canvas.getContext('2d');
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const base64 = canvas.toDataURL('image/jpeg', 0.88);
      stopStream();
      onClose();
      await onCapture(base64);
    } finally {
      setBusy(false);
    }
  };

  const handleFileInput = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const base64 = await resizeImageFileToBase64(file);
      stopStream();
      onClose();
      await onCapture(base64);
    } catch {
      setCameraError('Impossible de traiter cette image.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Scanner IMEI par caméra"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-t-2xl bg-white shadow-xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Scanner IMEI par caméra
            </h3>
            <p className="text-xs text-slate-500">
              Cadrez l’écran (*#06#), l’étiquette ou la boîte du téléphone
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopStream();
              onClose();
            }}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Fermer le scanner"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3 p-4">
          <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-slate-900">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="h-full w-full object-cover"
            />
            {cameraReady && (
              <div className="pointer-events-none absolute inset-6 rounded-xl border-2 border-dashed border-white/70" />
            )}
            {!cameraReady && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-xs text-slate-200">
                {cameraError ? (
                  <>
                    <p className="max-w-xs leading-relaxed">{cameraError}</p>
                    <button
                      type="button"
                      onClick={startStream}
                      className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-1.5 font-medium text-white hover:bg-white/25"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Réessayer la caméra</span>
                    </button>
                  </>
                ) : (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin text-white" />
                    <span>Activation de la caméra...</span>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {cameraReady && (
              <button
                type="button"
                onClick={captureFromVideo}
                disabled={busy}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 sm:col-span-2"
              >
                <Camera className="h-4 w-4" />
                <span>Capturer et lire l’IMEI</span>
              </button>
            )}

            <input
              ref={nativeCameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileInput}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => nativeCameraInputRef.current?.click()}
              disabled={busy}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
            >
              <Camera className="h-4 w-4 text-blue-600" />
              <span>Appareil photo mobile</span>
            </button>

            <input
              ref={pcFileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileInput}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => pcFileInputRef.current?.click()}
              disabled={busy}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ImageIcon className="h-4 w-4 text-slate-500" />
              <span>Tester avec une photo (PC)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
