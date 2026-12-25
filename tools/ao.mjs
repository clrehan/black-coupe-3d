// Ambient occlusion for every vertex, ray traced offline on all cores and stored in the model file.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';

const shared = (T, n) => new T(new SharedArrayBuffer(n * T.BYTES_PER_ELEMENT));

/** Bounding volume hierarchy over a triangle soup (9 floats each). Nodes: 6 bounds, then [first, count] or [right, 0]. */
function buildTree(soup) {
  const n = soup.length / 9, order = new Uint32Array(n).map((_, i) => i), C = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) C[i * 3 + k] = (soup[i * 9 + k] + soup[i * 9 + 3 + k] + soup[i * 9 + 6 + k]) / 3;
  const B = shared(Float32Array, n * 12), I = shared(Int32Array, n * 4); let used = 0;
  const make = (a, b) => {
    const id = used++, lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9], cl = [9e9, 9e9, 9e9], ch = [-9e9, -9e9, -9e9];
    for (let i = a; i < b; i++) for (let k = 0; k < 3; k++) {
      const o = order[i];
      for (let v = 0; v < 9; v += 3) { const x = soup[o * 9 + v + k]; if (x < lo[k]) lo[k] = x; if (x > hi[k]) hi[k] = x; }
      const c = C[o * 3 + k]; if (c < cl[k]) cl[k] = c; if (c > ch[k]) ch[k] = c;
    }
    B.set([...lo, ...hi], id * 6);
    if (b - a <= 4) { I[id * 2] = a; I[id * 2 + 1] = b - a; return id; }
    let ax = 0; for (let k = 1; k < 3; k++) if (ch[k] - cl[k] > ch[ax] - cl[ax]) ax = k;
    order.subarray(a, b).sort((p, q) => C[p * 3 + ax] - C[q * 3 + ax]);
    const m = (a + b) >> 1; make(a, m); I[id * 2] = make(m, b); I[id * 2 + 1] = 0;
    return id;
  };
  make(0, n);
  const T = shared(Float32Array, n * 9);
  for (let i = 0; i < n; i++) T.set(soup.subarray(order[i] * 9, order[i] * 9 + 9), i * 9);
  return { B, I, T };
}

/** Distance to the nearest hit, or max. */
function trace({ B, I, T }, stack, ox, oy, oz, dx, dy, dz, max) {
  const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz; let top = 0, best = max; stack[top++] = 0;
  while (top) {
    const id = stack[--top], b = id * 6;
    let a = (B[b] - ox) * ix, c = (B[b + 3] - ox) * ix, t0 = Math.min(a, c), t1 = Math.max(a, c);
    a = (B[b + 1] - oy) * iy; c = (B[b + 4] - oy) * iy; t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c));
    a = (B[b + 2] - oz) * iz; c = (B[b + 5] - oz) * iz; t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c));
    if (t1 < Math.max(t0, 0) || t0 > best) continue;
    const n = I[id * 2 + 1];
    if (!n) { stack[top++] = I[id * 2]; stack[top++] = id + 1; continue; }
    for (let i = I[id * 2], e = i + n; i < e; i++) {
      const q = i * 9, x = T[q], y = T[q + 1], z = T[q + 2];
      const e1 = T[q + 3] - x, e2 = T[q + 4] - y, e3 = T[q + 5] - z, f1 = T[q + 6] - x, f2 = T[q + 7] - y, f3 = T[q + 8] - z;
      const p1 = dy * f3 - dz * f2, p2 = dz * f1 - dx * f3, p3 = dx * f2 - dy * f1, det = e1 * p1 + e2 * p2 + e3 * p3;
      if (Math.abs(det) < 1e-12) continue;
      const s1 = ox - x, s2 = oy - y, s3 = oz - z, u = (s1 * p1 + s2 * p2 + s3 * p3) / det; if (u < 0 || u > 1) continue;
      const r1 = s2 * e3 - s3 * e2, r2 = s3 * e1 - s1 * e3, r3 = s1 * e2 - s2 * e1, v = (dx * r1 + dy * r2 + dz * r3) / det; if (v < 0 || u + v > 1) continue;
      const t = (f1 * r1 + f2 * r2 + f3 * r3) / det; if (t > 1e-4 && t < best) best = t;
    }
  }
  return best;
}

/** P, N: flat vertex arrays. soup: occluding triangles. dark(x, z): is the floor there in the car's own shadow? */
export async function bakeAO(P, N, soup, { rays = 96, reach = .9, box } = {}) {
  const n = P.length / 3, tree = buildTree(soup), p = shared(Float32Array, P.length), m = shared(Float32Array, N.length), out = shared(Float32Array, n), next = shared(Int32Array, 1);
  p.set(P); m.set(N);
  await Promise.all(Array.from({ length: 4 }, () => new Promise((ok, no) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { tree, p, m, out, next, rays, reach, box } });
    w.on('error', no); w.on('exit', ok);
  })));
  return out;
}

if (!isMainThread && workerData?.tree) {
  const { tree, p, m, out, next, rays, reach, box } = workerData, stack = new Int32Array(128), n = out.length, golden = Math.PI * (3 - Math.sqrt(5));
  for (let a; (a = Atomics.add(next, 0, 512)) < n;) for (let i = a; i < Math.min(a + 512, n); i++) {
    const nx = m[i * 3], ny = m[i * 3 + 1], nz = m[i * 3 + 2], s = nz >= 0 ? 1 : -1, A = -1 / (s + nz), B = nx * ny * A;
    const t = [1 + s * nx * nx * A, s * B, -s * nx], b = [B, s + ny * ny * A, -ny];
    const ox = p[i * 3] + nx * .003, oy = p[i * 3 + 1] + ny * .003, oz = p[i * 3 + 2] + nz * .003;
    const turn = (Math.imul(i, 2654435761) >>> 0) / 4294967296 * 6.2832; let sum = 0;
    for (let k = 0; k < rays; k++) {
      const u = (k + .5) / rays, r = Math.sqrt(u), h = Math.sqrt(1 - u), f = k * golden + turn, c = Math.cos(f) * r, q = Math.sin(f) * r;
      const dx = t[0] * c + b[0] * q + nx * h, dy = t[1] * c + b[1] * q + ny * h, dz = t[2] * c + b[2] * q + nz * h;
      let far = reach;
      if (dy < -1e-4) { const g = oy / -dy; if (g < far && ox + dx * g > box[0] && ox + dx * g < box[1] && Math.abs(oz + dz * g) < box[2]) far = Math.max(g, 1e-3); }
      const d = trace(tree, stack, ox, oy, oz, dx || 1e-9, dy || 1e-9, dz || 1e-9, far);
      if (d < reach) { const w = 1 - d / reach; sum += Math.pow(w, 1.4); }
    }
    out[i] = 1 - sum / rays;
  }
  parentPort.close();
}
