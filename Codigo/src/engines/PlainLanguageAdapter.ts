import type { Exercise, ExerciseMemory, PlanItem, Technique } from '@/types/contracts';

const TECH_SIMPLE: Record<Technique, string> = {
  normal: '',
  myo_reps: 'Una serie larga, 5 respiraciones y mini-series de 3 a 5.',
  rest_pause: 'Al terminar, descansa 15 s y saca unas más.',
  cluster: 'Divide la serie en bloques cortos con 15-20 s de pausa.',
  drop_set: 'Al terminar baja ~25% el peso y sigue sin descanso.',
  stretched_partials: 'Al final haz medias repeticiones en la parte más estirada.',
};

export class PlainLanguageAdapter {
  static reserve(n: number) {
    if (n <= 0) return 'Sin repeticiones en reserva';
    const count = Number.isInteger(n) ? String(n) : Math.floor(n) + '–' + Math.ceil(n);
    return count + (n === 1 ? ' repetición' : ' repeticiones') + ' en reserva';
  }

  static rir(n: number): string {
    if (n <= 0) return 'Hasta que no salga otra repetición limpia.';
    return `Para cuando sientas que te quedan ${n}.`;
  }

  static tempo(tempo: string | null): string {
    if (!tempo) return '';
    const parts = tempo.split('-').map((p) => p.trim());
    if (parts.length < 3) return '';
    const [down, pause, up] = parts;
    const pText = pause && pause !== '0' ? `, pausa ${pause} s abajo` : '';
    return `Baja en ${down} s${pText}, sube en ${up} s`;
  }

  static technique(tech: Technique): string {
    return TECH_SIMPLE[tech] ?? '';
  }

  static layer1(item: PlanItem, exercise: Exercise): string {
    const tip = exercise.meta_obj.simple_tip;
    const tech = this.technique(item.technique);
    return tech ? `${tip} ${tech}` : tip;
  }

  static layer2(item: PlanItem, exercise: Exercise, mem?: ExerciseMemory): { tech: string; science: string } {
    const parts = [`RIR ${item.rir}`];
    if (item.tempo) parts.push(`Tempo ${item.tempo}`);
    if (item.technique !== 'normal') parts.push(item.technique.replace('_', ' '));
    if (mem) parts.push(`e1RM ${mem.e1rm} kg`);
    return {
      tech: parts.join(' · '),
      science: exercise.meta_obj.tech_science,
    };
  }
}
