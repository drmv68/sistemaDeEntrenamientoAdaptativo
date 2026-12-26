// Coordenadas en un cuadro de 160 × 128. Cada extremidad va de la articulación a la punta.
type Point = [number, number];
type Limb = [number, number, number, number];
type Leg = [...Limb, number, number];
export type Sketch = {
  head: Point;
  shoulder: Point;
  hip: Point;
  arm: Limb;
  leg: Leg;
  farArm?: Limb;
  farLeg?: Leg;
  front?: boolean;
  support?: string;
  detail?: string;
  arrow?: string;
};
const stand: Sketch = {
  head: [72, 15],
  shoulder: [72, 30],
  hip: [72, 67],
  arm: [73, 48, 75, 65],
  leg: [72, 90, 72, 114, 85, 116],
};
const wall: Sketch = { ...stand, support: 'M109 8V119', arm: [88, 34, 106, 30] };
const counter = 'M97 60H146M104 60V119M140 60V119';
const incline: Sketch = {
  head: [117, 15],
  shoulder: [107, 27],
  hip: [78, 60],
  arm: [108, 43, 108, 57],
  leg: [54, 87, 30, 112, 42, 116],
  support: counter,
};
const seat: Sketch = {
  head: [58, 18],
  shoulder: [58, 32],
  hip: [58, 74],
  arm: [60, 52, 75, 67],
  leg: [95, 75, 96, 114, 109, 116],
  support: 'M42 36V119M42 82H82V119',
};
const back: Sketch = {
  head: [24, 106],
  shoulder: [39, 107],
  hip: [84, 109],
  arm: [60, 114, 79, 114],
  leg: [110, 79, 127, 114, 140, 116],
};
const front: Sketch = {
  ...stand,
  front: true,
  head: [80, 15],
  shoulder: [80, 30],
  hip: [80, 67],
  arm: [60, 48, 59, 66],
  farArm: [100, 48, 101, 66],
  leg: [70, 90, 69, 114, 60, 116],
  farLeg: [90, 90, 91, 114, 100, 116],
};
const rise: Sketch = {
  ...wall,
  head: [72, 9],
  shoulder: [72, 24],
  hip: [72, 61],
  leg: [72, 85, 72, 107, 84, 116],
  arrow: 'M54 114V94m-5 5 5-5 5 5',
};
const row: Sketch = {
  head: [116, 41],
  shoulder: [103, 47],
  hip: [61, 64],
  leg: [75, 88, 65, 114, 78, 116],
  arm: [101, 72, 100, 93],
  farArm: [120, 57, 133, 70],
  support: 'M122 73H155M129 74V119',
};
const step: Sketch = {
  ...stand,
  arm: [70, 49, 86, 59],
  farArm: [86, 41, 101, 33],
  leg: [91, 90, 103, 109, 115, 112],
  farLeg: [59, 91, 48, 107, 54, 116],
};
const breathe = { ...back, arm: [58, 95, 72, 101] as Limb };
const homeFrames = new Map<string, Sketch[]>(
  Object.entries<Sketch[]>({
    vit_talon: [wall, rise],
    vit_uno: [
      { ...wall, farLeg: [74, 90, 56, 100, 63, 110] },
      { ...rise, farLeg: [74, 84, 56, 94, 63, 104] },
    ],
    vit_equilibrio: [{ ...wall, farLeg: [82, 89, 74, 107, 87, 108] }],
    vit_inclinada: [incline],
    vit_meson: [
      incline,
      { ...incline, head: [130, 40], shoulder: [117, 47], hip: [83, 73], arm: [93, 44, 108, 57] },
    ],
    vit_estrecha: [
      { ...incline, farArm: [112, 42, 113, 57] },
      {
        ...incline,
        head: [130, 40],
        shoulder: [117, 47],
        hip: [83, 73],
        arm: [93, 44, 108, 57],
        farArm: [99, 45, 113, 57],
      },
    ],
    vit_remo: [
      { ...row, detail: 'M94 107V98H106V107Z' },
      { ...row, arm: [81, 42, 76, 64], detail: 'M70 78V69H82V78Z' },
    ],
    vit_curl: [
      { ...front, arm: [66, 49, 85, 51], farArm: [98, 46, 84, 46] },
      { ...front, arm: [66, 49, 76, 33], farArm: [98, 42, 77, 28] },
    ],
    vit_pelvis: [back, { ...back, hip: [84, 110], arrow: 'M91 96Q89 84 73 85m6-5-6 5 6 5' }],
    vit_aire: [{ ...breathe, arrow: 'M71 86V63m-5 5 5-5 5 5' }],
    vit_marcha: [back, { ...back, leg: [83, 70, 109, 93, 122, 95], farLeg: back.leg }],
    vit_tobillo: [
      { ...wall, hip: [61, 67], leg: [87, 85, 87, 114, 100, 116], farLeg: [51, 90, 41, 114, 54, 116] },
      {
        ...wall,
        head: [88, 15],
        shoulder: [85, 30],
        hip: [75, 71],
        arm: [92, 41, 106, 30],
        leg: [104, 88, 87, 114, 100, 116],
        farLeg: [60, 95, 41, 114, 54, 116],
      },
    ],
    vit_pecho: [
      {
        ...front,
        support: 'M128 10V119',
        farArm: [124, 36, 124, 14],
        arrow: 'M98 49Q82 60 56 47m2 7-2-7 8-2',
      },
    ],
    vit_muslo: [
      {
        ...seat,
        head: [84, 25],
        shoulder: [75, 39],
        arm: [92, 53, 103, 76],
        leg: [96, 94, 133, 114, 138, 102],
      },
    ],
    vit_cadera: [
      {
        ...front,
        support: 'M51 82H109V118M51 82V118',
        leg: [63, 74, 53, 114, 44, 116],
        farLeg: [97, 74, 107, 114, 116, 116],
      },
      {
        ...front,
        support: 'M51 82H109V118M51 82V118',
        leg: [78, 76, 53, 114, 44, 116],
        farLeg: [111, 75, 107, 114, 116, 116],
      },
    ],
    vit_libro: [
      {
        ...back,
        head: [76, 14],
        shoulder: [76, 29],
        hip: [76, 67],
        leg: [105, 76, 79, 102, 69, 109],
        arm: [103, 29, 130, 29],
        farArm: [103, 35, 130, 35],
      },
      {
        ...back,
        head: [76, 14],
        shoulder: [76, 29],
        hip: [76, 67],
        leg: [105, 76, 79, 102, 69, 109],
        arm: [49, 29, 22, 29],
        farArm: [103, 35, 130, 35],
        arrow: 'M128 42Q77 89 25 42m0 9v-9h9',
      },
    ],
    vit_pasos: [
      front,
      { ...front, leg: [55, 89, 37, 111, 27, 114], arm: [45, 39, 23, 44], farArm: [115, 39, 137, 44] },
    ],
    vit_talones: [wall, { ...wall, leg: [72, 90, 50, 80, 48, 93], farLeg: wall.leg }],
    vit_rodilla: [front, { ...front, leg: [70, 65, 69, 89, 59, 91], farArm: [95, 50, 72, 63] }],
    vit_bici: [
      {
        head: [110, 31],
        shoulder: [97, 40],
        hip: [64, 67],
        arm: [112, 54, 128, 59],
        leg: [90, 79, 81, 101, 92, 103],
        farLeg: [89, 64, 74, 83, 85, 84],
        support:
          'M18 94a23 23 0 1 0 46 0a23 23 0 1 0 -46 0M97 94a23 23 0 1 0 46 0a23 23 0 1 0 -46 0M41 94L64 72L80 94H41L64 72L111 70L80 94M120 94L108 59H130',
      },
    ],
    vit_caminar: [
      step,
      { ...step, leg: step.farLeg!, farLeg: step.leg, arm: step.farArm!, farArm: step.arm },
    ],
    vit_empuje: [
      { ...wall, shoulder: [78, 30], head: [78, 15], arm: [92, 30, 106, 30] },
      { ...wall, arm: [89, 30, 106, 30], arrow: 'M82 14H55m5-5-5 5 5 5' },
    ],
    vit_paso: [
      { ...stand, arm: [85, 44, 101, 57], support: counter },
      { ...stand, arm: [85, 44, 101, 57], support: counter, farLeg: [54, 89, 34, 106, 42, 116] },
    ],
  }),
);

const bench: Sketch = {
  ...seat,
  head: [32, 28],
  shoulder: [42, 40],
  hip: [64, 74],
  support: 'M21 23L57 82H86M45 66V118M78 82V118',
};
const pulley: Sketch = { ...stand, support: 'M17 10V119M10 116H42' };
const rear: Sketch = { ...front, support: 'M13 11V119M147 11V119' };
const lateral: Sketch = {
  ...front,
  hip: [80, 75],
  leg: [61, 75, 60, 114, 49, 116],
  farLeg: [99, 75, 100, 114, 111, 116],
  support: 'M56 82H104M65 82V119M95 82V119',
};
const gymFrames = new Map<string, Sketch[]>(
  Object.entries<Sketch[]>({
    curl_bayesian: [
      { ...pulley, arm: [62, 48, 53, 67], detail: 'M17 111L53 67' },
      { ...pulley, arm: [62, 48, 81, 39], detail: 'M17 111L81 39' },
    ],
    press_frances: [
      { ...bench, arm: [37, 21, 16, 32], detail: 'M12 32H20' },
      { ...bench, arm: [37, 21, 32, 4], detail: 'M28 5H36' },
    ],
    pajaros_polea_alta: [
      { ...rear, arm: [81, 37, 100, 44], farArm: [79, 37, 60, 44], detail: 'M13 13L100 44M147 13L60 44' },
      { ...rear, arm: [49, 43, 30, 54], farArm: [111, 43, 130, 54], detail: 'M13 13L130 54M147 13L30 54' },
    ],
    lateral_mancuerna: [
      { ...lateral, arm: [56, 47, 46, 64], farArm: [104, 47, 114, 64], detail: 'M42 64h8M110 64h8' },
      { ...lateral, arm: [45, 30, 24, 33], farArm: [115, 30, 136, 33], detail: 'M20 33h8M132 33h8' },
    ],
    triceps_katana: [
      { ...pulley, arm: [86, 15, 65, 25], detail: 'M17 30L65 25' },
      { ...pulley, arm: [86, 15, 104, 4], detail: 'M17 30L104 4' },
    ],
  }),
);

export function sketchFor(id: string, home: boolean) {
  return (home ? homeFrames : gymFrames).get(id);
}
