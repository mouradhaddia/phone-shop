'use client';

import { useEffect, useRef, useState } from 'react';
import { Camera, Image as ImageIcon, RefreshCw, X } from 'lucide-react';

export const resizeImageFileToBase64 = (file) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, 1280 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * k);
      canvas.height = Math.round(img.height * k);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.85).split(',')[1]);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Impossible de lire l’image sélectionnée.'));
    };
    img.src = url;
  });

export default function CameraScannerModal({ open, onClose, onCapture }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const nativeInputRef = useRef(null);
  const pcFileInputRef = useRef(null);

  const [facingMode, setFacingMode] = useState('environment');
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) {
      stopStream();
      setReady(false);
      setError('');
      return;
    }

    let cancelled = false;

    const startCamera = async () => {
      setError('');
      setReady(false);
      stopStream();

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setError('La caméra en direct n’est pas prise en charge ici. Utilisez la caméra native ou une photo de test.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
          setReady(true);
        }
      } catch {
        if (!cancelled) {
          setError('Caméra en direct indisponible sur cet appareil. Utilisez la caméra native (mobile) ou testez avec une photo (PC).');
        }
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [open, facingMode]);

  if (!open) return null;

  const handleSnap = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const base64 = canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
    stopStream();
    onCapture(base64);
    onClose();
  };

  const handleFileCapture = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const base64 = await resizeImageFileToBase64(file);
      stopStream();
      onCapture(base64);
      onClose();
    } catch {
      setError('Impossible de traiter l’image sélectionnée.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Scanner l'IMEI avec la caméra"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 text-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <Camera className="h-5 w-5 text-blue-400" />
            <h2 className="text-sm font-semibold tracking-tight">Scanner IMEI / Boîte</h2>
          </div>
          <div className="flex items-center gap-1">
            {ready && (
              <button
                type="button"
                onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
                title="Changer de caméra"
                aria-label="Changer de caméra"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                stopStream();
                onClose();
              }}
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
              aria-label="Fermer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="relative aspect-[4/3] w-full bg-black">
          {!error ? (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="h-full w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-6">
                <div className="h-28 w-full max-w-xs rounded-xl border-2 border-blue-400/90 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)]" />
                <p className="mt-4 rounded-md bg-slate-950/75 px-3 py-1 text-xs font-medium text-slate-100">
                  Cadrez l’étiquette IMEI ou l’écran *#06#
                </p>
              </div>
            </>
          ) : (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center">
              <Camera className="mb-3 h-10 w-10 text-slate-500" />
              <p className="max-w-xs text-sm text-slate-300">{error}</p>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-2 border-t border-slate-800 p-4">
          {!error && (
            <button
              type="button"
              onClick={handleSnap}
              disabled={!ready}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Camera className="h-4 w-4" />
              <span>Capturer et analyser</span>
            </button>
          )}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              ref={nativeInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileCapture}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => nativeInputRef.current?.click()}
              className="flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-100 transition-colors hover:bg-slate-700 sm:text-sm"
            >
              <Camera className="h-4 w-4" />
              <span>Caméra mobile</span>
            </button>

            <input
              ref={pcFileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileCapture}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => pcFileInputRef.current?.click()}
              className="flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-100 transition-colors hover:bg-slate-700 sm:text-sm"
            >
              <ImageIcon className="h-4 w-4" />
              <span>Tester avec une photo (PC)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
