import { it, expect } from 'vitest';
import { SIZE, storyData } from '@/lib/sessionStory';
import type { SessionDTO } from '@/types/contracts';

const sample = {
  date: '2026-12-14',
  day_label: 'Lunes · Mañana',
  day_key: 'lun_am',
  week: 2,
  status: 'fire',
  run_id: 'private',
  checkin: { sleep_h: 8 },
  summary: {
    minutes: 68,
    sets: 22,
    exercises: 7,
    percent: 3.2,
    baseline: false,
    records: ['Press', 'Remo', 'Curl', 'Jalón'],
  },
} as SessionDTO;
it('genera un resumen 9:16 sin exponer datos personales', () => {
  expect(SIZE.width / SIZE.height).toBe(9 / 16);
  const s = storyData(sample)!;
  expect(s.stats.map((a) => a[0])).toEqual(['68', '22', '7']);
  expect(s.records).toHaveLength(3);
  expect(s.extra).toBe(1);
  expect(s.pct).toBe('+3,2 %');
  expect(s).not.toHaveProperty('checkin');
  expect(JSON.stringify(s)).not.toContain('private');
});
it('diferencia entre referencia ausente, cero y cambio negativo', () => {
  const format = (percent: number | null) =>
    storyData({ ...sample, summary: { ...sample.summary!, percent, minutes: null } });
  expect(format(null)?.pct).toBeNull();
  expect(format(null)?.stats[0][0]).toBe('—');
  expect(format(0)?.pct).toBe('0 %');
  expect(format(-2.5)?.pct).toBe('-2,5 %');
  expect(storyData({ ...sample, summary: undefined })).toBeNull();
});
