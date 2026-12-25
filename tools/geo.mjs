// Small geometry kit: splines, 2D distance fields, implicit-surface meshing, mesh cutting.

/** Natural cubic spline through [x, y] points, C2 so reflections stay smooth. Linear outside. */
export function spline(pts) {
  const n = pts.length, x = pts.map(p => p[0]), a = pts.map(p => p[1]);
  const h = [], al = [0], l = [1], mu = [0], z = [0], c = Array(n).fill(0), b = [], d = [];
  for (let i = 0; i < n - 1; i++) h[i] = x[i + 1] - x[i];
  for (let i = 1; i < n - 1; i++) {
    al[i] = 3 / h[i] * (a[i + 1] - a[i]) - 3 / h[i - 1] * (a[i] - a[i - 1]);
    l[i] = 2 * (x[i + 1] - x[i - 1]) - h[i - 1] * mu[i - 1];
    mu[i] = h[i] / l[i];
    z[i] = (al[i] - h[i - 1] * z[i - 1]) / l[i];
  }
  for (let j = n - 2; j >= 0; j--) {
    c[j] = z[j] - mu[j] * c[j + 1];
    b[j] = (a[j + 1] - a[j]) / h[j] - h[j] * (c[j + 1] + 2 * c[j]) / 3;
    d[j] = (c[j + 1] - c[j]) / (3 * h[j]);
  }
  const m = n - 2, endSlope = b[m] + 2 * c[m] * h[m] + 3 * d[m] * h[m] * h[m];
  return t => {
    if (t <= x[0]) return a[0] + b[0] * (t - x[0]);
    if (t >= x[n - 1]) return a[n - 1] + endSlope * (t - x[n - 1]);
    let i = 0;
    while (i < n - 2 && t > x[i + 1]) i++;
    const u = t - x[i];
    return a[i] + u * (b[i] + u * (c[i] + u * d[i]));
  };
}

export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * t * (t * (6 * t - 15) + 10); };
export const mix = (a, b, t) => a + (b - a) * t;
export const smax = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * h * k / 6; };
export const smin = (a, b, k) => -smax(-a, -b, k);

/** Closed polygon with rounded corners -> signed distance (negative inside). Points: [u, v, radius?]. */
export function poly(points, r = 0.02) {
  const P = [], n = points.length;
  for (let i = 0; i < n; i++) {
    const a = points[(i + n - 1) % n], p = points[i], b = points[(i + 1) % n], rr = p[2] ?? r;
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const ta = Math.min(rr, la * 0.5) / la, tb = Math.min(rr, lb * 0.5) / lb;
    const s = [mix(p[0], a[0], ta), mix(p[1], a[1], ta)], e = [mix(p[0], b[0], tb), mix(p[1], b[1], tb)];
    for (let k = 0; k <= 8; k++) {
      const t = k / 8, w = 1 - t;
      P.push([w * w * s[0] + 2 * w * t * p[0] + t * t * e[0], w * w * s[1] + 2 * w * t * p[1] + t * t * e[1]]);
    }
  }
  const N = P.length;
  const U = P.map(p => p[0]), V = P.map(p => p[1]), box = [Math.min(...U), Math.max(...U), Math.min(...V), Math.max(...V)];
  const f = (u, v) => {
    const far = Math.max(box[0] - u, u - box[1], box[2] - v, v - box[3]);
    if (far > .06) return far; // well outside: only the sign matters
    let d = Infinity, s = 1;
    for (let i = 0, j = N - 1; i < N; j = i++) {
      const ex = P[j][0] - P[i][0], ey = P[j][1] - P[i][1], wx = u - P[i][0], wy = v - P[i][1];
      const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey || 1e-12), 0, 1);
      const bx = wx - ex * t, by = wy - ey * t;
      d = Math.min(d, bx * bx + by * by);
      const c1 = v >= P[i][1], c2 = v < P[j][1], c3 = ex * wy > ey * wx;
      if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
    }
    return s * Math.sqrt(d);
  };
  f.points = P;
  return f;
}

export function gradient(f, p, e = 0.0012) {
  const [x, y, z] = p;
  return [
    (f(x + e, y, z) - f(x - e, y, z)) / (2 * e),
    (f(x, y + e, z) - f(x, y - e, z)) / (2 * e),
    (f(x, y, z + e) - f(x, y, z - e)) / (2 * e)];
}
export const norm = v => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

/** Triangle soup with shared vertices and one material label per triangle. */
export class Mesh {
  constructor() { this.p = []; this.n = []; this.t = []; this.m = []; }
  vert(p, n) { this.p.push(p); this.n.push(n); return this.p.length - 1; }
  tri(a, b, c, m) { this.t.push([a, b, c]); this.m.push(m); }
  quad(a, b, c, d, m) { this.tri(a, b, c, m); this.tri(a, c, d, m); }

  add(o) {
    const k = this.p.length;
    for (const p of o.p) this.p.push(p);
    for (const n of o.n) this.n.push(n);
    o.t.forEach((t, i) => this.tri(t[0] + k, t[1] + k, t[2] + k, o.m[i]));
    return this;
  }

  /** Forget vertices no triangle uses. */
  compact() {
    const map = new Map(), P = [], N = [];
    this.t = this.t.map(t => t.map(v => { if (!map.has(v)) { map.set(v, P.length); P.push(this.p[v]); N.push(this.n[v]); } return map.get(v); }));
    this.p = P; this.n = N; return this;
  }

  transform(fp, fn = v => v) { this.p = this.p.map(fp); this.n = this.n.map(v => norm(fn(v))); return this; }

  /** Split every triangle along g(p) = 0, then relabel the negative side when cond(centroid, normal, label). */
  cut(g, to, cond = () => true) {
    const val = this.p.map((p, i) => { const v = g(p, this.n[i]); return Math.abs(v) < 1e-6 ? 1e-6 : v; });
    const cache = new Map(), T = [], M = [];
    const split = (a, b) => {
      const key = a < b ? a * 4194304 + b : b * 4194304 + a;
      let v = cache.get(key);
      if (v === undefined) {
        const t = val[a] / (val[a] - val[b]), A = this.p[a], B = this.p[b], C = this.n[a], D = this.n[b];
        v = this.vert([mix(A[0], B[0], t), mix(A[1], B[1], t), mix(A[2], B[2], t)],
          norm([mix(C[0], D[0], t), mix(C[1], D[1], t), mix(C[2], D[2], t)]));
        cache.set(key, v);
      }
      return v;
    };
    const emit = (a, b, c, m, neg) => {
      if (neg) {
        const A = this.p[a], B = this.p[b], C = this.p[c], N = this.n[a], O = this.n[b], Q = this.n[c];
        const q = [(A[0] + B[0] + C[0]) / 3, (A[1] + B[1] + C[1]) / 3, (A[2] + B[2] + C[2]) / 3];
        const nn = [(N[0] + O[0] + Q[0]) / 3, (N[1] + O[1] + Q[1]) / 3, (N[2] + O[2] + Q[2]) / 3];
        if (cond(q, nn, m)) m = to;
      }
      if (m !== null) { T.push([a, b, c]); M.push(m); }
    };
    this.t.forEach((tr, i) => {
      const m = this.m[i], s = tr.map(v => val[v] < 0), k = s[0] + s[1] + s[2];
      if (k === 0 || k === 3) return emit(...tr, m, k === 3);
      const odd = k === 1 ? s.indexOf(true) : s.indexOf(false);
      const a = tr[odd], b = tr[(odd + 1) % 3], c = tr[(odd + 2) % 3], ab = split(a, b), ac = split(a, c);
      emit(a, ab, ac, m, k === 1); emit(ab, b, c, m, k === 2); emit(ab, c, ac, m, k === 2);
    });
    this.t = T; this.m = M;
    return this;
  }

  /** Quarter every triangle carrying a label (or passing a test on its centre), so fine artwork can be cut into it. */
  refine(mat, times = 1) {
    const hit = typeof mat === 'function' ? (t, m) => mat([0, 1, 2].map(k => (this.p[t[0]][k] + this.p[t[1]][k] + this.p[t[2]][k]) / 3), m) : (t, m) => m === mat;
    for (; times > 0; times--) {
      const T = [], M = [], cache = new Map();
      const mid = (a, b) => {
        const key = a < b ? a * 4194304 + b : b * 4194304 + a;
        if (!cache.has(key)) {
          const A = this.p[a], B = this.p[b], C = this.n[a], D = this.n[b];
          cache.set(key, this.vert(A.map((v, i) => (v + B[i]) / 2), norm(C.map((v, i) => v + D[i]))));
        }
        return cache.get(key);
      };
      this.t.forEach((t, i) => {
        const m = this.m[i];
        if (!hit(t, m)) { T.push(t); M.push(m); return; }
        const [a, b, c] = t, x = mid(a, b), y = mid(b, c), z = mid(c, a);
        T.push([a, x, z], [x, b, y], [z, y, c], [x, y, z]); M.push(m, m, m, m);
      });
      this.t = T; this.m = M;
    }
    return this;
  }

  /** Split edges wherever blending the two end normals misses the true one, so reflections bend smoothly. Neighbours split together: no cracks. */
  follow(f, slack, times = 1, keep = () => true) {
    for (; times > 0; times--) {
      const cache = new Map(), T = [], M = [];
      const mid = (a, b) => {
        const key = a < b ? a * 4194304 + b : b * 4194304 + a;
        let v = cache.get(key);
        if (v === undefined) {
          const A = this.p[a], B = this.p[b], far = Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]) * .4; let p = A.map((c, i) => (c + B[i]) / 2); v = -1;
          if (keep(p)) {
            for (let q = 0; q < 2; q++) { const g = gradient(f, p), d = f(...p) / (g[0] * g[0] + g[1] * g[1] + g[2] * g[2] || 1), L = Math.hypot(...g) * Math.abs(d), w = L > far ? far / L : 1; p = p.map((c, i) => c - g[i] * d * w); }
            const n = norm(gradient(f, p)), m = norm(this.n[a].map((c, i) => c + this.n[b][i]));
            if (Math.hypot(n[0] - m[0], n[1] - m[1], n[2] - m[2]) > slack) v = this.vert(p, n);
          }
          cache.set(key, v);
        }
        return v;
      };
      this.t.forEach((t, i) => {
        const e = [mid(t[0], t[1]), mid(t[1], t[2]), mid(t[2], t[0])], k = (e[0] >= 0) + (e[1] >= 0) + (e[2] >= 0), put = (...q) => { T.push(q); M.push(this.m[i]); };
        if (!k) return put(...t);
        if (k === 3) { put(t[0], e[0], e[2]); put(e[0], t[1], e[1]); put(e[2], e[1], t[2]); return put(...e); }
        const r = k === 1 ? e.findIndex(v => v >= 0) : (e.findIndex(v => v < 0) + 1) % 3, [a, b, c] = [t[r], t[(r + 1) % 3], t[(r + 2) % 3]], x = e[r], y = e[(r + 1) % 3];
        if (k === 1) { put(a, x, c); return put(x, b, c); }
        put(x, b, y); put(a, x, y); put(a, y, c);
      });
      this.t = T; this.m = M;
    }
    return this;
  }

  /** Halve every edge longer than a limit, so shading stored per point has somewhere to live on flat panels. */
  grid(limit, times = 3) {
    for (; times > 0; times--) {
      const cache = new Map(), T = [], M = [];
      const mid = (a, b) => {
        const A = this.p[a], B = this.p[b]; if (Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]) <= limit) return -1;
        const key = a < b ? a * 4194304 + b : b * 4194304 + a; if (!cache.has(key)) cache.set(key, this.vert(A.map((c, i) => (c + B[i]) / 2), norm(this.n[a].map((c, i) => c + this.n[b][i])))); return cache.get(key);
      };
      this.t.forEach((t, i) => {
        const e = [mid(t[0], t[1]), mid(t[1], t[2]), mid(t[2], t[0])], k = (e[0] >= 0) + (e[1] >= 0) + (e[2] >= 0), put = (...q) => { T.push(q); M.push(this.m[i]); };
        if (!k) return put(...t);
        if (k === 3) { put(t[0], e[0], e[2]); put(e[0], t[1], e[1]); put(e[2], e[1], t[2]); return put(...e); }
        const r = k === 1 ? e.findIndex(v => v >= 0) : (e.findIndex(v => v < 0) + 1) % 3, [a, b, c] = [t[r], t[(r + 1) % 3], t[(r + 2) % 3]], x = e[r], y = e[(r + 1) % 3];
        if (k === 1) { put(a, x, c); return put(x, b, c); }
        put(x, b, y); put(a, x, y); put(a, y, c);
      });
      this.t = T; this.m = M;
    }
    return this;
  }

  /** Dark seam of width 2w along the zero line of a signed function. */
  seam(g, w, cond, mat = 'gap') {
    this.cut(p => g(p) - w, '__s', (q, n, m) => m === 'paint' && cond(q, n) && g(q) > -w * 6);
    this.cut(p => g(p) + w, 'paint', (q, n, m) => m === '__s');
    this.m = this.m.map(m => m === '__s' ? mat : m);
    return this;
  }

  /** Push one labelled region (or several as one) along move(p, n) and close the step with walls. */
  inset(mat, move, wall, skip = () => false) {
    const mine = i => Array.isArray(mat) ? mat.includes(this.m[i]) : this.m[i] === mat;
    const map = new Map(), edges = new Map();
    const dup = v => { if (!map.has(v)) map.set(v, this.vert(move(this.p[v], this.n[v]), this.n[v])); return map.get(v); };
    this.t.forEach((t, i) => {
      if (!mine(i)) return;
      for (let k = 0; k < 3; k++) {
        const a = t[k], b = t[(k + 1) % 3], r = b + '_' + a;
        if (edges.has(r)) edges.delete(r); else edges.set(a + '_' + b, [a, b]);
      }
    });
    this.t = this.t.map((t, i) => mine(i) ? t.map(dup) : t);
    for (const [a, b] of edges.values()) {
      if (Math.abs(this.p[a][2]) + Math.abs(this.p[b][2]) < 1e-3 || skip(this.p[a], this.p[b])) continue; // no wall on the mirror plane
      const A = this.p[a], B = this.p[b], D = this.p[map.get(a)];
      const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [D[0] - A[0], D[1] - A[1], D[2] - A[2]];
      const n = norm([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
      const q = [A, B, this.p[map.get(b)], D].map(p => this.vert([...p], n));
      this.quad(...q, wall);
    }
    return this;
  }
  /** Copy of the triangles carrying a label, under a new label. */
  copy(mat, to, move) {
    const map = new Map();
    const dup = v => { if (!map.has(v)) map.set(v, this.vert(move(this.p[v], this.n[v]), this.n[v])); return map.get(v); };
    const pick = this.t.filter((_, i) => this.m[i] === mat).map(t => t.map(dup));
    pick.forEach(t => this.tri(...t, to));
    return this;
  }
}

/** Surface nets over a box, then Newton projection onto the exact surface; normals come from the field itself. */
export function polygonise(f, lo, hi, h, mat) {
  const N = [0, 1, 2].map(i => Math.ceil((hi[i] - lo[i]) / h) + 1), [nx, ny, nz] = N;
  const v = new Float32Array(nx * ny * nz), id = (i, j, k) => (i * ny + j) * nz + k;
  // Blocks whose centre value is far from zero cannot contain the surface (field slope stays under 3).
  const B = 6, R = 3 * Math.sqrt(3) * (B / 2) * h, at = (i, j, k) => f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  for (let I = 0; I < nx; I += B) for (let J = 0; J < ny; J += B) for (let K = 0; K < nz; K += B) {
    const c = at(I + B / 2, J + B / 2, K + B / 2), far = Math.abs(c) > R;
    for (let i = I; i < Math.min(I + B, nx); i++) for (let j = J; j < Math.min(J + B, ny); j++) for (let k = K; k < Math.min(K + B, nz); k++)
      v[id(i, j, k)] = far ? c : at(i, j, k);
  }
  const cell = new Int32Array(v.length).fill(-1), M = new Mesh();
  const C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let i = 0; i < nx - 1; i++) for (let j = 0; j < ny - 1; j++) for (let k = 0; k < nz - 1; k++) {
    const c = C.map(o => v[id(i + o[0], j + o[1], k + o[2])]);
    let neg = 0; for (const q of c) if (q < 0) neg++;
    if (neg === 0 || neg === 8) continue;
    let s = [0, 0, 0], m = 0;
    for (const [a, b] of E) if ((c[a] < 0) !== (c[b] < 0)) {
      const t = c[a] / (c[a] - c[b]); m++;
      for (let q = 0; q < 3; q++) s[q] += mix(C[a][q], C[b][q], t);
    }
    let p = [lo[0] + (i + s[0] / m) * h, lo[1] + (j + s[1] / m) * h, lo[2] + (k + s[2] / m) * h], g;
    for (let q = 0; q < 4; q++) {
      g = gradient(f, p);
      const d = f(...p) / (g[0] * g[0] + g[1] * g[1] + g[2] * g[2] || 1), L = Math.hypot(...g) * Math.abs(d), w = L > h ? h / L : 1;
      p = [p[0] - g[0] * d * w, p[1] - g[1] * d * w, p[2] - g[2] * d * w];
    }
    cell[id(i, j, k)] = M.vert(p, norm(gradient(f, p)));
  }
  for (let i = 1; i < nx - 1; i++) for (let j = 1; j < ny - 1; j++) for (let k = 1; k < nz - 1; k++) {
    const a = v[id(i, j, k)] < 0;
    const face = (b, q) => { if (a !== b && q.every(z => z >= 0)) a ? M.quad(...q, mat) : M.quad(q[3], q[2], q[1], q[0], mat); };
    face(v[id(i + 1, j, k)] < 0, [cell[id(i, j - 1, k - 1)], cell[id(i, j, k - 1)], cell[id(i, j, k)], cell[id(i, j - 1, k)]]);
    face(v[id(i, j + 1, k)] < 0, [cell[id(i - 1, j, k - 1)], cell[id(i - 1, j, k)], cell[id(i, j, k)], cell[id(i, j, k - 1)]]);
    face(v[id(i, j, k + 1)] < 0, [cell[id(i - 1, j - 1, k)], cell[id(i, j - 1, k)], cell[id(i, j, k)], cell[id(i - 1, j, k)]]);
  }
  return M;
}

/** Revolve [r, z] points about the z axis. Corners sharper than ~35 degrees stay crisp. */
export function lathe(prof, seg, mat) {
  const M = new Mesh();
  for (let i = 0; i < prof.length - 1; i++) {
    const dir = k => { const a = prof[k], b = prof[k + 1]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; };
    const n = dir(i), blend = k => {
      if (k < 0 || k >= prof.length - 1) return n;
      const o = dir(k); return o[0] * n[0] + o[1] * n[1] > 0.8 ? [o[0] + n[0], o[1] + n[1]] : n;
    };
    const na = blend(i - 1), nb = blend(i + 1), ring = [];
    for (let s = 0; s <= seg; s++) {
      const a = s / seg * Math.PI * 2, c = Math.cos(a), q = Math.sin(a);
      ring.push([[prof[i], na], [prof[i + 1], nb]].map(([p, m]) => M.vert([p[0] * c, p[0] * q, p[1]], norm([m[0] * c, m[0] * q, m[1]]))));
    }
    for (let s = 0; s < seg; s++) M.quad(ring[s][0], ring[s + 1][0], ring[s + 1][1], ring[s][1], mat);
  }
  return M;
}

/** Loft closed cross-sections (arrays of 3D points, same count). Faceted around, smooth along. */
export function loft(sections, mat, caps = true) {
  const M = new Mesh(), S = sections.length, K = sections[0].length;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (u, v) => norm([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
  for (let k = 0; k < K; k++) {
    const l = (k + 1) % K, ids = sections.map((s, i) => {
      const a = sections[Math.max(i - 1, 0)][k], b = sections[Math.min(i + 1, S - 1)][k];
      const n = cross(sub(s[l], s[k]), sub(b, a));
      return [M.vert(s[k], n), M.vert(s[l], n)];
    });
    for (let i = 0; i < S - 1; i++) M.quad(ids[i][0], ids[i][1], ids[i + 1][1], ids[i + 1][0], mat);
  }
  if (caps) for (const [s, flip] of [[sections[0], true], [sections[S - 1], false]]) {
    let n = cross(sub(s[1], s[0]), sub(s[2], s[0])); if (flip) n = n.map(v => -v);
    const q = s.map(p => M.vert(p, n));
    for (let k = 1; k < K - 1; k++) flip ? M.tri(q[0], q[k + 1], q[k], mat) : M.tri(q[0], q[k], q[k + 1], mat);
  }
  return M;
}
