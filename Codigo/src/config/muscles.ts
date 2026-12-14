// Lista fija de músculos. El orden importa: se usa en matrices y en el mapa corporal.
export const MUSCLE_IDS = [
  'pecho_sup', 'pecho_medio', 'dorsal', 'espalda_media', 'trapecio',
  'delt_ant', 'delt_lat', 'delt_post', 'biceps', 'triceps', 'antebrazo',
  'core', 'gluteo', 'cuadriceps', 'isquios', 'aductores', 'abductores', 'gemelos',
] as const;

export type MuscleId = (typeof MUSCLE_IDS)[number];

export const MUSCLE_LABEL: Record<MuscleId, string> = {
  pecho_sup: 'Pecho alto',
  pecho_medio: 'Pecho',
  dorsal: 'Dorsales',
  espalda_media: 'Espalda media',
  trapecio: 'Trapecio',
  delt_ant: 'Hombro frontal',
  delt_lat: 'Hombro lateral',
  delt_post: 'Hombro trasero',
  biceps: 'Bíceps',
  triceps: 'Tríceps',
  antebrazo: 'Antebrazo',
  core: 'Abdomen',
  gluteo: 'Glúteos',
  cuadriceps: 'Cuádriceps',
  isquios: 'Femorales',
  aductores: 'Aductores',
  abductores: 'Abductores',
  gemelos: 'Pantorrillas',
};

export const MUSCLE_VIEW: Record<MuscleId, 'front' | 'back'> = {
  pecho_sup: 'front', pecho_medio: 'front', dorsal: 'back', espalda_media: 'back',
  trapecio: 'back', delt_ant: 'front', delt_lat: 'front', delt_post: 'back',
  biceps: 'front', triceps: 'back', antebrazo: 'front', core: 'front', gluteo: 'back',
  cuadriceps: 'front', isquios: 'back', aductores: 'front', abductores: 'back', gemelos: 'back',
};

export const isMuscleId = (v: string): v is MuscleId =>
  (MUSCLE_IDS as readonly string[]).includes(v);
