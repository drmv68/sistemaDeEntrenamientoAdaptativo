import { describe, expect, it, vi } from 'vitest';
import {
  buildFitWorkout,
  buildIntervalsText,
  fitCrc16,
  mergeWatchPatch,
  parseFitActivity,
  reconcileWatchEvents,
  toWatchSnapshot,
} from '@/engines';
import { parseBleHeartRate, WatchBridgeClient } from '@/lib/watchBridge';
import type { SessionDTO, SetLog } from '@/types/contracts';

const mockSet = (over: Partial<SetLog> = {}): SetLog => ({
  id: 's-1',
  ex_id: 'press_banca',
  set_idx: 1,
  kg: 60,
  reps: 8,
  rir: 2,
  pain: 0,
  tech: 4,
  source: 'watch',
  done_at: '2026-12-15T10:00:00Z',
  ...over,
});

const mockSession = (): SessionDTO => ({
  date: '2026-12-15',
  week: 1,
  weeks_total: 8,
  day_key: 'lun_am',
  day_label: 'Lunes AM',
  sibling_days: ['lun_am', 'lun_pm'],
  is_deload: false,
  goal: 'muscle',
  status: 'solid',
  editable: true,
  run_id: 'run-1',
  extras: {},
  plan_finished: false,
  warmup: { state: undefined },
  items: [
    {
      ex_id: 'press_banca',
      original_ex_id: 'press_banca',
      name: 'Press banca plano',
      is_compound: true,
      chip: 'pecho_medio',
      step_kg: 2.5,
      plan: {
        order: 1,
        ex_id: 'press_banca',
        sets: 3,
        rep_min: 8,
        rep_max: 10,
        rir: 2,
        rest_s: 120,
        tempo: '3-1-1',
        technique: 'normal',
      },
      prediction: {
        kg: 60,
        reps: 8,
        sets: 3,
        rir: 2,
        action: 'up',
        reason_simple: 'Subimos peso: lo dominaste la vez pasada.',
      },
      layer1: { tip: 'Escápulas firmes.' },
      layer2: { tech: 'RIR 2', science: 'Tensión mecánica', e1rm: 78 },
      substitutes: [{ id: 'press_maquina', name: 'Press en máquina' }],
      done: [],
    },
  ],
});

describe('WatchSyncEngine + FitWorkoutEngine + BLE HR', () => {
  it('genera tarjeta rica de reloj con rampas 40/60/80%, tempo y fusión no destructiva', () => {
    const snapV1 = toWatchSnapshot(mockSession(), 1);
    const card = snapV1.exercises[0]!;
    expect(card.ramps.map((r) => r.percent)).toEqual([40, 60, 80]);
    expect(card.tempo_hint).toContain('Baja en 3 s');
    expect(card.substitutes).toHaveLength(1);

    // El reloj registra S1 localmente antes de que llegue rev=2 desde la web
    const localWithDone = {
      ...snapV1,
      exercises: [{ ...card, done: [mockSet({ confirmed: false })] }],
    };

    // Web cambia peso futuro (62.5 kg) y omite calentamiento (rev=2)
    const webPatch = mockSession();
    webPatch.warmup = { state: 'skipped' };
    webPatch.items[0]!.prediction.kg = 62.5;
    const snapV2 = toWatchSnapshot(webPatch, 2);

    const merged = mergeWatchPatch(localWithDone, snapV2);
    expect(merged.rev).toBe(2);
    expect(merged.warmup.state).toBe('skipped');
    expect(merged.exercises[0]!.target_kg).toBe(62.5);
    expect(merged.exercises[0]!.done).toHaveLength(1);
    expect(merged.exercises[0]!.done[0]!.id).toBe('s-1');

    // Ignora parches obsoletos (rev=1)
    expect(mergeWatchPatch(merged, snapV1).rev).toBe(2);
  });

  it('separa cierres AM y PM y conserva el orden de las correcciones', () => {
    const am = {
      type: 'close' as const,
      revision: 3,
      date: '2026-12-15',
      day_key: 'lun_am',
      run_id: 'run-1',
      event_id: '1',
      session_id: 'am',
      device_id: 'watch',
      recorded_at: mockSet().done_at,
    };
    const pm = { ...am, day_key: 'lun_pm', session_id: 'pm' };
    expect(reconcileWatchEvents([am, pm, am])).toEqual([am, pm]);
  });
  it('una eliminación confirmada vence a una copia pendiente', () => {
    const snap = toWatchSnapshot(mockSession());
    const local = structuredClone(snap);
    local.exercises[0]!.done = [mockSet({ confirmed: false })];
    expect(mergeWatchPatch(local, { ...snap, rev: 3, deleted_ids: ['s-1'] }).exercises[0]!.done).toEqual([]);
  });

  it('codifica archivo binario .FIT válido, texto Intervals.icu y decodifica pulso BLE 8/16 bits', () => {
    const snap = toWatchSnapshot(mockSession(), 1);
    const bytes = buildFitWorkout(snap);
    expect(String.fromCharCode(...bytes.slice(8, 12))).toBe('.FIT');
    const dataEnd = bytes.length - 2;
    const expectedCrc = fitCrc16(bytes, 0, dataEnd);
    const actualCrc = bytes[dataEnd]! | (bytes[dataEnd + 1]! << 8);
    expect(actualCrc).toBe(expectedCrc);

    expect(() => parseFitActivity(bytes, snap)).toThrow(/rutina/);
    bytes[40] = bytes[40]! ^ 1;
    expect(() => parseFitActivity(bytes, snap)).toThrow(/dañado/);
    expect(() => parseFitActivity(new Uint8Array([1, 2, 3]), snap)).toThrow();

    const text = buildIntervalsText(snap);
    expect(text).toContain('Press banca plano @ 60kg');
    expect(text).toContain('120s descanso');

    // BLE GATT 0x2A37: 8-bit y 16-bit
    const buf8 = new DataView(new ArrayBuffer(2));
    buf8.setUint8(0, 0x00);
    buf8.setUint8(1, 142);
    expect(parseBleHeartRate(buf8)).toBe(142);

    const buf16 = new DataView(new ArrayBuffer(3));
    buf16.setUint8(0, 0x01);
    buf16.setUint16(1, 168, true);
    expect(parseBleHeartRate(buf16)).toBe(168);
  });
});

it('respeta envío manual, identidad de cuenta, desconexión y actualizaciones sin cambios', async () => {
  const updateContext = vi.fn();
  vi.stubGlobal('window', { Capacitor: { Plugins: { WatchBridge: { updateContext } } } });
  const snap = toWatchSnapshot(mockSession());
  snap.session_id = JSON.stringify(['A', snap.run_id, snap.date, snap.day_key]);
  const bridge = new WatchBridgeClient('A');
  try {
    await bridge.publishSnapshot(snap);
    await bridge.publishSnapshot({ ...snap, session_id: 'otra' }, true);
    expect(updateContext).not.toHaveBeenCalled();
    await bridge.publishSnapshot(snap, true);
    bridge.setAutomatic(true);
    await bridge.publishSnapshot({ ...snap, updated_at: 'later' });
    expect(updateContext).toHaveBeenCalledTimes(1);
    await bridge.publishSnapshot({ ...snap, rev: 2 });
    bridge.dispose();
    await bridge.publishSnapshot(snap, true);
    expect(updateContext).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('descarta pulso truncado o sin contacto y no arrastra datos tras desconexión', async () => {
  expect(parseBleHeartRate(new DataView(Uint8Array.of(1, 130).buffer))).toBeNull();
  expect(parseBleHeartRate(new DataView(Uint8Array.of(4, 140).buffer))).toBeNull();
  const ch = Object.assign(new EventTarget(), {
    value: new DataView(Uint8Array.of(0, 135).buffer),
    startNotifications: async () => {},
    stopNotifications: async () => {},
  });
  const device = Object.assign(new EventTarget(), {
    id: 'ble',
    gatt: {
      disconnect: vi.fn(),
      connect: async () => ({ getPrimaryService: async () => ({ getCharacteristic: async () => ch }) }),
    },
  });
  vi.stubGlobal('navigator', { bluetooth: { requestDevice: async () => device } });
  const bridge = new WatchBridgeClient('a');
  try {
    await bridge.connectHeartRateBle();
    for (let i = 0; i < 3; i++) ch.dispatchEvent(new Event('characteristicvaluechanged'));
    expect(bridge.currentSetHr()).toEqual({ hr_avg: 135, hr_peak: 135 });
    device.dispatchEvent(new Event('gattserverdisconnected'));
    expect(bridge.currentSetHr()).toEqual({});
  } finally {
    bridge.dispose();
    vi.unstubAllGlobals();
  }
});
it('comparte el fin del descanso y omite ejercicios completos de la exportación', () => {
  const session = mockSession();
  session.items[0]!.done = [mockSet()];
  const snap = toWatchSnapshot(session);
  expect(snap.rest_until).toBe(Date.parse(mockSet().done_at) + 120000);
  snap.exercises[0]!.target_sets = 1;
  expect(buildIntervalsText(snap)).not.toContain('Press banca');
});
