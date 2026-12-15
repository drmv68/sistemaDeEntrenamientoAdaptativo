'use client';
import { useEffect, useRef, useState } from 'react';
import type { SessionDTO } from '@/types/contracts';

export function StoryButton({ session }: { session: SessionDTO }) {
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File>();
  const [note, setNote] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  const canShare = Boolean(
    file &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    navigator.canShare?.({ files: [file] }),
  );
  useEffect(() => {
    const element = canvas.current;
    return () => {
      if (element) element.width = 0;
    };
  }, []);
  async function create() {
    if (busy || !canvas.current) return;
    if (file) {
      setFile(undefined);
      setNote('');
      canvas.current.width = 0;
      return;
    }
    setBusy(true);
    setNote('');
    try {
      const { storyFile } = await import('@/lib/sessionStory');
      if (canvas.current) setFile(await storyFile(canvas.current, session));
    } catch {
      setNote('No se pudo crear la imagen. Inténtalo de nuevo.');
    } finally {
      setBusy(false);
    }
  }
  async function share() {
    if (!file) return;
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      if ((e as Error).name !== 'AbortError')
        setNote('Puedes guardar el PNG y compartirlo desde tu galería.');
    }
  }
  function download() {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  return (
    <div className="space-y-3">
      <button
        type="button"
        className="min-h-11 w-full rounded-xl border border-white/15 text-sm font-medium text-emerald-200"
        disabled={busy}
        onClick={create}
        aria-expanded={Boolean(file)}
      >
        {busy ? 'Preparando imagen…' : file ? 'Cerrar vista previa' : 'Crear tarjeta vertical'}
      </button>
      <canvas
        ref={canvas}
        hidden={!file}
        aria-label="Vista previa de la tarjeta de entrenamiento"
        className="mx-auto aspect-[9/16] w-full max-w-64 rounded-xl border border-white/10"
      />
      {file && (
        <div className="flex gap-2">
          {canShare && (
            <button
              type="button"
              className="min-h-11 flex-1 rounded-xl bg-emerald-400 px-3 text-sm font-semibold text-black"
              onClick={share}
            >
              Compartir imagen
            </button>
          )}
          <button
            type="button"
            className="min-h-11 flex-1 rounded-xl bg-white/10 px-3 text-sm font-medium"
            onClick={download}
          >
            Guardar PNG
          </button>
        </div>
      )}
      {note && (
        <p role="status" className="text-xs text-zinc-400">
          {note}
        </p>
      )}
    </div>
  );
}
