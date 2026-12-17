import { todayBogota } from '@/lib/calendar';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { AppError, ok, requireUserId, withErrors } from '@/lib/http';
import { SetSchema } from '@/lib/setSchema';
import { sessionService } from '@/services/sessionService';
import { watchService } from '@/services/watchService';

export const runtime = 'nodejs';

// La app autenticada reenvía la serie con el mismo identificador en reintentos y correcciones.
const PatchSetSchema = z
  .object({
    action: z.literal('set'),
    confirmed: z.literal(true).optional(),
    date: z.iso.date(),
    run_id: z.string().min(1).max(200),
    day_key: z.string().min(1).max(100),
    set: SetSchema.extend({ effort_reported: z.boolean().default(false) }),
  })
  .strict();

const key = z.string().min(1).max(200);
const scope = {
  date: z.iso.date(),
  day_key: key,
  run_id: key,
  device_id: key,
  event_id: key,
  session_id: z.string().min(1).max(1024),
  recorded_at: z.iso.datetime({ offset: true }),
};
const revision = z.number().int().nonnegative();
const WatchEventSchema = z.discriminatedUnion('type', [
  z.object({ ...scope, type: z.literal('set'), confirmed: z.literal(true), set: SetSchema }),
  z.object({ ...scope, type: z.literal('undo'), revision, id: key }),
  z.object({ ...scope, type: z.literal('warmup'), revision, state: z.enum(['done', 'skipped']) }),
  z.object({ ...scope, type: z.literal('swap'), revision, from_ex_id: key, to_ex_id: key }),
  z.object({ ...scope, type: z.literal('close'), revision }),
]);

const PostWatchSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('prefs'),
    prefs: z.object({
      platform: z.enum(['apple', 'wearos', 'garmin', 'coros', 'huawei', 'ble_hr']),
      auto_sync: z.boolean(),
      device_name: z.string().max(60).optional(),
    }),
  }),
  z.object({
    action: z.literal('events'),
    date: z.iso.date().optional(),
    day_key: z.string().min(1).optional(),
    events: z.array(WatchEventSchema).min(1).max(80),
  }),
  z.object({
    action: z.literal('preview_fit'),
    date: z.iso.date().optional(),
    day_key: z.string().min(1).optional(),
    bytes_base64: z.string().min(16).max(2_500_000),
  }),
  z.object({
    action: z.literal('import_confirm'),
    date: z.iso.date(),
    day_key: z.string().min(1),
    run_id: z.string().min(1),
    bytes_base64: z.string().min(16).max(2500000),
    selections: z
      .array(z.object({ id: z.string(), ex_id: z.string().min(1) }))
      .min(1)
      .max(200),
  }),
]);

export const GET = withErrors(async (req: Request) => {
  const userId = await requireUserId(req);
  const url = new URL(req.url);
  const date = url.searchParams.get('date') ?? undefined;
  const dayKey = url.searchParams.get('day') ?? undefined;
  const format = url.searchParams.get('format') ?? 'json';

  if (format === 'revision') {
    if (!req.headers.get('x-gym-account'))
      throw new AppError('missing_account', 'Abre tu cuenta para sincronizar.', 400);
    const { userRepo } = await import('@/services/userRepo');
    return ok(
      await userRepo.watchRevision(
        userId,
        z.iso.date().parse(date),
        key.parse(dayKey),
        key.parse(url.searchParams.get('run')),
      ),
      200,
      { 'Cache-Control': 'private, no-store' },
    );
  }
  if (format === 'fit') {
    const { filename, bytes } = await watchService.exportFit(userId, { date, dayKey });
    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    });
  }

  const state = await watchService.getState(userId, { date, dayKey });
  if (format === 'intervals') {
    return new NextResponse(state.intervals_text, {
      status: 200,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }

  return ok(state);
});

export const PATCH = withErrors(async (req: Request) => {
  const userId = await requireUserId(req);
  if (!req.headers.get('x-gym-account'))
    throw new AppError('missing_account', 'Abre el turno en tu cuenta antes de sincronizar.', 400);
  const body = await req.json().catch(() => null);
  if (body?.action === 'recovery') {
    const bpm = z.number().int().min(30).max(240);
    const value = z
      .object({ end: bpm, s30: bpm.optional(), s60: bpm.optional(), s90: bpm.optional() })
      .refine((x) => x.s30 || x.s60 || x.s90);
    const input = z
      .object({
        date: z.iso.date(),
        day_key: key,
        run_id: key,
        id: key,
        done_at: z.iso.datetime({ offset: true }),
        value,
      })
      .parse(body);
    return ok(await sessionService.saveRecovery(userId, input));
  }
  if (body?.action === 'event') {
    const event = WatchEventSchema.parse(body.event);
    await watchService.applyEvent(userId, event);
    return ok({ event_id: event.event_id, session_id: event.session_id, device_id: event.device_id });
  }
  const parsed = PatchSetSchema.safeParse(body);
  if (
    !parsed.success ||
    (!parsed.data.confirmed && !parsed.data.set.confirmed) ||
    (!parsed.data.set.revision && todayBogota(new Date(parsed.data.set.done_at)) !== parsed.data.date)
  )
    throw new AppError('bad_watch_set', 'Revisa la fecha, el turno y los datos de la serie del reloj.', 400);
  return ok(
    await sessionService.saveSet(userId, {
      ...parsed.data,
      set: {
        ...parsed.data.set,
        source: 'watch',
        tech: null,
        pain: null,
        confidence_level: 'watch_confirmed',
      },
    }),
  );
});

export const POST = withErrors(async (req: Request) => {
  const userId = await requireUserId(req);
  const body = await req.json().catch(() => null);
  if (!req.headers.get('x-gym-account'))
    throw new AppError('missing_account', 'Inicia sesión antes de sincronizar.', 400);
  const parsed = PostWatchSchema.safeParse(body);
  if (!parsed.success) {
    throw new AppError(
      'bad_watch_payload',
      parsed.error.issues[0]?.message ?? 'Datos de reloj inválidos.',
      400,
    );
  }

  const d = parsed.data;
  if (d.action === 'prefs') {
    return ok({ prefs: await watchService.savePrefs(userId, d.prefs) });
  }
  if (d.action === 'events') {
    return ok(await watchService.applyBatch(userId, d.events));
  }
  if (d.action === 'preview_fit') {
    const bytes = new Uint8Array(Buffer.from(d.bytes_base64, 'base64'));
    try {
      return ok(await watchService.previewFitImport(userId, bytes, { date: d.date, dayKey: d.day_key }));
    } catch (e) {
      throw new AppError(
        'invalid_fit',
        e instanceof Error ? e.message : 'No se pudo leer el archivo .FIT.',
        400,
      );
    }
  }
  return ok(await watchService.confirmImport(userId, d));
});
