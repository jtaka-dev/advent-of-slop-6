// Day 6 — Goldberg's toy factory. A six-stage Rube Goldberg machine on one canvas, run by three pets:
// Philo (large orange cat) provides lift, Jinx (grey tabby) pops the balloon, Ivy (skinny brown-and-black
// dog) opens the package. The whole run is a pure function of elapsed seconds; nothing is simulated.

const W = 960;
const H = 540;
const GROUND = 470;

const C = {
  cream: '#f6ecd6',
  wall: '#efe2c4',
  wood: '#b98d5f',
  woodDark: '#8a623c',
  green: '#0f3b2d',
  red: '#b8232f',
  gold: '#e2ab2f',
  ink: '#1c1a17',
  blue: '#3a7bd5',
  purple: '#7a4fb5',
};

// ---- timeline (seconds) ----------------------------------------------------
const T = {
  ramp: [0, 1.8], // ball rolls down the ramp
  flight: [1.8, 2.3], // ball arcs off the ramp into the first domino
  dom0: 2.3, // first domino tips
  domStep: 0.3,
  domDur: 0.5,
  seesaw: [4.0, 4.5], // last domino lands on the plank, duck is fired
  duckFly: [4.5, 5.2], // duck arcs onto the trampoline
  bounce: [5.2, 5.85], // trampoline throws the duck up
  glide: [5.85, 7.15], // Philo's fan carries the duck to the balloon
  swat: [7.0, 7.9], // Jinx's paw; the balloon pops at 7.35
  pop: 7.35,
  boxFall: [7.5, 8.25], // the package drops
  ivyRun: [8.5, 9.4],
  ivyJump: [9.4, 9.7], // pounces the package at ~9.55
  party: 9.7,
  replay: 11.4, // the button comes back
} as const; // tuples, so indexing never yields `undefined`

// ---- helpers ---------------------------------------------------------------
const seg = (t: number, a: number, b: number): number => Math.min(1, Math.max(0, (t - a) / (b - a)));
const lerp = (a: number, b: number, u: number): number => a + (b - a) * u;
const easeIn = (u: number): number => u * u;
const easeOut = (u: number): number => 1 - (1 - u) * (1 - u);
const backOut = (u: number): number => 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2;

const canvas = document.querySelector<HTMLCanvasElement>('#machine');
const button = document.querySelector<HTMLButtonElement>('#go');
if (canvas === null || button === null) throw new Error('Missing #machine or #go');
// getContext only fails without a 2D context at all; `!` keeps the narrowing inside the draw functions below.
const ctx = canvas.getContext('2d')!;

const dpr = Math.min(devicePixelRatio || 1, 2);
canvas.width = W * dpr;
canvas.height = H * dpr;
ctx.scale(dpr, dpr);

const circle = (x: number, y: number, r: number, fill: string): void => {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 7);
  ctx.fillStyle = fill;
  ctx.fill();
};

const rr = (x: number, y: number, w: number, h: number, r: number, fill: string): void => {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
};

const line = (x1: number, y1: number, x2: number, y2: number, color: string, w = 3): void => {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.lineCap = 'round';
  ctx.stroke();
};

const text = (s: string, x: number, y: number, size: number, fill: string, weight = 700): void => {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.fillStyle = fill;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y);
};

const star = (x: number, y: number, r: number, fill: string, rot = 0): void => {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = rot + (i * Math.PI) / 5 - Math.PI / 2;
    const d = i % 2 === 0 ? r : r * 0.45;
    ctx.lineTo(x + d * Math.cos(a), y + d * Math.sin(a));
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
};

// ---- sound (tiny WebAudio synth, created on the first click) ----------------
let ac: AudioContext | undefined;
const tone = (f0: number, f1: number, dur: number, type: OscillatorType, vol = 0.12, when = 0): void => {
  ac ??= new AudioContext();
  const t0 = ac.currentTime + when;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t0);
  o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t0 + dur);
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g).connect(ac.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
};
const sfx = {
  click: () => tone(1100, 800, 0.05, 'square', 0.05),
  thwack: () => tone(300, 70, 0.14, 'sawtooth', 0.16),
  boing: () => tone(130, 430, 0.28, 'triangle', 0.2),
  pop: () => tone(950, 110, 0.13, 'square', 0.2),
  thud: () => tone(120, 55, 0.16, 'sine', 0.25),
  squeak: () => tone(700, 1500, 0.09, 'sine', 0.15),
  honk: () => {
    tone(233, 210, 0.32, 'sawtooth', 0.16);
    tone(293, 260, 0.32, 'sawtooth', 0.1, 0.02);
  },
};

// Events fire once, as the clock passes them.
const events: [number, () => void][] = [
  [T.dom0, sfx.click],
  [T.dom0 + T.domStep, sfx.click],
  [T.dom0 + 2 * T.domStep, sfx.click],
  [T.dom0 + 3 * T.domStep, sfx.click],
  [T.dom0 + 4 * T.domStep, sfx.click],
  [4.45, sfx.thwack],
  [T.bounce[0], sfx.boing],
  [T.pop, sfx.pop],
  [8.3, sfx.thud],
  [9.55, sfx.squeak],
  [T.party, sfx.honk],
  [T.party + 0.5, sfx.honk],
  [T.party + 1.0, sfx.honk],
];
let fired = 0;

// ---- set dressing -----------------------------------------------------------
const RA = { x: 110, y: 225 }; // ramp top
const RB = { x: 300, y: 335 }; // ramp bottom
const rampN = { x: 0.5, y: -0.864 }; // unit normal pointing up from the ramp
const DOMES = [
  { x: 345, c: C.red, icon: 'star' },
  { x: 385, c: C.gold, icon: 'heart' },
  { x: 425, c: C.green, icon: 'ball' },
  { x: 465, c: C.purple, icon: 'tri' },
  { x: 505, c: C.blue, icon: 'sq' },
] as const;
const SEESAW = { x: 585, y: 447, half: 75 };
const TRAMP = { x: 700, y: 450 }; // trampoline mat centre
const BALLOON = { x: 770, y: 155 };
const SHELF = { x: 840, y: 215, w: 100 };
const PHILO = { x: 868, y: GROUND };
const BOX_HOME = { x: 768, y: GROUND - 15 };

function backdrop(): void {
  ctx.fillStyle = C.wall;
  ctx.fillRect(0, 0, W, GROUND);
  ctx.fillStyle = C.wood;
  ctx.fillRect(0, GROUND, W, H - GROUND);
  ctx.fillStyle = C.woodDark;
  ctx.fillRect(0, GROUND, W, 4);
  for (let x = 40; x < W; x += 96) ctx.fillRect(x, GROUND + 4, 2, H - GROUND);

  // pennant string across the top
  ctx.strokeStyle = C.green;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 16) {
    const y = 22 + 20 * Math.sin((Math.PI * x) / W);
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  const flag = [C.red, C.gold, C.green, C.blue];
  let i = 0;
  for (let x = 36; x < W - 30; x += 64, i++) {
    const y = 22 + 20 * Math.sin((Math.PI * x) / W);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 26, y);
    ctx.lineTo(x + 13, y + 22);
    ctx.closePath();
    ctx.fillStyle = flag[i % 4] as string;
    ctx.fill();
  }

  // the factory's sign, nailed on crooked
  ctx.save();
  ctx.translate(150, 112);
  ctx.rotate(-0.05);
  rr(-84, -17, 168, 34, 7, C.green);
  text('TOY FACTORY Nº6', 0, 1, 15, C.gold);
  circle(-74, 0, 2.5, C.cream);
  circle(74, 0, 2.5, C.cream);
  ctx.restore();

  // Jinx's shelf
  rr(SHELF.x, SHELF.y, SHELF.w, 9, 3, C.woodDark);
  ctx.beginPath();
  ctx.moveTo(SHELF.x + 12, SHELF.y + 9);
  ctx.lineTo(SHELF.x + 12, SHELF.y + 26);
  ctx.lineTo(SHELF.x + 30, SHELF.y + 9);
  ctx.closePath();
  ctx.fillStyle = C.woodDark;
  ctx.fill();
}

function ramp(): void {
  ctx.fillStyle = C.woodDark;
  ctx.fillRect(284, RB.y, 10, GROUND - RB.y);
  line(RA.x, RA.y, RB.x, RB.y, C.wood, 10);
}

function trampoline(t: number): void {
  const dip = 6 * Math.sin(Math.PI * seg(t, T.bounce[0], T.bounce[0] + 0.25));
  line(TRAMP.x - 30, TRAMP.y + dip, TRAMP.x - 36, GROUND, C.red, 5);
  line(TRAMP.x + 30, TRAMP.y + dip, TRAMP.x + 36, GROUND, C.red, 5);
  ctx.save();
  ctx.translate(TRAMP.x, TRAMP.y + dip);
  ctx.beginPath();
  ctx.ellipse(0, 0, 38, 6, 0, 0, 7);
  ctx.fillStyle = C.blue;
  ctx.fill();
  ctx.restore();
}

function seesaw(t: number): number {
  // returns the plank angle; the duck rides the right end until it is fired
  const ang = -0.32 * easeOut(seg(t, T.seesaw[0], T.seesaw[1]));
  ctx.beginPath();
  ctx.moveTo(SEESAW.x - 16, GROUND);
  ctx.lineTo(SEESAW.x + 16, GROUND);
  ctx.lineTo(SEESAW.x, SEESAW.y + 4);
  ctx.closePath();
  ctx.fillStyle = C.green;
  ctx.fill();
  ctx.save();
  ctx.translate(SEESAW.x, SEESAW.y);
  ctx.rotate(ang);
  rr(-SEESAW.half, -4, SEESAW.half * 2, 8, 4, C.wood);
  ctx.restore();
  return ang;
}

const plankTip = (ang: number): { x: number; y: number } => ({
  x: SEESAW.x + 62 * Math.cos(ang) + 10 * Math.sin(ang),
  y: SEESAW.y + 62 * Math.sin(ang) - 10 * Math.cos(ang),
});

function dominoIcon(icon: string, x: number, y: number): void {
  ctx.fillStyle = C.cream;
  ctx.strokeStyle = C.cream;
  switch (icon) {
    case 'star':
      star(x, y, 6, C.cream);
      break;
    case 'heart':
      ctx.beginPath();
      ctx.moveTo(x, y + 5);
      ctx.bezierCurveTo(x - 8, y - 2, x - 4, y - 8, x, y - 3);
      ctx.bezierCurveTo(x + 4, y - 8, x + 8, y - 2, x, y + 5);
      ctx.fill();
      break;
    case 'ball':
      ctx.beginPath();
      ctx.arc(x, y, 5.5, 0, 7);
      ctx.lineWidth = 2;
      ctx.stroke();
      break;
    case 'tri':
      ctx.beginPath();
      ctx.moveTo(x, y - 6);
      ctx.lineTo(x + 6, y + 5);
      ctx.lineTo(x - 6, y + 5);
      ctx.closePath();
      ctx.fill();
      break;
    default:
      ctx.fillRect(x - 5, y - 5, 10, 10);
  }
}

function dominoes(t: number): void {
  DOMES.forEach((d, i) => {
    const start = T.dom0 + i * T.domStep;
    const ang = easeIn(seg(t, start, start + T.domDur)) * 1.5;
    ctx.save();
    ctx.translate(d.x + 16, GROUND);
    ctx.rotate(ang);
    rr(-16, -54, 16, 54, 3, d.c);
    dominoIcon(d.icon, -8, -40);
    ctx.restore();
  });
}

// ---- the actors -------------------------------------------------------------

function ball(t: number): void {
  let x: number, y: number, rot: number;
  if (t < T.ramp[1]) {
    const u = easeIn(seg(t, T.ramp[0], T.ramp[1]));
    x = lerp(RA.x, RB.x, u) + rampN.x * 11;
    y = lerp(RA.y, RB.y, u) + rampN.y * 11;
    rot = u * 18;
  } else if (t < T.flight[1]) {
    const u = seg(t, T.flight[0], T.flight[1]);
    x = lerp(RB.x + 6, 348, u);
    y = lerp(RB.y - 9, 412, u) - 36 * 4 * u * (1 - u);
    rot = 18 + u * 6;
  } else {
    // bounces off the domino and settles out of the way
    const u = easeOut(seg(t, T.flight[1], T.flight[1] + 0.5));
    x = lerp(348, 320, u);
    y = lerp(412, GROUND - 11, u) - 14 * 4 * u * (1 - u);
    rot = 24 + u * 4;
  }
  ctx.save();
  ctx.translate(x, y);
  circle(0, 0, 11, C.red);
  star(0, 0, 7, C.gold, rot);
  circle(-4, -5, 2.5, '#ffffff88');
  ctx.restore();
}

function duck(x: number, y: number, rot: number, s = 1): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(s, s);
  ctx.beginPath();
  ctx.ellipse(0, 2, 12, 8.5, 0, 0, 7);
  ctx.fillStyle = '#f2c230';
  ctx.fill();
  circle(8, -9, 6.5, '#f2c230');
  ctx.beginPath();
  ctx.moveTo(13, -11);
  ctx.lineTo(21, -8.5);
  ctx.lineTo(13, -6);
  ctx.closePath();
  ctx.fillStyle = '#e07b2a';
  ctx.fill();
  circle(9.5, -10.5, 1.4, C.ink);
  ctx.beginPath();
  ctx.ellipse(-2, 1, 5.5, 4, -0.3, 0, 7);
  ctx.fillStyle = '#d9a716';
  ctx.fill();
  ctx.restore();
}

function duckAt(t: number): { x: number; y: number; rot: number } | null {
  if (t < T.seesaw[0]) return { ...plankTip(0), y: plankTip(0).y - 8, rot: 0 };
  if (t < T.duckFly[0]) {
    const tip = plankTip(-0.32 * easeOut(seg(t, T.seesaw[0], T.seesaw[1])));
    return { ...tip, y: tip.y - 8, rot: -0.3 };
  }
  if (t < T.duckFly[1]) {
    const u = seg(t, T.duckFly[0], T.duckFly[1]);
    const from = plankTip(-0.32);
    return {
      x: lerp(from.x, TRAMP.x - 2, u),
      y: lerp(from.y - 8, TRAMP.y - 8, u) - 55 * 4 * u * (1 - u),
      rot: u * 5,
    };
  }
  if (t < T.bounce[1]) {
    const u = easeOut(seg(t, T.bounce[0], T.bounce[1]));
    return { x: lerp(TRAMP.x - 2, 726, u), y: lerp(TRAMP.y - 8, 230, u), rot: -0.2 + u * 0.4 };
  }
  if (t < T.pop) {
    const u = seg(t, T.glide[0], T.glide[1]);
    return {
      x: lerp(726, BALLOON.x - 4, u),
      y: lerp(230, BALLOON.y + 8, easeIn(u) * 0.4 + u * 0.6),
      rot: 0.2,
    };
  }
  if (t < 8.3) {
    // knocked out of the sky, lands soft on the trampoline
    const u = easeIn(seg(t, T.pop, 8.3));
    return { x: lerp(BALLOON.x - 4, TRAMP.x, u), y: lerp(BALLOON.y + 8, TRAMP.y - 8, u), rot: u * 3 };
  }
  return { x: TRAMP.x, y: TRAMP.y - 8, rot: 0 };
}

function balloon(t: number): void {
  const sway = Math.sin(t * 1.3) * 3;
  const bx = BALLOON.x + sway;
  if (t < T.pop) {
    ctx.strokeStyle = '#9a8d80';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(BALLOON.x, 42);
    ctx.quadraticCurveTo(BALLOON.x + sway, 90, bx, BALLOON.y - 26);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(bx, BALLOON.y, 22, 26, 0, 0, 7);
    ctx.fillStyle = C.red;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(bx - 8, BALLOON.y - 9, 5, 8, -0.4, 0, 7);
    ctx.fillStyle = '#ffffff55';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(bx - 4, BALLOON.y + 25);
    ctx.lineTo(bx + 4, BALLOON.y + 25);
    ctx.lineTo(bx, BALLOON.y + 31);
    ctx.closePath();
    ctx.fillStyle = C.red;
    ctx.fill();
  } else {
    // the loose string, still swinging
    ctx.strokeStyle = '#9a8d80';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(BALLOON.x, 42);
    ctx.quadraticCurveTo(BALLOON.x + 8 * Math.sin(t * 3), 75, BALLOON.x + 12 * Math.sin(t * 3 + 1), 105);
    ctx.stroke();
    const u = seg(t, T.pop, T.pop + 0.3);
    if (u < 1) {
      ctx.globalAlpha = 1 - u;
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 + 0.3;
        line(
          BALLOON.x + 20 * Math.cos(a) * (0.5 + u),
          BALLOON.y + 20 * Math.sin(a) * (0.5 + u),
          BALLOON.x + 46 * Math.cos(a) * (0.5 + u),
          BALLOON.y + 46 * Math.sin(a) * (0.5 + u),
          C.red,
          3,
        );
      }
      text('POP!', BALLOON.x + 40, BALLOON.y - 34, 20, C.red);
      ctx.globalAlpha = 1;
    }
  }
}

function box(t: number): void {
  if (t < T.pop) return;
  const burst = t >= 9.55;
  let x = BOX_HOME.x;
  let y: number;
  if (t < T.boxFall[1]) {
    const u = easeIn(seg(t, T.boxFall[0], T.boxFall[1]));
    y = lerp(BALLOON.y + 20, BOX_HOME.y, u);
  } else {
    y = BOX_HOME.y;
  }
  const squash = t >= T.boxFall[1] && t < T.boxFall[1] + 0.2 ? 1 - 0.25 * Math.sin(Math.PI * seg(t, T.boxFall[1], T.boxFall[1] + 0.2)) : 1;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, squash);
  rr(-17, -15, 34, 30, 4, '#a9743f');
  ctx.fillStyle = C.red;
  ctx.fillRect(-3, -15, 6, 30);
  ctx.fillRect(-17, -3, 34, 6);
  if (!burst) {
    rr(-20, -20, 40, 8, 3, '#8a5a2e');
    star(0, -22, 6, C.red);
  } else {
    // the lid spins away
    const u = seg(t, 9.55, 10.3);
    ctx.save();
    ctx.translate(lerp(0, 60, u), lerp(-20, 12, u) - 60 * 4 * u * (1 - u));
    ctx.rotate(u * 7);
    rr(-20, -4, 40, 8, 3, '#8a5a2e');
    ctx.restore();
  }
  ctx.restore();
  if (burst) {
    // three toys pop out of the package and stay out
    const u = seg(t, 9.55, 10.4);
    const toys: [number, number, number][] = [
      [-52, 8, 0],
      [0, -2, 1],
      [40, 6, 2],
    ];
    for (const [dx, dy, kind] of toys) {
      const tx = BOX_HOME.x + dx * easeOut(u);
      const ty = BOX_HOME.y + dy - 70 * 4 * u * (1 - u) * (kind === 1 ? 1.2 : 1);
      if (kind === 0) circle(tx, ty, 8, C.red);
      else if (kind === 1) star(tx, ty, 9, C.gold, u * 4);
      else duck(tx, ty, 0, 0.6);
    }
  }
}

// Jinx: small grey-brown tabby, on the shelf, one paw away from causing all of this.
function jinx(t: number): void {
  const party = t >= T.party;
  const bounce = party ? -Math.abs(Math.sin((t - T.party) * 6)) * 7 : 0;
  ctx.save();
  ctx.translate(SHELF.x + 42, SHELF.y + bounce);
  const fur = '#9a8d80';
  const stripe = '#6e6156';
  // tail, wrapped around her feet
  ctx.strokeStyle = fur;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(12, -6);
  ctx.quadraticCurveTo(30, 2, 14, 2);
  ctx.stroke();
  ctx.strokeStyle = stripe;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(22, -2);
  ctx.lineTo(24, 3);
  ctx.stroke();
  // body
  ctx.beginPath();
  ctx.ellipse(3, -16, 14, 17, 0.12, 0, 7);
  ctx.fillStyle = fur;
  ctx.fill();
  ctx.strokeStyle = stripe;
  ctx.lineWidth = 2.5;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(6, -18, 9 + i * 3.5, -0.9, 0.5);
    ctx.stroke();
  }
  // the swatting paw
  if (t > T.swat[0] && t < T.swat[1]) {
    const u = t < T.pop + 0.1 ? easeOut(seg(t, T.swat[0], T.pop)) : 1 - easeIn(seg(t, T.pop + 0.15, T.swat[1]));
    const px = lerp(-12, -96, u);
    const py = lerp(-22, -52, u);
    ctx.strokeStyle = fur;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-8, -22);
    ctx.lineTo(px, py);
    ctx.stroke();
    circle(px, py, 4.5, fur);
  }
  // head
  circle(-8, -38, 11, fur);
  for (const [ex, ey] of [
    [-16, -45],
    [-3, -46],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(ex - 4, ey + 6);
    ctx.lineTo(ex, ey - 5);
    ctx.lineTo(ex + 4, ey + 6);
    ctx.closePath();
    ctx.fillStyle = fur;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(ex - 2, ey + 4);
    ctx.lineTo(ex, ey - 2);
    ctx.lineTo(ex + 2, ey + 4);
    ctx.closePath();
    ctx.fillStyle = '#d8a0a0';
    ctx.fill();
  }
  ctx.strokeStyle = stripe;
  ctx.lineWidth = 2;
  line(-10, -48, -8, -44, stripe, 2);
  line(-6, -49, -5, -45, stripe, 2);
  circle(-13, -38, 1.6, C.ink);
  circle(-5, -38, 1.6, C.ink);
  ctx.beginPath();
  ctx.moveTo(-11, -33);
  ctx.lineTo(-7, -33);
  ctx.lineTo(-9, -31);
  ctx.closePath();
  ctx.fillStyle = '#d8a0a0';
  ctx.fill();
  ctx.strokeStyle = '#6e615688';
  ctx.lineWidth = 1;
  line(-14, -33, -24, -35, '#6e615688', 1);
  line(-14, -31, -24, -30, '#6e615688', 1);
  ctx.restore();
}

// Philo: large orange boy, sitting at the right, providing lift with a very small fan.
function philo(t: number): void {
  const gust = t > T.glide[0] - 0.2 && t < T.pop;
  const party = t >= T.party;
  const bounce = party ? -Math.abs(Math.sin((t - T.party) * 6 + 1)) * 8 : 0;
  ctx.save();
  ctx.translate(PHILO.x, PHILO.y + bounce);
  const fur = '#e8923a';
  const stripe = '#c9722a';
  const cream = '#f7d9ae';
  // tail
  ctx.strokeStyle = fur;
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(30, -14);
  ctx.quadraticCurveTo(62, -8, 54, -34);
  ctx.stroke();
  ctx.strokeStyle = stripe;
  ctx.lineWidth = 3;
  line(50, -22, 58, -24, stripe, 3);
  // big body
  ctx.beginPath();
  ctx.ellipse(0, -36, 42, 36, 0, 0, 7);
  ctx.fillStyle = fur;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-14, -28, 20, 24, 0.2, 0, 7);
  ctx.fillStyle = cream;
  ctx.fill();
  ctx.strokeStyle = stripe;
  ctx.lineWidth = 4;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(8, -40, 20 + i * 7, -1.3, -0.4);
    ctx.stroke();
  }
  // front legs
  line(-24, -14, -26, 0, fur, 9);
  line(-8, -12, -8, 0, fur, 9);
  // the fan arm
  const swing = gust ? Math.sin(t * 16) * 0.55 : party ? Math.sin(t * 10) * 0.8 : 0.25;
  ctx.save();
  ctx.translate(-30, -52);
  ctx.rotate(-0.9 + swing);
  line(0, 0, 0, -26, C.woodDark, 4);
  ctx.beginPath();
  ctx.ellipse(0, -34, 9, 13, 0, 0, 7);
  ctx.fillStyle = C.red;
  ctx.fill();
  ctx.restore();
  // head
  circle(-30, -74, 22, fur);
  for (const [ex, ey] of [
    [-44, -88],
    [-20, -90],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(ex - 6, ey + 9);
    ctx.lineTo(ex, ey - 7);
    ctx.lineTo(ex + 6, ey + 9);
    ctx.closePath();
    ctx.fillStyle = fur;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(ex - 3, ey + 6);
    ctx.lineTo(ex, ey - 2);
    ctx.lineTo(ex + 3, ey + 6);
    ctx.closePath();
    ctx.fillStyle = '#e8a0a0';
    ctx.fill();
  }
  ctx.strokeStyle = stripe;
  ctx.lineWidth = 3;
  line(-34, -95, -32, -89, stripe, 3);
  line(-27, -96, -26, -90, stripe, 3);
  // content half-closed eyes
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(-38, -76, 3.5, 0.2, Math.PI - 0.2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(-24, -76, 3.5, 0.2, Math.PI - 0.2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-34, -68);
  ctx.lineTo(-28, -68);
  ctx.lineTo(-31, -65);
  ctx.closePath();
  ctx.fillStyle = '#e8a0a0';
  ctx.fill();
  ctx.strokeStyle = '#1c1a1766';
  ctx.lineWidth = 1;
  line(-38, -66, -52, -70, '#1c1a1766', 1);
  line(-38, -63, -52, -62, '#1c1a1766', 1);
  line(-24, -66, -10, -70, '#1c1a1766', 1);
  line(-24, -63, -10, -62, '#1c1a1766', 1);
  ctx.restore();

  // gust lines toward the duck's flight path
  if (gust) {
    ctx.save();
    ctx.strokeStyle = '#3a7bd588';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 14]);
    ctx.lineDashOffset = -t * 90;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(PHILO.x - 60 - i * 6, PHILO.y - 90 - i * 14);
      ctx.quadraticCurveTo(790 - i * 14, 330, 742 - i * 10, 240 - i * 20);
      ctx.stroke();
    }
    ctx.restore();
  }
}

// Ivy: very skinny, medium-large, brown and black, and absolutely not invited.
function ivy(t: number): void {
  let x: number;
  if (t < T.ivyRun[0]) x = -90;
  else if (t < T.ivyRun[1]) x = lerp(-90, 690, seg(t, T.ivyRun[0], T.ivyRun[1]));
  else if (t < T.ivyJump[1]) x = lerp(690, 778, seg(t, T.ivyJump[0], T.ivyJump[1]));
  else x = 778;
  const jumping = t >= T.ivyJump[0] && t < T.ivyJump[1];
  const run = t >= T.ivyRun[0] && t < T.ivyRun[1];
  const party = t >= T.party;
  const jumpY = jumping ? -Math.sin(Math.PI * seg(t, T.ivyJump[0], T.ivyJump[1])) * 46 : 0;
  const bounce = party ? -Math.abs(Math.sin((t - T.party) * 6 + 2)) * 8 : 0;
  const y = GROUND + jumpY + bounce;
  const legPhase = run || party ? t * (run ? 26 : 10) : 0;

  ctx.save();
  ctx.translate(x, y);
  const fur = '#8a5a33';
  const dark = '#33261a';
  // tail, wagging like a metronome with opinions
  const wag = Math.sin(legPhase * (party ? 2 : 1.4)) * 0.6;
  ctx.save();
  ctx.translate(-34, -42);
  ctx.rotate(-0.9 + wag);
  line(0, 0, 0, -22, fur, 5);
  circle(0, -24, 4, dark);
  ctx.restore();
  // the very long, very skinny legs
  for (const [lx, ph] of [
    [24, 0],
    [30, Math.PI],
    [-24, Math.PI],
    [-18, 0],
  ] as const) {
    const sw = run ? Math.sin(legPhase + ph) * 0.7 : 0;
    ctx.save();
    ctx.translate(lx, -34);
    ctx.rotate(sw);
    line(0, 0, 0, 34, fur, 5);
    circle(0, 34, 3.5, dark);
    ctx.restore();
  }
  // long low body
  ctx.beginPath();
  ctx.ellipse(0, -40, 36, 13, -0.06, 0, 7);
  ctx.fillStyle = fur;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-6, -46, 24, 8, -0.06, 0, 7);
  ctx.fillStyle = dark;
  ctx.fill();
  // neck and head, held high and forward
  line(28, -46, 44, -62, fur, 9);
  ctx.beginPath();
  ctx.ellipse(48, -66, 14, 10, 0.25, 0, 7);
  ctx.fillStyle = fur;
  ctx.fill();
  rr(54, -68, 18, 9, 4, fur); // the long snout
  circle(71, -64, 3.5, dark); // nose
  ctx.beginPath(); // floppy ear
  ctx.ellipse(42, -70, 6, 11, 0.5, 0, 7);
  ctx.fillStyle = dark;
  ctx.fill();
  circle(52, -69, 2, C.ink); // eye
  ctx.restore();
}

// ---- confetti, captions, banner ---------------------------------------------

type Bit = { x: number; y: number; vx: number; vy: number; r: number; spin: number; c: string };
let confetti: Bit[] | null = null;

function party(t: number): void {
  if (confetti === null && t > T.party) {
    const cols = [C.red, C.gold, C.green, C.blue, C.purple, '#e8923a'];
    confetti = Array.from({ length: 130 }, () => ({
      x: BOX_HOME.x,
      y: BOX_HOME.y - 10,
      vx: (Math.random() - 0.5) * 560,
      vy: -140 - Math.random() * 380,
      r: Math.random() * 7,
      spin: (Math.random() - 0.5) * 14,
      c: cols[Math.floor(Math.random() * cols.length)] as string,
    }));
  }
  if (confetti !== null) {
    const dt = t - T.party;
    for (const p of confetti) {
      const px = p.x + p.vx * dt;
      const py = p.y + p.vy * dt + 260 * dt * dt;
      if (py > H + 10) continue;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(p.r + p.spin * dt);
      ctx.fillStyle = p.c;
      ctx.fillRect(-4, -2.5, 8, 5);
      ctx.restore();
    }
  }
  const u = backOut(seg(t, T.party, T.party + 0.45));
  if (u > 0) {
    ctx.save();
    ctx.translate(W / 2, 162); // below the wall sign, clear of the captions
    ctx.scale(u, u);
    ctx.rotate(-0.03);
    text('THE TOY FACTORY IS OPEN!', 0, 0, 44, C.red);
    text('run by Jinx, Philo & Ivy · supervision: none', 0, 40, 18, C.green, 400);
    ctx.restore();
  }
}

const CAPTIONS: [number, number, string][] = [
  [0.3, T.flight[1], 'Stage 1 · the ball has one job'],
  [T.flight[1], T.seesaw[0], 'Stage 2 · dominoes, but make them toys'],
  [T.seesaw[0], T.bounce[0], 'Stage 3 · the seesaw fires the duck'],
  [T.bounce[0], T.pop, 'Stage 4 · Philo provides lift'],
  [T.pop, T.boxFall[1], 'Stage 5 · Jinx does not ask twice'],
  [T.boxFall[1], T.party, 'Stage 6 · the package lands. Ivy was not invited.'],
];

function captions(t: number): void {
  for (const [a, b, s] of CAPTIONS) {
    if (t < a || t > b) continue;
    ctx.globalAlpha = Math.min(1, (t - a) / 0.25, (b - t) / 0.25);
    text(s, W / 2, 66, 19, C.green);
    ctx.globalAlpha = 1;
  }
}

// ---- run loop ---------------------------------------------------------------

function draw(t: number): void {
  backdrop();
  balloon(t);
  ramp();
  trampoline(t);
  seesaw(t);
  dominoes(t);
  box(t);
  philo(t);
  jinx(t);
  ivy(t);
  ball(t);
  const d = duckAt(t);
  if (d !== null) duck(d.x, d.y, d.rot);
  party(t);
  captions(t);
}

let running = false;
let start = 0;

const frame = (now: number): void => {
  const t = running ? (now - start) / 1000 : 0;
  if (running) {
    while (fired < events.length && t >= (events[fired] as [number, () => void])[0]) {
      (events[fired] as [number, () => void])[1]();
      fired++;
    }
    if (t > T.replay && button.hidden) {
      button.textContent = 'Run it again';
      button.hidden = false;
    }
  }
  draw(t);
  requestAnimationFrame(frame);
};

const begin = (): void => {
  ac ??= new AudioContext();
  void ac.resume();
  running = true;
  start = performance.now();
  fired = 0;
  confetti = null;
  button.hidden = true;
  button.textContent = 'Open the factory';
};

button.addEventListener('click', begin);
// `#auto` starts the machine on load; `#shot=<seconds>` draws one frozen moment without the animation loop
// (headless Chrome screenshots need a still frame — virtual time does not drive requestAnimationFrame).
const shot = /^#shot=([\d.]+)$/.exec(location.hash);
if (shot !== null) {
  const at = Number(shot[1] as string);
  if (at > 0) button.hidden = true; // a frozen mid-run frame is not an idle page
  draw(at);
} else {
  requestAnimationFrame(frame);
  if (location.hash === '#auto') setTimeout(begin, 300);
}

// Makes this a module, so its top-level names stay out of badge.ts's way (tsc sees both as scripts otherwise).
export {};