import * as THREE from 'three';

/** The room as a scene. By day a pale studio with softboxes; by night only thin rim lights. */
function room(night) {
  const s = new THREE.Scene();
  // A softbox: crisp at the edge, fading along its length and brighter towards one long side, like cloth in front of a lamp
  const panel = (w, h, x, y, z, power, tint = 0xffffff, lean = 0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color(tint).multiplyScalar(power) }, lean: { value: lean } },
      vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'uniform vec3 c;uniform float lean;varying vec2 u;void main(){float l=abs(u.x*2.-1.),e=1.-.6*smoothstep(.45,1.,l);gl_FragColor=vec4(c*e*mix(1.,mix(.22,1.,u.y),lean),1.);}',
    }));
    m.position.set(x, y, z); m.lookAt(0, .6, 0); s.add(m);
  };
  s.add(new THREE.Mesh(new THREE.SphereGeometry(30, 64, 48), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: night
      ? 'varying vec3 p;void main(){float v=.004+.02*exp(-abs(p.y)*9.);gl_FragColor=vec4(v*.8,v*.9,v*1.15,1.);}'
      // Pale wall glowing at the horizon, a crisp top edge, then a deep blue ceiling; the floor darkens towards the car
      : `varying vec3 p;void main(){float h=p.y,side=mix(.62,1.,smoothstep(-.5,.7,-p.x));
          vec3 wall=mix(vec3(.58,.62,.68),vec3(.24,.28,.36),smoothstep(.0,.13,h))*side;
          vec3 sky=mix(vec3(.030,.042,.070),vec3(.012,.016,.026),smoothstep(.15,.8,h));
          vec3 ground=mix(vec3(.045,.050,.058),vec3(.40,.43,.48),smoothstep(-.50,-.01,h))*side;
          gl_FragColor=vec4(h>0.?mix(wall,sky,smoothstep(.125,.150,h)):ground,1.);}`,
  })));
  if (night) {
    panel(9, .22, 0, 5.2, -3.4, 9, 0xdfe9ff); panel(9, .22, 0, 5.2, 3.4, 9, 0xdfe9ff);   // twin strips above the shoulders
    panel(.22, 4, 7.5, 2.4, -4.5, 5, 0xdfe9ff); panel(.22, 4, 7.5, 2.4, 4.5, 5, 0xdfe9ff);
    panel(5, .20, -8, 2.6, 0, 5, 0xdfe9ff); panel(.20, 2.6, -7.2, 1.5, -3.6, 4, 0xdfe9ff); panel(.20, 2.6, -7.2, 1.5, 3.6, 4, 0xdfe9ff);   // picks out the kidneys
  } else {
    for (const z of [-1, 1]) {
      panel(9.5, 1.15, 0, 6.2, .72 * z, 8, 0xf6f9ff);                       // overhead pair, a dark seam between them
      panel(10, .9, 0, 4.0, 6.4 * z, 6.5, 0xeaf2ff, 1);                     // long side boxes that draw the shoulder
      panel(.55, 3.0, -7.4, 1.9, 3.3 * z, 4.5, 0xd9e8ff);                   // cool uprights at the nose
      panel(.55, 2.8, 7.4, 1.9, 3.6 * z, 4.5, 0xf6f8ff);                    // and the same uprights at the tail
    }
    panel(3.4, .9, -8, 3.7, 0, 5, 0xeef4ff, 1); panel(3.2, .8, 8, 3.5, 0, 4.5, 0xf6f8ff, 1);
  }
  return s;
}

/** Both rooms as reflection maps. One generator and one size, so its shaders compile only once. */
export function studioRooms(renderer, size) {
  const pm = new THREE.PMREMGenerator(renderer);
  const [day, dusk] = [false, true].map(night => {
    const s = room(night), rt = pm.fromScene(s, 0, .1, 100, { size });
    s.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
    return rt.texture;
  });
  pm.dispose();
  return { day, dusk };
}

export const SHADOW = [7.6, 4.8];
/** Two baked shadows: the dark contact patch, and a softer one thrown sideways by the key light. */
export function bakeShadows(renderer, object) {
  const [W, D] = SHADOW, px = 608, py = 384, rt = () => new THREE.WebGLRenderTarget(px, py, { type: THREE.HalfFloatType });
  let a = rt(), b = rt();
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-W / 2, W / 2, D / 2, -D / 2, 0, 1.5);
  cam.up.set(0, 0, 1); cam.lookAt(0, 1, 0);
  const lean = { value: 0 }, mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { lean },
    vertexShader: 'uniform float lean;varying float h;void main(){vec4 w=modelMatrix*vec4(position,1.);h=w.y;w.xz+=vec2(.14,.42)*w.y*lean;gl_Position=projectionMatrix*viewMatrix*w;}',
    fragmentShader: 'uniform float lean;varying float h;void main(){gl_FragColor=vec4(vec3(mix(1.,mix(.55,.8,lean),smoothstep(0.,.45,h))),1.);}',
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { t: { value: null }, d: { value: new THREE.Vector2() } }, depthTest: false,
    vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: 'uniform sampler2D t;uniform vec2 d;varying vec2 u;void main(){float s=0.,w=0.;for(int i=-12;i<=12;i++){float f=float(i)/12.;float g=exp(-4.*f*f);s+=g*texture2D(t,u+d*f).r;w+=g;}gl_FragColor=vec4(vec3(s/w),1.);}',
  })), flat = new THREE.Scene(), still = new THREE.Camera(); flat.add(quad);
  const clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(), parent = object.parent;
  renderer.setClearColor(0, 0);
  const bake = (slant, radii) => {
    lean.value = slant; scene.add(object); scene.overrideMaterial = mat;
    renderer.setRenderTarget(a); renderer.clear(); renderer.render(scene, cam);
    const u = quad.material.uniforms, out = rt();
    for (const m of radii) for (const d of [[m / W, 0], [0, m / D]]) { u.t.value = a.texture; u.d.value.set(...d); renderer.setRenderTarget(b); renderer.render(flat, still); [a, b] = [b, a]; }
    u.t.value = a.texture; u.d.value.set(0, 0); renderer.setRenderTarget(out); renderer.render(flat, still);
    return out.texture;
  };
  const tight = bake(0, [.09]), thrown = bake(1, [.20, .26]);
  renderer.setRenderTarget(null); renderer.setClearColor(clear, alpha); parent?.add(object);
  a.dispose(); b.dispose(); mat.dispose();
  return { tight, thrown };
}
