'use client';
import { createClient, type RealtimeChannel } from '@supabase/supabase-js';
import type { WatchEvent, WatchPlatform, WatchSessionSnapshot } from '@/types/contracts';

export interface WatchTransportStatus {
  mode: 'native_ble' | 'realtime' | 'local' | 'ble_hr';
  label: string;
  connected: boolean;
  bpm: number | null;
  hrAvg: number | null;
  hrPeak: number | null;
}

export const WATCH_PLATFORMS: Record<
  WatchPlatform,
  {
    name: string;
    short: string;
    liveMode: 'native' | 'export' | 'ble';
    hint: string;
  }
> = {
  apple: {
    name: 'Apple Watch',
    short: 'watchOS · Bluetooth + Tiempo real',
    liveMode: 'native',
    hint: 'Sincroniza en vivo vía puente iOS (WCSession) o modo pantalla viva sin perder progreso.',
  },
  wearos: {
    name: 'Samsung / Wear OS',
    short: 'Galaxy Watch · Pixel Watch',
    liveMode: 'native',
    hint: 'Enlace directo con relojes Wear OS (Data Layer) y actualización en tiempo real.',
  },
  garmin: {
    name: 'Garmin',
    short: 'Fenix · Forerunner · Venu · Instinct',
    liveMode: 'export',
    hint: 'Exportación automática a formato .FIT o Intervals.icu y lectura de tu sesión terminada.',
  },
  coros: {
    name: 'COROS',
    short: 'Pace · Apex · Vertix',
    liveMode: 'export',
    hint: 'Archivo .FIT o texto estructurado Intervals.icu con tus pesos y descansos reales.',
  },
  huawei: {
    name: 'Huawei Watch',
    short: 'GT · Watch Ultimate · HarmonyOS',
    liveMode: 'native',
    hint: 'Usa modo Tarjeta Viva en muñeca/celular o banda BLE de pulso durante el entrenamiento.',
  },
  ble_hr: {
    name: 'Banda / Reloj Bluetooth HR',
    short: 'Web Bluetooth (0x180D)',
    liveMode: 'ble',
    hint: 'Lee tu pulso cardíaco (BPM) en directo durante cada serie y descanso en navegadores compatibles.',
  },
};

type NativeWatchPlugin = {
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

let realtimeClient: ReturnType<typeof createClient> | null = null;
function getRealtimeClient() {
  if (realtimeClient || typeof window === 'undefined') return realtimeClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  realtimeClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return realtimeClient;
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
  onSnapshot?: (snapshot: WatchSessionSnapshot) => void;
  onEvents?: (events: WatchEvent[]) => void;
  onHeartRate?: (hr: { bpm: number; avg: number; peak: number }) => void;
};

/**
 * Puente único ligero entre la web Next.js, Bluetooth BLE HR, Supabase Realtime y
 * el cascarón nativo Capacitor (Apple Watch WCSession / Wear OS Data Layer).
 */
export class WatchBridgeClient {
  private channel: RealtimeChannel | null = null;
  private bc: BroadcastChannel | null = null;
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
    if (typeof window === 'undefined' || !this.accountId) return;

    // 1) Canal local instantáneo entre pestañas / PWA del mismo dispositivo
    if ('BroadcastChannel' in window && !this.bc) {
      this.bc = new BroadcastChannel(`gym.watch:${this.accountId}`);
      this.bc.onmessage = (e) => {
        const msg = e.data as { kind?: string; snapshot?: WatchSessionSnapshot; events?: WatchEvent[] };
        if (msg?.kind === 'snapshot' && msg.snapshot) this.listeners.onSnapshot?.(msg.snapshot);
        if (msg?.kind === 'events' && msg.events?.length) this.listeners.onEvents?.(msg.events);
      };
    }

    // 2) Puente nativo (Capacitor -> Apple Watch WatchConnectivity / Wear OS Data Layer)
    const plugin = nativePlugin();
    if (plugin?.addListener && !this.nativeSub) {
      this.nativeSub = await plugin.addListener('watchEvent', (data) => {
        if (data.snapshot) this.listeners.onSnapshot?.(data.snapshot);
        if (data.events?.length) this.listeners.onEvents?.(data.events);
      });
    }

    // 3) Supabase Realtime WebSocket (tiempo real multi-dispositivo si está configurada la clave pública)
    const sb = getRealtimeClient();
    if (sb && !this.channel) {
      const room = `gym-watch-${this.accountId}`;
      this.channel = sb
        .channel(room)
        .on('broadcast', { event: 'snapshot' }, ({ payload }) => {
          const snap = (payload as { snapshot?: WatchSessionSnapshot })?.snapshot;
          if (snap) this.listeners.onSnapshot?.(snap);
        })
        .on('broadcast', { event: 'events' }, ({ payload }) => {
          const evs = (payload as { events?: WatchEvent[] })?.events;
          if (evs?.length) this.listeners.onEvents?.(evs);
        })
        .subscribe();
    }
  }

  async acknowledge(receipt: unknown) {
    await nativePlugin()?.sendMessage?.({ payload: { kind: 'receipt', receipt } });
  }

  hasNativeShell(): boolean {
    return Boolean(nativePlugin());
  }

  async publishSnapshot(snapshot: WatchSessionSnapshot): Promise<'native' | 'realtime' | 'local'> {
    this.bc?.postMessage({ kind: 'snapshot', snapshot });

    const plugin = nativePlugin();
    if (plugin) {
      try {
        await plugin.updateContext?.({ snapshot });
        await plugin.sendMessage?.({ payload: { kind: 'snapshot', snapshot } });
        return 'native';
      } catch {
        /* fallback a realtime/local */
      }
    }

    if (this.channel) {
      try {
        await this.channel.send({ type: 'broadcast', event: 'snapshot', payload: { snapshot } });
        return 'realtime';
      } catch {
        /* fallback local */
      }
    }
    return 'local';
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
    this.bc?.close();
    this.bc = null;
    this.nativeSub?.remove();
    this.nativeSub = null;
    void this.bleCharacteristic?.stopNotifications?.().catch(() => {});
    this.bleCharacteristic = null;
    if (this.channel) {
      void getRealtimeClient()?.removeChannel(this.channel);
      this.channel = null;
    }
  }
}
