import { z } from 'zod';

export const SetSchema = z.object({
  id: z.string().min(1).max(160),
  revision: z.number().int().nonnegative().optional(),
  ex_id: z.string().min(1),
  set_idx: z.number().int().min(1).max(20),
  kg: z.number().min(0).max(1000),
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
