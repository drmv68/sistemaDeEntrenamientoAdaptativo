import { z } from 'zod';

export const SetSchema = z.object({
  id: z.string().min(1).max(160),
  revision: z.number().int().nonnegative().optional(),
  ex_id: z.string().min(1),
  set_idx: z.number().int().min(1).max(20),
  kg: z.number().min(0).max(1000),
  homeEffort: z.enum(['easy','hard']).nullable().optional(),
  ratings_explicit: z.literal(true).optional(),
  effort_reported: z.boolean().optional(),
  reps: z.number().int().min(1).max(100),
  rir: z.number().int().min(0).max(10),
  pain: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]).nullable(),
  tech: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]).nullable(),
  hr_avg: z.number().int().min(30).max(240).optional(),
  hr_peak: z.number().int().min(30).max(240).optional(),
  confirmed: z.literal(true).optional(),
  source: z.enum(['web', 'watch']).optional(),
  done_at: z.iso.datetime({ offset: true }),
});

const decimal = z.union([
  z.number(),
  z
    .string()
    .trim()
    .regex(/^\d+(?:[.,]\d+)?$/)
    .transform((v) => Number(v.replace(',', '.'))),
]);
export const watchSessionId = z.string().regex(/^\d{4}-\d\d-\d\d\.[a-f0-9]{32}$/)
  .refine(id => z.iso.date().safeParse(id.slice(0,10)).success, 'Revisa la fecha del reloj.');
export const watchSyncSchema = z
  .object({
    sessionId: watchSessionId,
    exerciseId: z.string().max(160),
    setIndex: decimal.pipe(z.number().int().min(0).max(20)),
    revision: z.string().regex(/^[a-f0-9]{24}$/),
    eventId: z
      .string()
      .trim()
      .min(1)
      .max(512)
      .refine((v) => Array.from(v).every((c) => c.charCodeAt(0) >= 32)),
    action: z.enum(['start', 'confirm', 'adjust', 'undo', 'finish']),
    weight: decimal.pipe(SetSchema.shape.kg).optional(),
    reps: decimal.pipe(SetSchema.shape.reps).optional(),
    forceConfirm: z.boolean().optional(),
    autoFinish: z.boolean().optional(),
    completedAt: z.iso
      .datetime({ offset: true })
      .transform((t) => new Date(t).toISOString())
      .optional(),
  })
  .strict();

// El Atajo puede omitir la posición solo en acciones sobre el turno completo.
export const watchCommandSchema = z.union([
  watchSyncSchema.extend({ action: z.enum(['confirm', 'adjust']) }),
  watchSyncSchema.partial({ exerciseId: true, setIndex: true }).extend({
    action: z.enum(['start', 'undo', 'finish']),
  }),
]);
