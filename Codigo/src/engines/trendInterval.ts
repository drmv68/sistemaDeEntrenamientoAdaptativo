// Regresión ponderada. Intervalo bilateral del 80 % (t de Student, n−2 grados).
// Para muestras mayores se redondea hacia un intervalo más conservador.
// t.ppf(0.90, df), para 1 a 30 grados de libertad.
const critical = [Infinity,
  3.0776835, 1.8856181, 1.6377444, 1.5332063, 1.4758840,
  1.4397557, 1.4149239, 1.3968153, 1.3830287, 1.3721836,
  1.3634303, 1.3562173, 1.3501713, 1.3450304, 1.3406056,
  1.3367572, 1.3333794, 1.3303909, 1.3277282, 1.3253407,
  1.3231879, 1.3212367, 1.3194602, 1.3178359, 1.3163451,
  1.3149719, 1.3137029, 1.3125268, 1.3114336, 1.3104150,
];
export function trendInterval(points: readonly {x:number; y:number; weight:number}[]) {
  const n = points.length;
  if (n < 3) return null;
  let sum = 0, sx = 0, sy = 0;
  for (const {x,y,weight} of points) {
    if (![x,y,weight].every(Number.isFinite) || weight <= 0) return null;
    sum += weight;
    sx += weight*x;
    sy += weight*y;
  }
  const mx = sx/sum, my = sy/sum;
  let xx = 0, xy = 0;
  for (const {x,y,weight} of points) {
    xx += weight*(x-mx)**2;
    xy += weight*(x-mx)*(y-my);
  }
  if (!(xx > 0)) return null;
  const slope = xy/xx;
  const rss = points.reduce((s,p)=>s+p.weight*(p.y-my-slope*(p.x-mx))**2,0);
  const df = n-2;
  const t = critical[df] ?? critical[30]!;
  const margin = t*Math.sqrt(rss/df/xx);
  return {slope, margin, low:slope-margin, high:slope+margin};
}
