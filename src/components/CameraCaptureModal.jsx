import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from '../hooks/useTranslation';
import { optimizeImage } from '../services/imageOptimizer';

export function CameraCaptureModal({ isOpen, onCapture, onClose }) {
  const { t } = useTranslation();
  const inputRef = useRef(null);
  const [error, setError] = useState('');
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setProcessing(false);
    // Wait until the dialog is mounted and then launch the device's native camera.
    const frame = requestAnimationFrame(() => inputRef.current?.click());
    return () => cancelAnimationFrame(frame);
  }, [isOpen]);

  const handleFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      onClose();
      return;
    }

    try {
      setProcessing(true);
      const photo = await optimizeImage(file, 1024, 0.75, false);
      onCapture(photo);
      onClose();
    } catch (err) {
      console.error('Photo preparation failed:', err);
      setError(t('photo_failed'));
    } finally {
      setProcessing(false);
    }
  };

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div className="w-full max-w-sm rounded-2xl bg-slate-900 p-5 text-center text-white" onClick={event => event.stopPropagation()}>
        <p className="text-sm">{error || (processing ? t('photo_processing') : t('take_photo'))}</p>
        {error && <button type="button" onClick={() => inputRef.current?.click()} className="mt-4 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold">{t('take_photo')}</button>}
      </div>
      <input ref={inputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFile} onCancel={onClose} />
    </div>,
    document.body
  );
}
