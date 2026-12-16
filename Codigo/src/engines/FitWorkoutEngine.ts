import { isStrength, unitFor } from '@/engines/units';
import type { WatchImportSummary, WatchSessionSnapshot } from '@/types/contracts';

// Tabla CRC-16 oficial del protocolo ANT+ / Garmin FIT (polinomio 0xA001, nibble a nibble).
const CRC_TABLE = [
  0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401, 0x5000,
  0x9c01, 0x8801, 0x4400,
];

export function fitCrc16(bytes: Uint8Array, start = 0, end = bytes.length): number {
  let crc = 0;
  for (let i = start; i < end; i++) {
    const b = bytes[i]!;
    let tmp = CRC_TABLE[crc & 0xf]!;
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ CRC_TABLE[b & 0xf]!;
    tmp = CRC_TABLE[crc & 0xf]!;
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ CRC_TABLE[(b >> 4) & 0xf]!;
  }
  return crc & 0xffff;
}

function u16LE(v: number): [number, number] {
  return [v & 0xff, (v >> 8) & 0xff];
}

function u32LE(v: number): [number, number, number, number] {
  return [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >> 24) & 0xff];
}

function fixedAscii(text: string, len: number): number[] {
  const clean = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const bytes = new Array<number>(len).fill(0);
  for (let i = 0; i < Math.min(clean.length, len - 1); i++) {
    const code = clean.charCodeAt(i);
    bytes[i] = code >= 32 && code <= 126 ? code : 32;
  }
  return bytes;
}

/**
 * Codifica la sesión del día en formato binario estándar .FIT (Workout file type = 5)
 * compatible con Garmin Connect, COROS Training Hub y utilidades tipo TrainingPeaks.
 */
export function buildFitWorkout(snapshot: WatchSessionSnapshot): Uint8Array {
  const records: number[] = [];

  // 1) Definición e instancia file_id (global msg 0, local 0) -> type(0)=5(workout), manufacturer(1)=255, time_created(4)
  records.push(
    0x40,
    0x00,
    0x00,
    ...u16LE(0),
    3,
    0,
    1,
    0x00, // type: enum
    1,
    2,
    0x84, // manufacturer: uint16
    4,
    4,
    0x86, // time_created: uint32
  );
  const fitEpochSec = Math.max(0, Math.floor(Date.now() / 1000) - 631065600);
  records.push(0x00, 5, ...u16LE(255), ...u32LE(fitEpochSec));

  // Contar pasos: calentamiento (1 si pendiente) + 2 pasos por ejercicio (trabajo + descanso)
  const steps: {
    name: string;
    intensity: number; // 0=active, 1=rest, 2=warmup
    durationType: number; // 0=time(ms), 29=reps, 5=open
    durationValue: number;
    kg?: number;
    notes: string;
  }[] = [];

  if (!snapshot.closed && snapshot.warmup.state !== 'done' && snapshot.warmup.state !== 'skipped') {
    steps.push({
      name: 'Calentamiento',
      intensity: 2,
      durationType: 5,
      durationValue: 0,
      notes: 'Activacion inicial',
    });
  }

  for (const ex of snapshot.closed ? [] : snapshot.exercises) {
    const remaining = Math.max(0, ex.target_sets - ex.done.length);
    const label = [ex.target_kg ? ex.target_kg + ' kg x' : '', ex.target_reps, unitFor(ex.ex_id)]
      .join(' ')
      .trim();
    for (let s = 0; s < remaining; s++) {
      steps.push({
        name: ex.name,
        intensity: 0,
        durationType: isStrength(ex.ex_id) && unitFor(ex.ex_id) === 'reps' ? 29 : 5,
        durationValue: isStrength(ex.ex_id) ? ex.target_reps : 0,
        notes: label,
        kg: ex.target_kg,
      });
      if (s < remaining - 1) {
        steps.push({
          name: 'Descanso',
          intensity: 1,
          durationType: 0,
          durationValue: Math.max(30, ex.rest_s) * 1000,
          notes: `${ex.rest_s}s`,
        });
      }
    }
  }

  // 2) Definición workout (global msg 26, local 1) -> sport(4)=10(training), num_valid_steps(6), wkt_name(8)
  records.push(
    0x41,
    0x00,
    0x00,
    ...u16LE(26),
    3,
    4,
    1,
    0x00, // sport: enum (10 = training)
    6,
    2,
    0x84, // num_valid_steps: uint16
    8,
    24,
    0x07, // wkt_name: string[24]
  );
  records.push(0x01, 10, ...u16LE(steps.length), ...fixedAscii(snapshot.day_label || 'Entrenamiento', 24));

  // 3) Definición workout_step (global msg 27, local 2)
  records.push(
    0x42,
    0x00,
    0x00,
    ...u16LE(27),
    8,
    254,
    2,
    0x84, // message_index: uint16
    0,
    24,
    0x07, // wkt_step_name: string[24]
    1,
    1,
    0x00, // duration_type: enum
    2,
    4,
    0x86, // duration_value: uint32
    3,
    1,
    0x00, // target_type: enum (2 = open)
    7,
    1,
    0x00, // intensity: enum
    8,
    28,
    0x07,
    12,
    2,
    0x84, // notes: string[28]
  );
  steps.forEach((st, idx) => {
    records.push(
      0x02,
      ...u16LE(idx),
      ...fixedAscii(st.name, 24),
      st.durationType,
      ...u32LE(st.durationValue),
      2,
      st.intensity,
      ...fixedAscii(st.notes, 28),
      ...u16LE(st.kg && st.kg <= 655.34 ? Math.round(st.kg * 100) : 0xffff),
    );
  });

  const dataBytes = new Uint8Array(records);
  const header = new Uint8Array(14);
  header[0] = 14; // header size
  header[1] = 0x20; // protocol 2.0
  const prof = u16LE(2140);
  header[2] = prof[0];
  header[3] = prof[1];
  const dSize = u32LE(dataBytes.length);
  header[4] = dSize[0];
  header[5] = dSize[1];
  header[6] = dSize[2];
  header[7] = dSize[3];
  header[8] = 0x2e; // '.'
  header[9] = 0x46; // 'F'
  header[10] = 0x49; // 'I'
  header[11] = 0x54; // 'T'
  const hCrc = u16LE(fitCrc16(header, 0, 12));
  header[12] = hCrc[0];
  header[13] = hCrc[1];

  const out = new Uint8Array(14 + dataBytes.length + 2);
  out.set(header, 0);
  out.set(dataBytes, 14);
  const fileCrc = u16LE(fitCrc16(out, 0, 14 + dataBytes.length));
  out[14 + dataBytes.length] = fileCrc[0];
  out[14 + dataBytes.length + 1] = fileCrc[1];
  return out;
}

/**
 * Formato texto estructurado compatible con Intervals.icu -> exportación manual hacia Garmin,
 * COROS, Suunto, Wahoo y Apple Watch (vía Watchletic).
 */
export function buildIntervalsText(snapshot: WatchSessionSnapshot): string {
  const lines: string[] = [`# ${snapshot.day_label} (${snapshot.date}) · Semana ${snapshot.week}`];
  if (!snapshot.closed && snapshot.warmup.state !== 'done' && snapshot.warmup.state !== 'skipped') {
    lines.push('', 'Calentamiento', '- 5m Z1 Activacion general');
  }
  for (const ex of snapshot.closed ? [] : snapshot.exercises) {
    const setsLeft = Math.max(0, ex.target_sets - ex.done.length);
    if (!setsLeft) continue;
    const unit = unitFor(ex.ex_id);
    const load = ex.target_kg > 0 && unit !== 'min' ? ` @ ${ex.target_kg}kg` : '';
    lines.push('', `${ex.name}${load}`);
    lines.push(`${setsLeft}x`);
    lines.push(`- ${ex.target_reps} ${unit} (${ex.reason_simple})`);
    lines.push(`- ${ex.rest_s}s descanso`);
  }
  return lines.join('\n');
}

// Solo se interpretan campos de actividad con escala conocida. Las definiciones de
// desarrollador también ocupan espacio en cada mensaje, aunque no las usemos.
export function parseFitActivity(bytes: Uint8Array, snapshot: WatchSessionSnapshot): WatchImportSummary {
  const bad = () => new Error('El archivo FIT está incompleto o dañado.');
  const size = bytes[0]!;
  if (bytes.length < 16 || ![12, 14].includes(size) || String.fromCharCode(...bytes.slice(8, 12)) !== '.FIT')
    throw bad();
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const end = size + v.getUint32(4, true);
  if (
    end + 2 !== bytes.length ||
    (size === 14 && v.getUint16(12, true) && fitCrc16(bytes, 0, 14)) ||
    fitCrc16(bytes)
  )
    throw bad();
  type Def = {
    msg: number;
    le: boolean;
    length: number;
    fields: { n: number; offset: number; width: number; type: number }[];
  };
  const defs = new Map<number, Def>();
  let pos = size,
    fileType = -1,
    seconds = 0,
    sum = 0,
    count = 0,
    peak = 0,
    laps = 0,
    start = 0,
    sessions = 0;
  let avg: number | null = null,
    max: number | null = null;
  const measurements: WatchImportSummary['measurements'] = [];
  const seen = new Set<number>();
  const iso = (time: number) => new Date((631065600 + time) * 1000).toISOString();
  const day = (time: number) => iso(time - 5 * 3600).slice(0, 10);
  while (pos < end) {
    const h = bytes[pos++]!;
    const compressed = Boolean(h & 128);
    const id = compressed ? (h >> 5) & 3 : h & 15;
    if (!compressed && h & 64) {
      if (pos + 5 > end) throw bad();
      pos++;
      const le = bytes[pos++] === 0;
      const def: Def = { msg: v.getUint16(pos, le), le, length: 0, fields: [] };
      pos += 2;
      for (const dev of h & 32 ? [false, true] : [false]) {
        const total = bytes[pos++]!;
        if (pos + 3 * total > end) throw bad();
        for (let i = 0; i < total; i++) {
          const n = bytes[pos++]!,
            width = bytes[pos++]!,
            type = bytes[pos++]!;
          if (!dev) def.fields.push({ n, width, type, offset: def.length });
          def.length += width;
        }
      }
      if (!def.length) throw bad();
      defs.set(id, def);
      continue;
    }
    const def = defs.get(id);
    if (!def || pos + def.length > end) throw bad();
    const get = (field: number, width: number) => {
      const f = def.fields.find((x) => x.n === field);
      if (!f || f.width !== width || ![0, 2, 4, 6].includes(f.type & 31)) return 0;
      const p = pos + f.offset;
      const x = width === 1 ? v.getUint8(p) : width === 2 ? v.getUint16(p, def.le) : v.getUint32(p, def.le);
      return x === 2 ** (width * 8) - 1 ? 0 : x;
    };
    if (def.msg === 0) {
      if (fileType !== -1) throw bad();
      fileType = get(0, 1);
      if (fileType !== 4)
        throw new Error('Es una rutina, no una actividad realizada. Exporta la actividad del reloj.');
    } else if (def.msg === 18) {
      sessions++;
      start = get(2, 4);
      seconds = get(8, 4) / 1000;
      avg = get(16, 1);
      max = get(17, 1);
    } else if (def.msg === 19) laps++;
    else if (def.msg === 20) {
      const hr = get(3, 1);
      if (hr >= 30 && hr <= 240) {
        sum += hr;
        count++;
        peak = Math.max(peak, hr);
      }
    } else if (def.msg === 225 && get(5, 1) === 1) {
      const reps = get(3, 2),
        kg = get(4, 2) / 16;
      const stamp = get(254, 4) || (get(6, 4) && get(6, 4) + Math.round(get(0, 4) / 1000));
      if (stamp && day(stamp) === snapshot.date && kg > 0 && kg <= 1000 && reps > 0 && reps <= 100) {
        if (seen.has(stamp) || measurements.length >= 200)
          throw new Error('Hay series repetidas o demasiadas mediciones.');
        seen.add(stamp);
        measurements.push({ id: 'fit-' + stamp, kg, reps, done_at: iso(stamp) });
      }
    }
    pos += def.length;
  }
  if (fileType !== 4 || sessions !== 1 || !start || day(start) !== snapshot.date)
    throw new Error('Selecciona una actividad del mismo día del turno.');
  return {
    sport: 'Actividad',
    activity_id: 'fit-' + start,
    duration_min: seconds ? Math.round(seconds / 60) : null,
    avg_hr: avg && avg >= 30 && avg <= 240 ? avg : count ? Math.round(sum / count) : null,
    max_hr: max && max >= 30 && max <= 240 ? max : peak || null,
    laps,
    measurements: measurements.sort((a, b) => a.done_at.localeCompare(b.done_at)),
  };
}
