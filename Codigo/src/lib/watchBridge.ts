'use client';
import { sessionKey } from '@/engines/WatchSyncEngine';
import type { WatchEvent, WatchSessionSnapshot } from '@/types/contracts';

type NativeWatchPlugin = {
  status?: () => Promise<{ connected: boolean; name?: string }>;
  updateContext?: (opts: { snapshot: WatchSessionSnapshot }) => Promise<void>;
  sendMessage?: (opts: { payload: unknown }) => Promise<void>;
  addListener?: (
    event: 'watchEvent',
    cb: (data: { events?: WatchEvent[]; snapshot?: WatchSessionSnapshot }) => void,
  ) => Promise<{ remove: () => void }>;
};

function nativePlugin(): NativeWatchPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as { Capacitor?: { Plugins?: { WatchBridge?: NativeWatchPlugin } } })
    .Capacitor;
  return cap?.Plugins?.WatchBridge ?? null;
}

export function bleHeartRateSupported(): boolean {
  return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
}

/**
 * Parsea la notificación oficial GATT Heart Rate Measurement (UUID 0x2A37).
 */
export function parseBleHeartRate(value: DataView): number | null {
  if (value.byteLength < 2) return null;
  const flags = value.getUint8(0);
  const uint16 = (flags & 0x01) !== 0;
  const bpm = uint16 && value.byteLength >= 3 ? value.getUint16(1, true) : value.getUint8(1);
  return bpm >= 30 && bpm <= 240 ? bpm : null;
}

type BridgeListeners = {
  onRefresh?: () => void;
  onEvents?: (events: WatchEvent[]) => void;
  onHeartRate?: (hr: { bpm: number; avg: number; peak: number }) => void;
};

export class WatchBridgeClient {
  private disposed = false;
  private last = '';
  private automatic = false;
  private manualUntil = 0;

  private nativeSub: { remove: () => void } | null = null;
  private bleCharacteristic: { stopNotifications?: () => Promise<void> } | null = null;
  private hrSamples: number[] = [];
  private listeners: BridgeListeners = {};
  readonly accountId: string;

  constructor(accountId: string, listeners: BridgeListeners = {}) {
    this.accountId = accountId;
    this.listeners = listeners;
  }

  async connect() {
    if (this.disposed || !this.accountId) return;
    const plugin = nativePlugin();
    if (plugin?.addListener && !this.nativeSub) {
      const sub = await plugin.addListener('watchEvent', (data) => {
        if (this.disposed || (!this.automatic && Date.now() > this.manualUntil)) return;
        if (Array.isArray(data.events) && data.events.length) this.listeners.onEvents?.(data.events);
      });
      if (this.disposed) sub.remove();
      else this.nativeSub = sub;
    }
  }

  setAutomatic(enabled: boolean) {
    this.automatic = enabled;
    if (!enabled) {
      this.last = '';
      this.manualUntil = 0;
    }
  }

  async acknowledge(receipt: unknown) {
    if (!this.disposed) await nativePlugin()?.sendMessage?.({ payload: { kind: 'receipt', receipt } });
  }

  hasNativeShell() {
    return Boolean(nativePlugin()?.updateContext);
  }
  async status() {
    return nativePlugin()?.status?.();
  }

  async publishSnapshot(snapshot: WatchSessionSnapshot, manual = false): Promise<'native' | 'local'> {
    if (
      this.disposed ||
      (!this.automatic && !manual) ||
      !snapshot.session_id ||
      snapshot.session_id !== sessionKey(decodeURIComponent(this.accountId), snapshot) ||
      snapshot.exercises.some((e) => e.done.some((s) => s.confirmed === false))
    )
      return 'local';
    const plugin = nativePlugin();
    if (!plugin?.updateContext) return 'local';
    const signature = JSON.stringify({ ...snapshot, updated_at: undefined });
    if (!manual && this.last === signature) return 'local';
    if (manual) this.manualUntil = Date.now() + 15000;
    await plugin.updateContext({ snapshot });
    this.last = signature;
    return 'native';
  }

  async connectHeartRateBle(): Promise<{ deviceName: string }> {
    if (!bleHeartRateSupported()) {
      throw new Error(
        'Este navegador no soporta Bluetooth web. En iPhone usa la app compañera o descarga el archivo .FIT.',
      );
    }
    type BleNav = {
      bluetooth: {
        requestDevice: (opts: { filters: { services: number[] }[] }) => Promise<{
          name?: string;
          gatt?: {
            connect: () => Promise<{
              getPrimaryService: (id: number) => Promise<{
                getCharacteristic: (id: number) => Promise<{
                  startNotifications: () => Promise<void>;
                  stopNotifications: () => Promise<void>;
                  addEventListener: (name: string, fn: (e: { target: { value?: DataView } }) => void) => void;
                }>;
              }>;
            }>;
          };
        }>;
      };
    };
    const nav = navigator as unknown as BleNav;
    const device = await nav.bluetooth.requestDevice({ filters: [{ services: [0x180d] }] });
    const server = await device.gatt?.connect();
    if (!server) throw new Error('No se pudo conectar al sensor Bluetooth.');
    const service = await server.getPrimaryService(0x180d);
    const ch = await service.getCharacteristic(0x2a37);
    this.bleCharacteristic = ch;
    ch.addEventListener('characteristicvaluechanged', (ev) => {
      const dv = ev.target?.value;
      if (!dv) return;
      const bpm = parseBleHeartRate(dv);
      if (bpm === null) return;
      this.hrSamples = [...this.hrSamples.slice(-59), bpm];
      const avg = Math.round(this.hrSamples.reduce((a, b) => a + b, 0) / this.hrSamples.length);
      const peak = Math.max(...this.hrSamples);
      this.listeners.onHeartRate?.({ bpm, avg, peak });
    });
    await ch.startNotifications();
    return { deviceName: device.name || 'Sensor de pulso BLE' };
  }

  resetSetHrWindow() {
    this.hrSamples = [];
  }

  currentSetHr(): { hr_avg?: number; hr_peak?: number } {
    if (!this.hrSamples.length) return {};
    return {
      hr_avg: Math.round(this.hrSamples.reduce((a, b) => a + b, 0) / this.hrSamples.length),
      hr_peak: Math.max(...this.hrSamples),
    };
  }

  dispose() {
    this.nativeSub?.remove();
    this.nativeSub = null;
    void this.bleCharacteristic?.stopNotifications?.().catch(() => {});
    this.bleCharacteristic = null;
    this.disposed = true;
  }
}
