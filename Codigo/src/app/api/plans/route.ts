import { canPublish } from '@/lib/access';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { templateSpec, templateWorkbook } from '@/lib/excelPlanParser';
import { fail, ok, requireUserId, withErrors } from '@/lib/http';
import { planService } from '@/services/planService';

export const runtime = 'nodejs';

const PatchPlanSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('archive'), plan_id: z.string().min(1), archived: z.boolean() }),
  z.object({ action: z.literal('select'), plan_id: z.string().min(1) }),
  z.object({
    action: z.literal('edit'),
    edit: z.discriminatedUnion('type', [
      z.object({
        type: z.literal('swap'),
        permanent: z.boolean().optional(),
        ex_id: z.string().min(1),
        to: z.string().min(1),
      }),
      z.object({ type: z.literal('step'), ex_id: z.string().min(1), step: z.number() }),
      z.object({ type: z.literal('move_day'), from: z.string().min(8), to: z.string().min(8) }),
    ]),
  }),
  z.object({
    action: z.literal('calibrate'),
    ex_id: z.string().min(1),
    kg: z.number().positive(),
    reps: z.number().int().min(1).max(30),
    rir: z.number().int().min(0).max(5).optional(),
  }),
]);

export const GET = withErrors(async (req: Request) => {
  const url = new URL(req.url);
  const template = url.searchParams.get('template');

  if (template === 'info') {
    return ok(templateSpec());
  }
  if (template === 'download') {
    const buf = templateWorkbook();
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': 'attachment; filename="plantilla_plan_gym.xlsx"',
      },
    });
  }

  const userId = await requireUserId(req);
  if (url.searchParams.has('agenda')) return ok(await planService.agenda(userId));
  if (url.searchParams.has('exercises')) return ok(await planService.exercises(userId));
  const plans = await planService.list(userId);
  return ok(plans);
});

export const POST = withErrors(async (req: Request) => {
  const id = await requireUserId(req);
  if (!canPublish(id)) return fail('forbidden', 'Solo el administrador puede publicar planes.', 403);
  const form = await req.formData();
  const file = form.get('file');
  if (form.get('sync') === 'true') {
    await planService.seedDefaults();
    return ok({ plan_id: 'Banco de GitHub', warnings: [] });
  }

  if (!(file instanceof File)) {
    return fail('missing_file', 'Adjunta un archivo .xlsx.', 400);
  }
  if (file.size > 2 * 1024 * 1024) {
    return fail('file_too_large', 'El archivo supera el límite de 2 MB.', 400);
  }

  const buf = Buffer.from(await file.arrayBuffer());
  const result = await planService.importExcel(buf);
  return ok(result, 201);
});

export const PATCH = withErrors(async (req: Request) => {
  const userId = await requireUserId(req);
  const body = PatchPlanSchema.parse(await req.json());

  if (body.action === 'archive') return ok(await planService.archive(userId, body.plan_id, body.archived));
  if (body.action === 'select') {
    return ok(await planService.selectPlan(userId, body.plan_id));
  }
  if (body.action === 'edit') {
    return ok(await planService.lightEdit(userId, body.edit));
  }
  return ok(await planService.calibrate(userId, body.ex_id, body.kg, body.reps, body.rir));
});
