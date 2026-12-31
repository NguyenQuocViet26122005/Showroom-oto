import * as THREE from 'three';
import type { Car } from '@/data/cars';

const FONT = '"Familjen Grotesk Variable", system-ui, sans-serif';

function canvasTexture(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

type Draw = CanvasRenderingContext2D;
const card = (g: Draw, x: number, y: number, w: number, h: number, r: number, fill: string) => {
  g.fillStyle = fill;
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
};
const write = (g: Draw, text: string, x: number, y: number, size: number, fill = '#eef3f8', weight = 500, align: CanvasTextAlign = 'left') => {
  g.fillStyle = fill;
  g.font = `${weight} ${size}px ${FONT}`;
  g.textAlign = align;
  g.fillText(text, x, y);
};

/** City blocks in a tilted grid with a river, a park and a planned route. */
function drawMap(g: Draw, width: number, height: number) {
  g.save();
  g.beginPath();
  g.rect(0, 0, width, height);
  g.clip();
  g.fillStyle = '#17253a';
  g.fillRect(0, 0, width, height);
  g.translate(width * 0.5, height * 0.55);
  g.rotate(-0.42);
  for (let i = -9; i < 9; i++) for (let j = -10; j < 10; j++) {
    const shade = (i * 7 + j * 13 + 400) % 5;
    g.fillStyle = ['#22375a', '#263e64', '#1e3252', '#2a4470', '#203656'][shade]!;
    if ((i * 5 + j * 3 + 300) % 11 === 0) g.fillStyle = '#1f4a45';
    const w = 74, h = 56 - ((i + 20) % 3) * 6;
    g.fillRect(i * 92 + 9, j * 74 + 9, (j + 20) % 4 === 0 ? w * 0.44 : w, h);
    if ((j + 20) % 4 === 0) g.fillRect(i * 92 + 9 + w * 0.56, j * 74 + 9, w * 0.44, h);
  }
  g.strokeStyle = '#0e2036';
  g.lineWidth = 92;
  g.lineCap = 'round';
  g.beginPath(); g.moveTo(-900, 190); g.bezierCurveTo(-300, 40, -60, 320, 260, 170); g.bezierCurveTo(420, 100, 560, 220, 900, 90); g.stroke();
  g.strokeStyle = '#4b6690';
  g.lineWidth = 17;
  for (const x of [-276, 92, 368]) { g.beginPath(); g.moveTo(x, -900); g.lineTo(x, 900); g.stroke(); }
  g.beginPath(); g.moveTo(-900, -148); g.lineTo(900, -148); g.stroke();
  g.lineJoin = 'round';
  for (const [colour, w] of [['#0c1a33', 24], ['#5b9dff', 14]] as const) {
    g.strokeStyle = colour;
    g.lineWidth = w;
    g.beginPath(); g.moveTo(0, 104); g.lineTo(0, 0); g.lineTo(92, 0); g.lineTo(92, -148); g.lineTo(368, -148); g.lineTo(368, -520); g.stroke();
  }
  g.fillStyle = '#ffffff';
  g.beginPath(); g.moveTo(0, 66); g.lineTo(27, 132); g.lineTo(0, 116); g.lineTo(-27, 132); g.closePath(); g.fill();
  g.restore();
}

/** The portrait centre display: map, media, shortcuts and climate. Our own drawing, not Volvo's interface. */
export const createCentreScreen = (car: Car) =>
  canvasTexture(1024, 1609, (g) => {
    drawMap(g, 1024, 1060);
    const veil = g.createLinearGradient(0, 0, 0, 150);
    veil.addColorStop(0, 'rgba(8,13,22,.85)');
    veil.addColorStop(1, 'rgba(8,13,22,0)');
    g.fillStyle = veil;
    g.fillRect(0, 0, 1024, 150);
    write(g, '10:24', 44, 66, 40, '#ffffff', 600);
    write(g, '21°', 980, 66, 40, '#ffffff', 500, 'right');
    card(g, 40, 112, 420, 168, 26, 'rgba(13,20,32,.9)');
    write(g, '12 min', 72, 184, 54, '#ffffff', 600);
    write(g, '5.4 km to Ocean Park', 72, 238, 31, '#a9bbd0', 400);

    g.fillStyle = '#0b0f16';
    g.fillRect(0, 1060, 1024, 549);
    card(g, 32, 1088, 468, 178, 26, '#1a212c');
    card(g, 56, 1112, 130, 130, 16, '#7d2b3f');
    g.strokeStyle = '#f0d9dd'; g.lineWidth = 7;
    for (const r of [18, 34, 50]) { g.beginPath(); g.arc(121, 1177, r, -0.9, 0.9); g.stroke(); }
    write(g, 'Morning drive', 212, 1166, 34, '#ffffff', 600);
    write(g, 'Playlist', 212, 1210, 28, '#9fb0c3', 400);
    card(g, 524, 1088, 468, 178, 26, '#1a212c');
    write(g, car.name, 556, 1160, 46, '#ffffff', 600);
    write(g, 'Battery 92%', 556, 1212, 30, '#9fb0c3', 400);
    card(g, 780, 1192, 180, 18, 9, '#303a48');
    card(g, 780, 1192, 166, 18, 9, '#7fd6a4');

    const marks = ['#e45d5d', '#5b9dff', '#f0b34d', '#7fd6a4', '#b48cf0', '#dfe5ec'];
    marks.forEach((colour, i) => {
      const x = 32 + i * 163;
      card(g, x, 1294, 145, 126, 24, '#1a212c');
      g.fillStyle = colour;
      g.beginPath();
      if (i % 3 === 0) g.arc(x + 72, 1357, 27, 0, 7);
      else if (i % 3 === 1) g.roundRect(x + 47, 1332, 50, 50, 13);
      else { g.moveTo(x + 72, 1328); g.lineTo(x + 101, 1382); g.lineTo(x + 43, 1382); }
      g.fill();
    });
    write(g, '22°', 116, 1532, 66, '#ffffff', 500, 'center');
    write(g, '22°', 908, 1532, 66, '#ffffff', 500, 'center');
    g.strokeStyle = '#dfe5ec'; g.lineWidth = 7; g.lineCap = g.lineJoin = 'round';
    g.beginPath(); g.moveTo(300, 1512); g.lineTo(333, 1482); g.lineTo(366, 1512); g.moveTo(311, 1504); g.lineTo(311, 1540); g.lineTo(355, 1540); g.lineTo(355, 1504); g.stroke();
    g.beginPath(); g.arc(512, 1511, 27, 0, 7); g.moveTo(512, 1484); g.lineTo(512, 1538); g.moveTo(485, 1511); g.lineTo(539, 1511); g.stroke();
    for (const y of [1492, 1511, 1530]) { g.beginPath(); g.moveTo(660, y); g.bezierCurveTo(675, y - 14, 690, y + 14, 720, y - 3); g.stroke(); }
  });

export const createClusterScreen = () =>
  canvasTexture(1024, 368, (g) => {
    g.fillStyle = '#0a0c0f';
    g.fillRect(0, 0, 1024, 368);
    g.textAlign = 'center';
    g.fillStyle = '#ffffff'; g.font = `500 168px ${FONT}`; g.fillText('0', 512, 214);
    g.fillStyle = '#93a1b0'; g.font = `400 38px ${FONT}`; g.fillText('km/h', 512, 278);
    g.textAlign = 'left'; g.fillStyle = '#e8eef5'; g.font = `600 52px ${FONT}`; g.fillText('P', 84, 200);
    g.textAlign = 'right'; g.fillText('92%', 940, 200);
    g.fillStyle = '#26303b'; g.beginPath(); g.roundRect(760, 232, 180, 14, 7); g.fill();
    g.fillStyle = '#7fd6a4'; g.beginPath(); g.roundRect(760, 232, 166, 14, 7); g.fill();
  });

type Icon = (g: CanvasRenderingContext2D) => void;
const line = (...points: number[]): Icon => (g) => {
  g.beginPath();
  for (let i = 0; i < points.length; i += 2) g.lineTo(points[i]!, points[i + 1]!);
  g.stroke();
};
const icons = {
  left: line(9, -14, -7, 0, 9, 14), right: line(-9, -14, 7, 0, -9, 14), up: line(-14, 8, 0, -8, 14, 8), down: line(-14, -8, 0, 8, 14, -8),
  plus: (g) => { line(-13, 0, 13, 0)(g); line(0, -13, 0, 13)(g); },
  minus: line(-13, 0, 13, 0),
  voice: (g) => { for (const [x, h] of [[-15, 6], [-5, 15], [5, 10], [15, 4]] as const) line(x, -h, x, h)(g); },
  assist: (g) => { g.beginPath(); g.arc(0, 0, 15, 0, 7); g.stroke(); line(-15, 0, 15, 0)(g); line(0, 0, 0, 15)(g); },
} satisfies Record<string, Icon>;

/** Symbols on the steering-wheel buttons. */
const keys = (layout: [keyof typeof icons, number, number][]) =>
  canvasTexture(310, 250, (g) => {
    g.strokeStyle = '#dfe3e6';
    g.lineWidth = 5;
    g.lineCap = g.lineJoin = 'round';
    for (const [name, x, y] of layout) { g.save(); g.translate(x, y); icons[name](g); g.restore(); }
  });
export const createWheelKeys = () => ({
  keysLeft: keys([['assist', 150, 62], ['minus', 70, 130], ['plus', 238, 130], ['down', 150, 188]]),
  keysRight: keys([['voice', 150, 62], ['left', 70, 130], ['right', 238, 130], ['up', 150, 188]]),
});

/** The model name on the steering-wheel boss. */
export const createBossBadge = (car: Car) =>
  canvasTexture(360, 92, (g) => {
    g.fillStyle = '#d5d8da';
    g.font = `700 74px ${FONT}`;
    g.textAlign = 'center';
    g.fillText(car.name, 180, 70);
  });

/** Number plate carrying the model name, as on a show car. */
export const createPlate = (car: Car) =>
  canvasTexture(1040, 224, (g) => {
    g.fillStyle = '#141416';
    g.fillRect(0, 0, 1040, 224);
    g.strokeStyle = '#3b3b3e';
    g.lineWidth = 6;
    g.strokeRect(12, 12, 1016, 200);
    write(g, car.name, 520, 160, 140, '#f4f2f1', 600, 'center');
  });
