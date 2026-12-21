import { z } from 'zod';
import { CACHE_TTL_S } from '@/config/constants';
import { AppError, ok, withErrors } from '@/lib/http';
import { externalService, exerciseGif, wgerGuide } from '@/services/externalService';

export const runtime = 'nodejs';

const HolidaysQuery = z.object({
  country: z
    .string()
    .regex(/^[A-Z]{2}$/i)
    .default('CO'),
  year: z.coerce.number().int().min(2020).max(2050).optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

const MediaQuery = z.object({
  q: z.string().trim().min(2).max(80),
});

export const GET = withErrors(async (req: Request, ctx: { params: Promise<{ service: string }> }) => {
  const params = await ctx.params;
  const service = params.service;
  const sp = Object.fromEntries(new URL(req.url).searchParams.entries());

  if (service === 'holidays') {
    const parsed = HolidaysQuery.safeParse(sp);
    if (!parsed.success) throw new AppError('bad_query', 'Parámetros inválidos.', 400);
    const data = parsed.data.date
      ? await externalService.getHolidayForDate(parsed.data.date, parsed.data.country)
      : await externalService.getHolidays(parsed.data.country, parsed.data.year);
    return ok(data ?? null, 200, {
      'Cache-Control': `public, s-maxage=${CACHE_TTL_S.holidays}`,
    });
  }

  if (service === 'wger') {
    const { q } = MediaQuery.parse(sp);
    return ok(await wgerGuide(q));
  }
  if (service === 'media') {
    const parsed = MediaQuery.safeParse(sp);
    if (!parsed.success) throw new AppError('bad_query', 'Falta parámetro de búsqueda q.', 400);
    const gif = await exerciseGif(parsed.data.q);
    if (!gif) return new Response(null,{status:404});
    return new Response(gif,{headers:{
      'Content-Type':'image/gif',
      'Cache-Control':`private, max-age=${CACHE_TTL_S.media}`,
      'X-Content-Type-Options':'nosniff',
    }});
  }

  throw new AppError('not_found', `Servicio externo "${service}" no soportado.`, 404);
});
