import { z } from 'zod';
import { AppError, ok, requireUserId, withErrors } from '@/lib/http';
import { userRepo } from '@/services/userRepo';

async function read(req: Request) {
  const id = await requireUserId(req);
  const user = await userRepo.getPublic(id);
  if (!user) throw new AppError('missing', 'Cuenta no disponible.', 404);
  return { id, state: user.state_obj };
}

export const GET = withErrors(async (req: Request) => {
  const { state } = await read(req);
  return ok({
    status: state.tutorial_v1,
    ...(state.active_bodyweight ?? (state.home_equipment === 'none') ? { home: true } : {}),
    ...(state.active_plan_id && state.active_goal ? { goal: state.active_goal } : {}),
    plan: Boolean(state.active_plan_id),
    experienced: Boolean(
      state.recentTraining?.length ||
      Object.keys(state.e1rm_map).length ||
      state.plan_history.some((p) => p.end),
    ),
  });
});

export const POST = withErrors(async (req: Request) => {
  const { id, state } = await read(req);
  const status = z.enum(['done', 'skipped']).parse((await req.json()).status);
  if (!state.tutorial_v1) await userRepo.saveState(id, { ...state, tutorial_v1: status });
  return ok(true);
});
