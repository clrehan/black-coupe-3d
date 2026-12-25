import * as THREE from 'three';
import bytes from './car.bin';
import { loadCar, shared } from './car.js';
import { studioRooms, bakeShadows } from './studio.js';
import { createEffects } from './effects.js';
import { createCoast } from './coast.js';

const $ = (q, r = document) => r.querySelector(q), root = document.documentElement;
const still = matchMedia('(prefers-reduced-motion: reduce)');

// Camera stops. pos/look in metres, car faces -x. shift moves the car on screen as a fraction of width/height.
// "tall" is used on portrait screens, where the copy sits underneath.
const STOPS = {
  hero:  { pos: [-6.2, .93, 4.45], look: [0, .72, 0], fov: 27, shift: [0, .032], lights: 1, wide: 1.76, tall: { pos: [-12.4, 1.9, 8.2], fov: 33, shift: [0, .02] } },
  nose:  { pos: [-5.7, .72, 2.5], look: [-1.75, .52, .15], fov: 27, shift: [.17, .02], wide: 1.75, lights: 1, tall: { pos: [-7.6, 1, 3.2], fov: 34, shift: [0, -.17] } },
  side:  { pos: [0, .85, 11.5], look: [0, .62, 0], fov: 27, shift: [0, .13], dims: 1, tall: { pos: [0, 1, 16], fov: 38, shift: [0, -.17] } },
  roof:  { pos: [-3.6, 5.6, 5.4], look: [.1, .8, 0], fov: 27, shift: [.19, .01], wide: 1.75, lights: 1, tall: { pos: [-6.6, 9.4, 7.6], fov: 33, shift: [0, -.19] } },
  cabin: { pos: [1.0, 1.17, -.05], look: [-.62, .78, .10], fov: 47, shift: [.13, 0], room: 1, tall: { pos: [.70, 1.13, .02], look: [-.62, .86, .10], fov: 66, shift: [0, -.12] } },   // seen from the back seat
  seats: { pos: [-.31, 1.11, -.12], look: [.60, .80, .42], fov: 52, shift: [.10, 0], room: 2, tall: { pos: [-.34, 1.12, -.30], look: [.55, .88, .26], fov: 68, shift: [0, -.12] } },   // seen from the dashboard
  drive: { pos: [-3.3, .62, 4.9], look: [-1.35, .47, .7], fov: 25, shift: [.25, 0], wide: 1.95, tall: { pos: [-4.3, .8, 4.9], fov: 33, shift: [0, -.17] } },
  night: { pos: [-6.1, .66, 3.7], look: [-.5, .62, 0], fov: 28, shift: [.17, .05], wide: 1.75, lights: 1, night: 1, tall: { pos: [-11.6, 1.5, 7.2], fov: 33, shift: [.02, -.19] } },
  glow:  { pos: [.68, 1.09, -.12], look: [-.55, .90, .14], fov: 54, shift: [.12, 0], lights: 1, night: 1, room: 3, tall: { pos: [.54, 1.12, .15], look: [-.62, .86, .27], fov: 66, shift: [0, -.12] } },
  rear:  { pos: [6.0, 1.15, 3.9], look: [.95, .66, 0], fov: 27, shift: [.17, 0], wide: 1.75, lights: 1, night: 1, tall: { pos: [12, 2.2, 7.4], fov: 33, shift: [.06, -.19] } },
  look:  { pos: [-6.4, 1.5, 5.4], look: [0, .6, 0], fov: 27, shift: [0, .02], lights: 1, tall: { pos: [-12, 2.6, 9], fov: 33, shift: [0, -.06] } },
};
const PAINT = {
  black: { color: 0x0b0f16, roughness: .36, metalness: 1, clearcoat: 1, specularIntensity: 1, flake: .16 },
  satin: { color: 0x0b0b0c, roughness: .42, metalness: .35, clearcoat: 0, specularIntensity: 1, flake: .05 },
  blue:  { color: 0x0a2a66, roughness: .34, metalness: .75, clearcoat: 1, specularIntensity: 1, flake: .22 },
  grey:  { color: 0x5b6066, roughness: .36, metalness: .7, clearcoat: 1, specularIntensity: 1, flake: .22 },
};

start().catch(e => { console.error(e); root.classList.remove('arriving'); root.classList.add('flat'); });

async function start() {
  const canvas = $('.studio canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.setClearColor(0, 0);
  const small = innerWidth < 760, breathe = () => new Promise(r => setTimeout(r));
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(27, 1, .1, 60);
  const { day, dusk } = studioRooms(renderer, small || navigator.deviceMemory < 8 ? 512 : 1024); // the large rooms take 200 MB
  scene.environment = day; await breathe();
  const { group, sprung, wheels, materials: M, lamps, tail, exhaust } = await loadCar(bytes, small); await breathe();
  scene.add(group);
  const fx = createEffects(renderer, scene, camera, { shadows: bakeShadows(renderer, group), lamps, tail, exhaust, small });

  // ---- state
  const sections = [...document.querySelectorAll('[data-scene]')], wall = $('.wall'), dims = $('.dims'), dark = $('.dark'), bar = $('.bar'), figures = $('.figures'), end = $('.end');
  const lead = [$('.hero h1'), $('.hero p')], small_print = [...document.querySelectorAll('footer p:not(.end)')];
  let W, H, tall, stops, anchors, full = Math.min(devicePixelRatio, 2), dpr = full, dirty = true;
  const spin = { a: 0, e: 0, ta: 0, te: 0 };
  let lightsOn = true, nightOn = 0, cur = null, paper = 0, bottom = 0, wallH = 1, endH = 1, clock = 0, ticks = 0;

  // Position as angle / distance / height round the look-at point, so the camera orbits instead of cutting through the car
  const polar = s => {
    const o = tall ? { ...s, ...s.tall } : s, [x, y, z] = o.pos, [a, b, c] = o.look;
    const fit = tall ? Math.max(1, .5 / (W / H)) : Math.max(1, (o.wide || 1.5) / (W / H)), far = s.room ? 1 : fit;   // narrow windows: step back outside, use a wider lens inside
    return { ang: Math.atan2(z - c, x - a), rad: Math.hypot(x - a, z - c) * far, h: b + (y - b) * far, lx: a, ly: b, lz: c, fov: s.room ? Math.atan(Math.tan(o.fov * Math.PI / 360) * fit) * 360 / Math.PI : o.fov, sx: o.shift[0] + (s.room && !tall ? Math.max(0, 1.5 - W / H) * .34 : 0), sy: o.shift[1], lights: s.lights || 0, dims: s.dims || 0, night: s.night || 0, room: s.room || 0, veil: 0, deep: 0, i: 0 };
  };
  let fine = false, whole = true;    // whole: draw every soft layer in the same frame, used until the loader leaves
  const size = () => {
    renderer.setPixelRatio(fine ? Math.max(dpr, Math.min(devicePixelRatio * 2, 3, Math.sqrt(3.8e6 / (W * H)))) : dpr);
    renderer.setSize(W, H, false);
  };
  function measure() {
    W = innerWidth; H = $('.studio').clientHeight; tall = W <= 760 || W < H;
    fine = false; size(); fx.resize(W * full, H * full);
    stops = sections.map((s, i) => ({ ...polar(STOPS[s.dataset.scene]), i }));
    anchors = sections.map(s => { const r = s.getBoundingClientRect(), t = r.top + scrollY; return [t, t + Math.max(r.height - innerHeight, 0)]; });
    stops.at(-1).night = nightOn; paper = figures.getBoundingClientRect().top + scrollY; bottom = root.scrollHeight - innerHeight; wallH = wall.offsetHeight; endH = end.offsetHeight;
    dirty = true; seen = -1;
  }
  // Each section holds its stop while it fills the screen, then eases to the next
  function target() {
    const y = scrollY; let i = 0;
    while (i < stops.length - 1 && y >= anchors[i + 1][0]) i++;
    if (i === stops.length - 1 || y <= anchors[i][1]) return stops[i];
    let t = (y - anchors[i][1]) / (anchors[i + 1][0] - anchors[i][1]);
    t = still.matches ? Math.round(t) : t * t * (3 - 2 * t);
    const a = stops[i], b = stops[i + 1], o = {};
    // Into and out of the cabin is a cut: the picture fades, the camera jumps while nothing shows, and it fades back in
    if (a.room !== b.room) { const s = t < .5 ? a : b, far = Math.abs(t < .5 ? t : 1 - t) * 2; const veil = Math.min(1, far * 1.25) ** 1.5; return { ...s, rad: s.rad * (1 - (s.room ? -.10 : .16) * far), ang: s.ang + (s.room ? .10 : -.05) * far, i: a.i + t, veil, deep: a.room && b.room ? veil : 0 }; }   // deep: from one inside view to the next through black
    for (const k in a) o[k] = a[k] + (b[k] - a[k]) * t;
    return o;
  }

  // ---- dimension lines, projected from the real car
  const v = new THREE.Vector3(), px = p => { v.set(...p).project(camera); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; };
  function drawDims() {
    const x0 = -2.4335, x1 = 2.4335, f = x0 + .905, r = f + 2.827, z = .95, gap = tall ? .42 : .26;
    const seg = (a, b, label, dy = 0) => {
      const [p, q] = [px(a), px(b)], flat = Math.abs(p[1] - q[1]) < Math.abs(p[0] - q[0]), k = 5;
      const tick = flat ? `M${p[0]} ${p[1] - k}v${2 * k}M${q[0]} ${q[1] - k}v${2 * k}` : `M${p[0] - k} ${p[1]}h${2 * k}M${q[0] - k} ${q[1]}h${2 * k}`;
      const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      return `<path d="M${p}L${q}${tick}"/>` + (flat ? `<text x="${m[0]}" y="${m[1] + 20 + dy}">${label}</text>`
        : `<text x="${m[0] + 9}" y="${m[1] + 5}" style="text-anchor:start">${label}</text>`);
    };
    const hx = tall ? 2.62 : 2.75;
    $('g', dims).innerHTML = seg([f, -gap * .55, z], [r, -gap * .55, z], '2,827 mm wheelbase') + seg([x0, -gap * 2.1, 0], [x1, -gap * 2.1, 0], '4,867 mm long')
      + (tall ? '' : seg([hx, 0, 0], [hx, 1.362, 0], '1,362 mm'));
  }

  function apply(s) {
    const free = Math.max(0, 1 - Math.abs(s.i - (stops.length - 1)) * 2), ang = s.ang + spin.a * free, h = s.h + spin.e * free;
    camera.position.set(s.lx + Math.cos(ang) * s.rad, Math.max(h, .25), s.lz + Math.sin(ang) * s.rad);
    camera.fov = s.fov; camera.aspect = W / H;
    camera.lookAt(s.lx, s.ly, s.lz);
    const pull = edge > 0 ? stretch : 0;
    camera.setViewOffset(W, H, -s.sx * W, -s.sy * H - pull * .22, W, H);
    camera.updateMatrixWorld();
    const on = s.lights * (lightsOn || s.i < stops.length - 1.5 ? 1 : 0), n = s.night;
    M.drl.emissiveIntensity = 2.4 * on; M.beam.emissiveIntensity = 1.6 * on; M.tailLight.emissiveIntensity = 3.2 * on;
    M.tail.emissiveIntensity = on; M.lampBack.emissiveIntensity = (.09 + .13 * n) * on; M.cabinLights(n);
    // Studio lights fade out, the rooms swap in the dark, then the night strips fade in
    scene.environment = n < .5 ? day : dusk; scene.environmentIntensity = Math.abs(n * 2 - 1) ** 1.5; shared.night.value = n;
    dark.style.opacity = Math.max(n, s.deep); root.classList.toggle('night', n > .5); root.classList.toggle('inside', s.room > .5); canvas.style.opacity = s.veil ? 1 - s.veil : '';
    const w = Math.max(0, 1 - s.i * 1.6);
    wall.style.opacity = w; wall.style.transform = `translateY(${(1 - w) * -8}vh) scaleY(${1 + pull / wallH})`;
    // The body drops on its springs and dips its nose; the wheels stay put
    const dip = Math.max(-1, Math.min(1, pull / 130)) * .032; sprung.rotation.z = dip * .16; sprung.position.y = -dip - dip * .16 * 2.4335;
    const d = Math.max(0, s.dims * 4 - 3);
    dims.style.opacity = d; if (d > 0) drawDims();
    fx.render({ dark: n, lights: on, seconds: clock, turn: fine || whole ? undefined : ticks++, rest: fine && !still.matches, inside: s.room > .5 });
  }

  // ---- text fades out just before it would slide under the header
  const lines = [...document.querySelectorAll('.hero h1, .hero p, .copy > *, .look h2')]; let seen = -1;
  function clear() {
    if (scrollY === seen) return; seen = scrollY;
    const to = 46, from = Math.max(54, Math.min(100, innerHeight * .125));
    for (const e of lines) {
      const o = (e.getBoundingClientRect().top - to) / (from - to), s = o < 1 ? Math.max(0, o).toFixed(2) : '';
      if (e.style.opacity !== s) { e.style.opacity = s; if (lead.includes(e)) e.style.transition = s && 'none'; }
    }
  }

  // ---- draw only when something moves
  let last = 0, slow = 0, moved = 0, puff = 0, beat = 1 / 60;   // beat: the browser's own frame time, measured while nothing is drawn. On battery it may be 1/30.
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, .1); last = now;
    if (elastic(dt)) dirty = true;
    if (renderer.getContext().isContextLost()) return;
    bar.classList.toggle('paper', scrollY > paper - 40); clear();
    if (intro) return arrive(dt);
    const t = target(); if (t.room !== cur.room) { cur = { ...t }; dirty = true; } const k = still.matches ? 1 : 1 - Math.exp(-dt * 9);
    let move = 0;
    for (const q in t) { const d = t[q] - cur[q]; move += Math.abs(d); cur[q] += Math.abs(d) < 1e-4 ? d : d * k; }
    for (const [q, r] of [['a', 'ta'], ['e', 'te']]) { const d = spin[r] - spin[q]; move += Math.abs(d); spin[q] += Math.abs(d) < 1e-4 ? d : d * k; }
    if (scrollY > anchors.at(-1)[0] + H) return;    // figures cover the car
    if (!dirty && move < 1e-4) {
      slow = 0;
      if (fine && cur.night < .5 && now - moved > 500) { beat += (dt - beat) * .12; if (beat > .028) dpr = full; else if (beat < .02) hold = false; }
      if (!fine && now - moved > 160) { fine = true; size(); apply(cur); }   // at rest: redraw once with extra samples
      else if (fine && cur.night > .5 && !still.matches && now - puff > 30) { puff = now; clock += Math.min(dt * 2, .05); fx.air(clock); }   // then only the air moves
      return;
    }
    dirty = false; moved = now; clock += dt;
    if (fine) { fine = false; size(); }
    apply(cur);
    pace(dt);
  }
  // Slower machines draw fewer pixels while the picture moves; at rest it is always redrawn at full sharpness
  // If fewer pixels did not make it any faster, the browser is holding the pace (battery saving), so they all come back.
  let mean = 1 / 60, before = 0, check = 0, hold = false;
  function pace(dt) {
    mean += (dt - mean) * .1;
    if (hold && mean > before * 1.35) hold = false;
    if (check && !--check && mean > before * .9) { dpr = full; hold = true; size(); }
    slow = dt > Math.max(.024, beat * 1.45) ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 16 && dpr > .7 && !hold) { if (dpr === full) before = mean; dpr = Math.max(.7, dpr * .84); slow = 0; size(); if (dpr === .7) check = 24; }
  }

  // ---- past the end of the page: the top and bottom stretch like rubber, then spring back
  // edge: 1 while the top is stretching, -1 for the bottom. The spring overshoots, so the letters squash before they settle.
  let stretch = 0, raw = 0, speed = 0, edge = 1, held = false, prev = scrollY, finger = null, shown = 0;
  const kick = v => { edge = Math.sign(v); if (!still.matches) speed = Math.max(-2600, Math.min(2600, speed + v)); };
  const atTop = () => scrollY <= 0, atEnd = () => scrollY >= bottom - 1;
  function elastic(dt) {
    const y = scrollY, v = (y - prev) / Math.max(dt, .004);
    if (prev > 0 && y <= 0 && v < -300 || prev < bottom - 1 && y >= bottom - 1 && v > 300) kick(-v * .35);   // arrived with speed
    prev = y;
    if (!held) for (let i = 0; i < 4; i++) { speed += (-210 * raw - 9.5 * speed) * dt / 4; raw += speed * dt / 4; }
    if (!held && Math.abs(raw) < .15 && Math.abs(speed) < 4) raw = speed = 0;
    if (edge > 0 ? y > 2 : y < bottom - 2) { raw *= .8; speed *= .8; }
    const L = Math.min(170, innerHeight * .2, .45 * (edge > 0 ? wallH : endH)); stretch = Math.sign(raw) * L * (1 - Math.exp(-Math.abs(raw) / L));
    if (!stretch && !shown) return false;
    const down = edge > 0 ? stretch : 0, up = edge < 0 ? stretch : 0; shown = stretch;
    for (const e of lead) e.style.transform = down ? `translateY(${down * .3}px)` : '';
    for (const e of [figures, ...small_print]) e.style.transform = up ? `translateY(${up}px)` : '';
    end.style.transform = up ? `scaleY(${1 - up / endH})` : '';
    return edge > 0;
  }
  addEventListener('wheel', e => {
    const d = e.deltaY * (e.deltaMode ? 33 : 1);
    if (!e.ctrlKey && (d < 0 && atTop() || d > 0 && atEnd())) kick(-d * 11);
  }, { passive: true });
  addEventListener('touchstart', e => { finger = e.touches.length === 1 ? e.touches[0].clientY : null; }, { passive: true });
  addEventListener('touchmove', e => {
    if (finger === null || still.matches) return;
    const y = e.touches[0].clientY, d = y - finger; finger = y;
    if (held || d > 0 && atTop() || d < 0 && atEnd()) { const r = raw + d * .7; held = r * raw >= 0 && r !== 0; raw = held ? r : 0; speed = 0; edge = Math.sign(r) || edge; }
  }, { passive: true });
  for (const n of ['touchend', 'touchcancel']) addEventListener(n, () => { held = false; finger = null; }, { passive: true });

  // ---- arrival: the line drawing becomes the car, its lamps wake up, then the studio lights
  let intro = null, coast = null;
  const ease = (a, b, t) => { t = Math.min(1, Math.max(0, (t - a) / (b - a))); return t * t * t * (t * (6 * t - 15) + 10); };
  function arrive(dt) {
    intro.t += Math.min(dt, .05) * intro.rate;
    const { t, from } = intro, to = target(), e = ease(.95, 2.9, t), s = {};
    for (const k in to) s[k] = from[k] + (to[k] - from[k]) * e;
    s.lights = t < .42 ? 0 : t < .50 ? .9 : t < .62 ? .08 : Math.min(1, .2 + (t - .62) * 4);
    s.night = 1 + (to.night - 1) * ease(1.05, 2.3, t); s.i = to.i;
    if (t > 2.1) root.classList.remove('arriving');
    cur = s; clock += dt; coast?.at(t); apply(s); pace(dt);
    if (t >= 2.9) { coast?.at(99); intro = coast = null; dirty = true; }
  }

  // ---- turning the car
  const turn = $('.turn'); let grab = null;
  const rotate = (dx, dy) => { spin.ta += dx; spin.te = Math.min(3.2, Math.max(-1.15, spin.te + dy)); };
  turn.addEventListener('pointerdown', e => { grab = [e.clientX, e.clientY]; turn.setPointerCapture(e.pointerId); });
  turn.addEventListener('pointermove', e => {
    if (!grab) return;
    rotate((e.clientX - grab[0]) * .007, e.pointerType === 'mouse' ? (e.clientY - grab[1]) * .012 : 0); grab = [e.clientX, e.clientY];
  });
  for (const n of ['pointerup', 'pointercancel']) turn.addEventListener(n, () => { grab = null; });
  turn.addEventListener('keydown', e => {
    const d = { ArrowLeft: [-.25, 0], ArrowRight: [.25, 0], ArrowUp: [0, .3], ArrowDown: [0, -.3] }[e.key];
    if (d) { e.preventDefault(); rotate(...d); }
  });

  $('.paints').addEventListener('change', e => {
    const { color, flake = 0, ...rest } = PAINT[e.target.value];
    Object.assign(M.paint, rest); M.paint.userData.flake.value = flake; M.paint.color.set(color); M.paint.needsUpdate = true; dirty = true;
  });
  $('.lights').addEventListener('click', e => {
    lightsOn = !lightsOn; dirty = true;
    e.currentTarget.setAttribute('aria-pressed', lightsOn); e.currentTarget.textContent = lightsOn ? 'Lights on' : 'Lights off';
  });

  $('.dusk').addEventListener('click', e => { nightOn = 1 - nightOn; stops.at(-1).night = nightOn; e.currentTarget.setAttribute('aria-pressed', !!nightOn); });

  // The graphics chip can drop the 3D view (sleep, driver reset, too much open). Show the still picture, then come back by
  // reloading, at most twice in a row; after that the page stays usable without 3D.
  const tries = v => { try { if (v !== undefined) sessionStorage.setItem('m8-tries', v); return Number(sessionStorage.getItem('m8-tries')) || 0; } catch { return 2; } };
  const recover = () => { if (tries() < 2) { tries(tries() + 1); location.reload(); } else { $('.intro')?.remove(); root.classList.add('flat'); measure(); } };
  canvas.addEventListener('webglcontextlost', () => {
    root.classList.remove('ready', 'night', 'arriving'); dark.style.opacity = 0; wall.style.opacity = 1; coast?.at(99); intro = coast = null; canvas.style.opacity = '';
    const late = setTimeout(recover, 2500); canvas.addEventListener('webglcontextrestored', () => { clearTimeout(late); recover(); }, { once: true });
  });
  setTimeout(() => tries(0), 20000);
  let w0 = innerWidth;
  addEventListener('resize', () => { if (tall && innerWidth === w0 && Math.abs(H - $('.studio').clientHeight) < 2) return; w0 = innerWidth; measure(); });
  document.fonts?.ready.then(measure);
  measure(); cur = { ...target() };
  // Everything the reveal needs is drawn once behind the loader: the hero by day, then the car in the dark
  await fx.warm(); apply(cur); apply({ ...cur, night: 1, lights: 1 }); fx.settle();
  if (scrollY < 10 && !still.matches) {
    // Match the drawing: its units are thousandths of the distance from a camera 14 m away
    const k = $('.draw').offsetWidth / 600 * 1000;
    intro = { t: 0, rate: 1, from: { ...cur, ang: Math.PI / 2, rad: 14, h: .62, lx: 0, ly: .62, lz: 0, fov: 2 * Math.atan(H / 2 / k) * 180 / Math.PI, sx: 0, sy: 0, dims: 0 } };
    for (const n of ['wheel', 'touchmove', 'keydown', 'pointerdown']) addEventListener(n, () => { if (intro) intro.rate = 5; }, { passive: true, once: true });
    scene.environment = dusk; scene.environmentIntensity = 1; shared.night.value = 1; group.updateMatrixWorld(true); coast = createCoast(renderer, scene, wheels, 1.5); coast.at(0);
    apply({ ...intro.from, night: 1, lights: 0 });
  } else { root.classList.remove('arriving'); apply(cur); }
  fx.settle(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  whole = false; root.classList.add('ready'); setTimeout(() => $('.intro')?.remove(), 900);
  last = performance.now(); requestAnimationFrame(frame);
}
