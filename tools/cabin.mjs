// The interior. "half" is mirrored like the bodywork; "single" holds what only the driver's side or the middle has.
// Same axes as build-car.mjs: x rearward, y up, z outward (the driver sits at +z).
import { spline, smooth, mix, smax, smin, poly, polygonise, lathe, loft, norm, Mesh } from './geo.mjs';
import { steps, add, sub, mul, frame, rr, ringOf, relief, plate, bezel, pierced, knob, tube, skin, seam, trace, outline, sew } from './craft.mjs';

const box = (x, y, z, c, h, r) => { const q = [Math.abs(x - c[0]) - h[0] + r, Math.abs(y - c[1]) - h[1] + r, Math.abs(z - c[2]) - h[2] + r]; return Math.hypot(...q.map(v => Math.max(v, 0))) + Math.min(Math.max(...q), 0) - r; };
const bell = (v, c, w) => Math.exp(-(((v - c) / w) ** 2));
/** Along and across a backrest that leans by a, from its foot at (ox, oy). */
const lean = (ox, oy, a) => { const S = Math.sin(a), C = Math.cos(a); return { uv: (x, y) => [(x - ox) * S + (y - oy) * C, (y - oy) * S - (x - ox) * C], at: (u, v) => [ox + u * S - v * C, oy + u * C + v * S], up: [S, C, 0], a }; };
const only = (...from) => (q, n, m) => from.includes(m);
/** A thin line of another material along g = 0. */
const line = (mesh, g, w, from, to, cond = () => true) => {
  mesh.cut(p => g(p) - w, '__l', (q, n, m) => m === from && cond(q, n) && g(q) > -w * 8);
  mesh.cut(p => g(p) + w, from, (q, n, m) => m === '__l');
  mesh.m = mesh.m.map(m => m === '__l' ? to : m); return mesh;
};
const RIGHT = [0, 0, -1], UP = [0, 1, 0], AHEAD = [-1, 0, 0]; // as the driver sees them

export function buildCabin({ car, cabinTop, cabinSide, skinTop }) {
  const half = new Mesh(), single = new Mesh(), info = { labels: [] };
  /** Printed symbol or word, h metres tall, on a working surface. */
  const mark = (t, F, a, b, h, up = .0004) => info.labels.push({ t, h, p: F(a, b, up).map(v => +v.toFixed(5)), r: F.r.map(v => +v.toFixed(4)), u: F.u.map(v => +v.toFixed(4)) });
  const both = (...a) => { mark(...a); const l = info.labels.at(-1); info.labels.push({ ...l, p: [l.p[0], l.p[1], -l.p[2]] }); };
  const key = (into, F, a, b, w, h, t, mat = 'piano', name, size = .0062) => { into.add(plate(rr(w, h, Math.min(w, h) * .18, 2), F.to(a, b), t, mat)); if (name) mark(name, F, a, b, size, t + .0003); };

  // ---------------------------------------------------------------- front seats: deep bolsters, integrated head restraint
  {
    const Z = .37, B = lean(2.86, .50, .30);
    const width = spline([[-.05, .180], [.05, .208], [.18, .238], [.32, .250], [.42, .240], [.49, .205], [.545, .148], [.585, .120], [.64, .128], [.69, .126], [.75, .100]]);
    const front = (u, s) => .046 + .016 * bell(u, .16, .10) + .030 * smooth(.53, .62, u) + .078 * smooth(-.06, .06, u) * (1 - smooth(.32, .53, u)) * smooth(.120, .205, Math.abs(s));
    const back = (x, y, z) => {
      const [u, v] = B.uv(x, y), s = z - Z;
      let d = smax(smax(v - front(u, s), -.062 + .020 * smooth(.35, .7, u) - v, .05), Math.abs(s) - width(u), .055);
      d = smax(smax(d, u - .752, .05), -.07 - u, .04);
      return smax(d, .011 - Math.hypot(Math.max(Math.abs(u - .562) - .004, 0), Math.max(Math.abs(s) - .058, 0)), .010);
    };
    const pad = (x, y, z) => {
      const s = z - Z, b = y - .44 + .10 * (x - 2.60);
      const t = .082 - .010 * bell(x, 2.70, .12) + .050 * smooth(.128, .212, Math.abs(s)) * smooth(2.34, 2.50, x);
      return smax(smax(smax(b - t, -.088 - b, .05), Math.abs(s) - .246, .055), Math.abs(x - 2.605) - .275, .075);
    };
    const U = p => B.uv(p[0], p[1])[0], V = p => B.uv(p[0], p[1])[1], S = p => p[2] - Z, on = (s, u) => [...B.at(u, front(u, s)), s + Z];
    const panel = poly([[-.112, .055], [.112, .055], [.128, .28], [.104, .470], [-.104, .470], [-.128, .28]], .03), seatPanel = poly([[-.118, 2.455], [.118, 2.455], [.112, 2.80], [-.112, 2.80]], .03);
    const rest = polygonise(back, [2.68, .38, .08], [3.24, 1.28, .66], .0095, 'leather').follow(back, .012, 1), face = q => V(q) > .012, hide = ['leather', 'quilt'];
    const gb = p => panel(S(p), U(p)), drop = s => .520 - .5 * Math.max(0, Math.abs(s) - .06), shoulder = p => U(p) - drop(S(p)), side = p => Math.abs(S(p)) - width(U(p)) + .052;
    rest.cut(p => V(p) + .006, 'shell', only('leather'));
    line(rest, p => V(p) + .003, .0028, 'leather', 'cabin');
    rest.cut(gb, 'quilt', (q, n, m) => m === 'leather' && face(q));
    seam(rest, gb, hide, { cond: face }); seam(rest, shoulder, 'leather', { cond: face }); seam(rest, side, 'leather', { cond: q => face(q) && U(q) > .03 && shoulder(q) < -.002 });
    // Map pocket in the carbon back, with a leather edge
    const pocket = poly([[-.150, .070], [.150, .070], [.168, .325], [-.168, .325]], .03), gp = p => pocket(S(p), U(p)), rear = q => V(q) < -.02;
    rest.cut(gp, 'cabin', (q, n, m) => m === 'shell' && rear(q)); seam(rest, gp, ['cabin', 'shell'], { cond: rear, soft: .008 });
    half.add(rest);
    const sewn = (f, pts, o) => half.add(sew(trace(f, pts), o)), pair = [-.0056, .0056];
    sewn(back, outline(panel, .0062).map(([s, u]) => on(s, u)));
    for (const o of pair) sewn(back, steps(-.186, .186, 90).map(s => on(s, drop(s) + o)));
    for (const k of [-1, 1]) sewn(back, steps(.05, .445, 80).map(u => on(k * (width(u) - .0575), u)));
    sewn(back, outline(pocket, -.006).map(([s, u]) => [...B.at(u, -.06), s + Z]));
    { // Piping where the leather meets the shell
      const edge = [...steps(-.02, .742, 60).map(u => [-width(u), u]), ...steps(-.09, .09, 14).map(s => [s, .752]), ...steps(.742, -.02, 60).map(u => [width(u), u])], hold = p => [...B.at(U(p), -.0045), p[2]];
      half.add(tube(trace(back, edge.map(([s, u]) => [...B.at(u, -.0045), s + Z]), hold).map(q => q[0]), .0030, 'cabin', 6));
    }
    const seat = polygonise(pad, [2.28, .30, .08], [2.93, .62, .66], .0095, 'leather').follow(pad, .012, 1);
    const gs = p => seatPanel(S(p), p[0]), up = (q, n) => n[1] > .45, lap = (s, x) => [x, .53 - .10 * (x - 2.6), s + Z];
    seat.cut(p => p[1] - .448 + .10 * (p[0] - 2.60), 'cabin', only('leather')); seat.cut(gs, 'quilt', (q, n, m) => m === 'leather' && up(q, n));
    seam(seat, gs, hide, { cond: up }); seam(seat, p => p[0] - 2.420, 'leather', { cond: q => q[1] > .46 }); seam(seat, p => Math.abs(S(p)) - .178, 'leather', { cond: (q, n) => n[1] > .3 && q[0] > 2.424 });
    seam(seat, p => p[1] - .448 + .10 * (p[0] - 2.60), ['leather', 'cabin'], { soft: .008 }); half.add(seat);
    sewn(pad, outline(seatPanel, .0062).map(([s, x]) => lap(s, x))); for (const o of pair) sewn(pad, steps(-.205, .205, 80).map(s => lap(s, 2.420 + o)));
    for (const k of [-1, 1]) sewn(pad, steps(2.432, 2.80, 70).map(x => lap(k * .1835, x)));
    half.add(polygonise((x, y, z) => box(x, y, z, [2.62, .345, Z], [.24, .045, .215], .02), [2.34, .28, .12], [2.90, .41, .62], .016, 'cabin'));
    { // Seat switches on the outer side, belt buckle on the inner side
      const F = frame([2.60, .400, .610], [1, 0, 0], UP); half.add(plate(rr(.190, .046, .014), F, .008, 'cabin', { base: -.03, b: .003 }));
      half.add(plate(rr(.066, .013, .005), F.to(-.028, -.004), .020, 'metal', { base: .006 })).add(plate(rr(.014, .032, .006), F.to(.034, .002), .020, 'metal', { base: .006 })).add(knob([[.009, .006], [.009, .016], [.0075, .0175], [0, .0175]], F.to(.066, 0), 'metal', { seg: 24 }));
      half.add(polygonise((x, y, z) => box(x, y, z, [2.850, .655, .1125], [.014, .050, .0105], .005), [2.82, .59, .09], [2.88, .72, .135], .0042, 'piano'));
      const P = frame([2.850, .7048, .1125], RIGHT, AHEAD); half.add(plate(rr(.015, .021, .003), P, .0022, 'red')); both('PRESS', P.to(0, 0), 0, 0, .0034, .0026);
    }
    const [bx, by] = B.at(.497, front(.497, 0) + .0016); info.seat = { p: [bx, by, Z], a: B.a, w: .062 };
    { const F = frame([...trace(back, [[...B.at(.44, -.06), Z]])[0][0]], RIGHT, B.up); both('M8', F, 0, 0, .026, .0012); }
  }

  // ---------------------------------------------------------------- rear seats
  {
    const Z = .320, B = lean(3.66, .50, .42), width = spline([[-.05, .180], [.1, .200], [.3, .204], [.40, .185], [.46, .130], [.53, .115]]);
    const front = (u, s) => .045 + .012 * bell(u, .15, .1) + .016 * smooth(.36, .46, u) + .046 * smooth(-.05, .06, u) * (1 - smooth(.26, .42, u)) * smooth(.095, .170, Math.abs(s));
    const back = (x, y, z) => { const [u, v] = B.uv(x, y), s = z - Z; return smax(smax(smax(smax(v - front(u, s), -.05 - v, .05), Math.abs(s) - width(u), .05), u - .53, .05), -.06 - u, .04); };
    const pad = (x, y, z) => { const s = z - Z, b = y - .43 + .14 * (x - 3.45); return smax(smax(smax(b - .080 - .030 * smooth(.10, .17, Math.abs(s)), -.09 - b, .05), Math.abs(s) - .204, .05), Math.abs(x - 3.45) - .235, .07); };
    const panel = poly([[-.092, .05], [.092, .05], [.098, .26], [.080, .385], [-.080, .385], [-.098, .26]], .03), seatPanel = poly([[-.095, 3.28], [.095, 3.28], [.090, 3.61], [-.090, 3.61]], .03), hide = ['leather', 'quilt'];
    const rest = polygonise(back, [3.50, .38, .08], [3.98, 1.03, .56], .0115, 'leather').follow(back, .02, 1), gb = p => panel(p[2] - Z, B.uv(p[0], p[1])[0]), face = q => B.uv(q[0], q[1])[1] > .012;
    rest.cut(gb, 'quilt', (q, n, m) => m === 'leather' && face(q)); seam(rest, gb, hide, { cond: face, grid: .007 }); seam(rest, p => B.uv(p[0], p[1])[0] - .418, 'leather', { cond: face, grid: .007 });
    const seat = polygonise(pad, [3.17, .30, .08], [3.74, .58, .56], .0115, 'leather').follow(pad, .02, 1), gs = p => seatPanel(p[2] - Z, p[0]), up = (q, n) => n[1] > .45;
    seat.cut(p => p[1] - .425 + .14 * (p[0] - 3.45), 'cabin', only('leather')); seat.cut(gs, 'quilt', (q, n, m) => m === 'leather' && up(q, n)); seam(seat, gs, hide, { cond: up, grid: .007 });
    half.add(rest).add(seat).add(sew(trace(back, outline(panel, .0062).map(([s, u]) => [...B.at(u, front(u, s)), s + Z])), { gap: .008, len: .0058 })).add(sew(trace(pad, outline(seatPanel, .0062).map(([s, x]) => [x, .51 - .14 * (x - 3.45), s + Z])), { gap: .008, len: .0058 }));
    const mid = polygonise((x, y, z) => smin(box(x, y, z, [3.50, .46, 0], [.24, .085, .104], .025), box(x, y, z, [3.78, .72, 0], [.055, .22, .104], .03), .04), [3.22, .34, -.03], [3.88, .97, .13], .013, 'cabin'); mid.cut(p => p[2], null); half.add(mid);
    const shelf = polygonise((x, y, z) => box(x, y, z, [4.05, .925, 0], [.20, .018, .60], .016), [3.82, .88, -.04], [4.28, .97, .64], .013, 'cloth'); shelf.cut(p => p[2], null); half.add(shelf);
  }

  // ---------------------------------------------------------------- dashboard: padded top that runs up to the glass, carbon blade in a shadow gap, leather band, knee panel
  const sweep = z => .095 * (z / .72) ** 2, X = p => p[0] - sweep(p[2]);
  {
    const lid = (() => { // height of the glass and bodywork above the dash, on a grid
      const x0 = 1.56, h = .02, W = 40, D = 41, t = new Float64Array(W * D); for (let i = 0; i < W; i++) for (let k = 0; k < D; k++) t[i * D + k] = skinTop(x0 + i * h, Math.min(k * h, .76))[1];
      return (x, z) => { const u = Math.max(0, Math.min(W - 1.001, (x - x0) / h)), v = Math.max(0, Math.min(D - 1.001, Math.abs(z) / h)), i = u | 0, k = v | 0, a = u - i, b = v - k; return mix(mix(t[i * D + k], t[i * D + k + 1], b), mix(t[(i + 1) * D + k], t[(i + 1) * D + k + 1], b), a); };
    })();
    const prof = poly([[1.52, .60, .01], [1.52, .990, .01], [1.72, .950, .06], [1.88, .932, .08], [2.02, .938, .05], [2.112, .926, .022], [2.122, .902, .012], [2.084, .890, .006], [2.084, .858, .006], [2.136, .846, .020], [2.150, .796, .035], [2.108, .735, .03], [2.04, .655, .05], [1.98, .60, .01]], .02);
    const f = (x, y, z) => smax(smax(smax(prof(x - sweep(z), y), z - .782, .02), y - lid(x, z) + .015, .012), 1.605 + .34 * z * z - x, .012);
    const dash = polygonise(f, [1.58, .57, -.03], [2.30, 1.0, .81], .0085, 'cabin').follow(f, .02, 1), on = p => p[0] > 0; dash.cut(p => p[2], null);
    const lidUp = (q, n) => n[1] > .5 && q[1] > .88, facing = (q, n) => n[0] > .15 && X(q) > 2.0;
    dash.cut(p => Math.max(.8555 - p[1], p[1] - .8925, 2.079 - X(p), X(p) - 2.090), 'gap', only('cabin'));
    dash.cut(p => Math.max(.760 - p[1], p[1] - .852, 2.085 - X(p)), 'leather', only('cabin'));
    // Openings for the vents
    const VENTS = [[.0145, .1405], [.624, .748]], VY = .8745, VH = .034;
    for (const [a, b] of VENTS) dash.cut(p => Math.max(Math.abs(p[2] - (a + b) / 2) - (b - a) / 2, Math.abs(p[1] - VY) - VH / 2, 2.06 - X(p), X(p) - 2.125), null);
    // Sewn lines: along the padded top, along the leather band and under it
    const lie = (xx, y) => z => [xx + sweep(z), y, z], run = (a, b, at) => trace(f, steps(a, b, 90).map(at)), z0 = .004, z1 = .765;
    seam(dash, p => X(p) - 2.052, 'cabin', { cond: lidUp }); for (const o of [-.0056, .0056]) half.add(sew(run(z0, z1, lie(2.052 + o, .94))));
    seam(dash, p => p[1] - .826, 'leather', { cond: facing }); for (const o of [-.0056, .0056]) half.add(sew(run(.158, z1, lie(2.143, .826 + o))));
    seam(dash, p => p[1] - .760, ['leather', 'cabin'], { cond: facing }); half.add(sew(run(.158, z1, lie(2.12, .753))));
    seam(dash, p => p[2] - .600, 'leather', { cond: facing });
    // Airbag door, glovebox, defroster slots, corner speakers
    const bag = poly([[.225, 1.845], [.585, 1.845], [.585, 2.005], [.225, 2.005]], .03), glove = poly([[.150, .742], [.590, .742], [.590, .672], [.150, .672]], .014), fine = { w: .0006, deep: .0014, soft: .005, roll: .3 };
    seam(dash, p => bag(p[2], X(p)), 'cabin', { ...fine, cond: lidUp }); seam(dash, p => glove(p[2], p[1]), 'cabin', { ...fine, cond: facing });
    for (const o of [0, .016]) { const slot = p => Math.max(Math.abs(p[0] - 1.725 - o - .30 * p[2] ** 2) - .0040, p[2] - .60); dash.cut(slot, '__s', (q, n, m) => m === 'cabin' && lidUp(q, n)); }
    dash.inset('__s', (p, n) => sub(p, mul(n, .012)), 'cabin'); dash.m = dash.m.map(m => m === '__s' ? 'gap' : m);
    const horn = p => Math.hypot(p[2] - .655, X(p) - 1.885) - .043; dash.cut(horn, 'speaker', (q, n, m) => m === 'cabin' && lidUp(q, n)); half.add(dash);
    half.add(tube(trace(f, [...ringOf(.0435, 40), [.0435, 0]].map(([a, b]) => { const z = .655 + a; return [1.885 + b + sweep(z), .93, z]; })).map(([p, n]) => add(p, mul(n, .0004))), .0016, 'metal', 6));
    // Carbon blade between bright edges, then the light line under it
    half.add(skin(steps(.146, .619, 44).map(z => steps(-1, 1, 10).map(t => [2.0885 + .0140 * (1 - t ** 4) + sweep(z), VY + .0148 * t, z])), 'shell', [1, 0, 0]));
    for (const o of [-.0158, .0158]) half.add(tube(steps(.146, .619, 44).map(z => [2.0990 + sweep(z), VY + o, z]), .0012, 'metal', 6));
    half.add(tube(steps(.150, .772, 50).map(z => [2.1312 + sweep(z), .8525, z]), .0015, 'led', 6));
    // Air vents: framed, slatted, with a tab to aim them
    for (const [a, b] of VENTS) {
      const w = b - a, zc = (a + b) / 2, at = (u, v, h) => [2.0865 + sweep(zc + u) + h, VY + v, zc + u], on = (du, dv = 0) => (u, v, h) => at(u + du, v + dv, h);
      half.add(bezel(rr(w + .007, VH + .006, .006, 4), at, .0034, .0205, 'metal', { base: -.004, b: .0009, down: .010 }));
      half.add(relief(rr(w + .001, VH, .003, 2), at, [[0, .018, -1, 0], [0, -.040, -1, 0]], 'piano', { open: true })).add(relief(rr(w, VH, .003, 2), at, [[0, -.036, 0, 1]], 'gap'));
      for (const y of [-.0112, -.0037, .0038, .0113]) {
        half.add(skin([[-.026, .0040], [.011, .0010], [.0135, 0], [.011, -.0010], [-.026, .0022]].map(([h, v]) => steps(-w / 2, w / 2, 8).map(u => at(u, y + v, h))), 'piano', [0, 1, 0]));
        half.add(tube(steps(-w / 2, w / 2, 8).map(u => at(u, y, .0136)), .0008, 'metal', 5));
      }
      for (const u of [-.36, -.18, .18, .36]) half.add(plate(rr(.0014, VH, .0005, 1), on(u * w), -.004, 'piano', { base: -.030, b: .0003 }));
      half.add(plate(rr(.0030, VH, .001, 1), on(0), .0150, 'piano', { base: -.02 })).add(plate(rr(.018, .0082, .002, 2), on(0), .0215, 'metal', { base: .012 })).add(plate(rr(.011, .0024, .0009, 1), on(0), .0220, 'piano', { base: .020, b: .0003 }));
    }
    { const F = frame(trace(f, [[2.10, .707, .37]])[0][0], RIGHT, [.35, .94, 0]); half.add(plate(rr(.052, .011, .004), F.to(0, .018), .0035, 'metal', { base: -.004 })); }
    { const z = -.37, k = .366 * -z, F = frame([2.1027 + sweep(z), VY, z], [k, 0, -1], UP); mark('M8 COMPETITION', F, 0, 0, .0092); }
    { const p = trace(f, [[1.99 + sweep(.40), .94, -.53]].map(([x, y, z]) => [x, y, -z]))[0], F = frame([p[0][0], p[0][1], -.53], RIGHT, AHEAD); mark('AIRBAG', F, 0, 0, .0070, .0010); }
  }
  // Hood and housing of the driver's display, and the slim centre screen
  {
    const hood = (x, y, z) => smax(box(x, y, z, [2.025, .968, .37], [.092, .052, .178], .030), -box(x, y, z, [2.13, .964, .37], [.080, .039, .160], .018), .008);
    const cap = polygonise(hood, [1.91, .89, .17], [2.14, 1.04, .57], .0065, 'cabin').follow(hood, .02, 1), over = (q, n) => q[1] > .95 && n[0] > -.7 && Math.hypot(n[1], n[2]) > .5;
    seam(cap, p => p[0] - 2.086, 'cabin', { cond: (q, n) => over(q, n) && (q[1] > 1.012 || Math.abs(q[2] - .37) > .170), grid: .005 }); single.add(cap);
    const arch = [...steps(.955, 1.0, 8).map(y => [y, .548]), ...steps(.535, .205, 40).map(z => [1.02, z]), ...steps(1.0, .955, 8).map(y => [y, .192])];
    single.add(sew(trace(hood, arch.map(([y, z]) => [2.0915, y, z]), p => [2.0915, p[1], p[2]])));
    info.cluster = { p: [2.0535, .9635, .37], a: .10, w: .312, h: .074 };
    const yaw = .10, C = Math.cos(yaw), Q = Math.sin(yaw), turn = (x, z) => [(x - 2.085) * C + (z + .012) * Q, (z + .012) * C - (x - 2.085) * Q];
    const slab = (x, y, z) => { const [a, b] = turn(x + .16 * (y - .985), z); return box(a, y, b, [0, .985, 0], [.0075, .062, .158], .0068); };
    const pane = polygonise(slab, [2.03, .915, -.19], [2.14, 1.055, .17], .0042, 'piano'); line(pane, p => turn(p[0] + .16 * (p[1] - .985), p[2])[0] + .001, .0010, 'piano', 'metal'); single.add(pane);
    info.screen = { p: [2.0932, .985, -.0112], a: .16, yaw, w: .298, h: .108 };
  }
  { // Centre stack: climate read-out, two dials for temperature, volume in the middle, a row of keys
    const F = frame([2.1515, .8060, 0], RIGHT, [-.12, .993, 0]);
    single.add(plate(rr(.306, .083, .012, 4), F, .0060, 'piano', { base: -.03, b: .0016 })).add(bezel(rr(.3115, .0885, .0145, 4), F, .0032, .0050, 'metal', { base: -.03 }));
    { const c = F(0, .0205, .0066); info.climate = { p: c, a: .1203, w: .196, h: .0300 }; }
    const dial = [[.0142, .004], [.0142, .009], [.0128, .0105], [.0128, .0215], [.0118, .0230], [.0100, .0232]], cap = [[.0100, .0232], [.0096, .0224], [0, .0224]];
    for (const [a, b] of [[-.127, .0205], [.127, .0205], [0, -.0195]]) single.add(knob(dial, F.to(a, b), 'metal', { seg: 56, knurl: .55 })).add(knob(cap, F.to(a, b), 'piano', { seg: 40 }));
    mark('power', F, 0, -.0195, .0072, .0227); mark('temp', F, -.127, .0205, .0070, .0227); mark('temp', F, .127, .0205, .0070, .0227);
    ['seat', 'fan', 'defrost', 'rear', 'recirc', 'hazard', 'park', 'seat'].forEach((n, i) => { const a = (i < 4 ? -.1305 + i * .0292 : .0429 + (i - 4) * .0292); key(single, F, a, -.0195, .0265, .0185, .0092, 'cabin', n, .0082); });
  }

  // ---------------------------------------------------------------- centre console and armrest
  {
    const prof = poly([[2.00, .34, .01], [2.00, .752, .02], [2.115, .752, .03], [2.20, .694, .06], [2.35, .660, .07], [2.755, .660, .012], [2.755, .34, .01]], .02);
    const f = (x, y, z) => smax(prof(x, y), Math.abs(z) - .106, .018), tray = polygonise(f, [1.97, .32, -.03], [2.79, .78, .13], .0085, 'cabin').follow(f, .02, 1); tray.cut(p => p[2], null);
    const top = poly([[2.175, -.09], [2.175, .084], [2.735, .084], [2.735, -.09]], .016), g = p => top(p[0], p[2]), up = (q, n) => n[1] > .4 && q[1] > .6;
    line(tray, g, .0014, 'cabin', 'metal', up); tray.cut(g, 'shell', (q, n, m) => m === 'cabin' && up(q, n));
    // Padded sides where the knees rest
    const knee = poly([[2.10, .640], [2.30, .610], [2.745, .610], [2.745, .400], [2.10, .400]], .03), flank = (q, n) => n[2] > .7; tray.cut(p => knee(p[0], p[1]), 'leather', (q, n, m) => m === 'cabin' && flank(q, n)); seam(tray, p => knee(p[0], p[1]), ['leather', 'cabin'], { cond: flank });
    half.add(sew(trace(f, outline(knee, -.0066).filter(([, y]) => y > .42).map(([x, y]) => [x, y, .106])), {}));
    // Two cup holders with bright rims
    const slope = -.215, K = frame([2.2720, .6790, 0], RIGHT, [-1, -slope, 0]), cup = .0345;
    tray.cut(p => Math.hypot((p[0] - 2.272) * 1.023, p[2] - .0415) - cup, null, up); half.add(tray);
    half.add(knob([[cup - .0015, -.060], [cup - .0005, .0002]].reverse().map(([r, h]) => [r, h]), K.to(-.0415, 0), 'cabin', { seg: 40 })).add(knob([[cup - .0015, -.055], [0, -.055]], K.to(-.0415, 0), 'gap', { seg: 32 }));
    half.add(tube([...ringOf(cup + .0006, 40), [cup + .0006, 0]].map(([a, b]) => K(a - .0415, b, .0008)), .0019, 'metal', 6)).add(tube([...ringOf(cup - .0012, 40), [cup - .0012, 0]].map(([a, b]) => K(a - .0415, b, -.018)), .0010, 'led', 5));

    const T = frame([2.55, .6605, 0], RIGHT, AHEAD); // the flat top; b runs forwards
    single.add(plate(rr(.156, .150, .014, 4), T.to(0, .092), .0022, 'piano')).add(plate(rr(.156, .148, .014, 4), T.to(0, -.066), .0022, 'piano'));
    // Gear lever: leather grip over a gaiter, glossy cap with the shift pattern
    const grip = poly([[-.024, -.004], [.022, -.004], [.017, .032], [.034, .056], [.037, .080], [.018, .094], [-.030, .088], [-.044, .070], [-.024, .042]], .014), gx = 2.4640, gz = .010;
    const lever = (x, y, z) => smax(grip(x - gx, y - .664), Math.abs(z - gz) - mix(.0125, .0220, smooth(.020, .058, y - .664)), .016), stick = polygonise(lever, [2.41, .652, -.03], [2.52, .772, .05], .0042, 'cabin').follow(lever, .03, 1), crown = p => .664 + .0790 + .10 * (p[0] - gx) - p[1];
    stick.cut(crown, 'piano', only('cabin')); line(stick, crown, .0010, 'cabin', 'metal'); line(stick, crown, .0010, 'piano', 'metal'); single.add(stick);
    for (const s of [-1, 1]) single.add(sew(trace(lever, steps(.006, .072, 24).map(t => [gx + .012 * smooth(.02, .06, t), .664 + t, gz + s * .02]))));
    { const [[A], [B]] = trace(lever, [[gx + .004, .765, gz], [gx - .020, .765, gz]]), G = frame(mul(add(A, B), .5), RIGHT, sub(B, A)); mark('M', G, 0, .0075, .0078, .0005); ['R', 'N', 'D'].forEach((n, i) => mark(n, G, (i - 1) * .0085, -.0075, .0050, .0005)); }
    { const G = T.to(-gz, 2.55 - gx); single.add(bezel(rr(.056, .078, .014, 4), G, .0030, .0052, 'metal', { base: .001 })).add(relief(rr(.050, .072, .012, 4), G, [[0, .003, .3, 1], [.006, .006, .3, 1], [.011, .005, 0, 1], [.015, .011, .5, .8]], 'cabin')); }
    // Start button, drive keys, controller and its keys, parking brake
    { const G = T.to(-.0600, .1380); single.add(knob([[.0150, .001], [.0150, .0048], [.0128, .0052]], G, 'metal', { seg: 40, knurl: .4 })).add(knob([[.0126, .001], [.0126, .0062], [.0112, .0074], [0, .0070]], G, 'red', { seg: 36 })); mark('START', G, 0, .0022, .0034, .0076); mark('ENGINE', G, 0, -.0032, .0024, .0076); }
    [['SETUP', 0], ['M MODE', 1], ['sound', 2], ['dsc', 3]].forEach(([n, i]) => key(single, T, .0560, .1420 - i * .0225, .030, .0190, .0068, 'cabin', n, i < 2 ? .0042 : .0080)); key(single, T, -.0600, .1010, .026, .0190, .0068, 'cabin', 'camera', .0080); key(single, T, -.0600, .0760, .026, .0190, .0068, 'cabin', 'P', .0080);
    { const G = T.to(0, -.0640);
      single.add(knob([[.0315, .001], [.0315, .0050], [.0285, .0062]], G, 'metal', { seg: 56 })).add(knob([[.0262, .003], [.0262, .0205], [.0250, .0222], [.0222, .0232]], G, 'metal', { seg: 72, knurl: .6 })).add(knob([[.0222, .0232], [.0214, .0224], [0, .0216]], G, 'piano', { seg: 48 }));
      mark('ring', G, 0, 0, .030, .0230);
      ['MEDIA', 'COM', 'BACK'].forEach((n, i) => key(single, T, -.0555, -.0390 - i * .0250, .032, .0205, .0066, 'cabin', n, .0044)); ['MAP', 'NAV', 'OPTION'].forEach((n, i) => key(single, T, .0555, -.0390 - i * .0250, .032, .0205, .0066, 'cabin', n, .0044)); }
    key(single, T, -.024, -.1650, .036, .0190, .0058, 'cabin', 'brake', .0085); key(single, T, .024, -.1650, .036, .0190, .0058, 'cabin', 'AUTO H', .0044);

    const restTop = (x, y, z) => box(x, y, z, [2.930, .676, 0], [.168, .036, .101], .026), arm = polygonise(restTop, [2.74, .62, -.03], [3.12, .74, .13], .0085, 'leather').follow(restTop, .02, 1); arm.cut(p => p[2], null);
    seam(arm, p => p[2], 'leather', { cond: q => q[1] > .69 }); seam(arm, p => p[1] - .679, 'leather', { soft: .009 }); half.add(arm); half.add(sew(trace(restTop, steps(2.785, 3.075, 50).map(x => [x, .712, .0058])))); half.add(sew(trace(restTop, [...steps(.004, .098, 16).map(z => [2.764, .688, z]), ...steps(2.775, 3.08, 50).map(x => [x, .688, .101])], p => [p[0], .688, p[2]])));
    single.add(plate(rr(.040, .010, .004), frame([2.7615, .668, 0], RIGHT, UP), .005, 'metal', { base: -.004 }));
    const under = polygonise((x, y, z) => box(x, y, z, [2.945, .50, 0], [.185, .148, .100], .02), [2.74, .33, -.03], [3.15, .67, .12], .016, 'cabin'); under.cut(p => p[2], null); half.add(under);
  }

  // ---------------------------------------------------------------- steering wheel, built flat (x right, y up, z to the driver)
  {
    const a = .36, W = frame([2.262, .868, .37], RIGHT, [-Math.sin(a), Math.cos(a), 0]), put = m => single.add(m.transform(p => W(...p), W.dir));
    const turn = (x, y) => Math.atan2(y, Math.abs(x)), rim = (x, y, z) => { const r = Math.hypot(x, y), t = turn(x, y); return Math.hypot(r - .176, z) - .0152 - .0032 * bell(t, .60, .15) - .0016 * bell(t, .22, .12); };
    const ring = polygonise(rim, [-.204, -.204, -.026], [.204, .204, .026], .0052, 'cabin').follow(rim, .03, 1), arc = c => p => (turn(p[0], p[1]) - c) * .176;
    ring.cut(p => Math.max(-arc(-.62)(p), arc(.92)(p)), 'perf', only('cabin')); // perforated where the hands go
    for (const c of [-.62, .92]) seam(ring, arc(c), ['cabin', 'perf'], { w: .0008, deep: .0016, soft: .006, roll: .5, grid: .004 });
    line(ring, p => Math.abs(p[0]) - .0001, .0062, 'cabin', 'red', q => q[1] > .1); put(ring);
    // The three M colours, cross-stitched round the inside of the rim
    for (const [o, s] of [[-.0019, 1], [.0019, -1]]) put(sew(trace(rim, steps(0, Math.PI * 2, 260).map(t => { const q = .176 - .0135; return [Math.cos(t) * q, Math.sin(t) * q, .0085 + o]; })), { gap: .0062, len: .0040, r: .00070, slant: 0, mats: s > 0 ? ['blue', 'blue', 'navy', 'navy', 'red', 'red'] : ['blue', 'blue', 'navy', 'navy', 'red', 'red'] }));
    // Airbag cover with a sunken outline and the roundel in a bright ring
    const shape = poly([[-.060, .046, .02], [.060, .046, .02], [.071, .004, .02], [.042, -.060, .022], [-.042, -.060, .022], [-.071, .004, .02]], .02);
    const hub = (x, y, z) => smax(shape(x, y), Math.abs(z + .006) - .028 + 1.9 * (x * x + y * y), .016), boss = polygonise(hub, [-.084, -.074, -.04], [.084, .058, .032], .0046, 'cabin').follow(hub, .03, 1), ahead = (q, n) => n[2] > .4;
    seam(boss, p => shape(p[0], p[1]) + .0115, 'cabin', { w: .0006, deep: .0016, soft: .006, roll: .45, grid: .0036, cond: ahead }); put(boss);
    put(knob([[.0212, .0170], [.0212, .0222], [.0202, .0230], [.0186, .0224], [.0186, .0200]], frame([0, -.002, 0], [1, 0, 0], UP), 'metal', { seg: 48 })); mark('AIRBAG', W, 0, -.0400, .0042, .0195);
    { const c = W(0, -.002, .0221); info.wheel = { p: c, a, r: .0187 }; }
    // Spokes: satin metal, dark pods with separate keys, a knurled roller each side
    const dish = x => .055 * Math.max(0, Math.abs(x) - .085);
    for (const s of [-1, 1]) {
      const bent = (u, v, h) => [u, v, -.0085 + dish(u) + h], arm = poly([[.045, .034], [.100, .033], [.172, .040], [.172, -.018], [.112, -.034], [.045, -.040]].map(([x, y]) => [x * s, y]), .010);
      put(plate(arm.points, bent, .0050, 'metal', { base: -.010, b: .0016 }));
      const pod = (u, v, h) => bent(u + s * .1150, v + .0010, h); put(plate(rr(.0700, .0500, .0090, 4), pod, .0068, 'piano', { base: .002, b: .0010 }));
      const names = s < 0 ? ['res', 'gap', 'lim', 'assist'] : ['next', 'mic', 'prev', 'phone'], P = W.to(s * .1150, .0010, -.0085 + dish(.115));
      names.forEach((n, i) => { const u = (i % 2 ? 1 : -1) * .0225, v = i < 2 ? .0120 : -.0120, up = dish(.115 * s + u) - dish(.115); put(plate(rr(.0195, .0205, .0035, 2), (x, y, h) => pod(x + u, y + v, h), .0086, 'cabin', { base: .005 })); mark(n, P, u, v, .0085, .0089 + up); });
      put(tube(steps(-.0052, .0052, 6).map(u => pod(u, 0, .0045)), t => .0078 - .0009 * Math.abs(t * 2 - 1) ** 3, 'metal', 28)); for (const v of [.0165, -.0165]) mark(s < 0 ? (v > 0 ? '+' : '−') : (v > 0 ? 'vol+' : 'vol−'), P, 0, v, .0060, .0071);
      put(plate(rr(.0320, .0140, .0045, 3), (u, v, h) => bent(u + s * .0850, v + .0430, h + .10 * v), .0135, 'red', { base: 0, b: .0014 })); mark(s < 0 ? 'M1' : 'M2', W.to(s * .0850, .0430, -.0085 + dish(.085)), 0, 0, .0078, .0139);
      const wing = poly([[.088, .010], [.150, .004], [.166, .040], [.150, .092], [.118, .084], [.100, .050]].map(([x, y]) => [x * s, y]), .012); put(plate(wing.points, (u, v, h) => [u, v, -.0330 + h], .0044, 'shell', { b: .0012 })); mark(s < 0 ? 'minus' : 'plus', W, s * .1360, .0660, .0130, -.0282);
    }
    // Lower spoke with a slot, and the M badge
    const leg = poly([[-.044, -.046], [.044, -.046], [.027, -.108], [.025, -.166], [-.025, -.166], [-.027, -.108]], .008), slot = poly([[-.0125, -.094], [.0125, -.094], [.0095, -.152], [-.0095, -.152]], .005);
put(pierced(leg, slot, [0, -.122], (u, v, h) => [u, v, -.0150 + .050 * Math.max(0, -v - .115) + h], .0125, 'metal', 120, .0018)); mark('M', W, 0, -.0735, .0105, -.0021);
    // Column shroud and stalks
    const cowl = (x, y, z) => box(x, y, z, [0, -.018, -.110], [.044, .050, .080], .022); put(polygonise(cowl, [-.06, -.085, -.205], [.06, .045, -.02], .0085, 'cabin'));
    for (const s of [-1, 1]) { put(tube(steps(0, 1, 14).map(t => [s * mix(.030, .158, t), mix(.004, .026, t), mix(-.078, -.058, t)]), t => t > .97 ? .004 : mix(.0052, .0082, smooth(.3, .8, t)), 'cabin', 12)); put(tube(steps(.62, .66, 3).map(t => [s * mix(.030, .158, t), mix(.004, .026, t), mix(-.078, -.058, t)]), .0084, 'metal', 14)); }
  }

  // ---------------------------------------------------------------- door and side panels
  {
    const zi = (x, y) => mix(mix(.815, .580, smooth(2.95, 3.42, x)), cabinSide(x, .965) - .022, smooth(.80, .955, y));
    const swell = (x, y) => .058 * smooth(.590, .650, y) * (1 - smooth(.688, .712, y)) * smooth(2.00, 2.16, x) * (1 - smooth(2.64, 2.80, x)) + .018 * smooth(.850, .885, y) * (1 - smooth(.93, .975, y)) + .034 * (1 - smooth(.47, .54, y)) * (1 - smooth(2.95, 3.3, x));
    const inner = (x, y) => zi(x, y) - swell(x, y);
    const f = (x, y, z) => smax(smax(smax(inner(x, y) - z, z - zi(x, y) - .016, .006), Math.abs(y - .640) - .322, .012), Math.max(1.62 - x, x - 3.93), .006);
    const card = polygonise(f, [1.59, .30, .46], [3.96, .98, .86], .0105, 'cabin').follow(f, .02, 1), inside = (q, n) => n[2] < -.15, XY = g => p => g(p[0], p[1]), wall = (x, y) => [x, y, inner(x, y)];
    const insert = poly([[1.84, .832, .03], [2.79, .846, .03], [2.79, .726, .03], [2.06, .722, .06], [1.88, .752, .05]], .03), quarter = poly([[2.93, .848], [3.46, .850], [3.44, .715], [2.93, .722]], .03);
    for (const g of [insert, quarter]) { card.cut(XY(g), 'quilt', (q, n, m) => m === 'cabin' && inside(q, n)); seam(card, XY(g), ['quilt', 'cabin'], { cond: inside, grid: .007 }); half.add(sew(trace(f, outline(g, .0066).map(([x, y]) => wall(x, y))))); }
    const spear = poly([[1.70, .872, .004], [2.82, .896, .010], [2.82, .878, .010], [1.80, .858, .010]], .006); card.refine((q, m) => m === 'cabin' && Math.abs(spear(q[0], q[1])) < .014, 1);
    line(card, XY(spear), .0010, 'cabin', 'metal', inside); card.cut(XY(spear), 'shell', (q, n, m) => m === 'cabin' && inside(q, n));
    seam(card, p => p[1] - .914, 'cabin', { cond: (q, n) => inside(q, n) && q[0] < 2.83, grid: .007 }); for (const o of [-.0056, .0056]) half.add(sew(trace(f, steps(1.86, 2.825, 120).map(x => wall(x, .914 + o)))));
    line(card, p => p[0] - 2.845 - .05 * (p[1] - .6), .0028, 'cabin', 'gap'); line(card, p => p[0] - 2.845 - .05 * (p[1] - .6), .0028, 'shell', 'gap');
    // Speaker behind drilled metal, and a pocket below the armrest
    const horn = p => Math.hypot(p[0] - 2.085, p[1] - .520) - .078; card.refine((q, m) => m === 'cabin' && Math.abs(horn(q)) < .016, 1); card.cut(horn, 'speaker', (q, n, m) => m === 'cabin' && inside(q, n));
    half.add(tube(trace(f, [...ringOf(.0790, 64, 2.085, .520), [2.164, .520]].map(([x, y]) => wall(x, y))).map(([p, n]) => add(p, mul(n, .0008))), .0026, 'metal', 8));
    const pocket = poly([[2.235, .545], [2.800, .545], [2.800, .505], [2.215, .505]], .014); card.cut(XY(pocket), '__p', (q, n, m) => m === 'cabin' && inside(q, n)); card.inset('__p', p => [p[0], p[1] - .012, p[2] + .030], 'cabin'); card.m = card.m.map(m => m === '__p' ? 'gap' : m);
    half.add(card); half.add(tube(trace(f, steps(2.245, 2.790, 40).map(x => wall(x, .5015))).map(([p, n]) => add(p, mul(n, .0012))), .0015, 'metal', 6));
    const strip = (x0, x1, y, h, lift, d, mat) => half.add(loft(steps(x0, x1, 28).map(x => { const Y = y(x), z = inner(x, Y) - lift; return [[x, Y - h, z], [x, Y + h, z], [x, Y + h, z + d], [x, Y - h, z + d]]; }), mat));
    strip(1.82, 2.80, x => mix(.8575, .8745, (x - 1.80) / 1.02) - .0045, .0016, .0012, .006, 'led');
    // Armrest: upholstered behind, switches in front
    const ay = x => .698 + .030 * smooth(2.36, 2.08, x), pad = (x, y, z) => box(x, y - ay(x) + .698, z, [2.405, .698, .768], [.345, .020, .050], .018), soft = polygonise(pad, [2.04, .66, .70], [2.77, .77, .835], .0085, 'leather').follow(pad, .02, 1);
    soft.cut(p => p[0] - 2.262, 'cabin', only('leather')); seam(soft, p => p[0] - 2.262, ['leather', 'cabin']); const crest = (q, n) => n[1] > .5 && q[0] > 2.262; seam(soft, p => Math.abs(p[2] - .766) - .030, 'leather', { cond: crest }); half.add(soft);
    for (const o of [-.0247, .0247]) half.add(sew(trace(pad, steps(2.270, 2.735, 60).map(x => [x, ay(x) + .02, .766 + o]))));
    {
      const F = frame([2.155, ay(2.155) + .0185, .766], RIGHT, [-1, .10, 0]); half.add(plate(rr(.0660, .1700, .0120, 4), F, .0035, 'piano', { base: -.006 })).add(bezel(rr(.0705, .1745, .0140, 4), F, .0026, .0042, 'metal', { base: -.006 }));
      for (const [a, b] of [[-.0150, -.0560], [.0150, -.0560], [-.0150, -.0190], [.0150, -.0190]]) { half.add(plate(rr(.0240, .0310, .0035, 3), (u, v, h) => F(a + u, b + v, h * (1 + .9 * ((v + .008) / .0155) ** 2)), .0060, 'cabin', { base: .002, rings: 2 })); both('window', F, a, b - .0040, .0080, .0072); }
      for (const [a, n] of [[-.0150, 'lock'], [.0150, 'unlock']]) { half.add(plate(rr(.0240, .0140, .0025, 2), F.to(a, .0120), .0064, 'cabin', { base: .002 })); both(n, F, a, .0120, .0075, .0067); }
      half.add(knob([[.0118, .003], [.0118, .0060], [.0098, .0068]], F.to(0, .0500), 'metal', { seg: 32 })).add(knob([[.0092, .004], [.0092, .0130], [.0080, .0142], [0, .0142]], F.to(0, .0500), 'piano', { seg: 32 })); both('mirror', F, 0, .0500, .0078, .0145);
    }
    { // Door release: a bright pull in a dark recess
      const F = frame(wall(2.075, .789), AHEAD, UP); half.add(plate(rr(.142, .046, .014, 4), F, .0016, 'gap')).add(bezel(rr(.150, .054, .018, 5), F, .0040, .0060, 'metal', { base: -.004, b: .0014 }));
      half.add(plate(rr(.112, .0170, .0060, 4), (u, v, h) => F(u + .004, v + .002, h + .010 * (1 - (u / .056) ** 2)), .0110, 'metal', { base: .004, b: .0030, rings: 3 }));
    }
    // Belt with the M stripes along one edge. There is no middle pillar, so it comes out of the side panel
    const hang = t => { const y = mix(.930, .42, t), x = mix(2.925, 2.975, t), z = inner(x, y) - mix(.010, .018, bell(t, .5, .4)); return [x, y, z]; };
    for (const [a, b, m] of [[-.0230, .0100, 'cloth'], [.0100, .0135, 'blue'], [.0135, .0170, 'navy'], [.0170, .0205, 'red'], [.0205, .0230, 'cloth']]) half.add(skin(steps(0, 1, 18).map(t => { const p = hang(t); return [[p[0] + a, p[1], p[2]], [p[0] + b, p[1], p[2]]]; }), m, [0, 0, -1]));
    { const F = frame([2.925, .930, inner(2.925, .930)], AHEAD, UP); half.add(plate(rr(.074, .030, .008, 3), F, .015, 'cabin', { base: -.02, b: .004 })).add(plate(rr(.056, .0050, .002, 2), F.to(0, -.004), .0156, 'gap')); }
    { const [x, y, z] = hang(.86); half.add(polygonise((a, b, c) => box(a, b, c, [x, y, z - .004], [.026, .022, .005], .004), [x - .035, y - .03, z - .015], [x + .035, y + .03, z + .006], .0045, 'metal')); }
  }

  // ---------------------------------------------------------------- roof: lining, windscreen pillars, visors, console with lamps, mirror
  {
    // Lining: the skin's own inside, trimmed level with the doors, then moved inwards with its edges folded back to the glass
    const lining = new Mesh(), seen = new Map(), dup = v => { if (!seen.has(v)) { const p = car.p[v], n = car.n[v]; seen.set(v, lining.vert(p.map((c, i) => c - n[i] * .0065), n.map(c => -c))); } return seen.get(v); };
    car.t.forEach((t, i) => {
      if (!['paint', 'carbon', 'trim'].includes(car.m[i])) return; const q = [0, 1, 2].map(k => (car.p[t[0]][k] + car.p[t[1]][k] + car.p[t[2]][k]) / 3);
      if (q[1] > .945 && q[0] > (q[1] < .992 ? 1.80 : 2.12) && q[0] < 4.25 && q[2] < cabinSide(q[0], q[1]) + .012) lining.tri(dup(t[0]), dup(t[2]), dup(t[1]), 'cloth');
    });
    lining.cut(p => p[1] - mix(.965, 1.03, smooth(3.0, 3.6, p[0])), null);
    const glassEdge = spline([[1.70, .765], [1.80, .705], [2.08, .628], [2.36, .545], [2.50, .505]]), sideEdge = spline([[1.70, .940], [1.80, .985], [2.03, 1.084], [2.30, 1.190], [2.56, 1.250]]);
    lining.cut(p => Math.max(p[0] - 2.44, glassEdge(p[0]) - p[2], .985 - p[1]), null); // the pillar has its own cover
    lining.inset('cloth', (p, n) => p.map((c, i) => c + n[i] * .0135), 'cloth'); half.add(lining);
    // Windscreen pillar: one smooth cover from the door up to the header
    half.add(skin(steps(1.745, 2.47, 34).map(x => {
      const zw = glassEdge(x) - .017, yd = sideEdge(x) - .016, A = [x, cabinTop(x, zw) - .013, zw], B = [x, yd, cabinSide(x, yd) - .012], deep = .046 * (1 - .75 * smooth(2.42, 2.47, x)), M = [x, (A[1] + B[1]) / 2 - deep * .75, (A[2] + B[2]) / 2 - deep];
      return steps(0, 1, 12).map(t => A.map((v, i) => (1 - t) ** 2 * v + 2 * t * (1 - t) * M[i] + t * t * B[i]));
    }), 'cabin', [0, -.5, -1]));
    // Corner panel in front of the side window, with the small speaker
    const sail = poly([[1.72, .945], [2.010, .945], [2.004, 1.056], [1.93, 1.030], [1.80, .972], [1.72, .955]], .010), onGlass = (u, v, h) => [u, v, cabinSide(u, v) - .015 - h];
    half.add(plate(sail.points, onGlass, .009, 'cabin', { b: .003, rings: 2 })).add(plate(ringOf(.0190, 28, 1.945, .990), onGlass, .0098, 'speaker', { base: .006, rings: 1 })).add(bezel(ringOf(.0212, 32, 1.945, .990), onGlass, .0024, .0112, 'metal', { base: .006 }));
    // Sun visors
    { const at = (u, v, h) => { const z = .315 + u, x = 2.415 + .30 * z * z + v; return [x, cabinTop(x, z) - .030 - h, z]; }; half.add(plate(outline(poly([[-.1925, -.0625], [.1925, -.0625], [.1925, .0625], [-.1925, .0625]], .020), 0, .018).slice(0, -1), at, .015, 'cloth', { b: .006, rings: 4 })); half.add(sew(outline(poly([[-.180, -.050], [.180, -.050], [.180, .050], [-.180, .050]], .016), 0, .006).map(([u, v]) => [at(u, v, .0152), [0, -1, 0]]), { gap: .008, len: .0055 })); }
    { // Overhead console: two reading lamps, keys, emergency call
      const y = cabinTop(2.475, 0) - .034, F = frame([2.475, y, 0], RIGHT, [1, .10, 0]); single.add(plate(rr(.215, .118, .022, 5), F, .010, 'cabin', { base: -.03, b: .004 })).add(plate(rr(.196, .046, .010, 4), F.to(0, -.022), .0122, 'piano'));
      for (const a of [-.060, .060]) single.add(knob([[.0215, .009], [.0215, .0136], [.0190, .0140], [.0180, .0110]], F.to(a, .026), 'metal', { seg: 36 })).add(knob([[.0180, .0112], [0, .0122]], F.to(a, .026), 'lamp', { seg: 32 }));
      [['bulb', -.074], ['bulb', -.045], ['SOS', 0], ['bulb', .045], ['bulb', .074]].forEach(([n, a]) => key(single, F, a, -.022, n === 'SOS' ? .040 : .0225, .024, .0146, n === 'SOS' ? 'red' : 'cabin', n, n === 'SOS' ? .0085 : .0095));
    }
    const my = cabinTop(2.235, 0) - .082, shape = (x, yy, z) => box(x + .12 * (yy - my), yy, z, [2.215, my, 0], [.013, .034 - .10 * z * z, .122], .0125), glass = polygonise(shape, [2.18, my - .045, -.14], [2.25, my + .045, .14], .0046, 'piano');
    glass.cut((p, n) => .90 - n[0], 'mirrorIn', only('piano')); single.add(glass); single.add(plate(rr(.016, .0036, .0016, 2), frame([2.2275, my - .0335, 0], RIGHT, UP), .003, 'metal', { base: -.004 }));
    single.add(polygonise((x, yy, z) => smin(box(x, yy, z, [2.205, my + .050, 0], [.010, .040, .013], .008), box(x, yy, z, [2.222, my + .088, 0], [.030, .012, .030], .010), .02), [2.17, my, -.045], [2.27, my + .115, .045], .0055, 'piano'));
  }

  // ---------------------------------------------------------------- floor: carpet, mats, pedals
  {
    const y = .305, q = [[1.45, 0], [3.35, 0], [3.35, .82], [1.45, .82]].map(([x, z]) => half.vert([x, y, z], [0, 1, 0])); half.quad(q[3], q[2], q[1], q[0], 'carpet');
    const w = [[1.70, .30], [1.70, .62], [1.98, .62], [1.98, .30]], wall = w.slice(0, 2).flatMap(([x, h]) => [half.vert([x, h, 0], [.753, .658, 0]), half.vert([x, h, .82], [.753, .658, 0])]); half.tri(wall[0], wall[2], wall[1], 'carpet'); half.tri(wall[1], wall[2], wall[3], 'carpet');
    const F = frame([2.13, .306, .405], RIGHT, AHEAD), mat = poly([[-.205, -.27], [.205, -.27], [.215, .10], [.150, .27], [-.205, .27]], .05); half.add(plate(mat.points, F, .012, 'cabin', { b: .005 })).add(plate(outline(mat, -.014, .02).slice(0, -1), F, .0145, 'carpet', { base: .010, b: .002 }));
    half.add(sew(outline(mat, -.0085, .008).map(([a, b]) => [F(a, b, .0122), [0, 1, 0]]), { gap: .009, len: .0065, r: .0010 })); both('M8', F, 0, -.205, .030, .0152);
    // Metal pedals with rubber bars, and the rest for the left foot
    const G = frame([1.86, .455, 0], RIGHT, [-.62, .78, 0]), pedal = (z, b, w, h, lift, bars) => { const P = G.to(-z, b, lift); single.add(plate(rr(w, h, .010, 4), P, .006, 'metal', { b: .0015 })); for (let i = 0; i < bars; i++) single.add(plate(rr(w * .74, h * .46 / bars, .002, 2), P.to(0, (i - (bars - 1) / 2) * h * .82 / bars), .0090, 'cabin', { base: .005 })); };
    pedal(.232, -.010, .052, .150, .055, 6); pedal(.345, .012, .098, .064, .070, 3); pedal(.590, -.020, .080, .200, .020, 7);
    for (const [z, b] of [[.345, .03]]) single.add(tube(steps(0, 1, 6).map(t => G(-z, b + t * .16, .068 - t * .05)), .007, 'cabin', 8));
  }
  return { half, single, info };
}
