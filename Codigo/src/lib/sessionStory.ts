import { completion } from '@/lib/sessionCompletion';
import type { SessionDTO, Sex } from '@/types/contracts';
import { COPY } from '@/config/copy';

export const SIZE = { width: 1080, height: 1920 };
export function storyData(session: SessionDTO) {
  const data = session.summary;
  if (!data) return null;
  const progress = completion(session);
  const home = Boolean(session.items?.length && session.items.every((i) => i.home));
  const change = data.percent;
  const pct =
    change === null
      ? null
      : (change > 0 ? '+' : '') + change.toLocaleString('es-CO', { maximumFractionDigits: 1 }) + ' %';
  const records = data.records ?? [];
  return {
    date: new Date(session.date + 'T12:00:00Z').toLocaleDateString('es-CO', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }),
    label: session.day_label,
    partial: progress.missing > 0,
    adherence: home ? progress.percent : null,
    status: session.status,
    week: session.week,
    stats: [
      [data.minutes === null ? '—' : String(data.minutes), 'min'],
      [
        progress.missing ? progress.done + '/' + progress.total : String(data.sets),
        progress.missing && !home
          ? 'series · ' + progress.percent + ' %'
          : data.sets === 1
            ? 'serie'
            : 'series',
      ],
      [String(data.exercises), data.exercises === 1 ? 'ejercicio' : 'ejercicios'],
    ] as const,
    pct,
    negative: change !== null && change < 0,
    comparison:
      pct === null
        ? data.baseline
          ? 'Primera sesión de este turno.'
          : 'Sin ejercicios de fuerza en común.'
        : 'Frente al turno anterior del mismo tipo.',
    records: records.slice(0, 3),
    extra: Math.max(0, records.length - 3),
  };
}

// Solo se pinta un resumen explícito. Sin red, fotos, identificación ni datos del perfil.
export function paintStory(canvas: HTMLCanvasElement, session: SessionDTO, sex: Sex = 'M') {
  const s = storyData(session);
  if (!s) throw Error('Sin resumen');
  canvas.width = SIZE.width;
  canvas.height = SIZE.height;
  const g = canvas.getContext('2d', { alpha: false });
  if (!g) throw Error('Sin lienzo');
  const light = sex === 'F';
  const white = light ? '#231434' : '#F8FAFA',
    soft = light ? '#68537a' : '#aab4b4',
    mint = light ? '#b31760' : '#60f3bb';
  const tone =
    s.status === 'tired'
      ? light
        ? '#8420b9'
        : '#f9c472'
      : s.status === 'fire'
        ? light
          ? '#92400e'
          : '#ff986c'
        : mint;
  function text(
    value: string,
    x: number,
    y: number,
    px: number,
    color = white,
    weight = 600,
    width = 904,
    align: CanvasTextAlign = 'left',
  ) {
    if (!g) return;
    g.textAlign = align;
    g.fillStyle = color;
    g.font = weight + ' ' + px + 'px Arial, sans-serif';
    let line = value;
    while (line.length && g.measureText(line).width > width) line = line.slice(0, -2).trimEnd() + '…';
    g.fillText(line, x, y);
  }
  function line(y: number) {
    if (!g) return;
    g.fillStyle = light ? '#e6cfe6' : '#273332';
    g.fillRect(88, y, 904, 2);
  }
  g.fillStyle = light ? '#fffaf4' : '#030706';
  g.fillRect(0, 0, 1080, 1920);
  const glow = g.createRadialGradient(1030, 440, 0, 1030, 440, 755);
  glow.addColorStop(0, light ? '#f2c3ea' : '#0a674c');
  glow.addColorStop(1, light ? '#fffaf4' : '#030706');
  g.fillStyle = glow;
  g.fillRect(0, 0, 1080, 1220);
  // Arcos decorativos. No representan una serie temporal.
  g.save();
  g.translate(1110, 310);
  g.rotate(-0.86);
  for (let i = 0; i < 24; i++) {
    g.strokeStyle = (light ? 'rgba(147,51,234,' : 'rgba(91,255,192,') + (0.38 - i * 0.014) + ')';
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(0, 0, 420 + i * 13, 134 + i * 12, 0, 0, 2 * Math.PI);
    g.stroke();
  }
  g.restore();
  g.save();
  g.translate(98, 147);
  g.transform(1, 0, -0.32, 1, 0, 0);
  g.fillStyle = mint;
  [23, 36, 49].forEach((h, i) => g.fillRect(i * 21, -h, 14, h));
  g.restore();
  text('GYM ADAPTATIVO', 192, 146, 31, white, 700);
  text(s.date.toUpperCase(), 992, 146, 30, white, 500, 350, 'right');
  text('SEMANA ' + s.week, 88, 327, 34, mint, 700);
  text('Entrenamiento', 84, 469, 118, white, 700);
  text(s.partial ? 'finalizado' : 'completado', 84, 595, 118, white, 700);
  text(s.label, 88, 707, 49, white, 500, 570);
  if (s.status) {
    const label = COPY.status[s.status].split(' ').slice(1).join(' ');
    g.save();
    g.translate(725, 668);
    g.fillStyle = tone;
    const icon =
      s.status === 'solid'
        ? 'M30 0 L1 32 H17 L10 55 L43 21 H26 Z'
        : s.status === 'fire'
          ? 'M20 0 Q23 16 12 27 L8 16 Q-12 49 22 54 Q55 51 37 16 L32 27 Q31 9 20 0'
          : 'M4 9 H39 V19 H45 V31 H39 V41 H4 Z';
    g.fill(new Path2D(icon));
    g.restore();
    text(label, 788, 708, 43, tone, 700, 204);
  }
  line(795);
  s.stats.forEach(([value, unit], i) => {
    const x = 88 + i * 324;
    text(value, x, 941, 108, white, 700, 274);
    text(unit, x, 1009, 41, soft, 500);
  });
  line(1083);
  if (s.adherence !== null) {
    text('SERIES REALIZADAS', 88, 1197, 33, soft, 700);
    text(s.adherence + ' %', 83, 1355, 146, mint, 700);
    text('Del entrenamiento previsto para hoy.', 88, 1434, 40, white, 500);
  } else {
    text('FUERZA ESTIMADA', 88, 1197, 33, soft, 700);
    if (s.pct === null) text('Sin comparación', 86, 1345, 78, white, 700);
    else text(s.pct, 83, 1355, 146, s.negative ? (light ? '#92400e' : '#ffc284') : mint, 700);
    text(s.comparison, 88, 1434, 40, white, 500);
  }
  line(1517);
  if (s.records.length) {
    text(
      s.records.length === 1 ? 'MEJOR MARCA RECIENTE' : 'MEJORES MARCAS RECIENTES',
      88,
      1606,
      31,
      soft,
      700,
    );
    s.records.forEach((name, i) => {
      text('★', 88, 1687 + i * 62, 40, light ? '#a25508' : '#ffd48b');
      text(name, 150, 1687 + i * 62, 39, white, 500, 842);
    });
    if (s.extra) text('+' + s.extra + ' más', 992, 1606, 31, mint, 600, 200, 'right');
  } else {
    text('SESIÓN REGISTRADA', 88, 1631, 32, mint);
    text('Entrenamiento guardado en tu historial.', 88, 1712, 42, white, 500);
  }
}

export async function storyFile(canvas: HTMLCanvasElement, session: SessionDTO, sex: Sex = 'M') {
  paintStory(canvas, session, sex);
  const image = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!image) throw Error('Sin imagen');
  return new File(
    [image],
    'entrenamiento-' +
      session.date +
      (session.day_key.endsWith('_pm') ? '-pm' : session.day_key.endsWith('_am') ? '-am' : '') +
      '.png',
    { type: 'image/png' },
  );
}
