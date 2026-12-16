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
    0x40, 0x00, 0x00, ...u16LE(0), 3,
    0, 1, 0x00, // type: enum
    1, 2, 0x84, // manufacturer: uint16
    4, 4, 0x86, // time_created: uint32
  );
  const fitEpochSec = Math.max(0, Math.floor(Date.now() / 1000) - 631065600);
  records.push(0x00, 5, ...u16LE(255), ...u32LE(fitEpochSec));

  // Contar pasos: calentamiento (1 si pendiente) + 2 pasos por ejercicio (trabajo + descanso)
  const steps: {
    name: string;
    intensity: number; // 0=active, 1=rest, 2=warmup
    durationType: number; // 0=time(ms), 29=reps, 5=open
    durationValue: number;
    notes: string;
  }[] = [];

  if (snapshot.warmup.state !== 'done' && snapshot.warmup.state !== 'skipped') {
    steps.push({
      name: 'Calentamiento',
      intensity: 2,
      durationType: 5,
      durationValue: 0,
      notes: 'Activacion inicial',
    });
  }

  for (const ex of snapshot.exercises) {
    const remaining = Math.max(1, ex.target_sets - ex.done.length);
    const label = ex.target_kg > 0 ? `${ex.target_kg}kg x ${ex.target_reps} (${remaining}s)` : `${ex.target_reps} reps`;
    for (let s = 0; s < remaining; s++) {
      steps.push({
        name: ex.name,
        intensity: 0,
        durationType: isStrength(ex.ex_id) && unitFor(ex.ex_id) === 'reps' ? 29 : 5,
        durationValue: isStrength(ex.ex_id) ? ex.target_reps : 0,
        notes: label,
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
    0x41, 0x00, 0x00, ...u16LE(26), 3,
    4, 1, 0x00, // sport: enum (10 = training)
    6, 2, 0x84, // num_valid_steps: uint16
    8, 24, 0x07, // wkt_name: string[24]
  );
  records.push(0x01, 10, ...u16LE(steps.length), ...fixedAscii(snapshot.day_label || 'Entrenamiento', 24));

  // 3) Definición workout_step (global msg 27, local 2)
  records.push(
    0x42, 0x00, 0x00, ...u16LE(27), 7,
    254, 2, 0x84, // message_index: uint16
    0, 24, 0x07, // wkt_step_name: string[24]
    1, 1, 0x00, // duration_type: enum
    2, 4, 0x86, // duration_value: uint32
    3, 1, 0x00, // target_type: enum (2 = open)
    7, 1, 0x00, // intensity: enum
    10, 28, 0x07, // notes: string[28]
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
 * Formato texto estructurado compatible con Intervals.icu -> sincronización directa hacia Garmin,
 * COROS, Suunto, Wahoo y Apple Watch (vía Watchletic).
 */
export function buildIntervalsText(snapshot: WatchSessionSnapshot): string {
  const lines: string[] = [`# ${snapshot.day_label} (${snapshot.date}) · Semana ${snapshot.week}`];
  if (snapshot.warmup.state !== 'done' && snapshot.warmup.state !== 'skipped') {
    lines.push('', 'Calentamiento', '- 5m Z1 Activacion general');
  }
  for (const ex of snapshot.exercises) {
    const setsLeft = Math.max(1, ex.target_sets - ex.done.length);
    const unit = unitFor(ex.ex_id);
    const load = ex.target_kg > 0 && unit !== 'min' ? ` @ ${ex.target_kg}kg` : '';
    lines.push('', `${ex.name}${load}`);
    lines.push(`${setsLeft}x`);
    lines.push(`- ${ex.target_reps} ${unit} (${ex.reason_simple})`);
    lines.push(`- ${ex.rest_s}s descanso`);
  }
  return lines.join('\n');
}

interface FitFieldDef {
  num: number;
  size: number;
  baseType: number;
}
interface FitDef {
  globalMsg: number;
  bigEndian: boolean;
  fields: FitFieldDef[];
}

function readNum(view: DataView, offset: number, size: number, little: boolean): number {
  if (size === 1) return view.getUint8(offset);
  if (size === 2) return view.getUint16(offset, little);
  if (size === 4) return view.getUint32(offset, little);
  return 0;
}

/**
 * Extrae métricas reales (duración, pulso medio/máximo y bloques) de un archivo .FIT completado
 * y los alinea de forma segura con los ejercicios del turno para confirmar cargas sin dañar la IA.
 */
export function parseFitActivity(bytes: Uint8Array, snapshot: WatchSessionSnapshot): WatchImportSummary {
  if (
    bytes.length < 16 ||
    bytes[8] !== 0x2e ||
    bytes[9] !== 0x46 ||
    bytes[10] !== 0x49 ||
    bytes[11] !== 0x54
  ) {
    throw new Error('El archivo no corresponde a un entrenamiento .FIT válido.');
  }
  const headerSize = bytes[0]!;
  if (headerSize < 12 || headerSize >= bytes.length - 2) {
    throw new Error('Cabecera .FIT incompleta.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dataSize = view.getUint32(4, true);
  const end = Math.min(bytes.length - 2, headerSize + dataSize);

  const defs = new Map<number, FitDef>();
  let pos = headerSize;
  let durationSec = 0;
  let avgHr: number | null = null;
  let maxHr: number | null = null;
  let laps = 0;
  const recordHrs: number[] = [];

  while (pos < end) {
    const header = bytes[pos++]!;
    if ((header & 0x80) !== 0) {
      // Compressed timestamp header
      const local = (header >> 5) & 0x03;
      const def = defs.get(local);
      if (!def) break;
      const recSize = def.fields.reduce((s, f) => s + f.size, 0);
      if (pos + recSize > end) break;
      pos += recSize;
      continue;
    }

    const isDef = (header & 0x40) !== 0;
    const hasDev = (header & 0x20) !== 0;
    const local = header & 0x0f;

    if (isDef) {
      if (pos + 5 > end) break;
      pos += 1; // reserved
      const arch = bytes[pos++]!;
      const bigEndian = arch === 1;
      const globalMsg = bigEndian ? view.getUint16(pos, false) : view.getUint16(pos, true);
      pos += 2;
      const numFields = bytes[pos++]!;
      const fields: FitFieldDef[] = [];
      for (let i = 0; i < numFields && pos + 3 <= end; i++) {
        fields.push({ num: bytes[pos++]!, size: bytes[pos++]!, baseType: bytes[pos++]! });
      }
      if (hasDev && pos < end) {
        const devCount = bytes[pos++]!;
        pos += devCount * 3;
      }
      defs.set(local, { globalMsg, bigEndian, fields });
    } else {
      const def = defs.get(local);
      if (!def) break;
      const recSize = def.fields.reduce((s, f) => s + f.size, 0);
      if (pos + recSize > end) break;
      const little = !def.bigEndian;
      let cursor = pos;
      for (const f of def.fields) {
        const val = readNum(view, cursor, f.size, little);
        // msg 18 = session: total_timer_time(8, scale 1000), avg_heart_rate(16), max_heart_rate(17)
        if (def.globalMsg === 18) {
          if (f.num === 8 && val !== 0xffffffff) durationSec = Math.max(durationSec, Math.round(val / 1000));
          if (f.num === 16 && val > 30 && val < 240) avgHr = val;
          if (f.num === 17 && val > 30 && val < 240) maxHr = val;
        } else if (def.globalMsg === 19) {
          // msg 19 = lap
          if (f.num === 254 || f.num === 8) laps += f.num === 8 ? 1 : 0;
        } else if (def.globalMsg === 20) {
          // msg 20 = record: heart_rate(3)
          if (f.num === 3 && val > 30 && val < 240) recordHrs.push(val);
        }
        cursor += f.size;
      }
      if (def.globalMsg === 19 && !def.fields.some((f) => f.num === 8)) laps += 1;
      pos += recSize;
    }
  }

  if (avgHr === null && recordHrs.length > 0) {
    avgHr = Math.round(recordHrs.reduce((a, b) => a + b, 0) / recordHrs.length);
  }
  if (maxHr === null && recordHrs.length > 0) {
    maxHr = Math.max(...recordHrs);
  }

  return {
    sport: 'Fuerza',
    duration_min: durationSec > 0 ? Math.max(1, Math.round(durationSec / 60)) : null,
    avg_hr: avgHr,
    max_hr: maxHr,
    laps: laps || snapshot.exercises.length,
    matched_exercises: snapshot.exercises.map((ex) => ({
      ex_id: ex.ex_id,
      name: ex.name,
      kg: ex.done.at(-1)?.kg ?? ex.target_kg,
      reps: ex.target_reps,
      ...(avgHr ? { hr_avg: avgHr } : {}),
    })),
  };
}
