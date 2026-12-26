import { illustrationFor } from './illustrations';
import { poseFor } from './poseLibrary';
import { demoFor } from './exerciseDemo';
import { sketchFor } from './movementSketches';

const homeArt = new Map(
  Object.entries({
    vit_alas: 'wall-slides',
    vit_extension: 'seated-knee-extension',
    vit_w: 'prone-w-raise',
    vit_arco: 'reverse-snow-angels',
    vit_sitio: 'marching-in-place',
    vit_abre: 'step-jack',
    vit_lateral: 'side-lying-leg-raise',
    vit_boxeo: 'shadow-boxing',
    vit_bisagra: 'bodyweight-good-mornings',
    vit_pausa: 'bodyweight-squat',
  }),
);
const gymArt = new Map(
  Object.entries({
    hip_thrust: 'smith-machine-hip-thrust',
    elevacion_piernas: 'captains-chair-knee-raise',
  }),
);

// Resolver por variante efectiva. El músculo o el ejercicio original no identifican la técnica.
export function guideVisual(id: string, home: boolean, query?: string) {
  const sketch = sketchFor(id, home);
  const pose = poseFor(query);
  const key = (home ? homeArt : gymArt).get(id) ?? query;
  const art = illustrationFor(key ?? pose?.query);
  const photo = home ? null : demoFor(query);
  return { sketch, art, pose, photo: photo?.variant ? null : photo };
}
