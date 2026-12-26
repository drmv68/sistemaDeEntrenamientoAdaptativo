import type { HomeExercise, MuscleId } from '@/types/contracts';

type Steps = [prepare: string, move: string, returnToStart: string];
const homeSteps = new Map<string, Steps>(
  Object.entries<Steps>({
    vit_silla: [
      'Siéntate en una silla sin ruedas, contra la pared. Separa los pies al ancho de las caderas.',
      'Inclina un poco el pecho y empuja el piso con los pies hasta ponerte de pie.',
      'Lleva la cadera atrás y siéntate despacio.',
    ],
    vit_talon: [
      'Toca la pared con los dedos y apoya ambos pies.',
      'Sube de puntillas y espera un instante.',
      'Apoya de nuevo los talones con suavidad.',
    ],
    vit_lado: [
      'Apoya una mano en la pared y mira al frente.',
      'Separa la pierna exterior hacia un lado con la punta al frente.',
      'Acerca despacio el pie al otro.',
    ],
    vit_equilibrio: [
      'De pie junto a la pared, apoya una mano.',
      'Mira un punto fijo y eleva apenas el pie contrario. Respira con calma.',
      'Apoya el pie antes de soltar la pared.',
    ],
    vit_bisagra: [
      'Pon las manos en los pliegues de la cadera y afloja las rodillas.',
      'Lleva la cadera atrás como si cerraras un cajón. El pecho se inclina contigo.',
      'Empuja el suelo para volver a quedar de pie.',
    ],
    vit_puente: [
      'Acuéstate boca arriba, dobla las rodillas y apoya ambos pies.',
      'Empuja el suelo con los talones y levanta la cadera formando una rampa de hombros a rodillas.',
      'Baja lentamente hasta volver a tocar el suelo.',
    ],
    vit_meson: [
      'Pon las manos sobre el mesón fijo y seco, algo más abiertas que los hombros. Da un paso atrás.',
      'Dobla los codos y acerca el pecho al borde con el cuerpo recto.',
      'Empuja el mesón hasta estirar los brazos.',
    ],
    vit_remo: [
      'Apoya una mano en el mesón fijo. Puedes usar la otra sin peso o sostener un tarro lavado con asa firme, poca agua y tapa cerrada.',
      'Inclina el pecho y lleva el codo libre hacia el bolsillo de atrás.',
      'Baja despacio el brazo hasta dejarlo colgar.',
    ],
    vit_alas: [
      'Apoya la espalda en la pared y dobla los codos mostrando las palmas.',
      'Desliza las manos hacia arriba hasta donde sea cómodo.',
      'Deslízalas hacia abajo con calma.',
    ],
    vit_curl: [
      'Pega el codo al costado con la palma hacia arriba. Pon la otra mano sobre la muñeca.',
      'Dobla el codo mientras la otra mano ofrece una resistencia suave.',
      'Baja el antebrazo sin perder el control.',
    ],
    vit_inclinada: [
      'Apoya ambas manos en el mesón fijo y seco.',
      'Da pasos atrás hasta formar una línea de cabeza a talones. Mantén los brazos rectos y respira.',
      'Acerca los pies al mesón antes de soltar las manos.',
    ],
    vit_w: [
      'Boca abajo, mira al piso y dobla los codos formando una W.',
      'Eleva un poco los codos y las manos, acercando los omóplatos.',
      'Apoya otra vez los brazos con suavidad.',
    ],
    vit_pelvis: [
      'Boca arriba, dobla las rodillas y apoya los pies.',
      'Suelta el aire y gira el cinturón hacia tu cara para acercar la cintura al piso.',
      'Toma aire y vuelve al centro.',
    ],
    vit_toque: [
      'Boca arriba, eleva las rodillas sobre las caderas como si estuvieras en una silla tumbada.',
      'Baja un talón hasta rozar el suelo.',
      'Sube el talón y alterna los pies.',
    ],
    vit_ave: [
      'A cuatro apoyos, pon las manos bajo los hombros y las rodillas bajo las caderas.',
      'Alarga un brazo al frente y la pierna contraria hacia atrás.',
      'Recoge ambos despacio y alterna.',
    ],
    vit_lateral: [
      'Acuéstate de lado. Dobla la pierna de abajo y estira la de arriba.',
      'Eleva la pierna de arriba un palmo.',
      'Bájala despacio sin girar la cadera.',
    ],
    vit_plancha: [
      'Boca abajo, coloca los codos bajo los hombros y las rodillas en una toalla.',
      'Sube la cintura hasta alinear hombros, cadera y rodillas. Respira mientras mantienes la postura.',
      'Baja la cadera lentamente y descansa.',
    ],
    vit_aire: [
      'Boca arriba con las rodillas dobladas, coloca las manos sobre el abdomen.',
      'Inspira por la nariz dejando que las manos suban.',
      'Suelta el aire despacio y siente cómo bajan.',
    ],
    vit_rodillas: [
      'Apoya las rodillas sobre una toalla y adelanta las manos en el piso hasta alinear hombros, cadera y rodillas.',
      'Dobla los codos y baja el pecho con la cadera.',
      'Empuja el piso para subir el cuerpo en bloque.',
    ],
    vit_marcha: [
      'Boca arriba, dobla las rodillas y apoya ambos pies.',
      'Levanta un pie y acerca la rodilla al pecho.',
      'Apoya ese pie antes de levantar el otro.',
    ],
    vit_tobillo: [
      'De frente a una pared, adelanta un pie hasta dejarlo a pocos centímetros.',
      'Acerca la rodilla a la pared manteniendo el talón abajo.',
      'Vuelve a enderezarte suavemente.',
    ],
    vit_pecho: [
      'Apoya un antebrazo en la pared con el codo algo más bajo que el hombro.',
      'Gira el pecho suavemente en dirección contraria y mantén.',
      'Deshaz el giro antes de soltar el brazo.',
    ],
    vit_muslo: [
      'Siéntate al borde de una silla y estira una pierna con el talón en el piso y la punta arriba.',
      'Inclínate un poco desde la cadera y mantén.',
      'Endereza el tronco y recoge el pie.',
    ],
    vit_cadera: [
      'Siéntate con los pies separados y apoyados.',
      'Inclina ambas rodillas un poco hacia un lado.',
      'Vuelve al centro y alterna la dirección.',
    ],
    vit_uve: [
      'Ponte a cuatro apoyos con las manos abiertas y los dedos de los pies en el piso.',
      'Eleva la cadera atrás y arriba formando una V invertida. Puedes doblar las rodillas.',
      'Apoya lentamente las rodillas en el piso.',
    ],
    vit_libro: [
      'De lado, junta las rodillas dobladas y estira los brazos al frente, palma con palma.',
      'Abre el brazo superior como la tapa de un libro. Sigue la mano con la mirada.',
      'Cierra el libro juntando otra vez las palmas.',
    ],
    vit_sitio: [
      'Ponte de pie con espacio para mover los brazos.',
      'Marcha en el sitio con pasos cortos, adelantando el brazo contrario a la pierna que sube.',
      'Reduce el ritmo hasta quedarte quieto.',
    ],
    vit_pasos: [
      'Empieza de pie con espacio a ambos lados.',
      'Da un paso lateral y junta el otro pie mientras abres y cierras los brazos.',
      'Vuelve en sentido contrario.',
    ],
    vit_talones: [
      'De pie, toca la pared con los dedos.',
      'Acerca un talón a los glúteos, sin saltar.',
      'Apoya el pie y alterna.',
    ],
    vit_boxeo: [
      'De pie, acerca los puños a la cara.',
      'Extiende un brazo como si tocaras un punto al frente.',
      'Recoge la mano y alterna los brazos.',
    ],
    vit_rodilla: [
      'Empieza de pie con los pies bajo las caderas.',
      'Eleva una rodilla a una altura cómoda y acerca la mano contraria.',
      'Baja el pie y continúa alternando.',
    ],
    vit_abre: [
      'Ponte de pie con los brazos a los lados.',
      'Da un paso lateral mientras subes los brazos hasta los hombros.',
      'Junta los pies al bajar los brazos y alterna.',
    ],
    vit_bici: [
      'Ponte el casco, revisa frenos y llantas y guarda el teléfono.',
      'Pedalea en terreno plano con un cambio liviano y a un ritmo que permita conversar.',
      'Baja el ritmo y detente en un lugar seguro antes de registrar los minutos.',
    ],
    vit_empuje: [
      'Apoya las manos en la pared con los codos rectos.',
      'Deja que el pecho se acerque apenas unos centímetros, sin doblar los brazos.',
      'Empuja la pared hasta separar los omóplatos.',
    ],
    vit_estrecha: [
      'Apoya las manos al ancho del pecho en el mesón fijo y seco. Aleja los pies.',
      'Baja el pecho manteniendo los codos cerca del cuerpo.',
      'Empuja el mesón para estirar los brazos.',
    ],
    vit_arco: [
      'Acuéstate boca abajo con las manos junto a las caderas.',
      'Levanta apenas los brazos y dibuja un arco hacia los lados.',
      'Recorre el mismo arco hacia atrás y apoya las manos.',
    ],
    vit_paso: [
      'De pie, sujétate al mesón fijo.',
      'Lleva un pie atrás hasta tocar el piso con la punta.',
      'Acerca el pie de nuevo al otro.',
    ],
    vit_extension: [
      'Siéntate con la espalda apoyada.',
      'Eleva un pie hasta dejar la pierna casi recta. Espera un segundo.',
      'Baja con control hasta apoyar el pie.',
    ],
    vit_gato: [
      'A cuatro apoyos, deja las manos bajo los hombros y las rodillas sobre una toalla.',
      'Suelta el aire y redondea la espalda como un gato.',
      'Inspira al volver al centro y abre un poco el pecho.',
    ],
    vit_nino: [
      'Empieza a cuatro apoyos.',
      'Deja las manos quietas y lleva la cadera hacia los talones solo hasta donde sea cómodo. Respira lento.',
      'Desplázate hacia delante hasta quedar a cuatro apoyos.',
    ],
    vit_bicho: [
      'Boca arriba, apunta las manos al techo y eleva las rodillas dobladas.',
      'Lleva un brazo atrás y alarga la pierna contraria sin tocar el piso.',
      'Regresa al centro y alterna.',
    ],
    vit_costado: [
      'Acuéstate de lado, dobla las rodillas y coloca el codo bajo el hombro.',
      'Apóyate en el antebrazo y las rodillas para levantar la cintura. Mantén y respira.',
      'Baja la cadera al piso con control.',
    ],
    vit_libre: [
      'Separa los pies a una distancia cómoda. Imagina una silla detrás.',
      'Lleva la cadera atrás y dobla las rodillas hasta donde estés cómodo.',
      'Empuja el piso con los pies para ponerte de pie.',
    ],
    vit_uno: [
      'Sujétate a la pared y despega un pie unos centímetros.',
      'Sube de puntillas con el pie de apoyo.',
      'Baja el talón lentamente.',
    ],
    vit_pausa: [
      'De pie, apoya toda la planta de los pies.',
      'Baja como si fueras a sentarte y espera un segundo a una altura cómoda.',
      'Empuja el suelo y ponte de pie.',
    ],
    vit_puente1: [
      'Boca arriba, dobla las rodillas y apoya los pies.',
      'Empuja con los talones y sube la cadera. Cuenta dos sin dejarla caer.',
      'Baja despacio hasta el piso.',
    ],
    vit_pared: [
      'Apoya las manos en la pared a la altura del pecho y aleja los pies.',
      'Dobla los codos y acerca el pecho a la pared.',
      'Empuja la pared para volver.',
    ],
    vit_flexion: [
      'Apoya las manos y las puntas de los pies en el suelo.',
      'Baja el pecho y la cadera a la vez.',
      'Empuja el piso hasta estirar los brazos.',
    ],
    vit_caminar: [
      'Escoge un trayecto plano y empieza lento.',
      'Camina a un ritmo que te permita conversar.',
      'Reduce el ritmo al final y registra el tiempo al parar.',
    ],
  }),
);

type GymGuide = [material: string, ...Steps];
const gymSteps = new Map<string, GymGuide>(
  Object.entries<GymGuide>({
    press_inclinado_30: [
      'Banco inclinado y mancuernas',
      'Apoya la espalda en el banco a 30° y lleva las mancuernas a los lados del pecho.',
      'Empuja hacia arriba manteniendo los pies firmes.',
      'Baja despacio hasta la altura del pecho.',
    ],
    press_pecho_maquina: [
      'Máquina de pecho',
      'Ajusta el asiento con las asas a la altura del pecho y apoya la espalda.',
      'Empuja al frente con los codos algo separados del cuerpo.',
      'Acerca las asas al pecho con control.',
    ],
    press_militar_maq: [
      'Máquina de hombro',
      'Ajusta el asiento para empezar con las asas cerca de los hombros.',
      'Empuja hacia arriba con la espalda apoyada.',
      'Baja las asas lentamente.',
    ],
    lateral_polea: [
      'Polea baja',
      'Ponte de lado y toma el asa con la mano más alejada.',
      'Eleva el codo hacia fuera hasta la altura del hombro.',
      'Baja sin dejar que el cable tire de ti.',
    ],
    ext_triceps_overhead: [
      'Polea y cuerda',
      'De espaldas a la polea, lleva la cuerda detrás de la cabeza.',
      'Estira los brazos manteniendo los codos en su sitio.',
      'Dobla los codos para volver despacio.',
    ],
    jalon_ancho: [
      'Polea alta y barra',
      'Sujeta los muslos bajo el rodillo y toma la barra más ancho que los hombros.',
      'Baja los codos hacia los bolsillos hasta acercar la barra al pecho.',
      'Deja subir la barra con control.',
    ],
    remo_maquina: [
      'Máquina de remo',
      'Apoya el pecho en el cojín y toma las asas.',
      'Lleva los codos atrás y junta suavemente los omóplatos.',
      'Estira los brazos manteniendo el apoyo.',
    ],
    pullover_polea: [
      'Polea alta y barra',
      'Inclina el tronco un poco y sujeta la barra con los brazos casi rectos.',
      'Lleva la barra en arco hacia los muslos.',
      'Deja subir los brazos lentamente.',
    ],
    reverse_pec_deck: [
      'Máquina de aperturas',
      'Apoya el pecho en el cojín y toma las asas al frente.',
      'Abre los brazos hacia los lados manteniendo los codos algo doblados.',
      'Acerca las manos delante de ti con control.',
    ],
    curl_inclinado: [
      'Banco inclinado y mancuernas',
      'Apoya la espalda y deja los brazos colgando.',
      'Dobla los codos y lleva las pesas hacia los hombros.',
      'Baja las pesas sin adelantar los codos.',
    ],
    hack_squat: [
      'Máquina hack',
      'Apoya espalda y hombros en los cojines y planta ambos pies.',
      'Dobla las rodillas hasta donde mantengas la espalda apoyada.',
      'Empuja la plataforma para subir sin bloquear las rodillas.',
    ],
    peso_muerto_rumano: [
      'Mancuernas o Smith',
      'De pie, sostén la carga delante de los muslos con las rodillas algo flexionadas.',
      'Empuja la cadera atrás y baja la carga cerca de las piernas.',
      'Lleva la cadera adelante hasta quedar erguido.',
    ],
    ext_cuadriceps: [
      'Máquina de extensión',
      'Alinea las rodillas con el eje y apoya el rodillo encima de los tobillos.',
      'Estira las rodillas levantando el rodillo.',
      'Bájalo despacio sin soltar el peso.',
    ],
    curl_femoral_sentado: [
      'Máquina de flexión',
      'Ajusta el respaldo y deja el rodillo detrás de los tobillos.',
      'Dobla las rodillas llevando los talones hacia abajo y atrás.',
      'Estira las piernas con control.',
    ],
    gemelo_prensa: [
      'Prensa',
      'Mantén la espalda apoyada y la parte delantera de los pies firme en la plataforma.',
      'Empuja con las puntas sin mover las rodillas.',
      'Baja los talones lentamente.',
    ],
    remo_mancuerna: [
      'Banco y mancuerna',
      'Apoya una mano en el banco y deja colgar la mancuerna en la otra.',
      'Acerca el codo a la cadera sin girar el tronco.',
      'Baja la mancuerna lentamente.',
    ],
    aperturas_polea: [
      'Dos poleas medias',
      'Toma las asas y adelanta un pie. Flexiona un poco los codos.',
      'Acerca las manos delante del pecho como si dieras un abrazo.',
      'Abre los brazos con control.',
    ],
    lateral_mancuerna: [
      'Banco y mancuernas',
      'Siéntate con una mancuerna a cada lado.',
      'Eleva los brazos hacia los lados hasta la altura de los hombros.',
      'Baja sin balancear el cuerpo.',
    ],
    encogimientos: [
      'Mancuernas',
      'De pie con una pesa a cada lado, deja los brazos largos.',
      'Sube los hombros hacia las orejas y pausa un instante.',
      'Bájalos despacio sin girarlos.',
    ],
    prensa: [
      'Prensa',
      'Apoya la espalda y coloca ambos pies firmes en la plataforma.',
      'Dobla las rodillas sin despegar la cadera del asiento.',
      'Empuja con ambos pies sin bloquear las rodillas.',
    ],
    prensa_pies_altos: [
      'Prensa inclinada',
      'Pon los pies altos y separados en la plataforma.',
      'Dobla las rodillas sin despegar la pelvis del asiento.',
      'Empuja con los pies manteniendo la espalda apoyada.',
    ],
    hip_thrust: [
      'Smith y banco',
      'Apoya la espalda alta en el banco y centra la barra acolchada en la cadera.',
      'Empuja con ambos pies y eleva la cadera hasta alinear hombros y rodillas.',
      'Baja con control sin arquear la espalda.',
    ],
    aductor_maquina: [
      'Máquina de aductores',
      'Siéntate con los cojines en la cara interna de las piernas.',
      'Acerca las rodillas apretando los cojines.',
      'Deja que se separen lentamente.',
    ],
    pushdown_unilateral: [
      'Polea alta',
      'Toma el agarre con los codos junto al cuerpo.',
      'Empuja hacia abajo hasta estirar los brazos.',
      'Permite que el agarre suba sin mover los codos.',
    ],
    curl_predicador: [
      'Banco predicador',
      'Apoya los brazos sobre el cojín y sujeta el peso con las palmas arriba.',
      'Dobla los codos sin despegar los brazos.',
      'Baja lentamente hasta casi estirarlos.',
    ],
    crunch_polea: [
      'Polea alta y cuerda',
      'De rodillas, coloca la cuerda a los lados de la cabeza.',
      'Acerca las costillas a la pelvis flexionando el tronco.',
      'Desenrolla la espalda despacio sin tirar con los brazos.',
    ],
    abductor_maquina: [
      'Máquina de abductores',
      'Siéntate con los cojines por fuera de las piernas.',
      'Separa las rodillas sin levantar la cadera.',
      'Vuelve a juntarlas con control.',
    ],
    patada_gluteo_polea: [
      'Polea baja y tobillera',
      'Sujétate a la estructura con la tobillera puesta.',
      'Lleva la pierna atrás sin girar la cadera.',
      'Acerca el pie al otro con control.',
    ],
    gemelo_pie: [
      'Máquina de pantorrillas',
      'Ajusta los apoyos y coloca la parte delantera de los pies en la base.',
      'Sube los talones hasta quedar de puntillas.',
      'Bájalos lentamente sin rebotar.',
    ],
    sentadilla_bulgara: [
      'Banco y mancuernas',
      'Coloca un pie detrás sobre el banco y el otro firme delante.',
      'Dobla la rodilla delantera bajando la cadera con control.',
      'Empuja el suelo con el pie delantero hasta subir.',
    ],
    extension_cadera_45: [
      'Banco a 45°',
      'Fija los pies y deja el borde del cojín bajo el pliegue de la cadera.',
      'Inclina el tronco desde la cadera.',
      'Aprieta los glúteos para volver a alinear el cuerpo.',
    ],
    press_militar_mancuerna: [
      'Banco y mancuernas',
      'Siéntate con la espalda apoyada y las mancuernas junto a los hombros.',
      'Empuja las pesas hacia arriba sin arquear la espalda.',
      'Baja despacio hacia las orejas.',
    ],
    pec_deck: [
      'Máquina de aperturas',
      'Apoya la espalda y ajusta las asas a la altura del pecho.',
      'Junta los brazos delante del pecho.',
      'Ábrelos lentamente hasta donde estés cómodo.',
    ],
    curl_inverso: [
      'Barra',
      'Sujeta la barra con las palmas hacia abajo y los codos al costado.',
      'Dobla los codos manteniendo las muñecas rectas.',
      'Baja la barra despacio.',
    ],
    jalon_neutro: [
      'Polea alta y triángulo',
      'Siéntate con los muslos sujetos y toma el triángulo con las palmas enfrentadas.',
      'Acerca las manos al pecho bajando los codos junto al cuerpo.',
      'Estira los brazos con control.',
    ],
    caminata_granjero: [
      'Mancuernas',
      'Despeja el camino y toma una mancuerna a cada lado.',
      'Camina erguido con pasos cortos y firmes.',
      'Detente y flexiona piernas y cadera para apoyar las pesas.',
    ],
    remo_polea_baja: [
      'Polea baja',
      'Siéntate con los pies apoyados y toma el agarre al frente.',
      'Tira hacia el abdomen llevando los codos atrás.',
      'Extiende los brazos sin balancear el torso.',
    ],
    gemelo_sentado: [
      'Máquina de pantorrillas',
      'Acomoda el cojín sobre los muslos y apoya la parte delantera de los pies.',
      'Eleva los talones empujando la plataforma.',
      'Baja lentamente y pausa abajo.',
    ],
    elevacion_piernas: [
      'Silla romana',
      'Apoya los antebrazos y la espalda en los cojines.',
      'Eleva las rodillas hacia el pecho recogiendo ligeramente la pelvis.',
      'Baja sin balancear las piernas.',
    ],
    cardio_zona2: [
      'Caminadora o bicicleta',
      'Empieza a ritmo suave.',
      'Sube el ritmo hasta un paso que te permita conversar.',
      'Reduce la intensidad antes de detenerte.',
    ],
    pullover_mancuerna: [
      'Banco y mancuerna',
      'Acuéstate con la mancuerna sobre el pecho, sujeta con ambas manos.',
      'Baja la pesa detrás de la cabeza con los brazos casi rectos.',
      'Traza el mismo arco de regreso.',
    ],
    pallof_press: [
      'Polea',
      'Ponte de lado a la polea y sujeta el asa junto al pecho con ambas manos.',
      'Estira los brazos al frente sin girar el tronco y pausa dos segundos.',
      'Vuelve a acercar las manos al pecho.',
    ],
    triceps_katana: [
      'Polea al hombro',
      'Toma el asa detrás de la cabeza con el codo elevado.',
      'Estira el brazo en diagonal manteniendo el codo quieto.',
      'Dobla el codo despacio.',
    ],
    press_frances: [
      'Banco inclinado y pesas',
      'Apoya la espalda y eleva las pesas sobre los hombros.',
      'Flexiona los codos para llevar las pesas detrás de la cabeza.',
      'Estira los codos con control.',
    ],
    pajaros_polea_alta: [
      'Dos poleas altas',
      'Toma los cables cruzados delante del pecho.',
      'Abre los brazos en diagonal hacia atrás y abajo.',
      'Vuelve al centro despacio.',
    ],
    curl_bayesian: [
      'Polea baja',
      'De espaldas a la polea, deja el brazo ligeramente detrás del tronco.',
      'Dobla el codo acercando la mano al hombro.',
      'Estira el brazo con control.',
    ],
    curl_martillo: [
      'Polea baja y cuerda',
      'Toma los extremos de la cuerda con las palmas enfrentadas.',
      'Dobla los codos manteniéndolos junto al cuerpo.',
      'Baja la cuerda lentamente.',
    ],
    curl_muneca: [
      'Banco y pesa',
      'Apoya el antebrazo con la palma hacia arriba y la muñeca libre.',
      'Acerca la palma al antebrazo sin levantar el codo.',
      'Baja la mano lentamente.',
    ],
    ext_muneca: [
      'Banco y pesa',
      'Apoya el antebrazo con la palma hacia abajo y la muñeca libre.',
      'Sube el dorso de la mano sin levantar el antebrazo.',
      'Baja la mano con control.',
    ],
    crunch_maquina: [
      'Máquina abdominal',
      'Ajusta el asiento y apoya el pecho en el cojín de la máquina.',
      'Acerca las costillas a la pelvis contrayendo el abdomen.',
      'Vuelve a erguirte sin soltar la carga.',
    ],
  }),
);
const sharedGym = new Map([
  ['jalon_brazos_rectos', 'pullover_polea'],
  ['encogimientos_altas_reps', 'encogimientos'],
]);
const areas: Record<MuscleId, string> = {
  pecho_sup: 'la parte alta del pecho',
  pecho_medio: 'el pecho',
  dorsal: 'los costados de la espalda',
  espalda_media: 'la zona entre los omóplatos',
  trapecio: 'la parte superior de la espalda',
  delt_ant: 'la parte delantera del hombro',
  delt_lat: 'el costado del hombro',
  delt_post: 'la parte posterior del hombro',
  biceps: 'la parte delantera del brazo',
  triceps: 'la parte de atrás del brazo',
  antebrazo: 'los antebrazos',
  core: 'el abdomen',
  gluteo: 'los glúteos',
  cuadriceps: 'la parte delantera de los muslos',
  isquios: 'la parte de atrás de los muslos',
  aductores: 'la cara interna de los muslos',
  abductores: 'los costados de la cadera',
  gemelos: 'las pantorrillas',
};

export function guideSteps(id: string, home?: HomeExercise, chip?: MuscleId) {
  const gym = home ? undefined : gymSteps.get(sharedGym.get(id) ?? id);
  const steps = home ? homeSteps.get(id) : gym?.slice(1);
  const area = chip && areas[chip];
  const cardio = home?.unit === 'min' || id === 'cardio_zona2';
  const bridge = home && (id === 'vit_puente' || id === 'vit_puente1');
  const purpose = bridge
    ? 'Fortalece los glúteos y ayuda a estabilizar la cadera.'
    : cardio
      ? 'Mejora tu resistencia para las actividades del día a día.'
      : home && id === 'vit_aire'
        ? 'Practica una respiración tranquila y controlada.'
        : home && id === 'vit_equilibrio'
          ? 'Practica la estabilidad que necesitas al caminar.'
          : home?.mode === 'pilates'
            ? 'Practica el control del movimiento y la respiración.'
            : home && home.mode !== 'fuerza'
              ? 'Muévete con calma para ganar movilidad.'
              : area
                ? 'Trabaja ' + area + ' con control.'
                : undefined;
  const feel = cardio
    ? 'En las piernas y en el ritmo de la respiración.'
    : home && id === 'vit_aire'
      ? 'En las manos que suben y bajan sobre el abdomen.'
      : area
        ? 'Principalmente en ' + area + '.'
        : undefined;
  return { steps, material: home?.material || gym?.[0], purpose, feel };
}
