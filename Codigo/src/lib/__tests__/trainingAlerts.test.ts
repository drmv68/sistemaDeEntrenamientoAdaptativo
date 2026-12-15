import { afterEach, expect, it, vi } from 'vitest';
import { notify } from '@/lib/trainingAlerts';

afterEach(() => vi.unstubAllGlobals());

it('solo envía el aviso de descanso con permiso activo', async () => {
  const showNotification = vi.fn();
  vi.stubGlobal('navigator', {
    serviceWorker: { getRegistration: async () => ({ active: true, showNotification }) },
  });
  vi.stubGlobal('Notification', { permission: 'denied' });
  await notify('Descanso', 'rest');
  expect(showNotification).not.toHaveBeenCalled();
  vi.stubGlobal('Notification', { permission: 'granted' });
  await notify('Descanso', 'rest');
  expect(showNotification).toHaveBeenCalledWith('Descanso', { tag: 'rest' });
});
