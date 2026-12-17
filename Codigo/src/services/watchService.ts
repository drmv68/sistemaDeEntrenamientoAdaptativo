import 'server-only';
import { todayBogota } from '@/lib/calendar';
import { AppError } from '@/lib/http';
import {
  buildFitWorkout,
  buildIntervalsText,
  parseFitActivity,
  reconcileWatchEvents,
  toWatchSnapshot,
} from '@/engines';
import { sessionKey } from '@/engines/WatchSyncEngine';
import { sessionService } from '@/services/sessionService';
import { userRepo } from '@/services/userRepo';
import type { WatchEvent, WatchImportSummary, WatchPrefs, WatchSessionSnapshot } from '@/types/contracts';

type SetEvent = Extract<WatchEvent, { type: 'set' }>;
function watchMeasurement(userId: string, ev: SetEvent) {
  if (sessionKey(userId, ev) !== ev.session_id)
    throw new AppError('wrong_session', 'Revisa el turno del reloj.', 409);
  if (!ev.confirmed || (!ev.set.revision && todayBogota(new Date(ev.set.done_at)) !== ev.date))
    throw new AppError('unverified', 'Confirma la serie y revisa la fecha del reloj.', 400);
  return {
    ...ev.set,
    source: 'watch' as const,
    tech: null,
    pain: null,
    confidence_level: 'watch_confirmed' as const,
    event_id: ev.event_id,
    device_id: ev.device_id,
    effort_reported: ev.set.effort_reported ?? false,
  };
}

const DEFAULT_WATCH_PREFS: WatchPrefs = {
  platform: 'apple',
  auto_sync: true,
};

export const watchService = {
  async getState(userId: string, opts?: { date?: string; dayKey?: string }) {
    const session = await sessionService.getToday(userId, opts);
    const snapshot: WatchSessionSnapshot = toWatchSnapshot(session);
    snapshot.session_id = sessionKey(userId, snapshot);
    const prefs: WatchPrefs = session.watch ?? DEFAULT_WATCH_PREFS;
    return {
      snapshot,
      prefs,
      intervals_text: buildIntervalsText(snapshot),
    };
  },

  async exportFit(userId: string, opts?: { date?: string; dayKey?: string }) {
    const { snapshot } = await this.getState(userId, opts);
    if (
      !snapshot.editable ||
      snapshot.closed ||
      !snapshot.exercises.some((e) => e.done.length < e.target_sets)
    )
      throw new AppError('finished', 'No quedan series pendientes para exportar.', 409);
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
    };
    await userRepo.saveState(userId, { ...user.state_obj, watch: next });
    return next;
  },

  async applyEvent(userId: string, ev: WatchEvent) {
    if (sessionKey(userId, ev) !== ev.session_id)
      throw new AppError('wrong_session', 'El evento es de otra cuenta o turno.', 409);
    const scope = { date: ev.date, run_id: ev.run_id, day_key: ev.day_key };
    switch (ev.type) {
      case 'warmup':
        return sessionService.saveWarmup(userId, {
          ...scope,
          change: { state: ev.state },
          revision: ev.revision,
        });
      case 'swap':
        return sessionService.switchEquipment(userId, {
          ...scope,
          from: ev.from_ex_id,
          to: ev.to_ex_id,
          revision: ev.revision,
        });
      case 'undo':
        return sessionService.undo(userId, { ...scope, id: ev.id, revision: ev.revision });
      case 'close':
        return sessionService.close(userId, { ...scope, revision: ev.revision });
      case 'set':
        return sessionService.saveSet(userId, { ...scope, set: watchMeasurement(userId, ev) });
    }
  },

  async applyBatch(userId: string, events: readonly WatchEvent[]) {
    const blocked = new Set<string>(),
      receipts = [];
    const ordered = reconcileWatchEvents(events);
    for (let i = 0; i < ordered.length; i++) {
      const ev = ordered[i]!;
      // Agrupar únicamente altas contiguas. Si cambió una posición, resolver cada una por separado.
      if (ev.type === 'set' && !ev.set.revision) {
        const group = [ev];
        for (const next of ordered.slice(i + 1, i + 20)) {
          if (
            next.type !== 'set' ||
            next.set.revision ||
            next.session_id !== ev.session_id ||
            next.device_id !== ev.device_id ||
            next.set.ex_id !== ev.set.ex_id ||
            next.set.set_idx !== ev.set.set_idx + group.length
          )
            break;
          group.push(next);
        }
        if (group.length > 1) {
          try {
            const [head, ...following] = group.map((entry) => watchMeasurement(userId, entry));
            await sessionService.saveSet(
              userId,
              { day_key: ev.day_key, date: ev.date, run_id: ev.run_id, set: head! },
              following,
            );
            for (const { session_id, event_id, device_id } of group)
              receipts.push({ session_id, event_id, device_id, ok: true });
            i += group.length - 1;
            continue;
          } catch (error) {
            if (!(error instanceof AppError) || error.status >= 500) throw error;
          }
        }
      }
      const ref = { event_id: ev.event_id, session_id: ev.session_id, device_id: ev.device_id };
      try {
        if (blocked.has(ev.session_id) && ev.type === 'close')
          throw new AppError('incomplete', 'Resuelve las series pendientes antes del cierre.', 409);
        await this.applyEvent(userId, ev);
        receipts.push({ ...ref, ok: true });
      } catch (error) {
        blocked.add(ev.session_id);
        const reason =
          error instanceof AppError ? error : new AppError('retry', 'Reintenta la sincronización.', 503);
        receipts.push({
          ...ref,
          ok: false,
          status: reason.status,
          code: reason.code,
          message: reason.message,
        });
      }
    }
    return { receipts };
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
        pain: null,
        tech: null,
        confidence_level: 'import_confirmed' as const,
      }));
    if (!sets.length || sets.length !== input.selections.length)
      throw new AppError('fit_selection', 'Selecciona series reales sin repetir.', 400);
    return sessionService.importMeasured(userId, { ...input, activity: preview.activity_id, sets });
  },
};
