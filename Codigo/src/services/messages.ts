import { todayBogota } from '@/lib/calendar';
import { createHash } from 'node:crypto';

// Una fila por día. El título sirve también en pantallas pequeñas.
const bank = [
 ['Entreno para seguir diciendo que sí','A esa caminata que sale de repente, al paseo que se alarga y al partido que nadie tenía planeado. Quiero tener energía para decir que sí cuando llegue la invitación.'],
 ['Hoy también cuento conmigo','He reservado tiempo para muchas personas esta semana. Hoy cumplo la cita que hice conmigo y me regalo un rato para moverme.'],
 ['Quiero llegar con ganas al final del día','Me gusta imaginar que, después de todas mis obligaciones, todavía me quedan ganas de salir, conversar y disfrutar de la gente que quiero. Por eso estoy aquí.'],
 ['Un paso más para mis próximos viajes','Pienso en una calle empinada, una plaza desconocida y un café al otro lado de la ciudad. Estoy entrenando para disfrutar también del camino.'],
 ['Mi fuerza también vive en casa','Cuando llevo las compras o muevo una silla, uso lo que practico aquí. Me gusta encontrar pequeñas pruebas de mi avance en un día cualquiera.'],
 ['Me regalo un rato sin afán','Por unos minutos puedo dejar quietas las preocupaciones. Voy a concentrarme en cómo me muevo y disfrutar de tener este espacio para mí.'],
 ['Quiero compartir muchos paseos más','Hay conversaciones que solo aparecen caminando al lado de alguien. Hoy entreno pensando en todas las que todavía nos esperan.'],
 ['La constancia empieza con la primera serie','No tengo que resolver toda la semana esta mañana. Me basta con empezar por lo que tengo delante y escuchar cómo me siento.'],
 ['Mi ritmo también merece respeto','Hay días en que avanzo despacio. Puedo ajustar el esfuerzo y seguir sintiéndome orgulloso del cuidado que me doy.'],
 ['Hoy construyo un recuerdo para mañana','Me imagino mirando atrás y recordando el día en que decidí empezar. Quiero poder sonreír al pensar que seguí volviendo.'],
 ['Quiero bailar hasta la última canción','A veces mi motivación cabe en una fiesta familiar. Quiero levantarme de la silla cuando suene esa canción que todos conocemos.'],
 ['Un poquito mejor en algo pequeño','Hoy puedo cuidar la postura, hacer el movimiento con más calma o descansar lo necesario. También hay progreso en los detalles.'],
 ['Tengo planes para muchos años','Todavía hay lugares por conocer y domingos para compartir. Me hace ilusión pensar que este rato de hoy forma parte de esos planes.'],
 ['Empiezo desde donde estoy','No tengo que volver a ser quien era hace años para empezar. Con el cuerpo que tengo hoy también puedo aprender y avanzar.'],
 ['Celebro lo que ya puedo hacer','Antes de pensar en lo que falta, voy a recordar algo que ahora hago con más facilidad. Ese cambio también merece que lo reconozca.'],
 ['Hoy entreno para disfrutar el domingo','Me gusta la idea de caminar después del almuerzo, jugar un rato y quedarme conversando. Quiero que me alcance la energía para todo eso.'],
 ['Me doy permiso de aprender','Un movimiento nuevo puede sentirse extraño al principio. Voy a probarlo sin apuro y a celebrar cuando empiece a resultarme familiar.'],
 ['Mi compromiso cabe en este momento','Cuando el día se llena de pendientes, vuelvo a lo sencillo. Aquí estoy, listo para dedicarme unos minutos de atención.'],
 ['Estoy cuidando a quien seré mañana','A veces me pregunto qué agradeceré dentro de unos años. Creo que uno de esos regalos será haber encontrado una forma de moverme que disfruto.'],
 ['Hoy quiero terminar con una sonrisa','Voy a elegir un ritmo que me deje satisfecho y con ganas de volver. Quiero que entrenar se convierta en un momento esperado del día.'],
 ['Cada escalón tiene su historia','Subir unas escaleras para visitar a alguien parece algo pequeño. Para mí también es una razón bonita para seguir fortaleciendo las piernas.'],
 ['Una pausa también es parte del camino','Puedo respirar, tomarme un momento y volver cuando esté listo. Darme el tiempo que necesito es una forma de cumplir conmigo.'],
 ['Tengo tiempo para una buena repetición','Hoy voy a prestar atención al recorrido completo de cada movimiento. Quiero conocer mejor mi cuerpo mientras lo entreno.'],
 ['Que mi ejemplo nazca de lo cotidiano','Tal vez alguien que quiero me vea empezar y se anime a acompañarme. Me gustaría compartir este hábito sin tener que dar un discurso.'],
 ['Hoy me acompaña mi gente','Pienso en quienes han celebrado mis pequeños logros. Aunque hoy entrene a solas, puedo llevar conmigo ese cariño.'],
 ['Me preparo para la próxima aventura','Una excursión puede empezar mucho antes de empacar la maleta. Para mí empieza hoy, con los pies firmes y la ilusión de salir.'],
 ['Quiero conservar mi curiosidad','Todavía me entusiasma descubrir de qué soy capaz. Hoy voy a observar qué se siente diferente frente a la última vez.'],
 ['Un día difícil también admite algo bueno','Aunque las cosas no hayan salido como esperaba, todavía puedo regalarme un momento agradable. Empiezo con calma y decido cómo seguir.'],
 ['Hoy elijo volver','Si dejé pasar unos días, puedo retomar sin cobrarme deudas. Me alegra tener otra oportunidad para empezar a mi ritmo.'],
 ['Me gusta sentirme capaz','Abrir una puerta pesada, levantar una maleta o ponerme de pie con confianza son pequeñas alegrías. Hoy entreno pensando en ellas.'],
 ['La fuerza también sirve para abrazar','Quiero seguir recibiendo a los míos con esos abrazos largos que dicen tanto. Me gusta tener un motivo tan sencillo para cuidarme.'],
 ['Cada semana conozco mejor mi cuerpo','Voy aprendiendo qué movimientos disfruto y cuándo me conviene bajar el ritmo. Ese conocimiento me acompaña mucho después de terminar.'],
 ['Hoy entreno para un día cualquiera','Pienso en salir por el pan, pasear por el barrio y volver tranquilo. La vida que me gusta también está hecha de esas cosas pequeñas.'],
 ['El mejor horario es el que puedo cumplir','Reservé este momento porque mi bienestar merece un lugar en la agenda. Si hoy necesito moverlo, buscaré otro espacio con calma.'],
 ['El camino de vuelta también cuenta','Cuando salgo a caminar me gusta poder tomar la ruta larga de regreso. Hoy me preparo para seguir teniendo esa opción.'],
 ['Voy a disfrutar de lo que estoy haciendo','Puedo abrir la ventana, buscar un rincón cómodo y empezar. A veces un pequeño detalle hace que todo se sienta más agradable.'],
 ['Hoy me trato como a un buen amigo','Si alguien querido estuviera empezando, le tendría paciencia. Hoy voy a regalarme esa misma manera de hablarme.'],
 ['Mis avances tienen su propio calendario','Algunos cambios llegan sin hacer ruido. Puede que un día me sorprenda haciendo con naturalidad lo que antes me costaba.'],
 ['Quiero seguir jugando','Me encanta cuando un paseo termina en un juego improvisado. Entreno para poder entrar en la diversión cuando aparezca la oportunidad.'],
 ['Mi punto de partida ya quedó atrás','Cada vez que regreso traigo algo aprendido. Hoy puedo aprovecharlo para hacer una serie con un poco más de confianza.'],
 ['Cuidarme también es compartir','Cuando saco tiempo para mí, recuerdo lo bien que se siente invitar a alguien a caminar. Tal vez hoy sea un buen día para hacerlo.'],
 ['Hoy pongo atención a mi equilibrio','Al cambiar de dirección o levantarme de una silla coordino muchas partes del cuerpo. Voy a fijarme en esos pequeños gestos que normalmente pasan inadvertidos.'],
 ['Me hace ilusión la próxima caminata','Voy a pensar en un paisaje que quiero volver a ver. Esta sesión es una manera de empezar a acercarme a él.'],
 ['Estoy aprendiendo a ser constante','La semana perfecta puede esperar. Hoy me interesa repetir una acción que me hace bien y dejar preparado el siguiente encuentro conmigo.'],
 ['Un rato para respirar y moverme','A veces llego pensando en mil cosas. Voy a dejar que mi atención vuelva poco a poco al movimiento que estoy haciendo.'],
 ['Quiero seguir haciendo cosas por mí mismo','Disfruto de la libertad de salir, elegir mi camino y ocuparme de mis proyectos. Esa independencia me da una buena razón para entrenar.'],
 ['Estoy presente en mi propia vida','Hoy elijo apartar las distracciones durante unos minutos. Quiero acordarme de este rato por cómo me sentí mientras lo vivía.'],
 ['Mi esfuerzo tiene un propósito cercano','Quizá sea cargar algo entre dos, acompañar a alguien o salir a explorar. Me gusta pensar en las ocasiones en que mi fuerza puede ser útil.'],
 ['Me alegra tener otra oportunidad','Hoy puedo hacer con más calma aquello que ayer se sintió difícil. Cada intento me enseña algo que puedo llevar a la próxima sesión.'],
 ['Voy a reconocer mi trabajo','Cuando termine, quiero detenerme un segundo y reconocer que hice espacio para mí. A veces se me olvida celebrar eso.'],
 ['Mi casa también puede ser mi lugar de entrenamiento','Con un poco de espacio puedo practicar movimientos sencillos. Me gusta descubrir todo lo que puedo hacer sin salir de casa.'],
 ['Hoy quiero moverme con confianza','Voy a elegir un recorrido que pueda controlar de principio a fin. Quiero terminar cada movimiento sintiendo que lo hice con atención.'],
 ['Entreno para seguir haciendo planes','Me gusta cuando una conversación empieza con un “¿y si vamos?”. Hoy me cuido pensando en la próxima vez que escuche esa pregunta.'],
 ['Me llevo una pequeña victoria','Puede ser una repetición más cómoda o simplemente haber empezado. Al terminar voy a elegir algo bueno de esta sesión para recordarlo.'],
 ['Quiero seguir descubriendo lugares a pie','Hay rincones que se conocen mejor caminando despacio. Me ilusiona seguir encontrándolos en mi ciudad y en las que visite.'],
 ['La paciencia también se practica','Hoy puedo repetir un movimiento conocido y notar algo nuevo. A veces avanzar consiste en entender mejor lo que ya hago.'],
 ['Mi energía merece un buen destino','Entre tantas cosas que piden mi atención elegí dedicarle este rato a mi cuerpo. Quiero disfrutar de esa decisión.'],
 ['Hoy pienso en quienes caminan conmigo','Algunas de mis mejores conversaciones han ocurrido sin mirar el reloj. Me preparo para seguir compartiendo esos ratos largos y tranquilos.'],
 ['Voy a terminar a mi manera','Escuchar cómo llegué hoy me ayuda a elegir cómo quiero terminar. Puedo ajustar lo necesario y seguir siendo fiel a mi compromiso.'],
 ['Me emociona lo que todavía puedo aprender','Cuando miro lo recorrido, veo muchos pequeños comienzos. Hoy tengo delante uno más y la posibilidad de disfrutarlo a mi manera.'],
] as const;

const family = [
 'Me hace ilusión que sigamos caminando juntos y hablando de todo un poco.',
 'Te quiero mucho. Me alegra verte sacar tiempo para ti.',
 'Me encantaría que un día de estos salgamos los dos a dar una vuelta sin afán.',
 'Gracias por enseñarme tantas cosas. Hoy quiero acompañarte yo, aunque sea con estas palabras.',
 'Quiero que sigamos haciendo planes en familia, de esos que terminan en una buena historia.',
 'Espero que tú y mamá sigan descubriendo lugares y disfrutando de esos paseos juntos.',
];

// Un mazo por petición para que una agenda completa solo ordene una vez por ciclo.
export function messageCalendar(owner: string, personal = false, createdAt?: string) {
  const epoch = Math.max(Date.UTC(2026, 11, 24), createdAt
    ? Date.parse(todayBogota(new Date(createdAt))) : 0);
  const decks = new Map<number, number[]>();
  function order(n: number) {
    const existing = decks.get(n);
    if (existing) return existing;
    const ids = bank.map((_, i) => ({ i, key: createHash('sha256')
      .update(JSON.stringify([owner, n, i])).digest('hex') }))
      .sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0).map(x => x.i);
    decks.set(n, ids);
    return ids;
  }
  return (date: string) => {
    const day = Math.floor((Date.parse(date + 'T00:00:00Z') - epoch) / 86400000);
    const cycle = Math.floor(day / bank.length);
    const position = day - cycle * bank.length;
    const chosen = order(cycle);
    if (position < 2 && chosen[0] === order(cycle - 1).at(-1)) {
      [chosen[0], chosen[1]] = [chosen[1]!, chosen[0]!];
    }
    const index = chosen[position]!;
    const [title, body] = bank[index]!;
    return { title, body, personal: personal ? family[index % family.length] : undefined };
  };
}
