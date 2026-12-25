// Every texture is drawn in code when the page opens; nothing is downloaded.
import * as THREE from 'three';

const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const wrap = (c, colour = true) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (colour) t.colorSpace = THREE.SRGBColorSpace; return t; };

/** Raised lettering, ribs and tread sipes, drawn as a height map and turned into a normal map. */
export function tyreNormals(W) {
  const H = W / 8, [c, g] = sheet(W, H), k = H / 256;
  g.fillStyle = '#808080'; g.fillRect(0, 0, W, H);
  const band = (v, h, l) => { g.fillStyle = `rgb(${l},${l},${l})`; g.fillRect(0, H - (v + h) * H, W, h * H); };
  // Sidewall (lower half of the texture)
  for (const [v, l] of [[.03, 175], [.055, 95], [.40, 170], [.425, 90], [.445, 165], [.468, 95]]) band(v, .012, l);
  for (let i = 0; i < 240; i++) { g.fillStyle = i % 2 ? '#8e8e8e' : '#747474'; g.fillRect(i / 240 * W, H - .40 * H, W / 240, .055 * H); }
  g.fillStyle = '#c4c4c4'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < 3; i++) for (const [t, o, s] of [['M8 COMPETITION', 0, 30], ['275/35 R20', .17, 22]]) { g.font = `800 ${s * k}px Archivo, Arial, sans-serif`; g.fillText(t, ((i + o) / 3 + .12) * W, H - .20 * H); }
  // Tread (upper half): slanted sipes between the grooves
  g.strokeStyle = '#303030'; g.lineWidth = 3 * k;
  for (let i = 0; i < 84; i++) { const x = i / 84 * W; for (const [a, b, s] of [[.51, .60, 14], [.63, .70, -10], [.72, .78, 8], [.80, .87, -10], [.90, .99, 14]]) { g.beginPath(); g.moveTo(x, H - a * H); g.lineTo(x + s * k, H - b * H); g.stroke(); } }

  const src = g.getImageData(0, 0, W, H).data, out = g.createImageData(W, H), d = out.data, at = (x, y) => src[(Math.min(H - 1, Math.max(0, y)) * W + (x + W) % W) * 4];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const nx = (at(x - 1, y) - at(x + 1, y)) / 90, ny = (at(x, y + 1) - at(x, y - 1)) / 90, l = Math.hypot(nx, ny, 1), i = (y * W + x) * 4;
    d[i] = (nx / l * .5 + .5) * 255; d[i + 1] = (ny / l * .5 + .5) * 255; d[i + 2] = (1 / l * .5 + .5) * 255; d[i + 3] = 255;
  }
  g.putImageData(out, 0, 0);
  return wrap(c, false);
}

/** Cross-drilled brake disc, 400 mm across the tile. */
export function discMap() {
  const S = 1024, [c, g] = sheet(S, S), m = S / .4;
  g.fillStyle = '#3a3b3d'; g.fillRect(0, 0, S, S); g.translate(S / 2, S / 2);
  g.fillStyle = '#77797c'; g.beginPath(); g.arc(0, 0, .196 * m, 0, 7); g.fill();
  for (let r = .120; r < .196; r += .0011) { const l = 100 + Math.sin(r * 9e4) * 14; g.strokeStyle = `rgb(${l},${l},${l + 3})`; g.lineWidth = .0006 * m; g.beginPath(); g.arc(0, 0, r * m, 0, 7); g.stroke(); }
  g.fillStyle = '#0a0a0a';
  for (let i = 0; i < 40; i++) for (let j = 0; j < 4; j++) { const a = (i + j * .28) / 40 * Math.PI * 2, r = (.133 + j * .0165) * m; g.beginPath(); g.arc(Math.cos(a) * r, Math.sin(a) * r, .0031 * m, 0, 7); g.fill(); }
  g.fillStyle = '#1b1c1e'; g.beginPath(); g.arc(0, 0, .117 * m, 0, 7); g.fill();
  return wrap(c);
}

/** Honeycomb for the lower intakes. One tile is 60 x 34.6 mm and holds two cells. */
export function combMap() {
  const [c, g] = sheet(256, 148), w = 256, h = 148, r = w / 3;
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 15; g.lineJoin = 'round';
  for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h], [w / 2, h / 2]]) { g.beginPath(); for (let i = 0; i < 6; i++) g.lineTo(x + r * Math.cos(i * Math.PI / 3), y + r * Math.sin(i * Math.PI / 3)); g.closePath(); g.stroke(); }
  const t = wrap(c); t.repeat.set(1 / .06, 1 / .0346); return t;
}

export function roundelMap(S) {
  const [c, g] = sheet(S, S), R = S / 2; g.translate(R, R);
  const disc = (r, f) => { g.fillStyle = f; g.beginPath(); g.arc(0, 0, r * R, 0, 7); g.fill(); };
  disc(1.5, '#aeb2b7'); disc(.95, '#0b0b0d'); disc(.60, '#c9cdd1');
  for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#1479c4' : '#f2f4f5'; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, .56 * R, i * Math.PI / 2, (i + 1) * Math.PI / 2); g.fill(); }
  g.fillStyle = '#eef0f2'; g.font = `700 ${.34 * R}px Archivo, Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const [t, a] of [['B', -.78], ['M', 0], ['W', .78]]) { g.save(); g.rotate(a); g.translate(0, -.77 * R); g.fillText(t, 0, 0); g.restore(); }
  return wrap(c);
}

const stripes = g => { for (const [x, f] of [[40, '#58b0e6'], [92, '#1c3f94'], [144, '#e2242b']]) { g.fillStyle = f; g.fillRect(x, 14, 44, 150); } g.fillStyle = '#e4e7ea'; g.textBaseline = 'alphabetic'; g.font = '850 206px Archivo, Arial, sans-serif'; g.fontStretch = 'expanded'; };
/** Three stripes and one word: "M8" for the grille and flanks, "M" for the brakes. */
export function mBadge(word, W) {
  const [c, g] = sheet(W, 180); g.transform(1, 0, -.22, 1, 40, 0); stripes(g); g.fillText(word, 206, 164, W - 252); // never wider than the plate, whatever the font
  return wrap(c);
}

/** Headlamp housing: ribbed dark metal, bright frames round the light guides, blue accents. Covers z .52-.94, y .59-.80. */
export function lampMap({ lamp, drl, beam }) {
  const W = 1536, H = 768, [c, g] = sheet(W, H), X = z => (z - .52) / .42 * W, Y = y => (1 - (y - .59) / .21) * H, mm = W / 420;
  const path = P => { g.beginPath(); for (const [z, y] of P) g.lineTo(X(z), Y(y)); g.closePath(); };
  g.fillStyle = '#17191c'; g.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += 3.2 * mm) { const l = g.createLinearGradient(0, y, 0, y + 3.2 * mm); l.addColorStop(0, '#4a4f55'); l.addColorStop(.35, '#24272b'); l.addColorStop(1, '#0c0d0f'); g.fillStyle = l; g.fillRect(0, y, W, 3.2 * mm); }
  g.lineJoin = 'round';
  for (const P of drl) { path(P); g.strokeStyle = '#0a0b0c'; g.lineWidth = 15 * mm; g.stroke(); g.strokeStyle = '#c8cdd2'; g.lineWidth = 6.5 * mm; g.stroke(); }
  for (const [z, y, r] of beam) {
    const x = X(z), v = Y(y), R = r * 1000 * mm; g.fillStyle = '#08090a'; g.beginPath(); g.arc(x, v, R * 1.75, 0, 7); g.fill();
    g.strokeStyle = '#8e949a'; g.lineWidth = 1.2 * mm; g.beginPath(); g.arc(x, v, R * 1.75, 0, 7); g.stroke();
    g.strokeStyle = '#2a8cff'; g.lineWidth = 2.6 * mm; g.lineCap = 'round'; for (const a of [.62, .62 + Math.PI]) { g.beginPath(); g.arc(x, v, R * 1.55, a - .42, a + .42); g.stroke(); }
  }
  path(lamp); g.strokeStyle = '#a4a9af'; g.lineWidth = 5 * mm; g.stroke();
  return wrap(c);
}

/** Fine vertical prisms in the red lens. */
export function prismMap() {
  const [c, g] = sheet(64, 4), l = g.createLinearGradient(0, 0, 64, 0); l.addColorStop(0, '#fff'); l.addColorStop(.7, '#b9b9b9'); l.addColorStop(.86, '#6e6e6e'); l.addColorStop(1, '#fff');
  g.fillStyle = l; g.fillRect(0, 0, 64, 4); return wrap(c);
}

/** Sharp glowing text and dials for the three displays. Black stays black, so the same picture serves as the light it gives off. */
const FACE = 'Archivo, Arial, sans-serif';
export function clusterMap() {
  const [c, g] = sheet(1024, 244); g.fillStyle = '#020304'; g.fillRect(0, 0, 1024, 244); g.textBaseline = 'middle'; g.lineCap = 'butt';
  const wash = g.createLinearGradient(0, 0, 0, 244); wash.addColorStop(0, '#04070d'); wash.addColorStop(1, '#0b1420'); g.fillStyle = wash; g.fillRect(330, 0, 364, 244);
  // Two half dials that open towards the middle, as in the M display
  for (const [x, s, val, unit, marks] of [[232, 1, '0', 'km/h', ['0', '80', '160', '240', '330']], [792, -1, 'P', '1/min x1000', ['0', '2', '4', '6', '8']]]) {
    const at = t => s > 0 ? Math.PI * (.80 + t * 1.12) : Math.PI * (.20 - t * 1.12), R = 104;
    g.strokeStyle = '#26313f'; g.lineWidth = 12; g.beginPath(); g.arc(x, 126, R, at(0), at(1), s < 0); g.stroke();
    g.strokeStyle = s > 0 ? '#d8e6f5' : '#d8e6f5'; g.lineWidth = 3; g.beginPath(); g.arc(x, 126, R + 8, at(0), at(1), s < 0); g.stroke();
    if (s < 0) { g.strokeStyle = '#e0241f'; g.lineWidth = 12; g.beginPath(); g.arc(x, 126, R, at(.86), at(1), true); g.stroke(); }
    for (let i = 0; i <= 24; i++) { const a = at(i / 24), k = i % 6 ? 7 : 15; g.strokeStyle = '#eef4fb'; g.lineWidth = i % 6 ? 1.6 : 3; g.beginPath(); g.moveTo(x + Math.cos(a) * (R + 6), 126 + Math.sin(a) * (R + 6)); g.lineTo(x + Math.cos(a) * (R + 6 - k), 126 + Math.sin(a) * (R + 6 - k)); g.stroke(); }
    g.fillStyle = '#b9c6d4'; g.font = '600 17px ' + FACE; g.textAlign = 'center'; marks.forEach((m, i) => { const a = at(i / 4); g.fillText(m, x + Math.cos(a) * (R - 28), 126 + Math.sin(a) * (R - 28)); });
    g.strokeStyle = '#ff3a24'; g.lineWidth = 5; { const a = at(.004); g.beginPath(); g.moveTo(x + Math.cos(a) * (R - 40), 126 + Math.sin(a) * (R - 40)); g.lineTo(x + Math.cos(a) * (R + 6), 126 + Math.sin(a) * (R + 6)); g.stroke(); }
    g.fillStyle = '#fff'; g.font = '700 62px ' + FACE; g.fillText(val, x, 122); g.fillStyle = '#8ea0b3'; g.font = '500 15px ' + FACE; g.fillText(unit, x, 166);
  }
  g.fillStyle = '#e9f1f9'; g.font = '700 30px ' + FACE; g.fillText('M8', 512, 58); g.fillStyle = '#7f92a6'; g.font = '500 18px ' + FACE; g.fillText('COMPETITION', 512, 86);
  g.strokeStyle = '#2b80d8'; g.lineWidth = 3; g.beginPath(); g.moveTo(430, 206); g.lineTo(492, 112); g.moveTo(594, 206); g.lineTo(532, 112); g.stroke(); // the road ahead
  g.strokeStyle = '#dfe9f4'; g.setLineDash([12, 10]); g.beginPath(); g.moveTo(512, 208); g.lineTo(512, 114); g.stroke(); g.setLineDash([]);
  return wrap(c);
}
export function screenMap() {
  const [c, g] = sheet(1536, 556); g.fillStyle = '#04070b'; g.fillRect(0, 0, 1536, 556); g.textBaseline = 'middle'; g.lineCap = g.lineJoin = 'round';
  const card = (x, y, w, h, a, b) => { const l = g.createLinearGradient(x, y, x + w, y + h); l.addColorStop(0, a); l.addColorStop(1, b); g.fillStyle = l; g.beginPath(); g.roundRect(x, y, w, h, 20); g.fill(); };
  const text = (t, x, y, size, f = '#f2f6fa', w = 700, al = 'left') => { g.fillStyle = f; g.font = w + ' ' + size + 'px ' + FACE; g.textAlign = al; g.fillText(t, x, y); };
  g.fillStyle = '#0b1017'; g.fillRect(0, 0, 118, 556);
  ['nav', 'note', 'phone', 'car', 'apps'].forEach((n, i) => { if (!i) card(16, 66, 86, 82, '#1c5fa8', '#123f74'); g.save(); g.translate(59, 107 + i * 94); g.scale(.62, .62); ICON[n](g, i ? '#93a3b4' : '#fff'); g.restore(); });
  // Map: water, park, a loose web of streets, the route and the car
  const X = 138, Y = 66, W = 830, H = 470; g.save(); g.beginPath(); g.roundRect(X, Y, W, H, 20); g.clip(); card(X, Y, W, H, '#0e1c2b', '#0a131e');
  g.fillStyle = '#0c2f4b'; g.beginPath(); g.moveTo(X, 420); g.bezierCurveTo(300, 380, 360, 520, 520, 470); g.bezierCurveTo(640, 430, 660, 560, 760, 560); g.lineTo(X, 560); g.fill();
  g.fillStyle = '#12301f'; g.beginPath(); g.ellipse(790, 170, 120, 66, -.3, 0, 7); g.fill();
  g.strokeStyle = '#22384d'; g.lineWidth = 5; for (let i = -4; i < 16; i++) { g.beginPath(); g.moveTo(X + i * 78, 40); g.quadraticCurveTo(X + 60 + i * 70, 300, X + 170 + i * 66, 560); g.stroke(); g.beginPath(); g.moveTo(X - 10, 60 + i * 58); g.quadraticCurveTo(500, 10 + i * 62, 980, 90 + i * 50); g.stroke(); }
  g.strokeStyle = '#3d5a76'; g.lineWidth = 15; g.beginPath(); g.moveTo(X - 10, 250); g.bezierCurveTo(330, 190, 560, 330, 980, 250); g.stroke(); g.beginPath(); g.moveTo(520, 40); g.bezierCurveTo(500, 240, 610, 380, 590, 560); g.stroke();
  for (const [col, w] of [['#0b3a78', 24], ['#3ea2ff', 14]]) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(420, 430); g.bezierCurveTo(440, 330, 560, 330, 556, 262); g.bezierCurveTo(550, 180, 720, 250, 860, 120); g.stroke(); }
  g.fillStyle = '#e2242b'; g.beginPath(); g.arc(860, 112, 15, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(860, 112, 6, 0, 7); g.fill();
  g.beginPath(); g.moveTo(420, 392); g.lineTo(446, 452); g.lineTo(420, 438); g.lineTo(394, 452); g.fill();
  card(X + 22, Y + 22, 300, 92, 'rgba(8,14,22,.94)', 'rgba(8,14,22,.94)'); g.strokeStyle = '#fff'; g.lineWidth = 8; g.beginPath(); g.moveTo(190, 158); g.lineTo(190, 128); g.lineTo(224, 128); g.moveTo(212, 114); g.lineTo(226, 128); g.lineTo(212, 142); g.stroke(); text('350 m', 252, 120, 36); text('Ring road', 252, 154, 23, '#93a7bb', 500); g.restore();
  card(990, 66, 528, 226, '#22324b', '#0f1726'); text('Sport Plus', 1022, 122, 42); text('M xDrive 4WD', 1022, 166, 27, '#9fb1c4', 500);
  for (let i = 0; i < 24; i++) { g.fillStyle = i < 15 ? '#58b0e6' : i < 19 ? '#1c3f94' : '#e2242b'; g.globalAlpha = i < 17 ? 1 : .28; g.fillRect(1022 + i * 19.6, 214, 13, 44); } g.globalAlpha = 1;
  card(990, 310, 528, 226, '#36201f', '#150d11'); card(1016, 336, 174, 174, '#e2242b', '#3b1015'); g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 5; for (const r of [22, 42, 62]) { g.beginPath(); g.arc(1103, 423, r, 0, 7); g.stroke(); }
  text('Night drive', 1220, 370, 36); text('Radio 98.2', 1220, 410, 25, '#c69aa0', 500); g.fillStyle = '#4a2f31'; g.fillRect(1220, 446, 264, 7); g.fillStyle = '#fff'; g.fillRect(1220, 446, 120, 7); [['prev', 1250], ['play', 1350], ['next', 1450]].forEach(([n, x]) => { g.save(); g.translate(x, 492); g.scale(.5, .5); ICON[n](g, '#fff'); g.restore(); });
  text('M8', 142, 34, 32); text('21:08', 1514, 34, 32, '#dce5ee', 600, 'right'); text('18 °C', 1400, 34, 27, '#93a3b4', 500, 'right');
  return wrap(c);
}
/** Climate read-out on black glass. */
export function climateMap() {
  const [c, g] = sheet(1024, 157); g.fillStyle = '#050506'; g.fillRect(0, 0, 1024, 157); g.textBaseline = 'middle'; g.textAlign = 'center';
  g.fillStyle = '#eef3f8'; g.font = '600 74px ' + FACE; g.fillText('21.0', 118, 82); g.fillText('21.0', 906, 82); g.font = '600 32px ' + FACE; g.fillText('°C', 226, 62); g.fillText('°C', 798, 62);
  g.fillStyle = '#ffb35c'; g.fillText('AUTO', 356, 82); g.fillStyle = '#8d99a6'; g.fillText('A/C', 668, 82);
  for (let i = 0; i < 7; i++) { g.fillStyle = i < 4 ? '#58b0e6' : '#27313c'; g.fillRect(444 + i * 23, 104 - i * 8, 13, 14 + i * 8); }
  return wrap(c);
}

/** Symbols drawn on a 100 x 100 field round the origin, in one colour. */
const P = (g, f, w = 8) => { g.strokeStyle = g.fillStyle = f; g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; };
const run = (g, ...p) => { g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); }, arc = (g, x, y, r, a = 0, b = 7) => { g.beginPath(); g.arc(x, y, r, a, b); };
const tri = (g, x, d) => { run(g, [x - 13 * d, -24], [x + 17 * d, 0], [x - 13 * d, 24]); g.closePath(); g.fill(); };
const waves = (g, x, y) => { for (const o of [-20, 0, 20]) { g.beginPath(); g.moveTo(x + o, y + 16); g.bezierCurveTo(x + o - 14, y + 4, x + o + 14, y - 4, x + o, y - 16); g.stroke(); } };
const ICON = {
  plus: (g, f) => { P(g, f, 14); run(g, [-30, 0], [30, 0]); g.stroke(); run(g, [0, -30], [0, 30]); g.stroke(); }, minus: (g, f) => { P(g, f, 14); run(g, [-30, 0], [30, 0]); g.stroke(); },
  next: (g, f) => { P(g, f); tri(g, -14, 1); tri(g, 14, 1); }, prev: (g, f) => { P(g, f); tri(g, 14, -1); tri(g, -14, -1); }, play: (g, f) => { P(g, f); g.fillRect(-20, -26, 13, 52); g.fillRect(7, -26, 13, 52); },
  phone: (g, f) => { P(g, f, 15); g.beginPath(); g.moveTo(-26, -28); g.quadraticCurveTo(-30, 26, 28, 28); g.stroke(); P(g, f, 21); run(g, [-26, -28], [-18, -14]); g.stroke(); run(g, [28, 28], [14, 20]); g.stroke(); },
  mic: (g, f) => { P(g, f); g.beginPath(); g.roundRect(-11, -36, 22, 44, 11); g.fill(); arc(g, 0, -4, 24, .1, Math.PI - .1); g.stroke(); run(g, [0, 20], [0, 36]); g.stroke(); run(g, [-14, 36], [14, 36]); g.stroke(); },
  res: (g, f) => { P(g, f); arc(g, 0, 4, 30, -Math.PI * 1.15, Math.PI * .15); g.stroke(); run(g, [0, 4], [16, -14]); g.stroke(); arc(g, 0, 4, 5); g.fill(); run(g, [-14, 34], [14, 34]); g.stroke(); },
  lim: (g, f) => { P(g, f); arc(g, 0, 0, 32); g.stroke(); g.font = '700 32px ' + FACE; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('LIM', 0, 2, 44); },
  gap: (g, f) => { P(g, f); g.beginPath(); g.roundRect(-34, -20, 28, 18, 6); g.fill(); g.fillRect(-38, -4, 36, 14); for (const x of [10, 24, 38]) { run(g, [x, -16], [x, 10]); g.stroke(); } run(g, [-36, 28], [38, 28]); g.stroke(); },
  assist: (g, f) => { P(g, f); arc(g, 0, 0, 24); g.stroke(); run(g, [-24, 0], [24, 0]); g.stroke(); run(g, [0, 0], [0, 24]); g.stroke(); run(g, [-40, 30], [-34, -30]); g.stroke(); run(g, [40, 30], [34, -30]); g.stroke(); },
  power: (g, f) => { P(g, f, 10); arc(g, 0, 4, 28, -Math.PI * .28, Math.PI * 1.28); g.stroke(); run(g, [0, -34], [0, -2]); g.stroke(); },
  temp: (g, f) => { P(g, f); arc(g, 0, 24, 13); g.fill(); g.beginPath(); g.roundRect(-9, -36, 18, 60, 9); g.stroke(); run(g, [0, -8], [0, 20]); g.stroke(); },
  seat: (g, f) => { P(g, f, 12); run(g, [-30, -30], [-18, 22], [22, 22]); g.stroke(); P(g, f, 6); g.save(); g.scale(.75, .75); waves(g, 18, -12); g.restore(); },
  fan: (g, f) => { P(g, f); for (let i = 0; i < 4; i++) { g.save(); g.rotate(i * Math.PI / 2); g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-22, -14, -18, -42, 8, -38); g.bezierCurveTo(18, -26, 8, -12, 0, 0); g.fill(); g.restore(); } },
  defrost: (g, f) => { P(g, f, 7); g.beginPath(); g.moveTo(-40, 20); g.quadraticCurveTo(0, 32, 40, 20); g.lineTo(26, -26); g.quadraticCurveTo(0, -34, -26, -26); g.closePath(); g.stroke(); waves(g, 0, -2); },
  rear: (g, f) => { P(g, f, 7); g.beginPath(); g.roundRect(-38, -28, 76, 54, 8); g.stroke(); waves(g, 0, 0); },
  recirc: (g, f) => { P(g, f, 7); g.beginPath(); g.moveTo(-42, 24); g.lineTo(-36, 0); g.lineTo(-18, -20); g.lineTo(18, -20); g.lineTo(36, 0); g.lineTo(42, 24); g.stroke(); arc(g, 0, 8, 13, .6, 5.6); g.stroke(); run(g, [6, 6], [14, 0], [18, 10]); g.stroke(); },
  hazard: g => { P(g, '#ff4038', 9); run(g, [0, -34], [36, 28], [-36, 28]); g.closePath(); g.stroke(); run(g, [0, -10], [15, 16], [-15, 16]); g.closePath(); g.stroke(); },
  park: (g, f) => { P(g, f); g.font = '700 46px ' + FACE; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('P', -14, 2); for (const r of [14, 26, 38]) { arc(g, 0, 0, r, -.55, .55); g.stroke(); } },
  window: (g, f) => { P(g, f, 7); g.beginPath(); g.moveTo(-36, 24); g.lineTo(-24, -24); g.lineTo(34, -24); g.lineTo(34, 24); g.closePath(); g.stroke(); run(g, [4, 12], [4, -10]); g.stroke(); run(g, [-6, 0], [4, -11], [14, 0]); g.stroke(); },
  lock: (g, f) => { P(g, f); g.beginPath(); g.roundRect(-24, -4, 48, 36, 6); g.fill(); arc(g, 0, -8, 16, Math.PI, 0); g.stroke(); }, unlock: (g, f) => { P(g, f); g.beginPath(); g.roundRect(-30, -4, 48, 36, 6); g.fill(); arc(g, 24, -8, 16, Math.PI, 0); g.stroke(); },
  mirror: (g, f) => { P(g, f, 7); g.beginPath(); g.roundRect(-34, -22, 56, 40, 16); g.stroke(); run(g, [22, 6], [38, 24]); g.stroke(); },
  sound: (g, f) => { P(g, f); g.beginPath(); g.roundRect(-40, -12, 40, 24, 8); g.stroke(); for (const r of [16, 30, 44]) { arc(g, 2, 0, r, -.6, .6); g.stroke(); } },
  dsc: (g, f) => { P(g, f, 7); g.beginPath(); g.roundRect(-20, -32, 40, 22, 7); g.stroke(); g.fillRect(-26, -12, 52, 16); for (const x of [-16, 16]) { g.beginPath(); g.moveTo(x, 14); g.bezierCurveTo(x - 14, 22, x + 14, 28, x, 38); g.stroke(); } },
  camera: (g, f) => { P(g, f, 7); g.beginPath(); g.roundRect(-34, -18, 68, 44, 9); g.stroke(); arc(g, 0, 4, 12); g.stroke(); g.fillRect(-14, -28, 28, 10); },
  brake: (g, f) => { P(g, f, 7); arc(g, 0, 0, 24); g.stroke(); arc(g, 0, 0, 36, -.8, .8); g.stroke(); arc(g, 0, 0, 36, Math.PI - .8, Math.PI + .8); g.stroke(); g.font = '700 32px ' + FACE; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('P', 0, 2); },
  bulb: (g, f) => { P(g, f, 7); arc(g, 0, -8, 18, 2.4, .74); g.stroke(); run(g, [-9, 16], [9, 16]); g.stroke(); run(g, [-6, 26], [6, 26]); g.stroke(); for (let i = 0; i < 5; i++) { const a = -Math.PI * (.1 + i * .2); run(g, [Math.cos(a) * 28, -8 + Math.sin(a) * 28], [Math.cos(a) * 38, -8 + Math.sin(a) * 38]); g.stroke(); } },
  ring: (g, f) => { P(g, f, 2.6); arc(g, 0, 0, 30); g.globalAlpha = .55; g.stroke(); g.globalAlpha = 1; for (let i = 0; i < 4; i++) { g.save(); g.rotate(i * Math.PI / 2); run(g, [-4, -37], [0, -41], [4, -37]); g.stroke(); g.restore(); } },
  nav: (g, f) => { P(g, f); run(g, [-32, 6], [36, -34], [4, 36], [-4, 6]); g.closePath(); g.fill(); }, note: (g, f) => { P(g, f, 9); arc(g, -18, 24, 12); g.fill(); arc(g, 24, 16, 12); g.fill(); run(g, [-8, 24], [-8, -28], [34, -36], [34, 16]); g.stroke(); },
  car: (g, f) => { P(g, f, 8); g.beginPath(); g.moveTo(-40, 18); g.lineTo(-40, 0); g.lineTo(-24, -4); g.lineTo(-10, -24); g.lineTo(16, -24); g.lineTo(32, -2); g.lineTo(42, 4); g.lineTo(42, 18); g.closePath(); g.stroke(); arc(g, -20, 20, 9); g.fill(); arc(g, 24, 20, 9); g.fill(); }, apps: (g, f) => { P(g, f); for (const x of [-18, 18]) for (const y of [-18, 18]) { g.beginPath(); g.roundRect(x - 13, y - 13, 26, 26, 6); g.fill(); } },
};
ICON['vol+'] = (g, f) => { P(g, f); run(g, [-38, -10], [-24, -10], [-8, -26], [-8, 26], [-24, 10], [-38, 10]); g.closePath(); g.fill(); P(g, f, 10); run(g, [8, 0], [38, 0]); g.stroke(); run(g, [23, -15], [23, 15]); g.stroke(); };
ICON['vol\u2212'] = (g, f) => { P(g, f); run(g, [-38, -10], [-24, -10], [-8, -26], [-8, 26], [-24, 10], [-38, 10]); g.closePath(); g.fill(); P(g, f, 10); run(g, [8, 0], [38, 0]); g.stroke(); };
const TINT = { M1: '#fff', M2: '#fff', START: '#fff', ENGINE: '#fff', PRESS: '#fff', AIRBAG: '#5d6066' };

/** Every symbol and word printed inside the car, on one sheet. at: name -> [left, bottom, right, top, width / height]. */
export function inkSheet(names) {
  const W = 2048, S = 100, [c, g] = sheet(W, 1024), at = {}, big = n => n === 'ring'; let x = 4, y = 4;
  for (const n of names) {
    const badge = n === 'M' || n === 'M8' || n === 'M8 COMPETITION', k = big(n) ? 2 : 1, h = S * k; g.font = '700 74px ' + FACE; g.letterSpacing = '0px';
    const w = badge ? (n === 'M' ? 250 : n === 'M8' ? 330 : 760) : ICON[n] ? h : Math.ceil(g.measureText(n).width) + 14; if (x + w > W - 4 || big(n) && x > 4) { x = 4; y += S + 6; }
    g.save(); g.translate(x, y);
    if (badge) { g.save(); g.scale(.5, .5); g.transform(1, 0, -.22, 1, 40, 8); stripes(g); g.fillText(n.split(' ')[0], 206, 164, n === 'M' ? 230 : 390); g.restore(); if (n.length > 3) { g.fillStyle = '#d5dade'; g.font = '600 56px ' + FACE; g.letterSpacing = '6px'; g.textBaseline = 'alphabetic'; g.fillText('COMPETITION', 318, 85, 430); } }
    else if (ICON[n]) { g.translate(h / 2, h / 2); g.scale(k, k); ICON[n](g, TINT[n] || '#e6eaee'); }
    else { g.fillStyle = TINT[n] || '#e6eaee'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, w / 2, S / 2 + 4); }
    g.restore(); at[n] = [x / W, 1 - (y + h) / 1024, (x + w) / W, 1 - y / 1024, w / h]; x += w + 6; if (big(n)) { x = 4; y += h + 6; }
  }
  if (y + S > 1024) throw new Error('symbol sheet is full');
  const map = wrap(c); map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping; return { map, at };
}

const tile = (N, fill) => { const t = new THREE.DataTexture(fill(new Uint8Array(N * N * 4)), N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; };
const relief = (N, H, k, d) => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const at = (a, b) => H[(b + N) % N * N + (a + N) % N], nx = (at(x - 1, y) - at(x + 1, y)) * k, ny = (at(x, y - 1) - at(x, y + 1)) * k, l = Math.hypot(nx, ny, 1), i = (y * N + x) * 4; d[i] = (nx / l * .5 + .5) * 255; d[i + 1] = (ny / l * .5 + .5) * 255; d[i + 2] = H[y * N + x] * 255; d[i + 3] = 255; } return d; };
const seeded = s => () => (s = Math.imul(s ^ s >>> 15, 1 | s), s ^= s + Math.imul(s ^ s >>> 7, 61 | s), ((s ^ s >>> 14) >>> 0) / 4294967296);
/** Grain of the hide: uneven pebbles with creases between them. xy: slope, z: height. */
export function hideMap() {
  const N = 512, G = 44, r = seeded(8), pt = Array.from({ length: G * G }, () => [r(), r(), .82 + .36 * r()]), H = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N * G, v = y / N * G, i = u | 0, j = v | 0; let a = 9, b = 9;
    for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) { const c = pt[(j + q + G) % G * G + (i + p + G) % G], d = Math.hypot(i + p + c[0] - u, j + q + c[1] - v) * c[2]; if (d < a) { b = a; a = d; } else if (d < b) b = d; }
    const e = Math.min(1, (b - a) / .34); H[y * N + x] = e * (2 - e) * (1 - .22 * a);
  }
  return tile(N, d => relief(N, H, 2.6, d));
}
/** The slow unevenness of upholstery: soft hollows and a few long creases. */
export function foldMap() {
  const N = 256, r = seeded(21), grid = n => { const g = Array.from({ length: n * n }, r); return (x, y) => { const u = x * n, v = y * n, i = Math.floor(u), j = Math.floor(v), s = t => t * t * (3 - 2 * t), a = s(u - i), b = s(v - j), at = (p, q) => g[(q % n + n) % n * n + (p % n + n) % n]; return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b; }; };
  const A = grid(4), B = grid(9), C = grid(5), D = grid(22), H = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N, v = y / N, w = C(u, v) * .22, k = 1 - Math.abs(B(u + w, v - w) * 2 - 1); H[y * N + x] = Math.min(1, .52 * A(u, v) + .28 * B(u, v) + .12 * D(u, v) + .05 * (1 - k ** 7)); }
  return tile(N, d => relief(N, H, 9, d));
}

export function lettersMap() {
  const [c, g] = sheet(1024, 272); g.transform(1, 0, -.22, 1, 60, 0);
  stripes(g); g.fillText('M8', 206, 164);
  g.font = '700 82px Archivo, Arial, sans-serif'; g.letterSpacing = '7px'; g.fillText('COMPETITION', 40, 250, 860);
  return wrap(c);
}

export function plateMap() {
  const [c, g] = sheet(1024, 200); g.fillStyle = '#0d0d0f'; g.fillRect(0, 0, 1024, 200);
  g.strokeStyle = '#8d9095'; g.lineWidth = 5; g.beginPath(); g.roundRect(12, 12, 1000, 176, 18); g.stroke();
  g.fillStyle = '#e9ebed'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 128px Archivo, Arial, sans-serif'; g.letterSpacing = '14px'; g.fillText('THE M8', 519, 108);
  return wrap(c);
}
