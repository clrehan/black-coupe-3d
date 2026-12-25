// Polished floor, light bloom and haze. All of it is drawn over a transparent page, so each layer only adds or darkens.
import * as THREE from 'three';
import { SHADOW } from './studio.js';

const NOISE = `
uniform highp sampler3D grain;float noise(vec3 p){return texture(grain,p/32.).r;}
float dither(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}`;
/** A block of random values. The graphics chip blends between them, which gives smooth noise for one texture read. */
function grainBlock() {
  const d = new Uint8Array(32 ** 3); let s = 7; for (let i = 0; i < d.length; i++) { s = Math.imul(s ^ s >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0; d[i] = s >>> 24; }
  const t = new THREE.Data3DTexture(d, 32, 32, 32); t.format = THREE.RedFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}
// Headlight cone, split into shafts by the ribs of the lamp
const BEAM = `float beam(vec3 p,vec3 l,float side){vec3 v=p-l;float d=length(v);vec3 n=v/max(d,1e-3),a=normalize(vec3(-1.,-.055,.05*side));
        float c=dot(n,a),flat_=exp(-pow((n.y-a.y)*9.,2.));float cone=smoothstep(.90,1.,c),shaft=.55+.9*noise(vec3(n.z*46.+side*7.,n.y*30.,3.));return cone*cone*(.35+.65*flat_)*shaft*smoothstep(.3,2.4,d)/(1.+d*d*.20);}`;
const FLAT = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';

export function createEffects(renderer, scene, camera, { shadows, lamps, tail, exhaust, small }) {
  const half = (w, h, o) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, ...o });
  const mirrorRT = half(4, 4, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const glowRT = half(4, 4, { depthTexture: new THREE.DepthTexture(4, 4) }), pairs = [0, 1, 2].map(() => [half(4, 4, { depthBuffer: false }), half(4, 4, { depthBuffer: false })]);
  const hazeRT = [half(4, 4, { depthBuffer: false }), half(4, 4, { depthBuffer: false })];
  const night = { value: 0 }, lit = { value: 0 }, res = { value: new THREE.Vector2(1, 1) }, time = { value: 0 }, grain = { value: grainBlock() };

  // ---- floor: shadows, a planar reflection blurred by a procedural roughness map, and pools of light after dark
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(26, 18), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { mirror: { value: mirrorRT.texture }, tight: { value: shadows.tight }, thrown: { value: shadows.thrown }, night, lit, res, grain, lampX: { value: lamps[0].x } },
    vertexShader: 'varying vec3 w;void main(){vec4 q=modelMatrix*vec4(position,1.);w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}',
    fragmentShader: `uniform sampler2D mirror,tight,thrown;uniform float night,lit,lampX;uniform vec2 res;varying vec3 w;${NOISE}
      void main(){
        vec2 s=gl_FragCoord.xy/res,uv=w.xz/vec2(${SHADOW.map(v => v.toFixed(1))})+.5;
        float worn=noise(vec3(w.xz*1.7,3.))*.6+noise(vec3(w.xz*5.3,9.))*.4;
        float dark=.62*texture2D(tight,uv).r+.40*texture2D(thrown,uv).r;
        dark=clamp(dark*mix(1.,1.15,night),0.,.95);
        // distance from the car's footprint decides how far the reflection has spread
        vec2 q=abs(w.xz)-vec2(2.3,.86);float away=length(max(q,0.));
        if(night<.01&&away>2.6){gl_FragColor=vec4(vec3(.035,.037,.042)*dark,dark)*smoothstep(12.,7.,length(w.xz*vec2(1.,1.35)));return;}
        float rough=mix(.0022,.0014,night)*(.5+worn)+(.018+.018*worn)*away;
        float turn=dither(gl_FragCoord.xy)*6.2832;vec4 c=vec4(0.);
        for(int i=0;i<7;i++){float r=sqrt((float(i)+.5)/7.),a=float(i)*2.39996+turn;
          c+=min(textureLod(mirror,vec2(1.-s.x,s.y)+vec2(cos(a)*res.y/res.x,sin(a)*1.9)*r*rough,clamp(log2(rough*res.y*.55),1.,5.)),vec4(1.6,1.6,1.6,1.));}
        c*=1./7.;
        float cosv=normalize(cameraPosition-w).y,f=mix(.05,.12,night)+(mix(.62,1.,night))*pow(1.-cosv,mix(4.,2.6,night));
        f*=exp(-away*mix(1.3,.62,night))*mix(1.,.55+.8*worn,night);
        vec3 refl=c.a>.001?c.rgb/c.a:vec3(0.);refl=ACESFilmicToneMapping(refl);refl=sRGBTransferOETF(vec4(refl,1.)).rgb;
        float k=clamp(c.a*f,0.,1.),alpha=1.-(1.-dark)*(1.-k);
        vec3 col=vec3(.035,.037,.042)*dark*(1.-k)*(1.-night*.8)+refl*k;
        // headlight pool ahead of the car, tail-light spill behind it
        float ahead=lampX-w.x,pool=0.;
        for(int i=0;i<2;i++){float z=(i==0?1.:-1.)*.74+(i==0?.05:-.05)*ahead;pool+=exp(-pow((w.z-z)/(.34+.16*max(ahead,0.)),2.));}
        pool*=smoothstep(.15,1.6,ahead)*exp(-max(ahead-1.2,0.)*.42);
        float red=exp(-pow(length((w.xz-vec2(3.0,0.))/vec2(.9,1.5)),2.))*smoothstep(2.2,2.7,w.x);
        float grit=.35+.9*worn*worn;
        col+=night*lit*grit*(vec3(.50,.56,.66)*pool*.62+vec3(.55,.03,.02)*red*.34);
        float fade=smoothstep(12.,7.,length(w.xz*vec2(1.,1.35)));
        gl_FragColor=vec4(col,alpha)*fade;}`,
  }));
  floor.rotation.x = -Math.PI / 2; floor.renderOrder = -1; scene.add(floor);

  // ---- full-screen passes
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), flat = new THREE.Scene(), still = new THREE.Camera(); quad.frustumCulled = false; flat.add(quad);
  const pass = (fragmentShader, uniforms, o) => new THREE.ShaderMaterial({ vertexShader: FLAT, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...o });
  const blur = pass(`uniform sampler2D t;uniform vec2 d;uniform float cut;varying vec2 u;void main(){vec3 s=vec3(0.);float w=0.;
      for(int i=-6;i<=6;i++){float f=float(i),g=exp(-f*f/14.);s+=max(texture2D(t,u+d*f).rgb-cut,0.)*g;w+=g;}gl_FragColor=vec4(min(s/w,vec3(8.)),1.);}`,
    { t: { value: null }, d: { value: new THREE.Vector2() }, cut: { value: 0 } });
  // Marched fog: noise thins it out, headlights and tail lights scatter in it, the car hides what is behind it
  const haze = pass(`uniform sampler2D depth;uniform mat4 inv;uniform vec3 eye,lampA,lampB,rear;uniform float lit,time;varying vec2 u;${NOISE}
      ${BEAM}
      void main(){
        vec4 h=inv*vec4(u*2.-1.,1.,1.);vec3 dir=normalize(h.xyz/h.w-eye);
        float z=texture2D(depth,u).r;vec4 q=inv*vec4(u*2.-1.,z*2.-1.,1.);float far=z<1.?distance(q.xyz/q.w,eye):22.;
        if(dir.y<0.)far=min(far,eye.y/-dir.y);
        float near=max(0.,dir.y<0.?(1.9-eye.y)/dir.y:0.);if(eye.y>1.9&&dir.y>=0.)far=0.;if(dir.y>0.)far=min(far,(1.9-eye.y)/dir.y);
        far=min(far,18.);vec3 sum=vec3(0.);const int N=${small ? 10 : 13};float step_=max(far-near,0.)/float(N),t=near+step_*dither(gl_FragCoord.xy);
        for(int i=0;i<N;i++){vec3 p=eye+dir*t;t+=step_;
          float n=noise(p*vec3(.75,1.5,.75)+vec3(time*.10,0.,time*.03))*.65+noise(p*2.3-vec3(time*.14,0.,0.))*.35;
          float d=smoothstep(.22,.85,n)*exp(-p.y*1.55)+.06;
          vec3 l=vec3(.0036,.0047,.0068);
          vec3 a=p-rear,b=p-rear*vec3(1.,1.,-1.);
          l+=lit*(vec3(.80,.90,1.05)*.72*(beam(p,lampA,1.)+beam(p,lampB,-1.))+vec3(.62,.02,.012)*.16*(exp(-2.6*length(a))+exp(-2.6*length(b)))*smoothstep(.0,.2,p.x-rear.x));
          sum+=d*l*step_;}
        gl_FragColor=vec4(sum*(z<1.?.38:1.),1.);}`, // thinner in front of the bodywork, so the car stays readable
    { depth: { value: glowRT.depthTexture }, inv: { value: new THREE.Matrix4() }, eye: { value: new THREE.Vector3() }, lampA: { value: lamps[1] }, lampB: { value: lamps[1].clone().multiply(new THREE.Vector3(1, 1, -1)) }, rear: { value: tail }, lit, time, grain });
  const puffRT = half(4, 4, { depthBuffer: false }), puff = { value: puffRT.texture }, resting = { value: 0 };
  // Exhaust vapour as stored below: r pale light, g red light, b how much it hides, a heat
  const VAPOUR = `uniform sampler2D puff;vec4 vapour(vec2 u,out vec3 light){vec2 t=.8/vec2(textureSize(puff,0));vec4 p=(texture2D(puff,u+t)+texture2D(puff,u-t)+texture2D(puff,u+vec2(t.x,-t.y))+texture2D(puff,u+vec2(-t.x,t.y)))*.25;
      light=pow(1.-exp(-2.2*(p.r*vec3(.030,.036,.046)+p.g*vec3(.60,.035,.022))),vec3(.72));return p;}`;
  const mix = pass(`uniform sampler2D a,b,c,fog;uniform float night,resting;varying vec2 u;${NOISE}${VAPOUR}void main(){
      vec3 g=texture2D(a,u).rgb*.55+texture2D(b,u).rgb*.50+texture2D(c,u).rgb*.75*smoothstep(0.,.2,night);
      g=1.-exp(-g*mix(.42,1.15,night));g=pow(g,vec3(.82));
      vec3 f=1.-exp(-texture2D(fog,u).rgb*1.5);f=pow(f,vec3(.80))*night;vec3 col=max(g+f*(1.-g)+(dither(gl_FragCoord.xy)-.5)/255.*night,0.);
      float on=smoothstep(.3,.7,night)*(1.-resting),cover=0.;if(on>0.){vec3 light;cover=vapour(u,light).b*on;col=col*(1.-cover)+light*on;}
      gl_FragColor=vec4(col,cover);}`,
    { a: { value: pairs[0][0].texture }, b: { value: pairs[1][0].texture }, c: { value: pairs[2][0].texture }, fog: { value: hazeRT[0].texture }, night, grain, puff, resting },
    { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  const draw = (m, target) => { quad.material = m; renderer.setRenderTarget(target); renderer.render(flat, still); };
  const soften = (from, [a, b], cut, r = 1) => {
    const v = blur.uniforms; v.cut.value = cut; v.t.value = from; v.d.value.set(r / a.width, 0); draw(blur, b);
    v.cut.value = 0; v.t.value = b.texture; v.d.value.set(0, r / a.height); draw(blur, a);
  };

  // ---- the air: exhaust vapour, heat shimmer behind the pipes, and dust drifting through the headlights.
  // The vapour is marched on a small picture. While the car stands still the finished frame is kept, and only the air over it moves.
  const frame = { value: null }, eye = haze.uniforms.eye, inv = haze.uniforms.inv, depth = haze.uniforms.depth, STEPS = small ? 9 : 14;
  const plume = pass(`uniform sampler2D depth;uniform mat4 inv;uniform vec3 eye,pipes;uniform float time,lit;varying vec2 u;${NOISE}
      void main(){
        vec4 h=inv*vec4(u*2.-1.,1.,1.);vec3 dir=normalize(h.xyz/h.w-eye);float white=0.,red=0.,cover=0.,heat=0.;
        vec3 lo=vec3(pipes.x-.02,.02,-1.35),hi=vec3(pipes.x+1.9,1.5,1.35),a=(lo-eye)/dir,b=(hi-eye)/dir,n=min(a,b),x=max(a,b);
        float t0=max(max(n.x,max(n.y,n.z)),0.),t1=min(x.x,min(x.y,x.z)),z=texture2D(depth,u).r;
        if(z<1.){vec4 q=inv*vec4(u*2.-1.,z*2.-1.,1.);t1=min(t1,distance(q.xyz/q.w,eye));}
        if(t1>t0){float s=(t1-t0)/${STEPS}.,t=t0+s*dither(gl_FragCoord.xy);
          for(int i=0;i<${STEPS};i++){vec3 p=eye+dir*t;t+=s;float d=max(p.x-pipes.x,0.);
            vec3 w=vec3(p.x*1.6-time*1.5,p.y*2.2-time*.45,p.z*2.2);float n1=noise(w*3.1),n2=noise(w*7.3+5.);
            vec2 c=vec2(p.y-pipes.y-.26*d*d-.06*d-(n1-.5)*.34*d,abs(p.z)-pipes.z-.05*d-(n2-.5)*.22*d);float r=.055+.20*d,core=exp(-dot(c,c)/(r*r));
            heat+=core*exp(-d*1.1)*s;
            float den=(1.-cover)*core*smoothstep(.30,.78,n1*.62+n2*.38)*exp(-d*1.35)*smoothstep(0.,.10,d)*s*2.6;
            white+=den;red+=den*lit*exp(-3.2*length(p-vec3(pipes.x-.15,.80,sign(p.z)*.62)));cover+=den*.55;}}
        gl_FragColor=vec4(white,red,cover,heat);}`,
    { depth, inv, eye, pipes: { value: exhaust }, time, lit, grain }, { blending: THREE.NoBlending });
  const air = pass(`uniform sampler2D frame;uniform float time,night;varying vec2 u;${NOISE}${VAPOUR}
      void main(){float on=smoothstep(.3,.7,night);vec3 light;vec4 p=vapour(u,light);vec2 shift=vec2(0.);
        if(p.a>.002){vec2 k=u*vec2(46.,30.)-vec2(0.,time*3.4);shift=(vec2(noise(vec3(k,time*.9)),noise(vec3(k+19.,time*.9)))-.5)*min(p.a*5.,1.)*.0075*on;}
        vec4 c=texture2D(frame,u+shift);float cover=p.b*on;gl_FragColor=vec4(c.rgb*(1.-cover)+light*on,1.-(1.-c.a)*(1.-cover));}`,
    { frame, puff, time, night, grain }, { blending: THREE.NoBlending });
  const COUNT = small ? 160 : 420, dust = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(2, 2)), seeds = new Float32Array(COUNT * 4);
  { let s = 11; for (let i = 0; i < seeds.length; i++) { s = (s * 48271) % 2147483647; seeds[i] = s / 2147483647; } } dust.instanceCount = COUNT; dust.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
  const motes = new THREE.Mesh(dust, new THREE.ShaderMaterial({
    uniforms: { depth, eye, view: { value: new THREE.Matrix4() }, lampA: haze.uniforms.lampA, lampB: haze.uniforms.lampB, time, night, lit, res, grain }, depthTest: false, depthWrite: false, transparent: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, // adds light, leaves the page's own background alone
    vertexShader: `attribute vec4 seed;uniform mat4 view;uniform vec3 eye,lampA,lampB;uniform float time,night,lit;uniform vec2 res;uniform sampler2D depth;varying vec2 u;varying vec3 c;${NOISE}${BEAM}
      void main(){u=position.xy;vec3 f=fract(seed.xyz+vec3(-.010,.004,.007)*time*(.5+seed.w)),p=vec3(lampA.x-.2-6.*f.x,.04+1.25*f.y,(f.z*2.-1.)*2.);
        p+=.05*sin(time*vec3(.7,.9,.6)*(.4+seed.w)+seed.yzx*40.);vec4 q=view*vec4(p,1.);vec2 s=q.xy/q.w;float z=textureLod(depth,s*.5+.5,0.).r;
        float seen=q.w>.2&&(z>=1.||q.z/q.w*.5+.5<z)?1.:0.,edge=smoothstep(0.,.12,f.x)*smoothstep(1.,.85,f.x);
        float l=(beam(p,lampA,1.)+beam(p,lampB,-1.))*lit*night*edge*(.35+.65*sin(time*(1.+seed.w*2.)+seed.x*50.)*.5+.35);
        float r=max(.0042*(.5+seed.w)/q.w*res.y,1.1);c=vec3(.86,.93,1.)*min(l*1.5,1.)*min(1.,5./r);gl_Position=vec4(s+position.xy*r*2./res,0.,1.)*seen;}`,
    fragmentShader: 'varying vec2 u;varying vec3 c;void main(){float d=1.-dot(u,u);if(d<0.)discard;gl_FragColor=vec4(c*d*d,0.);}',
  }));
  motes.frustumCulled = false; const drift = new THREE.Scene(); drift.add(motes);
  const size = new THREE.Vector2();
  /** Keep the finished frame, then lay the air over it. */
  const keep = () => { renderer.getDrawingBufferSize(size); if (!frame.value || frame.value.image.width !== size.x || frame.value.image.height !== size.y) { frame.value?.dispose(); frame.value = new THREE.FramebufferTexture(size.x, size.y); frame.value.minFilter = frame.value.magFilter = THREE.LinearFilter; } renderer.copyFramebufferToTexture(frame.value); };
  const aim = () => { eye.value.setFromMatrixPosition(camera.matrixWorld); inv.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse); motes.material.uniforms.view.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); };
  const over = (m, scene_) => { const auto = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(null); if (m) draw(m, null); if (scene_) renderer.render(scene_, still); renderer.autoClear = auto; };
  let kept = false;

  // The floor's view of the car: the camera reflected in y = 0, off-centre framing included
  const under = new THREE.PerspectiveCamera(); under.matrixAutoUpdate = under.matrixWorldAutoUpdate = false; under.layers.set(2);
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), P = new THREE.Vector3();
  function reflect() {
    camera.matrixWorld.extractBasis(X, Y, Z); P.setFromMatrixPosition(camera.matrixWorld);
    X.set(-X.x, X.y, -X.z); Y.y *= -1; Z.y *= -1; P.y *= -1;
    under.matrixWorld.makeBasis(X, Y, Z).setPosition(P); under.matrixWorldInverse.copy(under.matrixWorld).invert();
    under.projectionMatrix.copy(camera.projectionMatrix); under.projectionMatrix.elements[8] *= -1; under.projectionMatrixInverse.copy(under.projectionMatrix).invert();
  }

  return {
    /** Compile in the background both shader variants: one for the page, one for the off-screen passes. */
    async warm() {
      const page = renderer.compileAsync(scene, camera);
      renderer.setRenderTarget(mirrorRT); const jobs = [page, renderer.compileAsync(scene, camera)];
      for (const m of [blur, haze, plume]) { quad.material = m; jobs.push(renderer.compileAsync(flat, still)); }
      renderer.setRenderTarget(null); for (const m of [mix, air]) { quad.material = m; jobs.push(renderer.compileAsync(flat, still)); } jobs.push(renderer.compileAsync(drift, still));
      await Promise.all(jobs);
      this.render({ dark: 1, lights: 1, seconds: 0 });
    },
    /** Wait until everything drawn so far is really finished. */
    settle() { const gl = renderer.getContext(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); },
    resize(w, h) { // w, h: the page in real pixels before extra sampling
      const k = .42, q = small ? 3 : 4; mirrorRT.setSize(Math.round(w * k), Math.round(h * k));
      const gw = Math.round(w / q), gh = Math.round(h / q); 
      if (glowRT.width !== gw || glowRT.height !== gh) { glowRT.setSize(gw, gh); glowRT.depthTexture.dispose(); const d = glowRT.depthTexture.clone(); d.image = { width: gw, height: gh, depth: 1 }; glowRT.depthTexture = depth.value = d; }   // a resized depth texture keeps its old contents, so make a new one
      hazeRT.forEach(t => t.setSize(Math.round(gw * .66), Math.round(gh * .66))); puffRT.setSize(gw, gh);
      pairs.forEach((p, i) => p.forEach(t => t.setSize(Math.max(4, gw >> i), Math.max(4, gh >> i))));
    },
    /** rest: keep this frame, so that air() can go on moving over it.
        turn: a frame counter while things move. The soft layers then take turns: reflection, glow and, after dark, haze. */
    render({ dark, lights, seconds, turn, rest = false, inside = false }) {
      kept = false; resting.value = +rest;
      const all = turn === undefined, phase = turn % (dark > .01 ? 3 : 2);
      night.value = dark; lit.value = inside ? 0 : lights;   // no lit mist from inside: its soft edge would spill over the dashboard
      time.value = seconds; renderer.getDrawingBufferSize(res.value);
      if (!inside && (all || phase === 0)) { floor.visible = false; reflect(); renderer.setRenderTarget(mirrorRT); renderer.clear(); renderer.render(scene, under); }
      floor.visible = true; renderer.setRenderTarget(null); renderer.render(scene, camera);
      if (lights < .01 && dark < .01) return;
      if (all || phase === 1) {
      const env = scene.environmentIntensity; scene.environmentIntensity = 0; camera.layers.set(1); floor.visible = false;
      renderer.setRenderTarget(glowRT); renderer.clear(); renderer.render(scene, camera);
      camera.layers.set(0); scene.environmentIntensity = env; floor.visible = true;
      soften(glowRT.texture, pairs[0], .25); soften(pairs[0][0].texture, pairs[1], 0, 1.2); if (dark > .01) soften(pairs[1][0].texture, pairs[2], 0, 1.5);
      }
      if (dark > .01 && (all || phase === 2)) {
        aim(); draw(haze, hazeRT[0]); soften(hazeRT[0].texture, hazeRT, 0, .5); if (dark > .3) draw(plume, puffRT);
      }
      if (dark < .3) return over(mix);
      aim(); if (rest) { over(mix); keep(); kept = true; over(air, drift); } else over(mix, drift);
    },
    /** Move only the air, over the last full frame. */
    air(seconds) { if (kept) { time.value = seconds; draw(plume, puffRT); over(air, drift); } },
  };
}
