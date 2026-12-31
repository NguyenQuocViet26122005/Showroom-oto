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

const stroke = (g: Draw, colour: string, width: number, path: () => void) => {
  g.strokeStyle = colour;
  g.lineWidth = width;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  path();
  g.stroke();
};

/** A daytime map: fields, a river, a town grid and the planned route, seen from above. */
function drawMap(g: Draw, width: number, height: number) {
  g.save();
  g.beginPath();
  g.rect(0, 0, width, height);
  g.clip();
  g.fillStyle = '#dce8cf';
  g.fillRect(0, 0, width, height);
  g.translate(width * 0.5, height * 0.62);
  g.rotate(-0.36);
  // Fields and woods
  const patches = ['#cfe2bd', '#d6e6c6', '#c3dcae', '#e3ebd6'];
  for (let i = -5; i < 5; i++) for (let j = -7; j < 6; j++) {
    g.fillStyle = patches[(i * 7 + j * 11 + 200) % 4]!;
    g.beginPath();
    g.moveTo(i * 190 + ((j * 37 + 400) % 60), j * 160);
    g.lineTo(i * 190 + 196, j * 160 + ((i * 29 + 400) % 40));
    g.lineTo(i * 190 + 182, j * 160 + 168);
    g.lineTo(i * 190 - 8, j * 160 + 150);
    g.fill();
  }
  // Built-up area
  g.fillStyle = '#eceae4';
  g.beginPath(); g.ellipse(60, -120, 330, 260, 0.3, 0, 7); g.fill();
  const river = () => { g.moveTo(-900, 250); g.bezierCurveTo(-420, 120, -250, 420, 120, 300); g.bezierCurveTo(330, 230, 520, 330, 900, 200); };
  stroke(g, '#a9d3e6', 74, river);
  const lanes = () => {
    for (let k = -3; k <= 4; k++) { g.moveTo(k * 78 - 20, -370); g.lineTo(k * 78 + 34, 110); }
    for (let k = -4; k <= 1; k++) { g.moveTo(-250, k * 72 - 10); g.lineTo(380, k * 72 + 20); }
  };
  stroke(g, '#d5d2ca', 15, lanes);
  stroke(g, '#ffffff', 11, lanes);
  const roads = () => {
    g.moveTo(-900, -30); g.bezierCurveTo(-420, -90, -160, 60, 0, 0); g.bezierCurveTo(240, -90, 420, 60, 900, -60);
    g.moveTo(-60, 900); g.bezierCurveTo(-20, 420, 10, 220, 0, 0); g.bezierCurveTo(-10, -260, 200, -420, 240, -900);
  };
  stroke(g, '#d9b44a', 31, roads);
  stroke(g, '#fbdf8f', 23, roads);
  const route = () => { g.moveTo(-14, 250); g.bezierCurveTo(4, 150, 4, 80, 0, 0); g.bezierCurveTo(-10, -260, 200, -420, 240, -900); };
  stroke(g, '#1c55c4', 30, route);
  stroke(g, '#4c8df6', 21, route);
  g.translate(-14, 250);
  g.fillStyle = 'rgba(76,141,246,.25)';
  g.beginPath(); g.arc(0, 0, 66, 0, 7); g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath(); g.arc(0, 0, 36, 0, 7); g.fill();
  g.fillStyle = '#2f6fe0';
  g.beginPath(); g.moveTo(2, -25); g.lineTo(20, 20); g.lineTo(1, 11); g.lineTo(-18, 20); g.closePath(); g.fill();
  g.restore();
}

/** The portrait centre display: map, media, shortcuts and climate. Our own drawing, not Volvo's interface. */
export const createCentreScreen = (car: Car) =>
  canvasTexture(1024, 1609, (g) => {
    g.fillStyle = '#0b0c0e';
    g.fillRect(0, 0, 1024, 1609);
    g.save();
    g.translate(0, 74);
    drawMap(g, 1024, 966);
    g.restore();
    write(g, '10:24', 512, 50, 34, '#f3f4f5', 600, 'center');
    write(g, '21°C', 984, 50, 30, '#c9ccd0', 500, 'right');
    write(g, car.name, 40, 50, 30, '#c9ccd0', 500);

    // Next turn, arrival
    card(g, 36, 110, 470, 176, 26, '#0f6b4f');
    stroke(g, '#ffffff', 13, () => { g.moveTo(92, 238); g.lineTo(92, 196); g.quadraticCurveTo(92, 168, 122, 168); g.lineTo(158, 168); g.moveTo(138, 144); g.lineTo(162, 168); g.lineTo(138, 192); });
    write(g, '400 m', 204, 194, 58, '#ffffff', 600);
    write(g, 'Coast Road', 204, 246, 34, '#cfe9df', 400);
    card(g, 36, 930, 430, 84, 42, '#ffffff');
    write(g, '12 min', 74, 986, 40, '#1b1d20', 600);
    write(g, '5.4 km', 432, 985, 34, '#5a6068', 400, 'right');
    card(g, 916, 838, 76, 176, 38, '#ffffff');
    stroke(g, '#33383e', 6, () => { g.moveTo(940, 882); g.lineTo(968, 882); g.moveTo(954, 868); g.lineTo(954, 896); g.moveTo(940, 970); g.lineTo(968, 970); });

    // Media and car, side by side
    card(g, 28, 1066, 620, 160, 24, '#1b1d21');
    const cover = g.createLinearGradient(48, 1086, 168, 1206);
    cover.addColorStop(0, '#e39a6b');
    cover.addColorStop(1, '#7d3650');
    g.fillStyle = cover;
    g.beginPath(); g.roundRect(48, 1086, 120, 120, 14); g.fill();
    stroke(g, 'rgba(255,240,230,.85)', 6, () => { for (const r of [14, 28, 42]) { g.moveTo(98 + r * Math.cos(-0.9), 1146 + r * Math.sin(-0.9)); g.arc(98, 1146, r, -0.9, 0.9); } });
    write(g, 'Morning drive', 194, 1136, 36, '#ffffff', 600);
    write(g, 'Playlist', 194, 1180, 29, '#9da2a9', 400);
    g.fillStyle = '#ffffff';
    g.fillRect(552, 1124, 11, 44); g.fillRect(573, 1124, 11, 44);
    card(g, 672, 1066, 324, 160, 24, '#1b1d21');
    write(g, '92%', 700, 1138, 46, '#ffffff', 600);
    write(g, '640 km', 968, 1136, 32, '#9da2a9', 400, 'right');
    card(g, 700, 1174, 268, 14, 7, '#383c42');
    card(g, 700, 1174, 246, 14, 7, '#7fd6a4');

    // Shortcuts
    const tiles = ['#e2574c', '#3f86f4', '#f0b43a', '#41b883', '#8d6be8', '#6d7680'];
    const marks: ((x: number, y: number) => void)[] = [
      (x, y) => { g.moveTo(x - 10, y + 16); g.lineTo(x - 10, y - 16); g.lineTo(x + 14, y - 20); g.lineTo(x + 14, y + 10); },
      (x, y) => { g.arc(x, y - 4, 15, 2.5, 6.9); g.lineTo(x, y + 23); g.closePath(); },
      (x, y) => { g.arc(x, y, 18, 0, 6.3); g.moveTo(x, y - 10); g.lineTo(x, y); g.lineTo(x + 8, y + 6); },
      (x, y) => { g.moveTo(x - 17, y - 12); g.quadraticCurveTo(x - 14, y + 16, x + 15, y + 17); g.lineTo(x + 17, y + 6); g.lineTo(x + 5, y + 1); },
      (x, y) => { g.roundRect(x - 18, y - 14, 36, 28, 7); g.moveTo(x - 6, y + 22); g.lineTo(x + 6, y + 22); },
      (x, y) => { for (const [i, j] of [[-10, -10], [10, -10], [-10, 10], [10, 10]] as const) { g.moveTo(x + i + 4, y + j); g.arc(x + i, y + j, 4, 0, 6.3); } },
    ];
    marks.forEach((mark, i) => {
      const x = 92 + i * 168;
      card(g, x - 48, 1260, 96, 96, 26, tiles[i]!);
      stroke(g, '#ffffff', 7, () => mark(x, 1308));
    });

    // Climate, always at hand along the lower edge
    stroke(g, '#2a2d32', 3, () => { g.moveTo(28, 1400); g.lineTo(996, 1400); });
    write(g, '21.5°', 132, 1522, 58, '#ffffff', 500, 'center');
    write(g, '21.5°', 892, 1522, 58, '#ffffff', 500, 'center');
    stroke(g, '#c9ccd0', 6, () => {
      for (const x of [262, 762]) { g.moveTo(x - 16, 1476); g.quadraticCurveTo(x - 12, 1512, x - 2, 1518); g.lineTo(x + 20, 1518); g.moveTo(x - 2, 1534); g.lineTo(x + 20, 1534); }
      g.moveTo(398, 1504); g.lineTo(424, 1480); g.lineTo(450, 1504); g.moveTo(406, 1498); g.lineTo(406, 1530); g.lineTo(442, 1530); g.lineTo(442, 1498);
      g.moveTo(538, 1504); g.arc(512, 1504, 26, 0, 6.3); g.moveTo(520, 1504); g.arc(512, 1504, 8, 0, 6.3);
      for (const y of [1488, 1505, 1522]) { g.moveTo(576, y); g.bezierCurveTo(590, y - 12, 604, y + 12, 630, y - 3); }
    });
    stroke(g, '#e2574c', 7, () => { g.moveTo(512, 1562); g.lineTo(530, 1590); g.lineTo(494, 1590); g.closePath(); });
  });

export const createClusterScreen = () =>
  canvasTexture(1024, 368, (g) => {
    g.fillStyle = '#08090b';
    g.fillRect(0, 0, 1024, 368);
    write(g, '0', 512, 206, 166, '#ffffff', 500, 'center');
    write(g, 'km/h', 512, 262, 34, '#93989f', 400, 'center');
    ['P', 'R', 'N', 'D'].forEach((gear, i) => write(g, gear, 84 + i * 52, 200, 44, i ? '#5b6067' : '#ffffff', i ? 500 : 700, 'center'));
    write(g, 'Hello', 70, 74, 32, '#c9ccd0', 500);
    write(g, '10:24', 954, 74, 32, '#c9ccd0', 500, 'right');
    write(g, '640 km', 954, 200, 44, '#ffffff', 600, 'right');
    card(g, 772, 226, 182, 12, 6, '#2c3036');
    card(g, 772, 226, 167, 12, 6, '#7fd6a4');
    write(g, '92%', 954, 282, 30, '#93989f', 400, 'right');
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

/** The wordmark on the steering-wheel boss. */
export const createBossBadge = () =>
  canvasTexture(360, 92, (g) => {
    g.fillStyle = '#d5d8da';
    g.font = `700 74px ${FONT}`;
    g.textAlign = 'center';
    g.fillText('VOLVO', 180, 70, 340);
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
