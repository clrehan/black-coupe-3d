// Models one half of an M8 Competition Coupe (F92) and writes src/car.bin.
// Units: metres. x = 0 at the front bumper and grows rearward, y = up from the road, z = outward.
// Reference: BMW press data. Length 4.867, width 1.907, height 1.362, wheelbase 2.827, tyres 275/35 and 285/35 R20.
import { writeFileSync, existsSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { spline, clamp, smooth, mix, smax, smin, poly, polygonise, lathe, loft, norm, gradient, Mesh } from './geo.mjs';
import { MeshoptSimplifier as Simplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import { bakeAO } from './ao.mjs';
import { buildCabin } from './cabin.mjs';
import { createHash } from 'node:crypto';
import { serialize, deserialize } from 'node:v8';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const clock = Date.now(), CELL = Number(process.env.CELL || 0.0095), RAYS = Number(process.env.RAYS || 128), CABIN_RAYS = Number(process.env.CABIN_RAYS || 96);
const FRONT = 0.905, REAR = FRONT + 2.827, AXLE_Y = 0.35;
const L = 4.867;

// ---------------------------------------------------------------- body surfaces
const topC = spline([[-0.1, .63], [0, .692], [.1, .738], [.3, .798], [.6, .856], [.9, .896], [1.2, .922], [1.5, .948], [1.8, .962], [2.5, .965], [3.2, .985], [3.7, 1.0], [4.2, 1.004], [4.55, 1.0], [4.75, 1.008], [4.95, 1.02]]);
const topDrop = spline([[0, .07], [.3, .066], [.9, .036], [1.6, .034], [3, .02], [3.7, .05], [4.3, .05], [4.9, .045]]);
const domeZ = spline([[0, .40], [.3, .47], [.8, .57], [1.6, .665]]);
const top = (x, z) => {
  const dome = .017 * (1 - smooth(-.055, .035, z - domeZ(x))) * smooth(.05, .35, x) * (1 - smooth(1.4, 1.7, x));
  return topC(x) - topDrop(x) * Math.pow(Math.abs(z) / .85, 2.8) + dome;
};
const plan = spline([[0, .90], [.5, .925], [.9, .945], [1.3, .930], [1.8, .902], [2.4, .892], [2.9, .902], [3.3, .932], [3.73, .950], [4.2, .938], [4.867, .90]]);
const creaseY = spline([[0, .66], [.9, .675], [1.6, .69], [2.6, .725], [3.4, .775], [4.2, .815], [4.867, .82]]);
const lowCrease = spline([[1.0, .325], [1.6, .350], [2.2, .390], [2.8, .448], [3.3, .52], [3.8, .60]]);
const soft = (v, e) => (v + Math.sqrt(v * v + e * e)) / 2;
const side = (x, y) => {
  const u = y - creaseY(x), s = Math.sqrt(u * u + .00016), up = (u + s) / 2, dn = (s - u) / 2;
  const doors = smooth(1.15, 2.05, x) * (1 - smooth(2.7, 3.5, x)), yc = lowCrease(x);
  const over = soft(y - yc, .020) / (creaseY(x) - yc), under = soft(yc - y, .020);
  let w = plan(x) - .13 * up - .85 * up * up;
  w -= dn * .05 + doors * (over < 1 ? .011 * 6.75 * over * (1 - over) ** 2 : 0) + doors * .15 * Math.min(under, .16);
  w -= 1.1 * Math.max(0, .22 - y) ** 1.4;
  for (const [ax, g] of [[FRONT, .014], [REAR, .013]]) {
    const r = Math.hypot(x - ax, y - AXLE_Y);
    w += g * Math.exp(-(((r - .405) / .085) ** 2));
  }
  return w;
};
// The kidney surround stands proud of the bumper
const kidney = poly([[.018, .505, .02], [.020, .690, .022], [.060, .708, .03], [.330, .706, .05], [.440, .680, .03], [.502, .622, .018], [.425, .520, .04], [.320, .487, .04], [.045, .484, .025]], .03);
const intake = poly([[-.47, .252], [.47, .252], [.535, .288], [.480, .388], [.440, .400], [-.440, .400], [-.480, .388], [-.535, .288]], .018);
const noseV = spline([[.1, .05], [.17, .008], [.21, .002], [.27, .012], [.42, .024], [.52, .028], [.62, .028], [.70, .042], [.78, .10], [.95, .36]]);
const nose = (y, z) => .52 * Math.pow(Math.abs(z) / .95, 3.7) + .075 * z * z + noseV(y) - .012 * (1 - smooth(.002, .056, kidney(Math.abs(z), y))) - .006 * (1 - smooth(.004, .050, intake(z, y)));
const tailV = spline([[.1, .20], [.22, .12], [.34, .035], [.48, 0], [.60, .004], [.70, .048], [.78, .080], [.90, .088], [.98, .062], [1.05, .05]]);
const tail = (y, z) => L - .40 * Math.pow(Math.abs(z) / .95, 4.4) - .05 * z * z - tailV(y);
const belly = spline([[0, .158], [.5, .145], [2.4, .135], [4.2, .17], [4.867, .25]]);

const roof = spline([[1.1, .70], [1.35, .845], [1.6, .972], [1.9, 1.112], [2.2, 1.238], [2.4, 1.304], [2.6, 1.345], [2.8, 1.361], [3.0, 1.355], [3.3, 1.312], [3.6, 1.236], [3.9, 1.152], [4.15, 1.074], [4.4, .985], [4.7, .87]]);
const glassZ = spline([[1.3, .71], [1.7, .765], [2.2, .782], [2.8, .772], [3.3, .722], [3.7, .652], [4.1, .572], [4.6, .46]]);
const cabinTop = (x, z) => {
  const bend = .27 * z * z, xs = x - bend * (1 - smooth(2.2, 2.9, x)) + bend * smooth(2.8, 3.5, x);
  return roof(xs) - .10 * z * z - .010 * Math.exp(-((z / .13) ** 2)) * smooth(2.2, 2.6, x) * (1 - smooth(3.1, 3.6, x));
};
const cabinSide = (x, y) => { const u = y - .95; return glassZ(x) - .48 * u - .42 * u * u; };

const body = (x, y, zz) => {
  const z = Math.abs(zz);
  let d = smax(y - top(x, z), z - side(x, y), .085);
  d = smax(d, nose(y, z) - x, .07);
  d = smax(d, x - tail(y, z), .045);
  d = smax(d, belly(x) - y, .05);
  const c = smax(smax(y - cabinTop(x, z), z - cabinSide(x, y), .085), Math.max(x - 4.45, .72 - y), .1);
  return smin(d, c, mix(.022, .15, smooth(2.9, 3.9, x)));
};

// The bare skin takes a minute to work out, so it is kept in the temp folder until the shape itself changes
const car = (() => {
  const text = f => readFileSync(new URL(f, import.meta.url), 'utf8').split('// ---------------------------------------------------------------- ')[f.includes('geo') ? 0 : 1];
  const file = join(tmpdir(), `m8-skin-${createHash('sha1').update(text('./build-car.mjs') + text('./geo.mjs') + CELL).digest('hex')}.bin`), size = Float64Array.BYTES_PER_ELEMENT;
  if (existsSync(file)) {
    const b = new Uint8Array(readFileSync(file)).buffer, [nv, nt] = new Uint32Array(b, 0, 2), F = new Float64Array(b, 8, nv * 6), I = new Uint32Array(b, 8 + nv * 6 * size, nt * 3), m = new Mesh();
    for (let i = 0; i < nv; i++) m.vert([F[i * 6], F[i * 6 + 1], F[i * 6 + 2]], [F[i * 6 + 3], F[i * 6 + 4], F[i * 6 + 5]]);
    for (let i = 0; i < nt; i++) m.tri(I[i * 3], I[i * 3 + 1], I[i * 3 + 2], 'paint');
    return m;
  }
  const m = polygonise(body, [-.06, .06, -2.5 * CELL], [4.95, 1.43, 1.02], CELL, 'paint').follow(body, .0035, 2, p => p[1] > .2 && p[2] > -.002);
  writeFileSync(file, Buffer.concat([Uint32Array.of(m.p.length, m.t.length), Float64Array.from(m.p.flatMap((p, i) => [...p, ...m.n[i]])), Uint32Array.from(m.t.flat())].map(a => Buffer.from(a.buffer))));
  return m;
})();
car.cut(p => p[2], null);
{ // The flat underside is never seen: swap it for one quad
  const under = t => t.every(v => { const p = car.p[v]; return car.n[v][1] < -.9 && p[1] < .3 && p[2] < .52 && p[0] > .7 && p[0] < 4.3; });
  const keep = car.t.map(t => !under(t));
  car.t = car.t.filter((_, i) => keep[i]); car.m = car.m.filter((_, i) => keep[i]);
  const q = [[.65, 0], [4.35, 0], [4.35, .56], [.65, .56]].map(([x, z]) => car.vert([x, .175, z], [0, -1, 0]));
  car.quad(...q, 'well');
  car.compact();
}

// ---------------------------------------------------------------- cutting the panels
const ZY = f => p => f(p[2], p[1]), XY = f => p => f(p[0], p[1]), XZ = f => p => f(p[0], p[2]);
const isFront = (q, n) => q[0] < .95 && n[0] < -.05, isRear = q => q[0] > 4.1;
const isSide = (q, n) => q[2] > .42 && n[2] > .2;
const only = (from, cond = () => true) => (q, n, m) => m === from && cond(q, n);

// Wheel wells
for (const ax of [FRONT, REAR])
  car.cut(p => Math.hypot(p[0] - ax, p[1] - AXLE_Y) - .377, 'well', (q, n) => q[2] > .56);
car.m = car.m.map((m, i) => m === 'well' && (car.n[car.t[i][0]][1] < -.6) ? '__drop' : m);
{ const k = car.m.map(m => m !== '__drop'); car.t = car.t.filter((_, i) => k[i]); car.m = car.m.filter((_, i) => k[i]); }
car.inset('well', p => [p[0], p[1], .56], 'well', (a, b) => a[1] < belly(a[0]) + .022 && b[1] < belly(b[0]) + .022);

// Glass
const mirrorZ = pts => [...pts, ...pts.slice().reverse().filter(p => p[1] > 1e-6).map(p => [p[0], -p[1], p[2]])];
const screen = poly(mirrorZ([[1.625, 0], [1.655, .35, .3], [1.80, .705, .03], [2.36, .545, .06], [2.285, .28, .3], [2.27, 0]]), .02);
const backlight = poly(mirrorZ([[3.44, 0], [3.42, .3, .2], [3.36, .50, .07], [4.07, .465, .09], [4.20, .30, .2], [4.23, 0]]), .02);
const cowl = poly(mirrorZ([[1.565, 0], [1.60, .40, .3], [1.76, .745, .05], [1.90, .70, .02], [1.80, 0]]), .02);
const upper = (q, n) => n[1] > .25 && q[1] > .9;
car.cut(XZ(cowl), 'trim', only('paint', upper));
car.cut(XZ(screen), 'glass', (q, n, m) => (m === 'paint' || m === 'trim') && upper(q, n));
car.cut(XZ(backlight), 'glass', only('paint', upper));
const roofPanel = poly(mirrorZ([[2.33, 0], [2.345, .28, .3], [2.43, .515, .04], [2.8, .535, .3], [3.31, .47, .04], [3.36, .28, .2], [3.38, 0]]), .02);
car.cut(XZ(roofPanel), 'carbon', only('paint', upper));

const dlo = poly([[1.80, .985, .02], [2.03, 1.084, .2], [2.30, 1.190, .2], [2.56, 1.250, .2], [2.86, 1.266, .2], [3.14, 1.244, .2], [3.42, 1.172, .2], [3.685, 1.088, .025], [3.62, 1.030, .05], [3.2, 1.002, .3], [2.5, .985, .3]], .02);
car.cut(p => dlo(p[0], p[1]) - .011, 'trim', only('paint', isSide));
car.cut(XY(dlo), 'glass', only('trim', (q, n) => q[2] > .42 && n[2] > .2));
const pillar = p => p[0] - 2.85 - (p[1] - 1) * .30;
car.cut(p => pillar(p) - .026, '__b', only('glass', (q, n) => n[2] > .5 && pillar(q) > -.1));
car.cut(p => pillar(p) + .014, 'glass', only('__b'));
car.m = car.m.map(m => m === '__b' ? 'trim' : m);

// Nose
const duct = poly([[.552, .436, .012], [.700, .476, .05], [.872, .508, .02], [.888, .470, .02], [.868, .300, .03], [.800, .262, .02], [.636, .256, .02]], .02);
const ductMesh = poly([[.590, .398], [.790, .438], [.808, .420], [.800, .300], [.770, .284], [.652, .278]], .012);
const lamp = poly([[.530, .634, .010], [.585, .604, .03], [.740, .602, .08], [.850, .640, .05], [.900, .700, .04], [.918, .782, .010], [.800, .752, .10], [.660, .700, .10]], .02);
car.cut(p => kidney(p[2], p[1]) - .012, 'frame', only('paint', isFront));
car.cut(ZY(kidney), 'grille', only('frame', isFront));
car.cut(ZY(intake), 'mesh', only('paint', isFront));
car.cut(ZY(duct), 'bezel', only('paint', isFront));
car.cut(ZY(ductMesh), 'duct', only('bezel', isFront));
car.cut(p => p[1] - (.182 + .02 * p[0]), 'gloss', only('paint', q => q[0] < .62));
car.cut(ZY(lamp), 'lamp', only('paint', isFront));
car.copy('lamp', 'lens', (p, n) => [p[0] + n[0] * .001, p[1] + n[1] * .001, p[2] + n[2] * .001]);
car.refine('lamp', 2);
// Two hooked light signatures inside each lamp
const drl = [
  poly([[.612, .668], [.598, .634], [.616, .617], [.722, .616], [.738, .640], [.727, .643], [.713, .629], [.626, .631], [.615, .640], [.624, .668]], .006),
  poly([[.757, .716], [.745, .650], [.765, .628], [.842, .655], [.880, .706], [.892, .752], [.880, .750], [.866, .710], [.833, .668], [.772, .645], [.762, .656], [.771, .720]], .006)];
for (const d of drl) car.cut(ZY(d), 'drl', only('lamp'));
const beam = [[.672, .660, .017], [.815, .694, .019]];

// Tail
const rearLamp = poly([[.372, .812, .012], [.415, .778, .02], [.62, .758, .1], [1.1, .762], [1.1, .932], [.86, .926, .06], [.72, .880, .10], [.46, .842, .04]], .02);
car.cut(p => Math.max(rearLamp(p[2], p[1]), 4.375 + 1.15 * (.926 - p[1]) - p[0]), 'tail', only('paint', q => q[0] > 4.3));
car.refine('tail', 2);
car.cut(p => rearLamp(p[2], p[1]) + .015, '__in', only('tail'));
car.cut(p => rearLamp(p[2], p[1]) + .031, 'tail', only('__in'));
car.cut(p => p[1] - .800 - .55 * Math.max(0, p[2] - .74), 'tailLight', only('__in'));
car.m = car.m.map(m => m === '__in' ? 'tail' : m);
const diffuser = poly([[-.90, .05], [.90, .05], [.90, .330], [.84, .388], [.42, .382], [.33, .318], [-.33, .318], [-.42, .382], [-.84, .388], [-.90, .330]], .02);
car.cut(ZY(diffuser), 'diffuser', only('paint', (q, n) => q[0] > 4.45 && n[0] > -.2));
const slot = poly([[.822, .425], [.868, .432], [.892, .640], [.858, .648]], .008);
car.cut(ZY(slot), 'reflector', only('paint', q => q[0] > 4.4));
const plate = poly([[-.35, .470], [.35, .470], [.60, .650], [-.60, .650]], .025);
car.cut(ZY(plate), 'plate', only('paint', q => q[0] > 4.6));

// Flanks
const gill = poly([[1.315, .792], [1.452, .812], [1.475, .792], [1.430, .660], [1.402, .490], [1.374, .485], [1.386, .660], [1.402, .755], [1.322, .770]], .006);
car.cut(XY(gill), 'gill', only('paint', isSide));
car.cut(p => p[1] - (.205 + .012 * (p[0] - 1.2)), 'gloss', only('paint', q => q[0] > 1.2 && q[0] < 3.5));

// Everything facing the road is dark
car.cut((p, n) => n[1] + .6, 'well', (q, n, m) => ['paint', 'gloss', 'diffuser'].includes(m) && q[1] < .34);

// Shut lines
const w = .0024, below = (q, n) => q[2] > .6 && n[2] > .15 && q[1] < 1.02;
const door = poly([[1.545, 1.2], [1.525, .82, .1], [1.505, .55, .1], [1.535, .31, .06], [1.63, .264, .06], [2.60, .270, .08], [2.77, .38, .12], [2.845, .62, .12], [2.850, .90, .1], [2.86, 1.2]], .02);
car.seam(XY(door), w, below);
const bonnet = poly(mirrorZ([[.095, 0], [.112, .33, .1], [.185, .52, .08], [.36, .675, .10], [.72, .755, .2], [1.45, .782, .05], [1.60, .752, .02], [1.56, 0]]), .02);
car.seam(XZ(bonnet), w, (q, n) => n[1] > .3 && q[0] < 1.70);
car.seam(p => Math.max(p[2] - (.735 - .05 * (4.6 - p[0])), .664 - p[1]), w, q => q[0] > 4.16);
car.seam(p => p[0] - .555 + .6 * (p[1] - .49), w, (q, n) => n[2] > .2 && q[1] < .72 && q[1] > .42 && q[0] < .62);
car.seam(p => p[0] - 4.255 + .1 * (p[1] - .6), w, (q, n) => n[2] > .4 && q[1] < .80 && q[1] > .3);
const flap = poly([[3.585, .80], [3.755, .81], [3.755, .925], [3.60, .915]], .03);
car.seam(XY(flap), w, (q, n) => n[2] > .2);

for (const [z0, y0, rear] of [[.700, .548, 0], [.330, .424, 1], [.725, .500, 1]]) {
  const g = p => Math.hypot(p[2] - z0, p[1] - y0) - .0115, here = q => (rear ? q[0] > 4.2 : q[0] < .7) && Math.abs(g(q)) < .014;
  car.refine((q, m) => m === 'paint' && here(q), 2); car.seam(g, .0008, here);
}

// Give the cut-outs depth
const pushX = d => p => [p[0] + d, p[1], p[2]], alongN = d => (p, n) => [p[0] - n[0] * d, p[1] - n[1] * d, p[2] - n[2] * d];
car.m = car.m.map(m => m === 'lamp' ? 'lampBack' : m);
// Rolled lip round each wheel arch
for (const ax of [FRONT, REAR]) car.cut(p => Math.hypot(p[0] - ax, p[1] - AXLE_Y) - .391, 'lip', only('paint', (q, n) => q[2] > .6 && n[2] > .2));
car.inset('lip', alongN(-.0035), 'paint'); car.m = car.m.map(m => m === 'lip' ? 'paint' : m);
car.inset(['lampBack', 'drl'], alongN(.005), 'lampWall'); car.inset('lampBack', alongN(.015), 'lampWall'); // the light guides stand proud of the housing
car.m = car.m.map(m => m === 'lampWall' ? 'lampBack' : m);
car.inset('frame', alongN(-.006), 'frame');
car.inset('grille', pushX(.055), 'mesh');
car.inset('mesh', pushX(0), 'mesh');
car.inset('bezel', pushX(.022), 'paint');
car.inset('duct', pushX(.045), 'gloss');
car.m = car.m.map(m => m === 'bezel' ? 'gloss' : m);
car.inset('reflector', pushX(-.012), 'gloss');
car.inset('diffuser', pushX(-.035), 'gloss', (a, b) => a[1] < .30 && b[1] < .30);
car.inset('plate', pushX(-.022), 'paint');
car.inset('gill', alongN(.014), 'gloss');
car.inset('gap', alongN(.006), 'gap');
car.inset('tail', alongN(.004), 'gloss');
car.inset('tailLight', alongN(.001), 'tail');
car.inset('glass', alongN(.004), 'seal'); // its own name until the interior is built, which copies the trim but not these edges

// Centre intake: recess as one piece after the grille reused its material
car.t.forEach((t, i) => { if (car.m[i] === 'mesh' && t.every(v => car.p[v][1] < .413)) car.m[i] = 'intake'; });
car.inset('intake', pushX(.05), 'gloss');

// ---------------------------------------------------------------- parts
const boxAlong = (path, half, mat) => loft(path.map(p => half(p)), mat);
const rect = (cx, cy, cz, hx, hz) => [[cx - hx, cy, cz - hz], [cx - hx, cy, cz + hz], [cx + hx, cy, cz + hz], [cx + hx, cy, cz - hz]];
const steps = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => mix(a, b, i / n));

// M double bars in the kidneys
for (let i = 0; i < 7; i++) for (const o of [-.0085, .0085]) {
  const z = .064 + i * .0605 + o;
  let lo = null, hi = null;
  for (let y = .44; y < .74; y += .002) if (kidney(z, y) < .002) { lo ??= y; hi = y; }
  if (lo === null || hi - lo < .04) continue;
  car.add(boxAlong(steps(lo, hi, 10), y => rect(nose(y, z) + .024, y, z, .018, .0046), 'gloss'));
}
// Splitter with stepped ends, and diffuser fins
const blade = (z0, z1, lo, hi, out, deep) => car.add(loft(steps(z0, z1, 22).map(z => { const x = nose(.20, z) - out, l = lo(z), h = hi(z), d = mix(deep, .05, smooth(.72, .88, z)); return [[x + .006, l, z], [x, h, z], [x + d, h, z], [x + d, l, z]].reverse(); }), 'carbon'));
blade(0, .885, () => .136, () => .156, .020, .17);
blade(.60, .885, () => .154, z => mix(.172, .222, smooth(.60, .68, z)), .012, .05);
for (const z of [.075, .185, .295]) car.add(loft(steps(.256, .322, 6).map(y => rect(tail(.32, z) - .052, y, z, .036, .0045)), 'gloss'));

// Where a straight line first meets the painted surface
const meet = (at, a, b) => {
  const s = Math.sign(b - a) * .008; let t = a;
  while (body(...at(t)) > 0) { t += s; if ((b - t) * s < 0) return b; }
  let lo = t - s, hi = t;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; body(...at(m)) > 0 ? lo = m : hi = m; }
  return hi;
};
const fromFront = (y, z) => [meet(x => [x, y, z], -.2, 1.2), y, z], fromBack = (y, z) => [meet(x => [x, y, z], 5, 3.8), y, z];
const fromTop = (x, z) => [x, meet(y => [x, y, z], 1.45, .5), z], fromSide = (x, y) => [x, y, meet(z => [x, y, z], 1.1, .3)];
const facing = p => norm(gradient(body, p));

// Projector lenses: a glass dome in a bright ring
for (const [z, y, r] of beam) {
  const p = fromFront(y, z), n = facing(p), a = norm([n[0] * .5 - .6, n[1] * .4, n[2] * .5]), t = norm([a[2], 0, -a[0]]), b = [a[1] * t[2] - a[2] * t[1], a[2] * t[0] - a[0] * t[2], a[0] * t[1] - a[1] * t[0]], k = r / .017;
  const turn = (v, o = [0, 0, 0]) => [0, 1, 2].map(i => o[i] + t[i] * v[0] + b[i] * v[1] + a[i] * v[2]), base = p.map((c, i) => c - n[i] * .0140);
  const eye = lathe([[.0165, 0], [.0155, .004], [.0125, .008], [.007, .0110], [0, .012]].map(v => [v[0] * k, v[1]]), 40, 'beam').add(lathe([[.0235, -.003], [.0230, .003], [.0205, .0055], [.0175, .004], [.0165, -.003]].map(v => [v[0] * k, v[1]]), 40, 'chrome'));
  car.add(eye.transform(v => turn(v, base), v => turn(v)));
}
// Gloss blade along the sill
car.add(loft(steps(1.30, 3.34, 30).map(x => { const z = side(x, .20) + .013 * Math.min(1, (x - 1.28) / .1, (3.36 - x) / .1), t = z - .12; return [[x, .147, t], [x, .147, z - .004], [x, .153, z], [x, .163, z], [x, .172, z - .012], [x, .172, t]].reverse(); }), 'carbon'));
car.add(loft(steps(0, .70, 26).map(z => {
  const k = 1 - smooth(.48, .70, z), xt = tail(.985, z) + .010 * k - .010 * smooth(.63, .70, z), xf = xt - .050 - .030 * k, sink = .007 * smooth(.63, .70, z), Y = x => fromTop(Math.min(x, xt - .045), z)[1] - sink, e = Y(xt);
  return [[xt - .034, e - .012, z], [xf, Y(xf) - .003, z], [xf + .004, Y(xf) + .0012, z], [mix(xf, xt, .55), mix(Y(xf), e, .55) + .001 + .006 * k, z], [xt, e + .001 + .016 * k, z], [xt - .001, e - .003 + .015 * k, z]].reverse();
}), 'carbon'));
// Number plate and roof aerial
const PLATE = [tail(.560, 0) - .012, .560, .52, .112];
car.add(loft([0, PLATE[2] / 2].map(z => { const [x, y, , h] = PLATE; return [[x - .012, y - h / 2, z], [x - .012, y + h / 2, z], [x, y + h / 2, z], [x, y - h / 2, z]].reverse(); }), 'gloss'));
{
  const fin = polygonise((x, y, z) => {
    const y0 = cabinTop(x, 0), v = y - y0, h = .046 * smooth(3.10, 3.27, x);
    return smax(smax(Math.abs(z) - .019 + v * .30, v - h, .008), Math.max(x - 3.285 + v * .4, -.012 - v, 3.10 - x), .006);
  }, [3.09, 1.27, -.016], [3.31, 1.42, .04], .004, 'gloss');
  fin.cut(p => p[2], null); car.add(fin);
}
// One-off pieces that are not mirrored: the two wipers, parked the same way
const single = new Mesh();
for (const [z0, z1] of [[.06, .66], [-.56, .02]]) {
  const run = (a, b, lift, half, x) => loft(steps(a, b, 16).map(z => { const X = x(z), Y = fromTop(X, z)[1] + lift; return [[X - half, Y - .006, z], [X - half * .5, Y + .005, z], [X + half * .5, Y + .005, z], [X + half, Y - .006, z]].reverse(); }), 'trim');
  const at = z => 1.668 + .36 * z * z + .035 * (z - z0) / (z1 - z0);
  single.add(run(z0, z1, .004, .0065, at));
  single.add(run(z0 + .02, z0 + .34, .016, .008, z => mix(1.612, at(z0 + .34), (z - z0 - .02) / .32)));
}
// Badge surfaces, laid on the bodywork: rings x segments for the roundels, columns x rows for the lettering
const RINGS = [0, .4, .7, .9, .97, 1], SEG = 40;
const roundel = (at, R) => { const p = [], n = []; for (const r of RINGS) for (let i = 0; i <= SEG; i++) { const a = i / SEG * Math.PI * 2, q = at(Math.cos(a) * r * R, Math.sin(a) * r * R), m = facing(q), up = r === 1 ? 0 : .0032 + .0016 * (1 - r * r); p.push(...q.map((c, k) => +(c + m[k] * up).toFixed(5))); n.push(...m.map(c => +c.toFixed(3))); } return { p, n }; };
const letters = { cols: 14, rows: 3, p: [], n: [] };
for (let j = 0; j <= letters.rows; j++) for (let i = 0; i <= letters.cols; i++) { const q = fromBack(.722 + j / letters.rows * .044, -.185 - i / letters.cols * .165), m = facing(q); letters.p.push(...q.map((c, k) => +(c + m[k] * .0015).toFixed(5))); letters.n.push(...m.map(c => +c.toFixed(3))); }
const tile = (at, cols, rows) => { const p = [], n = []; for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) { const [q, m] = at(i / cols, j / rows); p.push(...q.map((c, k) => +(c + m[k] * .0014).toFixed(5))); n.push(...m.map(c => +c.toFixed(3))); } return { p, n, cols, rows }; };
const flank = s => tile((u, v) => { const q = fromSide(s > 0 ? mix(1.292, 1.380, u) : mix(1.380, 1.292, u), .724 + v * .0275), m = facing(q); return [[q[0], q[1], q[2] * s], [m[0], m[1], m[2] * s]]; }, 6, 2);
const crest = tile((u, v) => { const z = .296 + u * .092, y = .640 + v * .0288; return [[nose(y, z) + .003, y, z], [-1, 0, 0]]; }, 4, 1);
const small = [flank(1), flank(-1), crest];
const badges = { small, rings: RINGS, seg: SEG, bonnet: roundel((u, v) => fromTop(.170 + v * .97, u), .041), boot: roundel((u, v) => fromBack(.803 + v, -u), .041), letters, plate: PLATE };

// Exhausts
for (const z of [.615, .752]) {
  const x0 = tail(.33, z + .05) - .108, R = .054;
  const pipe = lathe([[R - .006, 0], [R - .006, .118], [R - .003, .122], [R, .118], [R, 0]].reverse(), 40, 'exhaust');
  const plug = lathe([[R - .005, .045], [0, .045]], 24, 'well');
  pipe.add(plug).transform(p => [x0 + p[2], .312 + p[1], z - p[0]], n => [n[2], n[1], -n[0]]);
  car.add(pipe);
}

// Door handle, following the flank
{
  const f = (x, y, z) => {
    const s = side(x, y), yc = .815 + (x - 2.63) * .04;
    return Math.hypot(Math.max(Math.abs(x - 2.63) - .085, 0), (y - yc) * 1.0, (z - s - .010) * 1.25) - .0135;
  };
  car.add(polygonise(f, [2.51, .77, .78], [2.75, .858, .96], .004, 'paint'));
}
// Mirror
{
  const f = (x, y, z) => {
    const u = z - .955, yy = y - 1.050 - .08 * u, xx = x - 1.865 - .28 * u;
    const taper = 1 - .22 * smooth(-.02, .11, u) - .10 * smooth(.02, -.10, u);
    let d = Math.pow(Math.pow(Math.abs(xx) / .088, 2.6) + Math.pow(Math.abs(yy) / (.069 * taper), 2.8) + Math.pow(Math.abs(u) / .116, 3.6), 1 / 2.8) - 1;
    d = smax(d * .07, xx - .035, .012);
    const seg = (a, b, r) => {
      const t = clamp(((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1]) + (z - a[2]) * (b[2] - a[2])) / ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 + (b[2] - a[2]) ** 2), 0, 1);
      return Math.hypot((x - mix(a[0], b[0], t)) * .55, y - mix(a[1], b[1], t), z - mix(a[2], b[2], t)) - r;
    };
    return smin(d, seg([1.845, .960, .78], [1.86, 1.006, .90], .025), .03);
  };
  const m = polygonise(f, [1.72, .92, .75], [2.02, 1.16, 1.13], .0065, 'gloss');
  m.cut(p => { const u = p[2] - .955, v = p[1] - 1.050 - .08 * u, k = 1 - .22 * smooth(-.02, .11, u) - .10 * smooth(.02, -.10, u); return Math.pow(Math.abs(v) / (.0575 * k), 2.8) + Math.pow(Math.abs(u) / .101, 3.6) - 1; }, 'mirror', (q, n) => n[0] > .4 && q[0] > 1.84);
  m.cut(p => Math.max(1.030 + .10 * (p[2] - .955) - p[1], .872 - p[2]), 'carbon', only('gloss'));
  car.add(m);
}

// The interior takes half a minute, so it is kept too, until its own file or the bodywork above changes
const cabin = (() => {
  const text = f => readFileSync(new URL(f, import.meta.url), 'utf8');
  const file = join(tmpdir(), `m8-cabin-${createHash('sha1').update(text('./cabin.mjs') + text('./craft.mjs') + text('./geo.mjs') + text('./build-car.mjs').split('// The interior takes half a minute')[0] + CELL).digest('hex')}.bin`);
  if (existsSync(file)) { const { half, single, info } = deserialize(readFileSync(file)); return { half: Object.assign(new Mesh(), half), single: Object.assign(new Mesh(), single), info }; }
  const c = buildCabin({ car, cabinTop, cabinSide, skinTop: fromTop }), bare = ({ p, n, t, m }) => ({ p, n, t, m });
  writeFileSync(file, serialize({ half: bare(c.half), single: bare(c.single), info: c.info })); return c;
})();

car.m = car.m.map(m => m === 'seal' ? 'trim' : m);

// ---------------------------------------------------------------- wheel (axis z, outer face +z)
const wheel = new Mesh();
{
  const tyre = [[.258, .112], [.262, .126], [.278, .1345], [.302, .1385], [.326, .1335], [.3415, .122], [.3485, .104]];
  const g = (z, d) => [[.3505, z + .005], [.3505 - d, z + .0045], [.3505 - d, z - .0045], [.3505, z - .005]];
  const prof = [...tyre, ...g(.066, .007), ...g(.023, .007), ...g(-.023, .007), ...g(-.066, .007), ...tyre.slice().reverse().map(p => [p[0], -p[1]])];
  wheel.add(lathe(prof.slice().reverse(), 96, 'tyre'));
  wheel.add(lathe([[.2595, .108], [.2605, .1225], [.2555, .1255], [.2505, .1205], [.2465, .098], [.2385, .070], [.2360, -.10], [.2590, -.122]], 96, 'rim'));
  // Five pairs of forked spokes with machined faces, dished towards the hub
  const face = spline([[.04, .080], [.09, .082], [.15, .086], [.20, .097], [.25, .116]]), depth = spline([[.04, .046], [.12, .036], [.25, .022]]);
  const spoke = (a0, r0, a1, r1, h0, h1) => {
    const A = [Math.cos(a0) * r0, Math.sin(a0) * r0], D = [Math.cos(a1) * r1 - A[0], Math.sin(a1) * r1 - A[1]], l = Math.hypot(...D), u = [D[0] / l, D[1] / l];
    const m = loft(steps(0, 1, 14).map(t => {
      const c = [A[0] + D[0] * t, A[1] + D[1] * t], r = Math.hypot(...c), z = face(r), d = depth(r), hw = mix(h0, h1, t), at = (o, zz) => [c[0] - u[1] * o, c[1] + u[0] * o, zz];
      return [at(-hw, z - d), at(-hw, z - .004), at(-hw * .74, z), at(hw * .74, z), at(hw, z - .004), at(hw, z - d)].reverse();
    }), 'rim');
    m.m = m.m.map((_, i) => m.t[i].every(v => m.n[v][2] > .85) ? 'face' : 'rim');
    wheel.add(m);
  };
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) {
    const a = i / 5 * Math.PI * 2 + Math.PI / 2;
    spoke(a + s * .33, .046, a + s * .235, .2475, .0125, .0098);
    spoke(a + s * .262, .128, a + s * .545, .2475, .0098, .0086);
  }
  wheel.add(lathe([[.066, .03], [.066, .074], [.061, .079], [.036, .079], [.034, .074], [.032, .074], [.031, .083], [.027, .086], [0, .087]].reverse().map(p => p).reverse(), 48, 'rim'));
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2 + .3, bolt = lathe([[.0075, .07], [.0075, .083], [.005, .0845], [0, .0845]], 10, 'steel');
    wheel.add(bolt.transform(p => [p[0] + .049 * Math.cos(a), p[1] + .049 * Math.sin(a), p[2]]));
  }
}
const brake = new Mesh();
{
  brake.add(lathe([[.196, -.012], [.196, .014], [.118, .014], [.112, .040], [0, .040]], 72, 'disc'));
  const arc = steps(-.52, .52, 12).map(a => {
    const pt = (r, z) => [Math.cos(a) * r, Math.sin(a) * r, z];
    const e = 1 - .25 * Math.pow(Math.abs(a) / .52, 4);
    return [pt(.128, -.03), pt(.128, .036 * e), pt(.140, .050 * e), pt(.196, .050 * e), pt(.214, .034 * e), pt(.214, -.03)];
  });
  brake.add(loft(arc, 'caliper'));
}

// ---------------------------------------------------------------- shade, thin out, pack
const THIN = Number(process.env.THIN || 1); // how strictly reflections are kept while thinning
const FLAT = 5; // nx ny nz occlusion glow
await Simplifier.ready;
/** Triangles of one mesh split by material into flat arrays. */
function split(mesh, extra) {
  const groups = {};
  mesh.t.forEach((t, i) => (groups[mesh.m[i]] ??= []).push(t));
  return Object.entries(groups).map(([mat, T]) => {
    const map = new Map(), P = [], A = [], I = new Uint32Array(T.length * 3); let k = 0;
    for (const t of T) for (const v of t) {
      if (!map.has(v)) { map.set(v, map.size); P.push(...mesh.p[v]); A.push(...mesh.n[v], ...(extra ? extra(v, mat) : [1, 0])); }
      I[k++] = map.get(v);
    }
    return { mat, P: Float32Array.from(P), A: Float32Array.from(A), I };
  });
}
/** Collapse edges while the surface, its reflections and its shading stay put. */
function thin(g, error, flags = ['LockBorder', 'ErrorAbsolute'], w = .012) {
  const [I] = Simplifier.simplifyWithAttributes(g.I, g.P, 3, g.A, FLAT, [w, w, w, w * .35, w * .35], null, 0, error, flags);
  const map = new Map(), P = [], A = [], J = new Uint32Array(I.length);
  I.forEach((v, i) => { if (!map.has(v)) { map.set(v, map.size); P.push(...g.P.subarray(v * 3, v * 3 + 3)); A.push(...g.A.subarray(v * FLAT, v * FLAT + FLAT)); } J[i] = map.get(v); });
  return { mat: g.mat, P: Float32Array.from(P), A: Float32Array.from(A), I: J };
}
const FREE = ['leather', 'quilt', 'cabin', 'perf']; // these meet in dark grooves, so their edges may move a hair
const SEWN = ['thread', 'blue', 'navy', 'red', 'led', 'lamp']; // already as light as they can be
/** Grooves are plain black: one welded skin is enough. */
const weld = g => { const map = new Map(), P = [], A = [], I = []; for (let t = 0; t < g.I.length; t += 3) { const q = [0, 1, 2].map(k => { const v = g.I[t + k] * 3, s = [g.P[v], g.P[v + 1], g.P[v + 2]].map(c => Math.round(c * 1e5)).join(); if (!map.has(s)) { map.set(s, map.size); P.push(g.P[v], g.P[v + 1], g.P[v + 2]); A.push(0, 1, 0, 1, 0); } return map.get(s); }); if (q[0] !== q[1] && q[1] !== q[2] && q[2] !== q[0]) I.push(...q); } return { mat: g.mat, P: Float32Array.from(P), A: Float32Array.from(A), I: Uint32Array.from(I) }; };
// The interior is built very finely; keep only what its shapes and shading need before the slow light bake
for (const k of ['half', 'single']) {
  const light = new Mesh();
  for (const g of split(cabin[k])) { const { P, A, I } = SEWN.includes(g.mat) ? g : g.mat === 'cloth' ? thin(g, .0012, ['ErrorAbsolute'], .006) : g.mat === 'gap' ? thin(weld(g), .0007, ['ErrorAbsolute'], .0005) : ['metal', 'piano'].includes(g.mat) ? thin(g, .00018, undefined, .03) : thin(g, .0004, FREE.includes(g.mat) ? ['ErrorAbsolute'] : undefined, g.mat === 'cabin' ? .006 : ['metal', 'piano', 'shell'].includes(g.mat) ? .05 : .012), o = light.p.length; for (let i = 0; i < P.length / 3; i++) light.vert([...P.subarray(i * 3, i * 3 + 3)], [...A.subarray(i * FLAT, i * FLAT + 3)]); for (let i = 0; i < I.length; i += 3) light.tri(I[i] + o, I[i + 1] + o, I[i + 2] + o, g.mat); }
  cabin[k] = light.grid(.05);
}
const lap = s => console.log(s.padEnd(10), ((Date.now() - clock) / 1000).toFixed(1) + ' s');

// Occluders: a light copy of the whole car, wheels included
const WHEELS = [[FRONT, .806], [REAR, .812]], soup = [];
const emit = (g, move = p => p, both = true, into = soup) => { for (let i = 0; i < g.I.length; i += 3) { const q = [0, 1, 2].map(k => { const v = g.I[i + k] * 3; return move([g.P[v], g.P[v + 1], g.P[v + 2]]); }); into.push(...q.flat()); if (both) into.push(...q.flatMap(p => [p[0], p[1], -p[2]])); } };
for (const g of split(car)) if (!['glass', 'lens', 'gap'].includes(g.mat)) emit(thin(g, .0012, ['ErrorAbsolute'], .002));
for (const m of [wheel, brake]) for (const g of split(m)) for (const [x, z] of WHEELS) emit(thin(g, .001, ['ErrorAbsolute'], .002), p => [p[0] + x, p[1] + AXLE_Y, p[2] + z - (m === brake ? .035 : 0)]);
const occluders = Float32Array.from(soup), box = [.05, 4.8, .90];
// The interior is shaded over a shorter reach: it is meant to be seen, and the glass lets light in
const within = []; for (const g of split(car)) if (!['glass', 'lens', 'gap'].includes(g.mat)) emit(thin(g, .003, ['ErrorAbsolute'], .002), undefined, true, within);
for (const [m, both] of [[cabin.half, true], [cabin.single, false]]) for (const g of split(m)) if (!SEWN.includes(g.mat)) emit(thin(g, .0012, ['ErrorAbsolute'], .002), undefined, both, within);
const inside = Float32Array.from(within);
// The mirrored half must not see the steering wheel, or the passenger's side would carry its shadow too
const beside = []; for (const g of split(car)) if (!['glass', 'lens', 'gap'].includes(g.mat)) emit(thin(g, .003, ['ErrorAbsolute'], .002), undefined, true, beside);
for (const g of split(cabin.half)) if (!SEWN.includes(g.mat)) emit(thin(g, .0012, ['ErrorAbsolute'], .002), undefined, true, beside);
const mirrored = Float32Array.from(beside);
async function shade(mesh, move = p => p, occluders_ = occluders, reach = .9) {
  // The slow step. Kept in the temp folder, so a rebuild that leaves the shape alone skips it.
  const P = Float32Array.from(mesh.p.flatMap(move)), N = Float32Array.from(mesh.n.flat()), hash = createHash('sha1'); for (const a of [P, N, occluders_, Float32Array.of(...(reach === .9 ? [] : [reach]))]) hash.update(Buffer.from(a.buffer));
  const rays = occluders_ === occluders ? RAYS : CABIN_RAYS, file = join(tmpdir(), `m8-ao-${rays}-${hash.digest('hex')}.bin`), kept = existsSync(file);
  const ao = kept ? new Float32Array(new Uint8Array(readFileSync(file)).buffer) : await bakeAO(P, N, occluders_, { rays, box, reach });
  if (!kept) writeFileSync(file, Buffer.from(ao.buffer, 0, ao.length * 4));
  for (let pass = 0; pass < 5; pass++) { // even out the ray noise along the surface
    const sum = new Float32Array(ao.length), cnt = new Float32Array(ao.length);
    for (const t of mesh.t) for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3], N = mesh.n[a], O = mesh.n[b]; if (N[0] * O[0] + N[1] * O[1] + N[2] * O[2] > .8) { sum[a] += ao[b]; sum[b] += ao[a]; cnt[a]++; cnt[b]++; } }
    for (let i = 0; i < ao.length; i++) if (cnt[i]) ao[i] = ao[i] * .5 + sum[i] / cnt[i] * .5;
  }
  return ao;
}
const shades = { body: await shade(car), single: await shade(single), wheel: await shade(wheel, p => [p[0] + FRONT, p[1] + AXLE_Y, p[2] + .806]), brake: await shade(brake, p => [p[0] + FRONT, p[1] + AXLE_Y, p[2] + .771]), cabin: await shade(cabin.half, undefined, mirrored, .42), dash: await shade(cabin.single, undefined, inside, .42) };
lap('shaded'); shades.cabin.length && console.log('cabin vertices', shades.cabin.length, shades.dash.length);

// Light scattered inside the red plastic and the lamp housings, strongest next to the light guides
const lineY = z => .800 + .55 * Math.max(0, z - .74);
const glow = (p, mat) => mat === 'tail' ? Math.exp(-Math.hypot(rearLamp(p[2], p[1]) + .023, Math.max(0, p[1] - lineY(p[2]))) / .020) : mat === 'lampBack' ? Math.exp(-Math.max(0, Math.min(...drl.map(d => d(p[2], p[1])))) / .012) : 0;

const quant = g => {
  const n = g.P.length / 3, P = new Int16Array(n * 4), N = new Int16Array(n * 4), q = (v, s = 32767) => Math.round(clamp(v, -1, 1) * s);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) { P[i * 4 + k] = q(g.P[i * 3 + k] / 5); N[i * 4 + k] = q(g.A[i * FLAT + k]); }
    P[i * 4 + 3] = q(g.A[i * FLAT + 3]); N[i * 4 + 3] = q(g.A[i * FLAT + 4]);
  }
  return { mat: g.mat, P, N, I: n < 65536 ? Uint16Array.from(g.I) : g.I };
};
const head = {}, chunks = [], count = {}; let off = 0, tris = 0;
const put = a => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), pad = (4 - b.length % 4) % 4, r = [off, a.length]; chunks.push(b, Buffer.alloc(pad)); off += b.length + pad; return r; };
const pack = (name, list) => { head[name] = list.map(quant).map(g => { tris += g.I.length / 3; count[name + ' ' + g.mat] = g.I.length / 3; return { mat: g.mat, P: put(g.P), N: put(g.N), I: put(g.I), wide: +(g.I instanceof Uint32Array) }; }); };
for (const [name, mesh] of Object.entries({ body: car, single, wheel, brake, cabin: cabin.half, dash: cabin.single })) {
  const ao = shades[name], list = split(mesh, (v, mat) => [ao[v], glow(mesh.p[v], mat)]);
  pack(name, name === 'body' ? list.map(g => ['well', 'leather', 'cabin', 'gap'].includes(g.mat) ? thin(g, .002) : thin(g, .00035, undefined, ['paint', 'carbon', 'glass'].includes(g.mat) ? THIN : g.mat === 'gloss' ? THIN * .3 : .02)) : name === 'cabin' || name === 'dash' ? list.map(g => SEWN.includes(g.mat) ? g : ['cloth', 'carpet'].includes(g.mat) ? thin(g, .0015, ['ErrorAbsolute'], .006) : g.mat === 'gap' ? thin(weld(g), .0008, ['ErrorAbsolute'], .0005) : ['metal', 'piano'].includes(g.mat) ? thin(g, .0002, undefined, .03) : thin(g, .0005, FREE.includes(g.mat) ? ['ErrorAbsolute'] : undefined, g.mat === 'cabin' ? .008 : ['metal', 'piano', 'shell'].includes(g.mat) ? .05 : .012)) : list);
}
{ // Dark lining: one coarse copy of the skin, seen from inside and used for shadows and occlusion
  const skin = new Mesh(), seen = new Map(), weld = v => { const k = car.p[v].map(c => Math.round(c * 2e4)).join(); if (!seen.has(k)) seen.set(k, skin.vert(car.p[v], car.n[v])); return seen.get(k); };
  car.t.forEach((t, i) => { if (['paint', 'carbon', 'gloss', 'tail', 'trim', 'frame', 'diffuser', 'plate', 'lampBack', 'intake', 'grille', 'duct', 'mesh'].includes(car.m[i])) { const [a, b, c] = t.map(weld); if (a !== b && b !== c && c !== a) skin.tri(a, b, c, 'lining'); } });
  pack('lining', split(skin).map(g => thin(g, .005, ['ErrorAbsolute'], .0004)));
}
lap('thinned');
head.axles = [FRONT, REAR, AXLE_Y]; head.badges = badges;
const flat2 = f => f.points.map(p => p.map(v => +v.toFixed(4))); head.art = { lamp: flat2(lamp), drl: drl.map(flat2), beam }; head.inside = cabin.info;
head.lamps = beam.map(([z, y]) => fromFront(y, z).map(v => +v.toFixed(3))); head.tails = [fromBack(.80, .62).map(v => +v.toFixed(3))];
const json = Buffer.from(JSON.stringify(head).padEnd(Math.ceil(JSON.stringify(head).length / 4) * 4));
const len = Buffer.alloc(4); len.writeUInt32LE(json.length);
const out = gzipSync(Buffer.concat([len, json, ...chunks]), { level: 9 });
if (car.p.some(p => !p.every(Number.isFinite))) throw new Error('bad vertex');
writeFileSync(new URL('../src/car.bin', import.meta.url), out);

// ---------------------------------------------------------------- side-view line drawing for the loading screen
{
  // Same camera as the opening shot in main.js: 14 m to the side, .62 m up. Units: thousandths of the distance.
  const see = ([x, y, z]) => [(x - 2.4335) / (14 - z) * 1000, -(y - .62) / (14 - z) * 1000];
  const S = 8, W = 420 * S, H = 130 * S, mask = new Uint8Array(W * H), px = p => { const q = see(p); return [(q[0] + 210) * S, (q[1] + 70) * S]; };
  const fill = (a, b, c) => {
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(a[0], b[0], c[0]))), y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(H - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
    const e = (p, q, x, y) => (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]), s = Math.sign(e(a, b, c[0], c[1])) || 1;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (e(a, b, x, y) * s >= -1 && e(b, c, x, y) * s >= -1 && e(c, a, x, y) * s >= -1) mask[y * W + x] = 1;
  };
  for (const t of car.t) fill(...t.map(v => px(car.p[v])));
  for (const [x, z] of WHEELS) for (const t of wheel.t) fill(...t.map(v => { const p = wheel.p[v]; return px([p[0] + x, p[1] + AXLE_Y, p[2] + z]); }));
  // Walk round the edge of the mask
  const on = (x, y) => x >= 0 && y >= 0 && x < W && y < H && mask[y * W + x], D = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  let sx = 0, sy = 0; outer: for (sx = 0; sx < W; sx++) for (sy = 0; sy < H; sy++) if (on(sx, sy)) break outer;
  const edge = []; let x = sx, y = sy, d = 6;
  do { edge.push([x, y]); let k = 0; for (; k < 8; k++) { const [i, j] = D[(d + k) % 8]; if (on(x + i, y + j)) break; } d = (d + k) % 8; x += D[d][0]; y += D[d][1]; d = (d + 5) % 8; } while ((x !== sx || y !== sy) && edge.length < 60000);
  const slim = (P, e) => { if (P.length < 3) return P; const a = P[0], b = P.at(-1), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let m = 0, at = 0; for (let i = 1; i < P.length - 1; i++) { const h = Math.abs((b[0] - a[0]) * (P[i][1] - a[1]) - (b[1] - a[1]) * (P[i][0] - a[0])) / l; if (h > m) { m = h; at = i; } } return m > e ? [...slim(P.slice(0, at + 1), e).slice(0, -1), ...slim(P.slice(at), e)] : [a, b]; };
  const half = edge.length >> 1, ring = [...slim(edge.slice(0, half + 1), 1.1).slice(0, -1), ...slim(edge.slice(half), 1.1)].map(p => [p[0] / S - 210, p[1] / S - 70]);
  const line = (P, close) => 'M' + P.map(p => p.map(v => +v.toFixed(2)).join(' ')).join('L') + (close ? 'Z' : '');
  const onSide = P => slim(P.map(([a, b]) => see(fromSide(a, b))), .06), onNose = P => slim(P.map(([z, b]) => see([nose(b, z), b, z])), .06);
  const circle = (cx, z, r, a0 = 0, a1 = Math.PI * 2) => steps(a0, a1, 64).map(a => see([cx + Math.cos(a) * r, AXLE_Y + Math.sin(a) * r, z]));
  const shut = door.points.filter(p => p[1] < .985), from = shut.findIndex((p, i) => i && Math.hypot(p[0] - shut[i - 1][0], p[1] - shut[i - 1][1]) > .5);
  const detail = [
    line(onSide(dlo.points), 1), line(onSide(from > 0 ? [...shut.slice(from), ...shut.slice(0, from)] : shut)), line(onSide(gill.points), 1), line(onSide(flap.points), 1),
    line(onNose(lamp.points), 1), line(onSide(steps(1.02, 4.28, 40).map(a => [a, creaseY(a)]))), line(onSide(steps(1.5, 3.2, 24).map(a => [a, lowCrease(a)]))),
    line(onSide(steps(2.545, 2.715, 4).map(a => [a, .815 + (a - 2.63) * .04]))), line([[4.80, .930, .5], [4.375, .926, .88], [4.555, .764, .86], [4.80, .764, .5]].map(see)),
    ...WHEELS.flatMap(([a, z]) => [line(circle(a, z + .12, .2475), 1), line(circle(a, z + .08, .032), 1), line(circle(a, .945, .377, -.38, Math.PI + .38))])];
  const X = 300, Y = 80, R = 20;
  const spokes = WHEELS.map(([a, z]) => { const [cx, cy] = see([a, AXLE_Y, z + .1]); return `<svg class="spin" viewBox="${-R} ${-R} ${2 * R} ${2 * R}" style="left:${((cx - R + X) / X * 50).toFixed(3)}%;top:${((cy - R + Y) / Y * 50).toFixed(3)}%"><path vector-effect="non-scaling-stroke" d="${[0, 1, 2, 3, 4].flatMap(i => [-1, 1].flatMap(s => { const m = i / 5 * Math.PI * 2 + Math.PI / 2, at = (t, r) => see([a + Math.cos(t) * r, AXLE_Y + Math.sin(t) * r, z + .1]).map((v, k) => v - [cx, cy][k]); return [line([at(m + s * .33, .046), at(m + s * .235, .2475)]), line([at(m + s * .262, .128), at(m + s * .545, .2475)])]; })).join('')}"/></svg>`; });
  writeFileSync(new URL('../src/outline.html', import.meta.url), `<svg viewBox="${-X} ${-Y} ${2 * X} ${2 * Y}" aria-hidden="true"><g id="outline"><path vector-effect="non-scaling-stroke" d="${line(ring, 1)}"/><path vector-effect="non-scaling-stroke" d="${detail.join('')}"/></g></svg>${spokes.join('')}`);
}
lap('done');
const b = [0, 1, 2].map(i => car.p.reduce((m, p) => [Math.min(m[0], p[i]), Math.max(m[1], p[i])], [9, -9]).map(v => +v.toFixed(3)));
console.log('half-car triangles', car.t.length, '->', tris, '| gzip kB', Math.round(out.length / 1024), '| bounds', JSON.stringify(b));
console.log(Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 14).map(e => e.join(' ')).join(' | '));
