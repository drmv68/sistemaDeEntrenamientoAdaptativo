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
  perf: readonly ReadinessPerfSample[];
}

export interface ReadinessOutput {
  score: number;
  status: Readiness;
}

export class ReadinessEngine extends BaseEngine<Record<string, never>, ReadinessInput, ReadinessOutput> {
  constructor() {
    super({});
  }

  compute({ checkin, perf }: ReadinessInput): ReadinessOutput {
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
        return (p.session_e1rm - p.ewma_prev) / denom;
      });
      perfScore = clamp(0.5 + mean(zs) / Z_SCALE, 0, 1);
    }

    const score = roundTo(READINESS_MIX.recovery * recovery + READINESS_MIX.performance * perfScore, 0.001);
    const status: Readiness =
      score >= READINESS_CUT.fire ? 'fire' : score >= READINESS_CUT.solid ? 'solid' : 'tired';

    return { score, status };
  }
}
