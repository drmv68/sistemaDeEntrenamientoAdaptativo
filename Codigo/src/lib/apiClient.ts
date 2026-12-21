import type { ApiResult } from '@/types/contracts';

export let account = '';
const listeners = new Set<() => void>();
export function subscribeAccount(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export function setAccount(scope: string) {
  if (account === scope) return;
  account = scope;
  listeners.forEach((fn) => fn());
}

const REQUEST_TIMEOUT_MS = 8000;

export async function api<T>(path: string, init?: RequestInit): Promise<ApiResult<T>> {
  const controller = new AbortController();
  const initialRead =
    (init?.method ?? 'GET') === 'GET' && /^\/api\/(session|watch\/next)(\?|$)/.test(path);
  const timer = setTimeout(() => controller.abort(), initialRead ? 15000 : REQUEST_TIMEOUT_MS);

  const extSignal = init?.signal;
  const onExtAbort = () => controller.abort();
  if (extSignal) {
    if (extSignal.aborted) controller.abort();
    else extSignal.addEventListener('abort', onExtAbort, { once: true });
  }

  try {
    const headers = new Headers(init?.headers);
    if (account) headers.set('x-gym-account', account);
    if (typeof init?.body === 'string' && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const res = await fetch(path, {
      ...init,
      headers,
      signal: controller.signal,
      credentials: 'same-origin',
    });

    const json = (await res.json().catch(() => null)) as ApiResult<T> | null;
    if (json?.ok && res.ok) return json;
    if (json?.ok === false) return { ok: false, error: { ...json.error, status: res.status } };

    return {
      ok: false,
      error: {
        status: res.status,
        code: res.ok ? 'invalid_response' : `http_${res.status}`,
        message: res.ok ? 'Respuesta inesperada del servidor.' : 'No se pudo completar la operación.',
      },
    };
  } catch (err) {
    const aborted = err instanceof DOMException && err.name === 'AbortError';
    return {
      ok: false,
      error: {
        code: aborted ? (extSignal?.aborted ? 'aborted' : 'timeout') : 'network',
        message: aborted
          ? 'La conexión tardó demasiado.'
          : 'Sin conexión. Se guardará para sincronizar luego.',
      },
    };
  } finally {
    clearTimeout(timer);
    extSignal?.removeEventListener('abort', onExtAbort);
  }
}
