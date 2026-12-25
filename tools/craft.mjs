// Tools for the interior's fine work: sewn seams, stitches, keys, bezels, knobs, trim strips and printed symbols.
import { mix, poly, lathe, norm, gradient, Mesh } from './geo.mjs';

export const steps = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => mix(a, b, i / n));
export const add = (a, b) => a.map((v, i) => v + b[i]), sub = (a, b) => a.map((v, i) => v - b[i]), mul = (a, k) => a.map(v => v * k), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
const middle = (mesh, t) => [0, 1, 2].map(k => (mesh.p[t[0]][k] + mesh.p[t[1]][k] + mesh.p[t[2]][k]) / 3);

/** A working surface at o: a runs right, b up, c out of it. */
export function frame(o, right, up) {
  const r = norm(right), u = norm(sub(up, mul(r, dot(up, r)))), n = cross(r, u);
  const F = (a, b, c = 0) => o.map((v, i) => v + r[i] * a + u[i] * b + n[i] * c);
  return Object.assign(F, { r, u, n, dir: v => [0, 1, 2].map(i => r[i] * v[0] + u[i] * v[1] + n[i] * v[2]), to: (a, b, c = 0) => frame(F(a, b, c), r, u) });
}

/** Rounded rectangle, counter-clockwise, k segments per corner. */
export const rr = (w, h, r, k = 3, x = 0, y = 0) => [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]].flatMap(([i, j, q]) => steps(0, 1, k).map(t => { const a = (q + t) * Math.PI / 2; return [x + i * (w / 2 - r) + r * Math.cos(a), y + j * (h / 2 - r) + r * Math.sin(a)]; }));
export const ringOf = (r, n = 32, x = 0, y = 0) => Array.from({ length: n }, (_, i) => [x + r * Math.cos(i / n * Math.PI * 2), y + r * Math.sin(i / n * Math.PI * 2)]);

/** An outline swept through a profile of [inset, height, sideways normal, upward normal], closed on top unless open. */
export function relief(out, at, prof, mat, { rings = 0, open = false } = {}) {
  const M = new Mesh(), N = out.length;
  if (out.reduce((s, p, i) => { const q = out[(i + 1) % N]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) < 0) out = out.slice().reverse();
  const c = [0, 1].map(k => out.reduce((s, p) => s + p[k], 0) / N), e = 4e-4;
  const side = out.map((_, i) => { const a = out[(i + N - 1) % N], b = out[(i + 1) % N], d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d) || 1; return [d[1] / l, -d[0] / l]; });
  const face = (u, v, h) => norm(cross(sub(at(u + e, v, h), at(u - e, v, h)), sub(at(u, v + e, h), at(u, v - e, h))));
  const hand = dot(face(...c, 0), sub(at(...c, .002), at(...c, 0))) < 0 ? -1 : 1;
  const quad = (a, b, c, d) => hand > 0 ? M.quad(a, b, c, d, mat) : M.quad(d, c, b, a, mat);
  const ring = ([inset, h, s, t]) => out.map((p, i) => { const u = p[0] - side[i][0] * inset, v = p[1] - side[i][1] * inset, P = at(u, v, h), S = norm(sub(at(u + side[i][0] * e, v + side[i][1] * e, h), P)); return M.vert(P, norm(add(mul(S, s), mul(face(u, v, h), t * hand)))); });
  let last = null, was = null;
  for (const q of prof) { const R = ring(q); if (last && (q[0] !== was[0] || q[1] !== was[1])) for (let i = 0; i < N; i++) { const j = (i + 1) % N; quad(last[i], last[j], R[j], R[i]); } last = R; was = q; }
  if (open) return M;
  const [inset, h] = was, edge = out.map((p, i) => [p[0] - side[i][0] * inset, p[1] - side[i][1] * inset]);
  for (let k = 1; k <= rings; k++) { const f = 1 - k / (rings + 1), R = edge.map(p => { const u = mix(c[0], p[0], f), v = mix(c[1], p[1], f); return M.vert(at(u, v, h), mul(face(u, v, h), hand)); }); for (let i = 0; i < N; i++) { const j = (i + 1) % N; quad(last[i], last[j], R[j], R[i]); } last = R; }
  const m = M.vert(at(...c, h), mul(face(...c, h), hand)); for (let i = 0; i < N; i++) { const j = (i + 1) % N; hand > 0 ? M.tri(last[i], last[j], m, mat) : M.tri(last[j], last[i], m, mat); }
  return M;
}
/** A solid plate or key with softened edges. */
export const plate = (out, at, t, mat, { base = 0, b = .0008, rings = 0 } = {}) => relief(out, at, [[0, base, 1, 0], [0, t - b, 1, 0], [b * .3, t - b * .3, .7, .7], [b, t, 0, 1]], mat, { rings });
/** A raised frame of width w round an opening. */
export const bezel = (out, at, w, t, mat, { base = 0, b = .0005, down = base } = {}) => relief(out, at, [[0, base, 1, 0], [0, t - b, 1, 0], [b, t, 0, 1], [w - b, t, 0, 1], [w, t - b, -1, 0], [w, down, -1, 0]], mat, { open: true });

/** Plate with a hole in it. Both outlines are signed distances and convex; n rays from c join them. */
export function pierced(outer, inner, c, at, t, mat, n = 96, b = .0012) {
  const hit = (f, a) => { let lo = 0, hi = .3; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; f(c[0] + Math.cos(a) * m, c[1] + Math.sin(a) * m) < 0 ? lo = m : hi = m; } return lo; };
  const ring = f => Array.from({ length: n }, (_, i) => { const a = (i + .5) / n * Math.PI * 2, r = hit(f, a); return [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]; });
  const O = ring(outer), I = ring(inner), M = relief(O, at, [[0, 0, 1, 0], [0, t - b, 1, 0], [b * .3, t - b * .3, .7, .7], [b, t, 0, 1]], mat, { open: true }).add(relief(I, at, [[-b, t, 0, 1], [-b * .3, t - b * .3, -.7, .7], [0, t - b, -1, 0], [0, 0, -1, 0]], mat, { open: true }));
  // The flat face between them, in steps so it can follow a bend
  const inset = (P, k) => P.map((p, i) => { const a = P[(i + n - 1) % n], q = P[(i + 1) % n], d = [q[0] - a[0], q[1] - a[1]], l = Math.hypot(...d) || 1; return [p[0] - d[1] / l * k, p[1] + d[0] / l * k]; }), A = inset(O, b), B = inset(I, -b), e = 4e-4;
  const rows = steps(0, 1, 4).map(k => A.map((p, i) => { const u = mix(p[0], B[i][0], k), v = mix(p[1], B[i][1], k); return M.vert(at(u, v, t), norm(cross(sub(at(u + e, v, t), at(u - e, v, t)), sub(at(u, v + e, t), at(u, v - e, t))))); }));
  for (let k = 0; k < 4; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n; M.quad(rows[k][i], rows[k][j], rows[k + 1][j], rows[k + 1][i], mat); }
  return M;
}

/** Turned part standing on a surface. Knurling only turns the normals, so it costs nothing. */
export function knob(prof, F, mat, { seg = 40, knurl = 0 } = {}) {
  const m = lathe(prof, seg, mat);
  if (knurl) m.n = m.n.map((n, i) => { if (Math.abs(n[2]) > .3) return n; const a = Math.atan2(m.p[i][1], m.p[i][0]), s = Math.round(a / (Math.PI * 2) * seg) % 2 ? knurl : -knurl; return norm([n[0] - Math.sin(a) * s, n[1] + Math.cos(a) * s, n[2]]); });
  return m.transform(p => F(...p), F.dir);
}

/** Round bar along a path; r may change along it. */
export function tube(path, r, mat, seg = 8) {
  const M = new Mesh(), n = path.length, R = typeof r === 'function' ? r : () => r; let s = null;
  const rings = path.map((p, i) => {
    const d = norm(sub(path[Math.min(i + 1, n - 1)], path[Math.max(i - 1, 0)]));
    s = norm(s ? sub(s, mul(d, dot(s, d))) : cross(d, Math.abs(d[1]) < .9 ? [0, 1, 0] : [1, 0, 0])); const b = cross(d, s), q = Math.max(R(i / (n - 1)), 1e-5);
    return Array.from({ length: seg }, (_, k) => { const a = k / seg * Math.PI * 2, o = add(mul(s, Math.cos(a)), mul(b, Math.sin(a))); return M.vert(add(p, mul(o, q)), o); });
  });
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < seg; k++) { const l = (k + 1) % seg; M.quad(rings[i][k], rings[i][l], rings[i + 1][l], rings[i + 1][k], mat); }
  return M;
}

/** Smooth sheet through a grid of points. towards: a direction its front should face. */
export function skin(rows, mat, towards) {
  const M = new Mesh(), I = rows.length, J = rows[0].length, at = (i, j) => rows[Math.max(0, Math.min(I - 1, i))][Math.max(0, Math.min(J - 1, j))];
  const n = rows.map((r, i) => r.map((_, j) => norm(cross(sub(at(i + 1, j), at(i - 1, j)), sub(at(i, j + 1), at(i, j - 1)))))), flip = dot(n[I >> 1][J >> 1], towards) < 0;
  const id = rows.map((r, i) => r.map((p, j) => M.vert(p, flip ? mul(n[i][j], -1) : n[i][j])));
  for (let i = 0; i < I - 1; i++) for (let j = 0; j < J - 1; j++) { const q = [id[i][j], id[i + 1][j], id[i + 1][j + 1], id[i][j + 1]]; M.quad(...(flip ? q.reverse() : q), mat); }
  return M;
}

/** Halve long edges near something, both neighbours together so nothing tears. */
function dense(mesh, near, limit, times = 1) {
  for (; times > 0; times--) {
    const cache = new Map(), T = [], M = [];
    const mid = (a, b) => {
      const key = a < b ? a * 4194304 + b : b * 4194304 + a; if (cache.has(key)) return cache.get(key);
      const A = mesh.p[a], B = mesh.p[b], q = A.map((c, i) => (c + B[i]) / 2), v = Math.hypot(...sub(A, B)) > limit && near(q) ? mesh.vert(q, norm(add(mesh.n[a], mesh.n[b]))) : -1; cache.set(key, v); return v;
    };
    mesh.t.forEach((t, i) => {
      const e = [mid(t[0], t[1]), mid(t[1], t[2]), mid(t[2], t[0])], k = (e[0] >= 0) + (e[1] >= 0) + (e[2] >= 0), put = (...q) => { T.push(q); M.push(mesh.m[i]); };
      if (!k) return put(...t);
      if (k === 3) { put(t[0], e[0], e[2]); put(e[0], t[1], e[1]); put(e[2], e[1], t[2]); return put(...e); }
      const r = k === 1 ? e.findIndex(v => v >= 0) : (e.findIndex(v => v < 0) + 1) % 3, [a, b, c] = [t[r], t[(r + 1) % 3], t[(r + 2) % 3]], x = e[r], y = e[(r + 1) % 3];
      if (k === 1) { put(a, x, c); return put(x, b, c); }
      put(x, b, y); put(a, x, y); put(a, y, c);
    });
    mesh.t = T; mesh.m = M;
  }
}

/** A sewn seam along g = 0: the hide rolls over into a narrow groove. */
export function seam(mesh, g, from, { w = .0011, to = 'gap', deep = .0022, soft = .012, roll = .5, cond = () => true, grid = .0058 } = {}) {
  from = [].concat(from); const no = () => false;
  dense(mesh, q => Math.abs(g(q)) < soft * 1.2, grid); mesh.cut(p => g(p) - w, '', no); mesh.cut(p => g(p) + w, '', no);
  const near = new Set();
  mesh.t.forEach((t, i) => { if (!from.includes(mesh.m[i])) return; const q = middle(mesh, t), d = Math.abs(g(q)); if (d > soft * 1.6 || !cond(q, mesh.n[t[0]])) return; for (const v of t) near.add(v); if (d < w) mesh.m[i] = '__g'; });
  const e = .0008;
  for (const v of near) {
    const p = mesh.p[v], n = mesh.n[v], d = g(p), k = Math.max(0, 1 - Math.abs(d) / soft) ** 2; if (!k) continue;
    let G = [0, 1, 2].map(i => { const a = [...p], b = [...p]; a[i] += e; b[i] -= e; return (g(a) - g(b)) / (2 * e); }); G = sub(G, mul(n, dot(G, n)));
    mesh.p[v] = sub(p, mul(n, deep * .5 * k)); mesh.n[v] = norm(sub(n, mul(G, Math.sign(d) * roll * k)));
  }
  mesh.inset('__g', (p, n) => sub(p, mul(n, deep)), to); mesh.m = mesh.m.map(m => m === '__g' ? to : m); return mesh;
}

/** Walk a guess onto the surface f = 0. */
export function onto(f, p, keep = v => v) {
  for (let i = 0; i < 9; i++) { const g = gradient(f, p), l = dot(g, g) || 1, d = f(...p) / l, L = Math.sqrt(l) * Math.abs(d), k = L > .02 ? .02 / L : 1; p = keep(sub(p, mul(g, d * k))); }
  return p;
}
export const trace = (f, pts, keep) => pts.map(p => { const q = onto(f, p, keep); return [q, norm(gradient(f, q))]; });

/** A 2D outline moved outwards by off, one point every step. */
export function outline(shape, off = 0, step = .005) {
  const P = shape.points, N = P.length, L = [0]; for (let i = 0; i < N; i++) L.push(L[i] + Math.hypot(P[(i + 1) % N][0] - P[i][0], P[(i + 1) % N][1] - P[i][1]));
  const n = Math.ceil(L[N] / step), e = 5e-4; let i = 0;
  return Array.from({ length: n + 1 }, (_, k) => {
    const s = Math.min(k / n * L[N], L[N] - 1e-9); while (L[i + 1] < s) i++; const t = (s - L[i]) / (L[i + 1] - L[i] || 1), a = P[i % N], b = P[(i + 1) % N], u = mix(a[0], b[0], t), v = mix(a[1], b[1], t);
    if (!off) return [u, v]; let g = [shape(u + e, v) - shape(u - e, v), shape(u, v + e) - shape(u, v - e)]; const l = Math.hypot(...g) || 1; return [u + g[0] / l * off, v + g[1] / l * off];
  });
}

/** Single stitches of thread along a path of [point, normal]. slant leans them in alternation; mats cycles the thread's colour. */
export function sew(path, { gap = .0072, len = .0052, r = .00080, slant = 0, mats = ['thread'], from = 0, to = 1 } = {}) {
  const M = new Mesh(), L = [0]; for (let i = 1; i < path.length; i++) L.push(L[i - 1] + Math.hypot(...sub(path[i][0], path[i - 1][0])));
  const all = L.at(-1), n = Math.floor(all * (to - from) / gap); let i = 0;
  const at = s => { while (i < path.length - 2 && L[i + 1] < s) i++; while (i > 0 && L[i] > s) i--; const t = Math.max(0, Math.min(1, (s - L[i]) / (L[i + 1] - L[i] || 1))), [a, b] = [path[i], path[i + 1]]; return [a[0].map((v, k) => mix(v, b[0][k], t)), norm(a[1].map((v, k) => mix(v, b[1][k], t)))]; };
  for (let k = 0; k < n; k++) {
    const s = all * from + (k + .5) * gap; let [A, na] = at(s - len / 2), [B] = at(s + len / 2); const d = norm(sub(B, A)), side = norm(cross(d, na)), lean = slant * (k % 2 ? 1 : -1); A = add(A, mul(side, -lean)); B = add(B, mul(side, lean));
    const mat = mats[k % mats.length], put = (p, o, h, nn) => M.vert(add(add(p, mul(side, o)), mul(na, h)), norm(nn)), l = sub(mul(na, .45), side), q = add(mul(na, .45), side);
    const v = [put(A, -r * 1.15, -.0002, add(l, mul(d, -.5))), put(A, 0, r * .95, add(na, mul(d, -.7))), put(A, r * 1.15, -.0002, add(q, mul(d, -.5))), put(B, -r * 1.15, -.0002, add(l, mul(d, .5))), put(B, 0, r * .95, add(na, mul(d, .7))), put(B, r * 1.15, -.0002, add(q, mul(d, .5)))];
    const face = (a, b, c) => { const g = cross(sub(M.p[b], M.p[a]), sub(M.p[c], M.p[a])); dot(g, add(add(M.n[a], M.n[b]), M.n[c])) > 0 ? M.tri(a, b, c, mat) : M.tri(a, c, b, mat); };
    face(v[0], v[1], v[4]); face(v[0], v[4], v[3]); face(v[1], v[2], v[5]); face(v[1], v[5], v[4]); face(v[0], v[2], v[1]); face(v[3], v[4], v[5]);
  }
  return M;
}
export { poly };
