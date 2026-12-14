MODULO: src/ui/ — componentes visuales (React client). Reglas comunes:
- Props tipadas con interface en el mismo archivo. Sin fetch (excepto hooks/useApi usado por features).
- Animar solo transform/opacity (150-250 ms, ease-out). Respetar prefers-reduced-motion.
- Objetivos tactiles >= 44 px. Textos desde config/copy.ts. Colores desde tokens/theme.ts.
- Limpieza obligatoria en useEffect (intervals, listeners, AbortController).
Subcarpetas tienen su README propio. Orden de construccion: tokens → hooks → primitives → disclosure → visuals → features.
