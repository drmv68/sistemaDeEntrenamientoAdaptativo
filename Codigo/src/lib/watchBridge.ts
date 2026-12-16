'use client';
import { recoveryWindows, type PulseSample, type Recovery } from '@/engines/cardio';
import { readPref, writePref } from '@/lib/clientPrefs';
import { sessionKey } from '@/engines/WatchSyncEngine';
import type { WatchEvent, WatchSessionSnapshot } from '@/types/contracts';

type NativeWatchPlugin = {
  status?: () => Promise<{ connected: boolean; name?: string }>;
  updateContext?: (opts: { snapshot: WatchSessionSnapshot }) => Promise<void>;
  sendMessage?: (opts: { payload: unknown }) => Promise<void>;
  addListener?: (
    event: 'watchEvent',
    cb: (data: { ready?: boolean; events?: WatchEvent[]; snapshot?: WatchSessionSnapshot }) => void,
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
  if ((uint16 && value.byteLength < 3) || (flags & 6) === 4) return null;
  const bpm = uint16 ? value.getUint16(1, true) : value.getUint8(1);
  return bpm >= 30 && bpm <= 240 ? bpm : null;
}

type BridgeListeners = {
  onReady?: () => void;
  onLink?: (label: string) => void;
  onEvents?: (events: WatchEvent[]) => void;
  onHeartRate?: (hr: { bpm: number; avg: number; peak: number } | null) => void;
};

interface Characteristic extends EventTarget {
  value?: DataView;
  startNotifications(): Promise<unknown>;
  stopNotifications(): Promise<unknown>;
}
interface Device extends EventTarget {
  id: string;
  name?: string;
  gatt: {
    connect(): Promise<{
      getPrimaryService(id: number): Promise<{ getCharacteristic(id: number): Promise<Characteristic> }>;
    }>;
    disconnect(): void;
  };
}
type Bluetooth = { requestDevice(options: unknown): Promise<Device>; getDevices?(): Promise<Device[]> };
function bluetooth() {
  return (navigator as unknown as { bluetooth: Bluetooth }).bluetooth;
}
type Link = { name: string; time: number; id: string };
export function linkHistory(account: string) {
  const value = readPref<Link[]>('gym.devices:' + account);
  return Array.isArray(value) ? value : [];
}
export function rememberLink(account: string, id: string, name: string) {
  writePref(
    'gym.devices:' + account,
    [{ name, id, time: Date.now() }, ...linkHistory(account).filter((d) => d.id !== id)].slice(0, 5),
  );
}

export class WatchBridgeClient {
  private assessment?: { end: number; points: PulseSample[]; commit: (value: Recovery) => void };
  private disposed = false;
  private last = '';
  private automatic = false;
  private manualUntil = 0;

  private nativeSub: { remove: () => void } | null = null;
  private ch?: Characteristic;
  private device?: Device;
  private generation = 0;
  private expired?: ReturnType<typeof setTimeout>;
  private retry?: ReturnType<typeof setTimeout>;
  private attempts = 0;
  private hrSamples: { at: number; bpm: number }[] = [];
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
        if (data.ready && this.automatic) {
          this.last = '';
          this.listeners.onReady?.();
        }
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

  private reset = () => {
    clearTimeout(this.expired);
    this.assessment = undefined;
    this.hrSamples = [];
    this.listeners.onHeartRate?.(null);
  };
  private measure = () => {
    const v = this.ch?.value;
    const bpm = v ? parseBleHeartRate(v) : null;
    if (!bpm) return;
    const at = Date.now(),
      previous = this.hrSamples.at(-1);
    if (previous && at - previous.at < 2000 && Math.abs(previous.bpm - bpm) > 35) return;
    if (this.assessment) {
      if (at <= this.assessment.end + 94000 && this.assessment.points.length < 600)
        this.assessment.points.push({ at, bpm });
      if (at >= this.assessment.end + 94000) this.finishRecovery();
    }
    this.hrSamples.push({ at, bpm });
    this.hrSamples = this.hrSamples.filter((s) => at - s.at <= 90000).slice(-200);
    clearTimeout(this.expired);
    this.expired = setTimeout(this.reset, 10000);
    const { hr_avg, hr_peak } = this.currentSetHr();
    this.listeners.onHeartRate?.({ bpm, avg: hr_avg ?? bpm, peak: hr_peak ?? bpm });
  };
  private detach() {
    clearTimeout(this.retry);
    this.device?.removeEventListener('gattserverdisconnected', this.lost);
    this.ch?.removeEventListener('characteristicvaluechanged', this.measure);
    void this.ch?.stopNotifications().catch(() => {});
    this.ch = undefined;
    this.reset();
  }
  private lost = () => {
    this.detach();
    this.listeners.onLink?.('Sensor desconectado');
    if (!this.device || this.disposed || !this.automatic || this.attempts >= 5) return;
    const device = this.device;
    this.retry = setTimeout(
      () => {
        if (this.automatic && !this.disposed) void this.attach(device).catch(this.lost);
      },
      Math.min(30000, 1500 * 2 ** this.attempts++),
    );
  };
  async reconnect() {
    if (!bleHeartRateSupported() || !this.automatic || this.device || this.disposed) return;
    const last = linkHistory(this.accountId).find((d) => d.id.startsWith('ble:'));
    if (!last) return;
    const devices = await bluetooth().getDevices?.();
    const previous = devices?.find((d) => 'ble:' + d.id === last.id);
    if (previous && !this.device && this.automatic && !this.disposed) await this.attach(previous);
  }
  async connectHeartRateBle() {
    if (!bleHeartRateSupported()) throw Error('Este dispositivo no permite leer el sensor desde la web.');
    const device = await bluetooth().requestDevice({ filters: [{ services: [0x180d] }] });
    return this.attach(device);
  }
  private async attach(device: Device) {
    if (this.disposed) throw Error('Se cerró la conexión.');
    const generation = ++this.generation;
    this.detach();
    if (this.device && this.device !== device) this.device.gatt.disconnect();
    this.device = device;
    const server = await device.gatt.connect();
    const service = await server.getPrimaryService(0x180d);
    const ch = await service.getCharacteristic(0x2a37);
    await ch.startNotifications();
    if (generation !== this.generation || this.disposed) {
      if (this.device !== device || this.disposed) device.gatt.disconnect();
      throw Error('Cambió el dispositivo.');
    }
    this.ch = ch;
    ch.addEventListener('characteristicvaluechanged', this.measure);
    device.addEventListener('gattserverdisconnected', this.lost);
    this.attempts = 0;
    const deviceName = device.name ?? 'Sensor de pulso';
    rememberLink(this.accountId, 'ble:' + device.id, deviceName);
    this.listeners.onLink?.(deviceName);
    return { deviceName };
  }
  private finishRecovery(cutoff = Infinity) {
    const pending = this.assessment;
    this.assessment = undefined;
    if (!pending) return;
    const value = recoveryWindows(
      pending.end,
      pending.points.filter((s) => s.at <= cutoff),
    );
    if (value) pending.commit(value);
  }
  endSet(end: number, commit: (value: Recovery) => void) {
    this.finishRecovery(end - 45000);
    if (this.currentSetHr().hr_avg)
      this.assessment = { end, commit, points: this.hrSamples.filter((p) => p.at >= end - 4000) };
    this.resetSetHrWindow();
  }
  resetSetHrWindow() {
    this.hrSamples = [];
  }
  currentSetHr(): { hr_avg?: number; hr_peak?: number } {
    const samples = this.hrSamples.filter((s) => Date.now() - s.at <= 45000);
    if (samples.length < 3 || Date.now() - samples.at(-1)!.at > 10000) return {};
    return {
      hr_avg: Math.round(samples.reduce((sum, s) => sum + s.bpm, 0) / samples.length),
      hr_peak: Math.max(...samples.map((s) => s.bpm)),
    };
  }
  dispose() {
    this.disposed = true;
    this.generation++;
    this.listeners = {};
    this.nativeSub?.remove();
    this.detach();
    this.device?.gatt.disconnect();
    this.device = undefined;
  }
}
