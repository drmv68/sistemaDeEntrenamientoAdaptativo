import 'server-only';
import { AppError } from '@/lib/http';
import {
  buildFitWorkout,
  buildIntervalsText,
  parseFitActivity,
  reconcileWatchEvents,
  toWatchSnapshot,
} from '@/engines';
import { planService } from '@/services/planService';
import { sessionService } from '@/services/sessionService';
import { userRepo } from '@/services/userRepo';
import type { WatchEvent, WatchImportSummary, WatchPrefs, WatchSessionSnapshot } from '@/types/contracts';

const DEFAULT_WATCH_PREFS: WatchPrefs = {
  platform: 'apple',
  auto_sync: true,
};

function computeRev(
  snapshot: Pick<WatchSessionSnapshot, 'exercises' | 'warmup' | 'daily_mode' | 'closed'>,
): number {
  const doneCount = snapshot.exercises.reduce((n, ex) => n + ex.done.length, 0);
  const swapSig = snapshot.exercises.filter((ex) => ex.ex_id !== ex.original_ex_id).length;
  const warmupSig = snapshot.warmup.state === 'done' ? 2 : snapshot.warmup.state === 'skipped' ? 1 : 0;
  const closedSig = snapshot.closed ? 1 : 0;
  return 1 + doneCount * 10 + swapSig * 3 + warmupSig + closedSig;
}

export const watchService = {
  async getState(userId: string, opts?: { date?: string; dayKey?: string }) {
    const [session, user] = await Promise.all([
      sessionService.getToday(userId, opts),
      userRepo.getPublic(userId),
    ]);
    const raw = toWatchSnapshot(session, 1);
    const snapshot: WatchSessionSnapshot = { ...raw, rev: computeRev(raw) };
    const prefs: WatchPrefs = user?.state_obj.watch ?? DEFAULT_WATCH_PREFS;
    return {
      snapshot,
      prefs,
      intervals_text: buildIntervalsText(snapshot),
    };
  },

  async exportFit(userId: string, opts?: { date?: string; dayKey?: string }) {
    const { snapshot } = await this.getState(userId, opts);
    const bytes = buildFitWorkout(snapshot);
    return {
      filename: `gym-${snapshot.date}-${snapshot.day_key}.fit`,
      bytes,
      snapshot,
    };
  },

  async savePrefs(userId: string, prefs: WatchPrefs): Promise<WatchPrefs> {
    const user = await userRepo.getPublic(userId);
    if (!user) return prefs;
    const next: WatchPrefs = {
      platform: prefs.platform,
      auto_sync: prefs.auto_sync,
      ...(prefs.device_name?.trim() ? { device_name: prefs.device_name.trim().slice(0, 60) } : {}),
      ...(prefs.intervals_key?.trim() ? { intervals_key: prefs.intervals_key.trim().slice(0, 80) } : {}),
    };
    await userRepo.saveState(userId, { ...user.state_obj, watch: next });
    return next;
  },

  async applyBatch(userId: string, events: readonly WatchEvent[], opts?: { date?: string; dayKey?: string }) {
    const ordered = reconcileWatchEvents(events);
    let lastDate = opts?.date;
    let lastDayKey = opts?.dayKey;

    for (const ev of ordered) {
      if (ev.type === 'warmup') {
        lastDate = ev.date;
        lastDayKey = ev.day_key;
        await sessionService.saveWarmup(userId, {
          date: ev.date,
          day_key: ev.day_key,
          run_id: ev.run_id,
          change: { state: ev.state },
        });
      } else if (ev.type === 'swap') {
        await planService.lightEdit(userId, {
          type: 'swap',
          ex_id: ev.from_ex_id,
          to: ev.to_ex_id,
          permanent: ev.permanent,
        });
      } else if (ev.type === 'undo') {
        lastDate = ev.date;
        lastDayKey = ev.day_key;
        await sessionService.undo(userId, {
          date: ev.date,
          day_key: ev.day_key,
          run_id: ev.run_id,
          id: ev.id,
        });
      } else if (ev.type === 'set') {
        lastDate = ev.date;
        lastDayKey = ev.day_key;
        await sessionService.saveSet(userId, {
          date: ev.date,
          day_key: ev.day_key,
          run_id: ev.run_id,
          set: {
            ...ev.set,
            effort_reported: ev.set.effort_reported ?? false,
            source: ev.set.source ?? 'watch',
          },
        });
      } else if (ev.type === 'close') {
        lastDate = ev.date;
        lastDayKey = ev.day_key;
        await sessionService.close(userId, {
          date: ev.date,
          day_key: ev.day_key,
          run_id: ev.run_id,
        });
      }
    }

    return this.getState(userId, { date: lastDate, dayKey: lastDayKey });
  },

  async previewFitImport(
    userId: string,
    bytes: Uint8Array,
    opts?: { date?: string; dayKey?: string },
  ): Promise<WatchImportSummary> {
    const { snapshot } = await this.getState(userId, opts);
    try {
      return parseFitActivity(bytes, snapshot);
    } catch (e) {
      throw new AppError('invalid_fit', e instanceof Error ? e.message : 'Archivo inválido.', 400);
    }
  },

  async confirmImport(
    userId: string,
    input: {
      date: string;
      day_key: string;
      run_id: string;
      bytes_base64: string;
      selections: { id: string; ex_id: string }[];
    },
  ) {
    const preview = await this.previewFitImport(userId, Buffer.from(input.bytes_base64, 'base64'), {
      date: input.date,
      dayKey: input.day_key,
    });
    const chosen = new Map(input.selections.map((s) => [s.id, s.ex_id]));
    const sets = preview.measurements
      .filter((m) => chosen.has(m.id))
      .map((m) => ({
        ...m,
        ex_id: chosen.get(m.id)!,
        set_idx: 1,
        revision: 1,
        source: 'watch_import' as const,
        confirmed: true,
        effort_reported: false,
        rir: 0,
        pain: 0 as const,
        tech: 4 as const,
      }));
    if (!sets.length || sets.length !== input.selections.length)
      throw new AppError('fit_selection', 'Selecciona series reales sin repetir.', 400);
    return sessionService.importMeasured(userId, { ...input, activity: preview.activity_id, sets });
  },
};
