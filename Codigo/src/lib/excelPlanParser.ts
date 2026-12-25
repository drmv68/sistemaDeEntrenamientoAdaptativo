import 'server-only';
import * as XLSX from 'xlsx';
import { z } from 'zod';
import { REST_DEFAULT, REST_MIN } from '@/config/constants';
import { MUSCLE_IDS, MUSCLE_LABEL, isMuscleId } from '@/config/muscles';
import { VolumeMatrixEngine } from '@/engines';
import type { Exercise, HomeExercise, MuscleId, Plan, PlanItem, Priority, Technique } from '@/types/contracts';

export interface ExcelError {
  sheet: string;
  row: number;
  col: string;
  msg: string;
}

export function explainExcel(e: ExcelError) {
  const examples: Record<string, string> = {
    plan_id: 'plan_8s',
    titulo: 'Fuerza de verano',
    semanas_totales: '8',
    prioridades: 'core:2',
    horario: '1:lun|3:mie',
    turnos_opcionales: 'jue_pm',
    semana: '1',
    dia_turno: 'lun_am',
    ex_id: 'press_inclinado_30',
    nombre: 'Press inclinado',
    musculo_primario: 'core',
    musculos_secundarios: 'core',
    series: '3',
    reps_min: '8',
    reps_max: '12',
    rir: '2',
    descanso_seg: '90',
    tecnica: 'normal',
    clave: 'titulo',
  };
  const example = Object.hasOwn(examples, e.col) ? examples[e.col] : null;
  const field = e.sheet === 'META' && e.col !== 'clave' ? 'valor (' + e.col + ')' : e.col;
  return (
    (field === '-' ? e.sheet : e.sheet + ' · fila ' + e.row + ' · columna ' + field) +
    ' — ' +
    e.msg +
    (example ? ' Por ejemplo, escribe «' + example + '».' : '')
  );
}

export interface ExcelParseResult {
  ok: boolean;
  plan: Plan | null;
  exercises: Exercise[];
  errors: ExcelError[];
  warnings: string[];
}

const TECHNIQUES = new Set<Technique>([
  'normal',
  'myo_reps',
  'rest_pause',
  'cluster',
  'drop_set',
  'stretched_partials',
]);

const homeColumns = ['tipo_carga','unidad','material','familia','dificultad','progresion_id','regresion_id','por_lado','posicion','modalidad'];
const units = new Map<string,HomeExercise['unit']>([
  ['reps','reps'],['repeticiones','reps'],['s','s'],['seg','s'],['segundos','s'],
  ['min','min'],['minutos','min'],['m','m'],['metros','m'],
]);
const modes = z.enum(['fuerza','movilidad','pilates','yoga']);

const MetaRowSchema = z.object({
  clave: z.string().trim().min(1),
  valor: z.union([z.string(), z.number()]).transform((v) => String(v).trim()),
});

function str(v: unknown): string {
  return v === undefined || v === null ? '' : String(v).trim();
}

function num(v: unknown): number {
  if (!str(v)) return NaN;
  if (typeof v === 'number') return v;
  const parsed = Number(
    String(v ?? '')
      .replace(',', '.')
      .trim(),
  );
  return Number.isFinite(parsed) ? parsed : NaN;
}

function expandWeeks(raw: string, maxWeeks: number): number[] | null {
  const clean = raw.trim();
  if (/^\d+$/.test(clean)) {
    const w = Number(clean);
    return w >= 1 && w <= maxWeeks ? [w] : null;
  }
  const m = clean.match(/^(\d+)\s*-\s*(\d+)$/);
  if (!m) return null;
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (a < 1 || b > maxWeeks || a > b) return null;
  const out: number[] = [];
  for (let i = a; i <= b; i++) out.push(i);
  return out;
}

export function parseAndValidateExcel(
  buffer: Buffer | ArrayBuffer,
  knownExercises: ReadonlyMap<string, Exercise> = new Map(),
): ExcelParseResult {
  const limits = {META: 200, EJERCICIOS: 2000, RUTINA: 10000};
  const wb = XLSX.read(buffer, { type: 'buffer', sheets: Object.keys(limits), sheetRows: 10001 });
  const errors: ExcelError[] = [];
  const warnings: string[] = [];

  for (const [reqSheet,limit] of Object.entries(limits)) {
    const sheet = wb.Sheets[reqSheet];
    const ref = sheet?.['!fullref'] ?? sheet?.['!ref'];
    if (ref) {
      const end = XLSX.utils.decode_range(ref).e;
      if (end.r >= limit || end.c >= 64) {
        errors.push({sheet:reqSheet,row:end.r >= limit ? limit+1 : 1,col:end.c >= 64 ? 'BM' : '-',
          msg: `La hoja admite hasta ${limit} filas y 64 columnas. Elimina las filas o columnas sobrantes.`});
      }
    }
    if (!wb.SheetNames.includes(reqSheet)) {
      errors.push({ sheet: reqSheet, row: 1, col: '-', msg: `Falta la hoja obligatoria "${reqSheet}".` });
    }
  }
  if (errors.length > 0) {
    return { ok: false, plan: null, exercises: [], errors, warnings };
  }

  // 1) META
  const metaRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets['META']!, { defval: '' });
  const metaMap = new Map<string, string>();
  const metaLine = new Map<string, number>();
  metaRows.forEach((raw, idx) => {
    const parsed = MetaRowSchema.safeParse({
      clave: str(raw.clave).toLowerCase(),
      valor: raw.valor,
    });
    if (parsed.success) {
      metaMap.set(parsed.data.clave, parsed.data.valor);
      metaLine.set(parsed.data.clave, Number(raw.__rowNum__ ?? idx + 1) + 1);
    } else if (str(raw.clave) || str(raw.valor)) {
      errors.push({
        sheet: 'META',
        row: Number(raw.__rowNum__ ?? idx + 1) + 1,
        col: 'clave',
        msg: 'Fila inválida en META.',
      });
    }
  });

  const defaultLoad = metaMap.get('tipo_carga')?.toLowerCase() || 'externa';
  const bodyweight = defaultLoad === 'corporal';
  if (!bodyweight && defaultLoad !== 'externa') errors.push({sheet:'META', row:metaLine.get('tipo_carga')!,col:'tipo_carga',msg:'Usa corporal o externa.'});
  const planId = metaMap.get('plan_id') ?? '';
  const title = metaMap.get('titulo') ?? '';
  const description = metaMap.get('descripcion') ?? '';
  const weeksTotal = Number(metaMap.get('semanas_totales') ?? '');

  if (!/^[a-z0-9_-]{3,40}$/i.test(planId)) {
    errors.push({
      sheet: 'META',
      row: metaLine.get('plan_id') ?? 1,
      col: 'plan_id',
      msg: 'plan_id debe tener 3-40 letras/números sin espacios.',
    });
  }
  if (!title) {
    errors.push({
      sheet: 'META',
      row: metaLine.get('titulo') ?? 1,
      col: 'titulo',
      msg: 'Falta titulo en META.',
    });
  }
  if (!Number.isInteger(weeksTotal) || weeksTotal < 1 || weeksTotal > 52) {
    errors.push({
      sheet: 'META',
      row: metaLine.get('semanas_totales') ?? 1,
      col: 'semanas_totales',
      msg: 'semanas_totales debe ser entero entre 1 y 52.',
    });
  }

  if (errors.length) return { ok: false, plan: null, exercises: [], errors, warnings };
  const deloadWeeks = (metaMap.get('semanas_descarga') ?? '')
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= weeksTotal);

  const priority: Partial<Record<MuscleId, Priority>> = {};
  for (const entry of (metaMap.get('prioridades') ?? '').split(',')) {
    const [mRaw, pRaw] = entry.split(':').map((s) => s.trim());
    if (!mRaw) continue;
    if (!isMuscleId(mRaw)) {
      errors.push({
        sheet: 'META',
        row: metaLine.get('prioridades') ?? 1,
        col: 'prioridades',
        msg: `Músculo desconocido "${mRaw}".`,
      });
      continue;
    }
    const p = Number(pRaw);
    if (p === 1 || p === 2 || p === 3) priority[mRaw] = p;
  }

  const schedule: Record<string, string[]> = {};
  const validDayKeys = new Set<string>();
  const optional = new Set<string>();
  const scheduleRow = metaLine.get('horario') ?? 8;
  for (const part of (metaMap.get('horario') ?? '').split('|')) {
    if (!part.trim()) continue;
    const match = /^([1-7])\s*:\s*([a-z0-9_-]+)(\?)?$/i.exec(part.trim());
    if (!match || match[2]! in Object.prototype) {
      errors.push({
        sheet: 'META',
        row: scheduleRow,
        col: 'horario',
        msg: 'Turno inválido "' + part + '". Ejemplo válido: 4:jue_pm?',
      });
      continue;
    }
    const wd = match[1]!,
      dk = match[2]!;
    schedule[wd] = [...(schedule[wd] ?? []), dk];
    validDayKeys.add(dk);
    if (match[3]) optional.add(dk);
  }
  const listed = (metaMap.get('turnos_opcionales') ?? '')
    .split(/[,|]/)
    .map((key) => key.trim())
    .filter(Boolean);
  for (const key of listed) optional.add(key);
  for (const key of optional) {
    const col = listed.includes(key) ? 'turnos_opcionales' : 'horario';
    if (!validDayKeys.has(key) || !(key.endsWith('_pm') || (bodyweight && key.endsWith('_am')))) {
      errors.push({
        sheet: 'META',
        row: metaLine.get(col) ?? scheduleRow,
        col,
        msg: 'El turno opcional "' + key + '" debe existir en horario y terminar en ' + (bodyweight ? '_am o _pm.' : '_pm.'),
      });
    }
  }
  if (validDayKeys.size === 0) {
    errors.push({
      sheet: 'META',
      row: scheduleRow,
      col: 'horario',
      msg: 'Define al menos un día en horario (ej. 1:lun|3:mie).',
    });
  }

  // 2) EJERCICIOS
  const exRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets['EJERCICIOS']!, { defval: '' });
  const exercises: Exercise[] = [];
  const localExMap = new Map<string, Exercise>(knownExercises);

  const lines = new Map<string,number>();
  exRows.forEach((raw, idx) => {
    const rowNum = Number(raw.__rowNum__ ?? idx + 1) + 1;
    const id = str(raw.ex_id);
    const name = str(raw.nombre);
    if (!id && !name) return;

    const primary = str(raw.musculo_primario);
    if (
      !id ||
      !name ||
      !/^[a-z0-9_-]+$/i.test(id) ||
      id in Object.prototype ||
      exercises.some((e) => e.id === id)
    ) {
      errors.push({
        sheet: 'EJERCICIOS',
        row: rowNum,
        col: !name ? 'nombre' : 'ex_id',
        msg: !name
          ? 'Falta el nombre del ejercicio.'
          : 'Usa un identificador único con letras, números, guiones o guiones bajos.',
      });
      return;
    }
    if (!isMuscleId(primary)) {
      errors.push({
        sheet: 'EJERCICIOS',
        row: rowNum,
        col: 'musculo_primario',
        msg: `Músculo "${primary}" no válido.`,
      });
      return;
    }

    const muscles: Partial<Record<MuscleId, 1 | 0.5>> = { [primary]: 1 };
    for (const sec of str(raw.musculos_secundarios)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)) {
      if (!isMuscleId(sec)) {
        errors.push({
          sheet: 'EJERCICIOS',
          row: rowNum,
          col: 'musculos_secundarios',
          msg: `Músculo secundario "${sec}" no válido.`,
        });
      } else if (sec !== primary) {
        muscles[sec] = 0.5;
      }
    }

    const stepRaw = num(raw.salto_kg);
    const step_kg = Number.isFinite(stepRaw) && stepRaw > 0 ? stepRaw : 2.5;
    const ratioRaw = num(raw.ratio_base);
    const base_ratio = Number.isFinite(ratioRaw) && ratioRaw > 0 ? ratioRaw : 0.35;
    const is_compound = str(raw.compuesto).toUpperCase() === 'SI';
    const substitutes = str(raw.sustitutos)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const report = (col:string,msg:string) => errors.push({sheet:'EJERCICIOS',row:rowNum,col,msg});
    const load = str(raw.tipo_carga).toLowerCase() || defaultLoad;
    let home: HomeExercise | undefined;
    if (load === 'corporal') {
      if (id.length>100) report('ex_id','Usa hasta 100 caracteres para el identificador.');
      for (const col of ['material','familia','posicion','media_busqueda']) {
        if (str(raw[col]).length>80) report(col,'Usa hasta 80 caracteres.');
      }
      const unit = units.get(str(raw.unidad).toLowerCase() || 'reps');
      const mode = modes.safeParse(str(raw.modalidad).toLowerCase() || 'fuerza');
      const side = str(raw.por_lado).toUpperCase();
      if (!unit) report('unidad','Usa reps, s, min o m.');
      if (!mode.success) report('modalidad','Elige fuerza, movilidad, yoga o pilates.');
      if (side && !['SI','SÍ','NO'].includes(side)) report('por_lado','Indica SI o NO.');
      for (const col of ['salto_kg','ratio_base']) {
        if (str(raw[col]) && num(raw[col])!==0) report(col,'Deja el campo vacío para peso corporal.');
      }
      if (knownExercises.has(id) || ['cardio_zona2','caminata_granjero'].includes(id))
        report('ex_id','Usa un identificador propio para esta variante sin carga, por ejemplo casa_silla.');
      const level = num(raw.dificultad);
      if (str(raw.dificultad) && (!Number.isInteger(level) || level < 1 || level > 99))
        report('dificultad','Indica un nivel entero de 1 a 99.');
      const material = str(raw.material), family = str(raw.familia), position = str(raw.posicion);
      const harder = str(raw.progresion_id), easier = str(raw.regresion_id);
      home = { unit:unit ?? 'reps', mode:mode.success ? mode.data : 'fuerza',
        ...(side.startsWith('S') ? {perSide:true} : {}),
        ...(material ? {material} : {}), ...(position ? {position} : {}),
        ...(family ? {family} : {}), ...(Number.isInteger(level) ? {level} : {}),
        ...(harder ? {harder} : {}), ...(easier ? {easier} : {}),
      };
      for (const variant of [easier,harder]) if (variant && !substitutes.includes(variant)) substitutes.push(variant);
    } else if (load!=='externa' || bodyweight || homeColumns.slice(1).some(k=>str(raw[k]))) {
      report('tipo_carga','Para usar las opciones de casa, indica corporal en tipo_carga.');
    }
    lines.set(id,rowNum);
    const ex: Exercise = {
      id,
      name,
      step_kg: home ? 0 : step_kg,
      is_compound,
      base_ratio: home ? 0 : base_ratio,
      meta_obj: {
        ...(home ? {home} : {}),
        muscles,
        substitutes,
        simple_tip: str(raw.guia_simple) || 'Mantén técnica controlada y rango completo.',
        tech_science: str(raw.ciencia_tecnica) || 'Ejecución controlada en todo el rango.',
        ...(str(raw.media_busqueda) ? { media_query: str(raw.media_busqueda) } : {}),
      },
    };
    exercises.push(ex);
    localExMap.set(ex.id, ex);
  });

  for (const ex of exercises) {
    const home = ex.meta_obj.home;
    for (const id of ex.meta_obj.substitutes) {
      const other = localExMap.get(id)?.meta_obj.home;
      if (!home && !other) continue;
      const up = home?.harder === id, down = home?.easier === id;
      const col = up ? 'progresion_id' : down ? 'regresion_id' : 'sustitutos';
      const report = (msg:string) => errors.push({sheet:'EJERCICIOS',row:lines.get(ex.id)!,col,msg});
      if (!home || !other || id === ex.id || other.unit !== home.unit ||
          !!other.perSide !== !!home.perSide || other.mode !== home.mode) {
        report('Revisa «'+id+'». Debe ser otra variante corporal con igual unidad, modalidad y uso por lado.');
      } else if ((up || down) && (!home.family || home.family !== other.family || !home.level || !other.level ||
          (up && other.level <= home.level) || (down && other.level >= home.level))) {
        report('Usa la misma familia y asigna dificultad mayor al avanzar o menor al simplificar.');
      }
    }
  }

  // 3) RUTINA
  const rutRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets['RUTINA']!, { defval: '' });
  const weeks: Record<string, Record<string, PlanItem[]>> = {};

  rutRows.forEach((raw, idx) => {
    const rowNum = Number(raw.__rowNum__ ?? idx + 1) + 1;
    const semRaw = str(raw.semana);
    const dayKey = str(raw.dia_turno);
    const exId = str(raw.ex_id);
    if (!semRaw && !dayKey && !exId) return;

    const weekList = expandWeeks(semRaw, Number.isInteger(weeksTotal) ? weeksTotal : 52);
    if (!weekList) {
      errors.push({ sheet: 'RUTINA', row: rowNum, col: 'semana', msg: `Semana inválida "${semRaw}".` });
      return;
    }
    if (!validDayKeys.has(dayKey)) {
      errors.push({
        sheet: 'RUTINA',
        row: rowNum,
        col: 'dia_turno',
        msg: `"${dayKey}" no existe en META.horario.`,
      });
      return;
    }
    if (!localExMap.has(exId)) {
      errors.push({
        sheet: 'RUTINA',
        row: rowNum,
        col: 'ex_id',
        msg: `Ejercicio "${exId}" no encontrado en EJERCICIOS ni en catálogo.`,
      });
      return;
    }

    const home = localExMap.get(exId)?.meta_obj.home;
    if (bodyweight && !home) errors.push({sheet:'RUTINA',row:rowNum,col:'ex_id',msg:'Define este ejercicio sin kilos en EJERCICIOS.'});
    const order = num(raw.orden);
    const sets = num(raw.series);
    const repMin = num(raw.reps_min);
    const repMax = num(raw.reps_max);
    const rir = home && !str(raw.rir) ? 3 : num(raw.rir);
    const restS = num(raw.descanso_seg);
    const techRaw = (str(raw.tecnica) || 'normal') as Technique;

    if (!Number.isInteger(sets) || sets < 1 || sets > 8) {
      errors.push({ sheet: 'RUTINA', row: rowNum, col: 'series', msg: 'Escribe de 1 a 8 series. Por ejemplo, 3.' });
    }
    if (
      !Number.isInteger(repMin) ||
      !Number.isInteger(repMax) ||
      repMin < 1 ||
      repMin > repMax ||
      repMax > 100
    ) {
      errors.push({
        sheet: 'RUTINA',
        row: rowNum,
        col: !Number.isInteger(repMax) || repMax > 100 ? 'reps_max' : 'reps_min',
        msg: 'Usa números enteros de 1 a 100. El mínimo debe ser menor o igual al máximo.',
      });
    }
    if (!Number.isInteger(rir) || rir < 0 || rir > 5) {
      errors.push({
        sheet: 'RUTINA',
        row: rowNum,
        col: 'rir',
        msg: 'Indica cuántas repeticiones deben quedar en reserva, de 0 a 5. Escribe 0 si no queda ninguna.',
      });
    }
    if (!Number.isFinite(restS) || restS < 45) {
      errors.push({
        sheet: 'RUTINA',
        row: rowNum,
        col: 'descanso_seg',
        msg: 'Indica al menos 45 segundos de descanso. Por ejemplo, ' + (localExMap.get(exId)?.is_compound ? REST_DEFAULT.compound : REST_DEFAULT.isolation) + '.',
      });
    } else if (restS < REST_MIN) {
      warnings.push(`RUTINA fila ${rowNum}: descanso < ${REST_MIN} s puede reducir hipertrofia.`);
    }
    if (home && (!Number.isInteger(order) || order < 1))
      errors.push({sheet:'RUTINA',row:rowNum,col:'orden',msg:'Indica la posición con un entero desde 1.'});
    if (home && techRaw !== 'normal') errors.push({sheet:'RUTINA',row:rowNum,col:'tecnica',msg:'En casa usa normal.'});
    if (!TECHNIQUES.has(techRaw)) {
      errors.push({ sheet: 'RUTINA', row: rowNum, col: 'tecnica', msg: `Técnica "${techRaw}" no válida.` });
    }

    const item: PlanItem = {
      order: Number.isFinite(order) ? order : 1,
      ex_id: exId,
      sets: Number.isFinite(sets) ? sets : 3,
      rep_min: Number.isFinite(repMin) ? repMin : 8,
      rep_max: Number.isFinite(repMax) ? repMax : 12,
      rir: Number.isFinite(rir) ? rir : 2,
      rest_s: restS,
      tempo: str(raw.tempo) || null,
      technique: TECHNIQUES.has(techRaw) ? techRaw : 'normal',
    };

    for (const w of weekList) {
      const wk = String(w);
      weeks[wk] = weeks[wk] ?? {};
      if (home && weeks[wk]![dayKey]?.some(entry=>entry.ex_id === exId))
        errors.push({sheet:'RUTINA',row:rowNum,col:'ex_id',msg:'El movimiento ya aparece en el turno. Agrupa sus series en una fila.'});
      weeks[wk]![dayKey] = [...(weeks[wk]![dayKey] ?? []), item];
    }
  });

  if (Number.isInteger(weeksTotal)) {
    for (let w = 1; w <= weeksTotal; w++) {
      const wk = weeks[String(w)];
      if (!wk || Object.keys(wk).length === 0) {
        errors.push({
          sheet: 'RUTINA',
          row: 2,
          col: 'semana',
          msg: `La semana ${w} no tiene ejercicios asignados.`,
        });
      } else {
        for (const dk of Object.keys(wk)) {
          wk[dk]!.sort((a, b) => a.order - b.order);
        }
      }
    }
  }

  if (errors.length > 0) {
    return { ok: false, plan: null, exercises: [], errors, warnings };
  }

  const plan: Plan = {
    id: planId,
    title,
    weeks_total: weeksTotal,
    plan_obj: {
      description,
      ...(bodyweight ? {bodyweight:true} : {}),
      deload_weeks: deloadWeeks,
      priority,
      schedule,
      ...(optional.size || metaMap.has('turnos_opcionales') ? { optional_turns: [...optional] } : {}),
      weeks,
    },
  };

  // Auditoría automática de volumen fraccional semanal
  const volEng = new VolumeMatrixEngine({
    exercises: [...localExMap.values()],
    priority,
  });
  for (let w = 1; w <= weeksTotal; w++) {
    const vols = volEng.planWeekVolume(plan, w);
    for (const v of vols) {
      if (v.alert === 'high') {
        warnings.push(
          `Semana ${w}: ${MUSCLE_LABEL[v.muscle]} llega a ${v.fractional} series fraccionales (alto).`,
        );
      }
    }
  }
  volEng.dispose();

  return { ok: true, plan, exercises, errors: [], warnings };
}

export function templateSpec() {
  return {
    sheets: [
      {
        name: 'META',
        columns: ['clave', 'valor'],
        rows: [
          ['plan_id', 'mi_plan_8s (sin espacios)'],
          ['titulo', 'Nombre visible del plan'],
          ['descripcion', 'Resumen de 1 frase'],
          ['semanas_totales', '8'],
          ['semanas_descarga', '4,8'],
          ['prioridades', 'triceps:1, delt_lat:1, cuadriceps:3'],
          ['horario', '1:lun_am|1:lun_pm|2:mar|3:mie|4:jue_am|4:jue_pm|5:vie|6:sab'],
          ['turnos_opcionales', 'jue_pm'],
          ['tipo_carga','externa o corporal'],
        ],
      },
      {
        name: 'EJERCICIOS',
        columns: [
          'ex_id',
          'nombre',
          'compuesto',
          'salto_kg',
          'ratio_base',
          'musculo_primario',
          'musculos_secundarios',
          'sustitutos',
          'guia_simple',
          'ciencia_tecnica',
          'media_busqueda',
          ...homeColumns,
        ],
      },
      {
        name: 'RUTINA',
        columns: [
          'semana',
          'dia_turno',
          'orden',
          'ex_id',
          'series',
          'reps_min',
          'reps_max',
          'rir',
          'descanso_seg',
          'tempo',
          'tecnica',
        ],
      },
    ],
    validMuscles: MUSCLE_IDS,
    validTechniques: [...TECHNIQUES],
  };
}

export function templateWorkbook(home = false): Buffer {
  if (home) return homeTemplate();
  const wb = XLSX.utils.book_new();
  const meta = XLSX.utils.aoa_to_sheet([
    ['clave', 'valor'],
    ['plan_id', 'ejemplo_4s'],
    ['titulo', 'Plan Ejemplo 4 Semanas'],
    ['descripcion', 'Plantilla lista para editar y subir.'],
    ['semanas_totales', 4],
    ['semanas_descarga', '4'],
    ['prioridades', 'pecho_sup:1,triceps:1,cuadriceps:3'],
    ['horario', '4:jue_am|4:jue_pm'],
    ['turnos_opcionales', 'jue_pm'],
  ]);
  const ejercicios = XLSX.utils.aoa_to_sheet([
    [
      'ex_id',
      'nombre',
      'compuesto',
      'salto_kg',
      'ratio_base',
      'musculo_primario',
      'musculos_secundarios',
      'sustitutos',
      'guia_simple',
      'ciencia_tecnica',
      'media_busqueda',
      ...homeColumns,
    ],
    [
      'press_inclinado_30',
      'Press inclinado 30° mancuernas',
      'SI',
      2.5,
      0.22,
      'pecho_sup',
      'delt_ant,triceps',
      'press_pecho_maquina',
      'Banco a 30°, baja controlado hasta sentir el pecho estirado.',
      'Inclinación 30° enfatiza fibras claviculares.',
      'incline dumbbell press',
    ],
    [
      'ext_triceps_overhead',
      'Extensión de tríceps sobre la cabeza',
      'NO',
      2.5,
      0.2,
      'triceps',
      '',
      'pushdown_unilateral',
      'Codos apuntando arriba, baja profundo tras la nuca.',
      'Cabeza larga en estiramiento: +40% hipertrofia (Maeo 2023).',
      'overhead cable triceps extension',
    ],
  ]);
  const rutina = XLSX.utils.aoa_to_sheet([
    [
      'semana',
      'dia_turno',
      'orden',
      'ex_id',
      'series',
      'reps_min',
      'reps_max',
      'rir',
      'descanso_seg',
      'tempo',
      'tecnica',
    ],
    ['1-3', 'jue_am', 1, 'press_inclinado_30', 3, 8, 12, 2, 120, '3-1-1-0', 'normal'],
    ['1-3', 'jue_pm', 1, 'ext_triceps_overhead', 3, 10, 15, 2, 75, '3-1-1-0', 'normal'],
    ['4', 'jue_am', 1, 'press_inclinado_30', 2, 8, 12, 4, 120, '3-1-1-0', 'normal'],
    ['4', 'jue_pm', 1, 'ext_triceps_overhead', 2, 10, 15, 4, 75, '3-1-1-0', 'normal'],
  ]);

  XLSX.utils.book_append_sheet(wb, meta, 'META');
  XLSX.utils.book_append_sheet(wb, ejercicios, 'EJERCICIOS');
  XLSX.utils.book_append_sheet(wb, rutina, 'RUTINA');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

// Ejemplo de formato, sin datos de personas y sin publicar en el banco.
function homeTemplate(): Buffer {
  const wb = XLSX.utils.book_new();
  const columns = templateSpec().sheets;
  function append(index:number, rows:(string|number)[][], widths:number[]) {
    const {name,columns:headers} = columns[index]!;
    const sheet = XLSX.utils.aoa_to_sheet([headers,...rows]);
    sheet['!cols'] = widths.map(wch=>({wch}));
    sheet['!autofilter'] = {ref:sheet['!ref']!};
    if (index===2) for (let i=2;i<=rows.length+1;i++) {
      for (const col of ['A','J']) if (sheet[col+i]) sheet[col+i]!.z='@';
    }
    XLSX.utils.book_append_sheet(wb,sheet,name);
  }
  append(0,[
    ['plan_id','ejemplo_casa'],['titulo','Ejemplo de peso corporal'],
    ['descripcion','Plantilla de prueba para aprender a importar ejercicios sin kilos.'],
    ['semanas_totales',2],['tipo_carga','corporal'],['prioridades','cuadriceps:1,core:2'],
    ['horario','1:lun_am|6:sab_am?'],
  ],[24,85]);
  append(1,[
    ['casa_silla','Sentarse y levantarse de una silla','SI','','','cuadriceps','gluteo,core','',
      'Con ambos pies en el suelo, inclínate un poco hacia delante, ponte de pie y vuelve a sentarte despacio.',
      'Usa una silla sin ruedas que no se deslice.','chair squat','corporal','reps','Silla estable','sentadilla',1,'casa_libre','','NO','de_pie','fuerza'],
    ['casa_libre','Sentadilla sin silla','SI','','','cuadriceps','gluteo,core','',
      'Lleva la cadera hacia atrás como si fueras a sentarte y vuelve a subir.',
      'Mantén los pies apoyados.','bodyweight squat','corporal','reps','','sentadilla',2,'','casa_silla','NO','de_pie','fuerza'],
    ['casa_plancha','Mantener el cuerpo recto sobre antebrazos y rodillas','NO','','','core','','',
      'Apoya los antebrazos y las rodillas en el suelo. Mantén hombros, cadera y rodillas en línea.',
      'Respira sin contener el aire.','knee plank','corporal','s','Suelo','plancha',1,'','','NO','suelo','pilates'],
  ],[22,55,14,12,14,22,25,24,110,64,26,16,13,20,17,16,22,22,13,15,16]);
  append(2,[
    ['1-2','lun_am',1,'casa_silla',2,8,12,3,75,'3-1-1-0','normal'],
    ['1-2','sab_am',1,'casa_plancha',1,10,15,'',60,'','normal'],
  ],[14,16,10,20,10,13,13,10,18,16,15]);
  return XLSX.write(wb,{type:'buffer',bookType:'xlsx'}) as Buffer;
}
