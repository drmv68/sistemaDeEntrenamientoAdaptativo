import {
  READINESS_CUT,
  READINESS_MIX,
  READINESS_W,
  SD_FLOOR_RATIO,
  SLEEP_TARGET_H,
  Z_SCALE,
} from '@/config/constants';
import type { CheckIn, Readiness } from '@/types/contracts';
import { validPain } from './evidence';
import { BaseEngine } from './BaseEngine';
import { clamp, mean, roundTo } from './math';

export interface ReadinessPerfSample {
  session_e1rm: number;
  ewma_prev: number;
  sd: number;
}

export interface ReadinessInput {
  checkin: CheckIn;
  reported?: boolean;
  perf: readonly ReadinessPerfSample[];
}

export interface ReadinessOutput {
  score: number;
  status: Readiness;
}

export function protectToday(check: CheckIn) {
  return check.sleep_h < 6 || check.energy <= 2 || (validPain(check.pain) && check.pain >= 2);
}

export class ReadinessEngine extends BaseEngine<Record<string, never>, ReadinessInput, ReadinessOutput> {
  constructor() {
    super({});
  }

  compute({ checkin, perf, reported = true }: ReadinessInput): ReadinessOutput {
    const sleepNorm = clamp(checkin.sleep_h / SLEEP_TARGET_H, 0, 1);
    const energyNorm = clamp(checkin.energy / 5, 0, 1);
    const painNorm = validPain(checkin.pain) ? clamp(1 - checkin.pain / 3, 0, 1) : null;

    const measured = READINESS_W.sleep * sleepNorm + READINESS_W.energy * energyNorm;
    const recovery =
      painNorm === null
        ? measured / (READINESS_W.sleep + READINESS_W.energy)
        : measured + READINESS_W.pain * painNorm;

    let perfScore = 0.5;
    if (perf.length > 0) {
      const zs = perf.map((p) => {
        const denom = Math.max(p.sd, p.ewma_prev * SD_FLOOR_RATIO, 0.1);
        // Una marca extrema no puede compensar todo el resto de la sesión.
        return clamp((p.session_e1rm - p.ewma_prev) / denom, -Z_SCALE / 2, Z_SCALE / 2);
      });
      perfScore = clamp(0.5 + mean(zs) / Z_SCALE, 0, 1);
    }

    // Sin chequeo, el sueño y la energía precargados no son evidencia.
    const score = roundTo(READINESS_MIX.recovery * (reported ? recovery : 0.5) + READINESS_MIX.performance * perfScore, 0.001);
    const status: Readiness =
      reported && protectToday(checkin) ? 'tired' :
      reported && score >= READINESS_CUT.fire && checkin.pain === 0 ? 'fire' :
      score >= READINESS_CUT.solid ? 'solid' : 'tired';

    return { score, status };
  }
}
