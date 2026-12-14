MODULO: ui/primitives/ — F2. Atomos sin logica de negocio.
Button.tsx: variants primary|ghost|danger, size md|lg, loading (spinner), full width opcional, press scale .97.
Card.tsx: contenedor card + border 1px + radius md; prop `state` pinta borde izquierdo de 2px con color de estado.
NumberStepper.tsx: {value, step, min, max, unit, onChange} botones -/+ grandes, valor centrado tabular-nums,
  mantener presionado repite (cada 120 ms tras 400 ms). Nunca abre teclado. Vibra tap.
StatusPill.tsx: {status:Readiness|'rest'} → emoji + texto de copy.ts ("🔥 On Fire", "⚡ Solido", "🪫 Cansado").
ProgressRing.tsx: SVG circulo {value 0..1, size, color}; stroke-dashoffset con transicion.
Skeleton.tsx: bloques grises con shimmer CSS (para carga).
BottomNav.tsx: 3 tabs (Hoy, Progreso, Planes) iconos SVG inline + label, activo con color solid,
  safe-area-inset-bottom.
HelpDot.tsx: boton "(?)" pequeño 24px (area tactil 44px) con aria-label "Ver detalle tecnico".
