import type { StrengthSeries } from '@/types/contracts';

// La gráfica y el cambio mostrado usan los mismos días que el análisis.
// El historial original sigue disponible, con las pruebas y las sesiones parciales.
export function comparableSeries(series: StrengthSeries): StrengthSeries {
  const points = series.points.filter(p => !p.partial && !p.test && Number.isFinite(p.e1rm)
    && p.e1rm > 0 && Number.isFinite(Date.parse(p.date)));
  const project = points.length >= 4 && !series.pending && points.at(-1) === series.points.at(-1);
  return { ...series, points, projection: project ? series.projection : [] };
}
