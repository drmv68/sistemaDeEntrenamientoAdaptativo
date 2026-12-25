// Vista lateral. Cabeza, hombro, codo, mano, cadera, rodilla, tobillo y punta.
// En los apoyos asimétricos se dibuja también el lado opuesto.
type Point = [number,number];
export type Pose = [Point,Point,Point,Point,Point,Point,Point,Point,Point?,Point?,Point?,Point?,Point?];
const table: Pose = [[48,62],[65,57],[65,84],[65,111],[121,57],[121,108],[159,110],[170,110]];
const standing: Pose = [[91,15],[91,30],[91,49],[91,66],[91,64],[91,86],[91,109],[79,110]];
const supine: Pose = [[26,100],[44,104],[67,108],[87,110],[97,104],[128,72],[149,108],[163,110]];
const plank: Pose = [[32,58],[50,57],[50,84],[50,111],[101,74],[136,86],[170,99],[165,111]];
const seat: Pose = [[81,24],[81,41],[82,61],[82,79],[81,78],[116,78],[116,109],[130,110]];
export type Illustration = {group:string;alias?:string;name:string;query:string;start:Pose;end:Pose;cue:string;seat?:boolean;weights?:boolean};
export const poses: Illustration[] = [
  {group:'Casa',name:'Sentarse y levantarse de una silla',query:'chair squat',start:seat,
    end:[[116,15],[116,30],[133,30],[150,30],[116,64],[116,86],[116,109],[130,110]],
    seat:true,cue:'En una silla estable sin ruedas, apoya los pies. Inclínate un poco hacia delante, ponte de pie y vuelve a sentarte despacio.'},
  {group:'Yoga',alias:'Perro boca abajo',name:'Elevar la cadera en V desde el suelo',query:'downward facing dog',start:table,
    end:[[62,81],[66,62],[48,87],[28,111],[102,24],[130,62],[154,103],[140,111]],
    cue:'Desde cuatro apoyos, eleva la cadera hacia atrás. Flexiona un poco las rodillas si lo necesitas.'},
  {group:'Yoga',alias:'Postura del niño',name:'De rodillas, llevar la cadera a los talones',query:'child pose',start:table,
    end:[[64,96],[81,89],[53,103],[24,111],[137,92],[105,109],[151,110],[162,110]],
    cue:'Acerca la cadera a los talones y alarga los brazos hacia delante sin forzar el recorrido.'},
  {group:'Yoga',name:'Postura de la silla',query:'chair pose',start:standing,
    end:[[86,27],[91,42],[77,26],[62,10],[109,76],[81,89],[91,109],[78,110]],
    cue:'Lleva la cadera atrás como si fueras a sentarte. Mantén los pies apoyados y eleva los brazos.'},
  {group:'Pilates',alias:'Puente de hombros',name:'Boca arriba, subir y bajar la cadera',query:'shoulder bridge',start:supine,
    end:[[26,100],[44,104],[67,108],[87,110],[93,78],[135,64],[149,108],[163,110]],
    cue:'Con los pies apoyados, sube la pelvis de forma gradual. Haz una pausa y baja con control.'},
  {group:'Pilates',alias:'Toques de punta',name:'Boca arriba, tocar el suelo con un pie y luego el otro',query:'pilates toe taps',
    start:[[26,100],[44,104],[67,108],[87,110],[97,104],[97,64],[137,64],[150,64]],
    end:[[26,100],[44,104],[67,108],[87,110],[97,104],[124,74],[151,103],[161,111],[97,64],[137,64],[150,64]],
    cue:'Desde las rodillas elevadas, baja un pie hasta rozar el suelo. Alterna sin balancear la pelvis.'},
  {group:'Pilates',alias:'Extensión en cuadrupedia',name:'En cuatro apoyos, estirar brazo y pierna contraria',query:'bird dog',start:table,
    end:[[48,62],[65,57],[41,57],[15,57],[121,57],[151,57],[178,57],[187,57],[121,108],[159,110],[170,110],[65,84],[65,111]],
    cue:'Estira un brazo y la pierna contraria. Vuelve al centro y cambia de lado.'},
  {group:'Peso corporal',name:'Sentadilla libre',query:'bodyweight squat',start:standing,
    end:[[85,40],[94,54],[75,55],[56,55],[112,86],[79,86],[91,109],[78,110]],
    cue:'Baja la cadera manteniendo los pies apoyados. Empuja el suelo para volver a subir.'},
  {group:'Peso corporal',name:'Flexión de brazos',query:'push up',start:plank,
    end:[[22,93],[40,92],[65,85],[50,111],[96,95],[133,98],[170,99],[165,111]],
    cue:'Mantén el cuerpo alineado. Flexiona los codos y empuja para volver al inicio.'},
  {group:'Peso corporal',name:'Elevación de talones',query:'bodyweight calf raise',start:standing,
    end:[[91,9],[91,24],[91,43],[91,60],[91,58],[91,80],[91,103],[79,110]],
    cue:'Eleva los talones sin rebotes. Desciende despacio y usa un apoyo si lo necesitas.'},
  {group:'Fuerza',name:'Gemelo sentado',query:'seated calf raise',start:seat,seat:true,
    end:[[81,24],[81,41],[82,61],[82,79],[81,78],[116,70],[116,101],[130,110]],cue:'Vista lateral del movimiento. Sube y baja los talones sin levantar las puntas.'},
  {group:'Fuerza',name:'Extensión de piernas',query:'leg extension',start:seat,seat:true,
    end:[[81,24],[81,41],[82,61],[82,79],[81,78],[116,78],[147,78],[158,70]],cue:'Mantén la cadera apoyada mientras extiendes las rodillas.'},
  {group:'Fuerza',name:'Press sentado',query:'seated dumbbell shoulder press',seat:true,weights:true,
    start:[[81,35],[81,50],[91,66],[100,47],[81,87],[116,87],[116,109],[130,110]],
    end:[[81,35],[81,50],[85,31],[86,11],[81,87],[116,87],[116,109],[130,110]],
    cue:'Eleva las mancuernas sobre los hombros y vuelve a la posición inicial.'},
  {group:'Fuerza',name:'Curl martillo',query:'hammer curl',weights:true,start:standing,
    end:[[91,15],[91,30],[91,49],[77,37],[91,64],[91,86],[91,109],[79,110]],
    cue:'Mantén los codos cerca del cuerpo y las palmas enfrentadas.'},
];
export function poseFor(query?:string) {
  const key = query?.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[-_]/g,' ').trim();
  if (!key) return;
  return poses.find(p=>p.query===key || p.alias?.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()===key || p.name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()===key);
}
