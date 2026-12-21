const images: Record<string, string> = {
  'incline dumbbell press': 'Incline_Dumbbell_Press',
  'chest press machine': 'Machine_Bench_Press',
  'cable fly': 'Cable_Crossover',
  'lat pulldown': 'Wide-Grip_Lat_Pulldown',
  'seated cable row': 'Seated_Cable_Rows',
  'one arm dumbbell row': 'One-Arm_Dumbbell_Row',
  'cable pullover': 'Straight-Arm_Pulldown',
  'dumbbell shrug': 'Dumbbell_Shrug',
  'overhead cable triceps extension': 'Cable_Rope_Overhead_Triceps_Extension',
  'cable pushdown': 'Triceps_Pushdown',
  'incline dumbbell curl': 'Incline_Dumbbell_Curl',
  'preacher curl': 'Preacher_Curl',
  'hammer curl': 'Hammer_Curls',
  'wrist curl': 'Seated_Dumbbell_Palms-Up_Wrist_Curl',
  'cable lateral raise': 'Cable_Seated_Lateral_Raise',
  'dumbbell lateral raise': 'Side_Lateral_Raise',
  'reverse pec deck': 'Reverse_Machine_Flyes',
  'machine shoulder press': 'Machine_Shoulder_Military_Press',
  'hack squat': 'Hack_Squat',
  'leg press': 'Leg_Press',
  'leg extension': 'Leg_Extensions',
  'romanian deadlift': 'Romanian_Deadlift',
  'seated leg curl': 'Seated_Leg_Curl',
  'hip thrust': 'Barbell_Hip_Thrust',
  'hip adduction machine': 'Thigh_Adductor',
  'hip abduction machine': 'Thigh_Abductor',
  'calf press on leg press': 'Calf_Press_On_The_Leg_Press_Machine',
  'standing calf raise': 'Standing_Calf_Raises',
  'assisted pull up': 'Band_Assisted_Pull-Up',
  'assisted dip': 'Dip_Machine',
  'cable crunch': 'Cable_Crunch',
};
const variants: Record<string, string> = {
  'assisted pull up': 'Variante con banda',
  'assisted dip': 'Variante en máquina de empuje sentada',
  'cable lateral raise': 'Variante sentada',
  'cable pushdown': 'Variante a dos manos',
};
export function demoFor(query?: string) {
  const key = query?.trim().toLowerCase() ?? '';
  if (!Object.hasOwn(images, key)) return null;
  return {
    url: '/ejercicios/' + images[key] + '.svg',
    variant: Object.hasOwn(variants, key) ? variants[key] : undefined,
  };
}
export function sameMovement(query: string, name: string) {
  const normalize = (s: string) =>
    s.toLowerCase().replace(/[-_]/g, ' ').trim().split(/\s+/).sort().join(' ');
  return normalize(query) === normalize(name);
}
