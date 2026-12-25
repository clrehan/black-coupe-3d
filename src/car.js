import * as THREE from 'three';
import { tyreNormals, discMap, combMap, roundelMap, lettersMap, plateMap, lampMap, prismMap, mBadge, clusterMap, screenMap, climateMap, inkSheet, hideMap, foldMap } from './textures.js';

/** Values every car material reads. night: 0 studio, 1 dark. */
export const shared = { night: { value: 0 }, hide: { value: null }, fold: { value: null } };

/**
 * Adds what the stock materials lack: baked occlusion on reflections as well as diffuse light,
 * a Fresnel rim light after dark, metal flake under the lacquer, and light scattered inside coloured plastic.
 */
function grade(m, { rim = 0, flake = 0, scatter = false, coat = 0, weave = 0, inside = 0, quilt = false, hide = 0, fold = 0, holes = 0, pile = 0, clear = false, comb = 0 } = {}) {
  m.userData.flake = { value: flake };
  m.onBeforeCompile = s => {
    s.uniforms.uNight = shared.night; s.uniforms.uFlake = m.userData.flake; if (hide) { s.uniforms.uHide = shared.hide; s.uniforms.uFold = shared.fold; }
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float ao;attribute float glow;varying float vAo;varying float vGlow;varying vec3 vObj;varying vec3 vDir;varying float vUp;varying vec3 vRay;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAo=ao;vGlow=glow;vObj=position*5.;vDir=normal;vUp=(modelMatrix*vec4(position,1.)).y;' + (comb ? 'vRay=position-(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;' : ''));
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vAo;varying float vGlow;varying vec3 vObj;varying vec3 vDir;varying float vUp;varying vec3 vRay;uniform float uNight;uniform float uFlake;uniform mat3 normalMatrix;${hide ? 'uniform sampler2D uHide;uniform sampler2D uFold;' : ''}
        vec3 cellNoise(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if(uFlake>0.){float w=length(fwidth(vObj))*1100.;normal=normalize(normal+(cellNoise(floor(vObj*1100.)+80.)-.5)*uFlake*clamp(1.6-w,0.,1.));}${weave ? `
        {vec3 d=abs(vDir);vec3 ua=d.x>d.y&&d.x>d.z?vec3(0.,0.,1.):vec3(1.,0.,0.),va=d.y>d.x&&d.y>d.z?vec3(0.,0.,1.):vec3(0.,1.,0.);
        vec2 t=vec2(dot(vObj,ua),dot(vObj,va))*${weave.toFixed(1)},c=floor(t),f=fract(t)-.5;float far=clamp(1.7-2.4*max(length(dFdx(t)),length(dFdy(t))),0.,1.);
        bool warp=mod(c.x+c.y,4.)<2.;vec3 tilt=warp?ua*f.x*.9+va*.22:va*f.y*.9-ua*.22;normal=normalize(normal+normalMatrix*tilt*far);
        diffuseColor.rgb*=mix(1.,(warp?1.35:.70)*(1.-1.1*pow(abs(warp?f.x:f.y)*2.,4.)*.6),far);}` : ''}${quilt ? QUILT : ''}${hide ? HIDE.replace('GRAIN', hide.toFixed(2)).replace('FOLD', fold.toFixed(2)) : ''}${holes ? HOLES.replaceAll('PITCH', holes.toFixed(1)) : ''}${pile ? `
        {float w=length(fwidth(vObj))*${pile.toFixed(1)},k=clamp(1.7-w*.55,.25,1.);vec3 c=cellNoise(floor(vObj*${pile.toFixed(1)})+90.),e=cellNoise(floor(vObj*${(pile * .23).toFixed(1)})+90.);normal=normalize(normal+(c-.5)*.8*k);diffuseColor.rgb*=1.+(c.x-.5)*1.1*k+(e.y-.5)*.35;}` : ''}`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          ${coat ? `material.clearcoatF0=vec3(${coat.toFixed(3)});` : ''}
        #endif`) // satin paint has no lacquer, so the field may not exist
      .replace('#include <aomap_fragment>', `
        float seen=clamp(vAo,0.,1.),nv=saturate(dot(geometryNormal,geometryViewDir));
        #ifdef USE_CLEARCOAT
          vec3 bounce=inverseTransformDirection(reflect(-geometryViewDir,geometryClearcoatNormal),viewMatrix);
        #else
          vec3 bounce=inverseTransformDirection(reflect(-geometryViewDir,geometryNormal),viewMatrix);
        #endif
        float reach=bounce.y<-.001?max(vUp,0.)/-bounce.y*length(bounce.xz):9.,ground=mix(.16,1.,smoothstep(.10,1.7,reach));
        reflectedLight.indirectSpecular*=ground;
        #ifdef USE_CLEARCOAT
          clearcoatSpecularIndirect*=ground;
        #endif
        reflectedLight.indirectDiffuse*=seen;
        #ifdef USE_CLEARCOAT
          clearcoatSpecularIndirect*=computeSpecularOcclusion(saturate(dot(geometryClearcoatNormal,geometryViewDir)),seen,material.clearcoatRoughness);
        #endif
        reflectedLight.indirectSpecular*=computeSpecularOcclusion(nv,seen,material.roughness);
        ${inside ? CABIN_LIGHT.replace('POWER', inside.toFixed(2)) : ''}`)
      .replace('#include <opaque_fragment>', `${clear ? CLEAR : ''}${rim ? `
        float edge=pow(1.-saturate(dot(geometryNormal,geometryViewDir)),5.);
        outgoingLight+=vec3(.62,.74,1.)*${rim.toFixed(2)}*uNight*edge*seen*smoothstep(-.35,.7,inverseTransformDirection(geometryNormal,viewMatrix).y);` : ''}
        #include <opaque_fragment>`);
    if (comb) s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', DEEP_COMB.replaceAll('DEPTH', comb.toFixed(4)));
    if (scatter) s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance*=vGlow;');
  };
  m.customProgramCacheKey = () => `m8-${rim}-${scatter}-${coat}-${weave}-${inside}-${quilt}-${hide}-${fold}-${holes}-${pile}-${clear}-${comb}`;
  return m;
}

// Diamond quilting: padded between the seams, thread along them. The pattern runs up the backrest, along the cushion and across the doors.
const QUILT = `
        {vec3 on=normalize(vDir);float up=step(.7,on.y),dr=step(.75,abs(on.z)),run=mix(mix(vObj.y*.95+vObj.x*.30,-vObj.x,up),vObj.y,dr);vec2 at=vec2(mix(abs(vObj.z),vObj.x,dr),run),q=at/vec2(.062,.074),d=vec2(q.x+q.y,q.x-q.y),f=fract(d)-.5;
        float near=clamp(1.5-2.2*max(length(fwidth(q.x)),length(fwidth(q.y))),0.,1.);vec2 e=.5-abs(f);float seam=min(e.x,e.y),way=(e.x<e.y?d.y:d.x)*9.;
        vec3 across=mix(vec3(0.,0.,sign(vObj.z)),vec3(1.,0.,0.),dr),along=mix(mix(vec3(.30,.95,0.),vec3(-1.,0.,0.),up),vec3(0.,1.,0.),dr);vec2 g=f*abs(f)*-3.4;
        normal=normalize(normal-normalMatrix*(across*(g.x+g.y)+along*(g.x-g.y))*near*1.1);
        diffuseColor.rgb*=mix(1.,.30+.70*smoothstep(.012,.085,seam),near);
        vec2 h=fract(at*135.)-.5;float hole=smoothstep(.27,.17,length(h))*smoothstep(.14,.19,seam)*clamp(1.4-length(fwidth(at*135.))*1.8,0.,1.);diffuseColor.rgb*=1.-.75*hole;
        float thread=smoothstep(.026,.016,seam)*smoothstep(.36,.28,abs(fract(way)-.5))*near*clamp(1.5-fwidth(way)*1.4,0.,1.);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.50,.30,.15),thread);}`;
// Leather: a pebbled grain and the slow unevenness of padding, laid on along whichever way the surface faces
const PLANE = `vec3 fd=abs(vDir),ua=fd.x>fd.y&&fd.x>fd.z?vec3(0.,0.,1.):vec3(1.,0.,0.),va=fd.y>fd.x&&fd.y>fd.z?vec3(0.,0.,1.):vec3(0.,1.,0.),ox=dFdx(vObj),oy=dFdy(vObj);vec2 q=vec2(dot(vObj,ua),dot(vObj,va)),qx=vec2(dot(ox,ua),dot(ox,va)),qy=vec2(dot(oy,ua),dot(oy,va));`;
const HIDE = `
        {${PLANE}vec3 g=textureGrad(uHide,q/.066,qx/.066,qy/.066).xyz,w=textureGrad(uFold,q/.42,qx/.42,qy/.42).xyz;vec2 k=(g.xy-.5)*GRAIN+(w.xy-.5)*FOLD;
        normal=normalize(normal+faceDirection*(normalize(normalMatrix*ua)*k.x+normalize(normalMatrix*va)*k.y));diffuseColor.rgb*=mix(.62,1.09,g.z)*mix(.86,1.12,w.z);roughnessFactor=clamp(roughnessFactor+(.72-g.z)*.35+(w.z-.5)*.10,.2,1.);}`;
// Drilled metal and perforated leather
const HOLES = `
        {${PLANE}vec2 h=q*PITCH;h.x+=.5*mod(floor(h.y),2.);float near=clamp(1.6-1.5*max(length(qx),length(qy))*PITCH,0.,1.),hole=mix(.30,smoothstep(.33,.25,length(fract(h)-.5)),near);diffuseColor.rgb*=1.-hole;metalnessFactor*=1.-hole;roughnessFactor=mix(roughnessFactor,1.,hole);}`;
// Daylight through the glass and thrown back up by the leather. After dark: the light lines along dash and doors, a glow in the footwells and the warm roof lamps.
const CABIN_LIGHT = `{vec3 wn=inverseTransformDirection(normal,viewMatrix);float day=1.-uNight;
        vec3 lit=day*(vec3(.95,.98,1.04)*(.42+.40*wn.y+.22*abs(wn.z))+vec3(.50,.42,.36)*max(-wn.y,0.));
        if(uNight>0.){vec3 ln=vec3(wn.xy,abs(wn.z)*sign(vDir.z)*(vObj.z<0.?-1.:1.)),p=vec3(vObj.xy,abs(vObj.z));
          vec2 a=vec2(2.131+.183*p.z*p.z,.8525)-p.xy,b=vec2(.785,.862)-p.zy;float la=length(a)+1e-4,lb=length(b)+1e-4;vec3 c=vec3(1.98,.68,.42)-p,e=vec3(2.475,1.27,.06)-p;
          float cool=max(dot(ln.xy,a/la)*.7+.3,0.)/(1.+la*la*110.)*smoothstep(3.3,2.5,p.x)+max(dot(ln.zy,b/lb)*.7+.3,0.)/(1.+lb*lb*110.)*smoothstep(1.7,1.9,p.x)*smoothstep(3.1,2.8,p.x)+.40*max(dot(ln,normalize(c))*.6+.4,0.)/(1.+dot(c,c)*16.);
          lit+=uNight*(vec3(.13,.37,1.)*cool*4.6+vec3(1.,.70,.43)*max(dot(ln,normalize(e))*.85+.15,0.)*1.5/(1.+dot(e,e)*1.7)+vec3(.045,.055,.085));}
        reflectedLight.indirectDiffuse+=diffuseColor.rgb*seen*mix(seen,1.,.25*uNight)*POWER*lit;
        float open=mix(.07,1.,smoothstep(.93,.50,bounce.y)*smoothstep(-.20,.12,bounce.y));reflectedLight.indirectSpecular*=open;
        #ifdef USE_CLEARCOAT
          clearcoatSpecularIndirect*=open;
        #endif
        }`;
// Clear glass hides what is behind it only by its tint, and adds its reflections on top at full strength
// The tint follows how far light travels through the pane, so it deepens at a slant.
const CLEAR = `{float nv=abs(dot(geometryNormal,geometryViewDir)),path=1./sqrt(1.-(1.-nv*nv)/2.31);diffuseColor.a=1.-pow(1.-diffuseColor.a,path*path);
        if(!gl_FrontFacing){outgoingLight*=.10;diffuseColor.a*=.32;}float s=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b)),a=min(1.,max(diffuseColor.a,diffuseColor.a*.6+s*.5));outgoingLight*=.44/a;diffuseColor.a=a;}`;
// Honeycomb with real depth: the view ray is walked down into the cells until it meets a wall
const DEEP_COMB = `{vec2 k=vec2(1./.06,1./.0346),dx=dFdx(vMapUv),dy=dFdy(vMapUv);vec3 ray=normalize(vRay);float far=clamp(max(length(dx),length(dy))*3.2-.35,0.,1.);
        vec2 q=vMapUv,go=clamp(ray.zy/max(ray.x,.08),-3.,3.)*k*DEPTH/12.;float deep=1.;
        for(int i=0;i<12;i++){if(textureGrad(map,q,dx,dy).r>.5){deep=float(i)/12.;break;}q+=go;}
        float wall=deep<.01?1.:deep<1.?.62*pow(1.-deep,1.4):0.;diffuseColor.rgb*=mix(vec3(wall),texture2D(map,vMapUv).rgb,far);}`;

// Parts a floor reflection never shows
const INSIDE = new Set(['quilt', 'perf', 'thread', 'blue', 'navy', 'lamp', 'piano', 'mirrorIn', 'shell', 'cloth', 'carpet', 'led', 'speaker', 'red', 'metal', 'gap', 'well', 'leather', 'cabin', 'grille', 'mesh', 'lens', 'caliper', 'steel', 'lampBack', 'gill', 'intake', 'duct', 'reflector', 'chrome', 'plate']);

/** Unpack the baked half-car, mirror it, and hand back what the page animates. */
export async function loadCar(bytes, small) {
  const raw = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const n = new DataView(raw).getUint32(0, true), base = 4 + n;
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, n)));

  const std = (o, g) => grade(new THREE.MeshStandardMaterial(o), g), phy = (o, g) => grade(new THREE.MeshPhysicalMaterial(o), g);
  shared.hide.value ??= hideMap(); shared.fold.value ??= foldMap();
  const comb = combMap(), prism = prismMap(), tread = tyreNormals(small ? 1024 : 2048);
  const M = {
    paint: phy({ color: 0x0b0f16, roughness: .36, metalness: 1, clearcoat: 1, clearcoatRoughness: 0 }, { rim: .06, coat: .062 }),
    carbon: phy({ color: 0x4a4d52, roughness: .34, metalness: .85, clearcoat: 1, clearcoatRoughness: .02 }, { rim: .06, coat: .055, weave: 170 }),
    gloss: phy({ color: 0x070708, roughness: .06, ior: 1.75 }, { rim: .3 }),
    frame: std({ color: 0x6d7177, roughness: .14, metalness: 1 }, { rim: .4 }),
    trim: std({ color: 0x121214, roughness: .28 }),
    gap: new THREE.MeshBasicMaterial({ color: 0x000000 }),
    well: std({ color: 0x050505, roughness: 1, envMapIntensity: .12 }),
    grille: std({ color: 0x030303, roughness: 1, envMapIntensity: .1 }),
    mesh: std({ color: 0x030303, roughness: 1, envMapIntensity: .1 }),
    intake: std({ color: 0x74777c, roughness: .35, map: comb }, { comb: .018 }),
    duct: std({ color: 0x74777c, roughness: .35, map: comb }, { comb: .018 }),
    diffuser: phy({ color: 0x4a4d52, roughness: .34, metalness: .85, clearcoat: 1, clearcoatRoughness: .02 }, { rim: .06, coat: .055, weave: 170 }),
    plate: std({ color: 0x0a0a0b, roughness: .35 }),
    gill: std({ color: 0x070707, roughness: .3 }),
    glass: phy({ color: 0x06090b, roughness: 0, transparent: true, opacity: .34, ior: 1.7 }, { rim: .15, clear: true }),
    lens: phy({ color: 0xffffff, roughness: 0, transparent: true, opacity: .06, envMapIntensity: 2.2, depthWrite: false }),
    lampBack: std({ color: 0xffffff, map: lampMap(head.art), roughness: .24, metalness: .85, emissive: 0xcfe2ff, emissiveIntensity: 0 }, { scatter: true }),
    drl: std({ color: 0xc9ced2, roughness: .3, emissive: 0xeef5ff, emissiveIntensity: 0 }),
    beam: phy({ color: 0x0a0d12, roughness: .04, clearcoat: 1, clearcoatRoughness: .01, emissive: 0xe6f0ff, emissiveIntensity: 0 }),
    chrome: std({ color: 0xb9bdc2, roughness: .12, metalness: 1 }),
    tail: phy({ color: 0x5a0306, map: prism, emissiveMap: prism, roughness: .1, clearcoat: 1, clearcoatRoughness: .02, emissive: 0xff1206, emissiveIntensity: 0 }, { scatter: true }),
    tailLight: std({ color: 0x8c0a0c, roughness: .25, emissive: 0xff1b0a, emissiveIntensity: 0 }),
    mirror: std({ color: 0xb8bec2, roughness: .03, metalness: 1 }),
    exhaust: std({ color: 0xa3a6ab, roughness: .24, metalness: 1 }),
    // Interior: Merino leather in two tones, soft black trim, carbon strips, satin metal
    leather: std({ color: 0x70482f, roughness: .42 }, { inside: 1.15, hide: .80, fold: .42 }),
    quilt: std({ color: 0x70482f, roughness: .42 }, { inside: 1.05, quilt: true, hide: .60, fold: .25 }),
    cabin: std({ color: 0x28282c, roughness: .56 }, { inside: 1.35, hide: .70, fold: .22 }),
    perf: std({ color: 0x26262a, roughness: .62 }, { inside: 1.35, hide: .40, holes: 300 }),
    thread: std({ color: 0xc79a6c, roughness: .8 }, { inside: 1.2 }),
    blue: std({ color: 0x4a9fd8, roughness: .7 }, { inside: 1.2 }),
    navy: std({ color: 0x1c3f94, roughness: .7 }, { inside: 1.2 }),
    lamp: std({ color: 0xd8d4cc, roughness: .5, emissive: 0xffc98a, emissiveIntensity: .1 }),
    piano: phy({ color: 0x060607, roughness: .05, ior: 1.7 }, { inside: .4 }),
    mirrorIn: std({ color: 0xaab0b6, roughness: .04, metalness: 1 }, { inside: .2 }),
    shell: phy({ color: 0x3a3d42, roughness: .34, metalness: .8, clearcoat: 1, clearcoatRoughness: .03 }, { inside: .5, coat: .05, weave: 290 }),
    metal: std({ color: 0xb4b8bd, roughness: .3, metalness: 1 }, { inside: .35 }),
    cloth: std({ color: 0x47474c, roughness: 1, envMapIntensity: .5 }, { inside: 1.15 }),
    carpet: std({ color: 0x1c1c1f, roughness: 1, envMapIntensity: .4 }, { inside: 1.1, pile: 900 }),
    speaker: std({ color: 0x9a9da2, roughness: .38, metalness: .9 }, { inside: .6, holes: 250 }),
    red: std({ color: 0xb3120f, roughness: .35 }, { inside: 1 }),
    led: std({ color: 0x9fb6cc, roughness: .5, emissive: 0x1a6cff, emissiveIntensity: .35 }),
    tyre: std({ color: 0x26272a, roughness: .72, normalMap: tread, normalScale: new THREE.Vector2(1.1, 1.1) }),
    rim: phy({ color: 0x2c2e32, roughness: .26, metalness: .9, clearcoat: .8, clearcoatRoughness: .04 }, { rim: .3 }),
    face: phy({ color: 0xd2d5da, roughness: .20, metalness: 1, clearcoat: .5, clearcoatRoughness: .05 }),
    reflector: std({ color: 0x7a0a0c, roughness: .15 }),
    steel: std({ color: 0x6b6d70, roughness: .35, metalness: 1 }),
    disc: std({ color: 0xffffff, roughness: .38, metalness: 1, map: discMap() }),
    caliper: phy({ color: 0x0b55d0, roughness: .3, clearcoat: 1, envMapIntensity: 1.5 }),
  };
  for (const k of ['lampBack', 'well', 'cabin', 'carpet', 'tyre', 'rim', 'face', 'glass']) M[k].side = THREE.DoubleSide;
  M.glass.forceSinglePass = true;
  // Dark lining behind the skin, shrunk 8 mm so it never peeks past the outline. A twin on layer 1 hides lights behind the body in the glow pass.
  const lining = side => { const m = new THREE.MeshBasicMaterial({ color: side === THREE.BackSide ? 0x050505 : 0, side }); m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed=position-normal*.0016;'); }; return m; };
  const shell = lining(THREE.BackSide), blocker = lining(THREE.DoubleSide);

  const build = (list, flip) => {
    const g = new THREE.Group();
    for (const s of list) {
      const geo = new THREE.BufferGeometry(), P = new THREE.InterleavedBuffer(new Int16Array(raw, base + s.P[0], s.P[1]), 4), N = new THREE.InterleavedBuffer(new Int16Array(raw, base + s.N[0], s.N[1]), 4);
      const attr = (b, size, off) => new THREE.InterleavedBufferAttribute(b, size, off, true);
      geo.setAttribute('position', attr(P, 3, 0)); geo.setAttribute('normal', attr(N, 3, 0));
      geo.setAttribute('ao', attr(P, 1, 3)); geo.setAttribute('glow', attr(N, 1, 3));
      geo.setIndex(new THREE.BufferAttribute(new (s.wide ? Uint32Array : Uint16Array)(raw, base + s.I[0], s.I[1]), 1));
      if (s.mat === 'lining') {
        const b = new THREE.Mesh(geo, blocker); b.layers.set(1); const skin = new THREE.Mesh(geo, shell); skin.layers.enable(2); skin.renderOrder = .5; g.add(skin, b); continue;
      }
      if (s.mat === 'intake' || s.mat === 'duct') planarUV(geo, 2, 1, 1);
      if (s.mat === 'disc') planarUV(geo, 0, 1, 2.5, .5);
      if (s.mat === 'lampBack') planarUV(geo, 2, 1, 1 / .42, -.52 / .42, 1 / .21, -.59 / .21);
      if (s.mat === 'tail') planarUV(geo, 2, 1, 1 / .006);
      if (s.mat === 'tyre') tyreUV(geo, flip);
      const m = new THREE.Mesh(geo, M[s.mat]); m.name = s.mat;
      if (!INSIDE.has(s.mat)) m.layers.enable(2);
      m.renderOrder = { paint: -3, carbon: -3, gloss: -2, trim: -2, tyre: -1 }[s.mat] ?? 0; // outer skin first: whatever it hides is then skipped
      if (s.mat === 'glass') m.renderOrder = 1;
      if (s.mat === 'lens') m.renderOrder = 2;
      if (['drl', 'beam', 'tailLight', 'tail', 'lampBack'].includes(s.mat)) m.layers.enable(1);
      if (s.mat === 'tyre' || s.mat === 'glass') { const b = new THREE.Mesh(geo, blocker); b.layers.set(1); g.add(b); }
      g.add(m);
    }
    g.scale.setScalar(5); // positions are stored as snorm16 over 5 m
    return g;
  };

  // Everything on the springs moves together; the wheels stay on the floor
  const [xf, xr, y] = head.axles, sprung = new THREE.Group(), unsprung = new THREE.Group(), wheels = [];
  const near = build([...head.body, ...head.lining]), far = near.clone(true); far.scale.z = -5; sprung.add(near, far, build(head.single));
  const cabinHalf = build(head.cabin), cabinFar = cabinHalf.clone(true); cabinFar.scale.z = -5; sprung.add(cabinHalf, cabinFar, build(head.dash));
  const cap = new THREE.CircleGeometry(.0305, 40), badge = new THREE.MeshPhysicalMaterial({ map: roundelMap(small ? 256 : 512), roughness: .25, clearcoat: 1, clearcoatRoughness: .03 });
  const chrome = map => new THREE.MeshStandardMaterial({ map, transparent: true, roughness: .2, metalness: .6, side: THREE.DoubleSide }), mark = new THREE.PlaneGeometry(.066, .066 * 180 / 460), word = chrome(mBadge('M', 460));
  for (const s of [1, -1]) for (const [x, z] of [[xf, .806], [xr, .812]]) {
    const wheel = build(head.wheel, s < 0), brake = build(head.brake), hub = new THREE.Mesh(cap, badge);
    wheel.position.set(x, y, z * s); brake.position.set(x, y, (z - .035) * s); brake.rotation.z = x === xf ? 0 : Math.PI;
    if (s < 0) { wheel.scale.z = -5; brake.scale.z = -5; hub.rotation.y = Math.PI; }
    const logo = new THREE.Mesh(mark, word), out = x === xf ? 1 : -1; logo.position.set(x + .168 * out, y, (z + .0163) * s); logo.rotation.set(0, s < 0 ? Math.PI : 0, Math.PI / 2 * out * s);
    hub.position.set(x, y, (z + .0878) * s); unsprung.add(wheel, brake, hub, logo); if (s > 0) wheels.push({ wheel, hub });
  }

  // Badges, once each so the lettering is never mirrored
  const { bonnet, boot, letters, plate, rings, seg, small: marks } = head.badges;
  const sheet = ({ p, n }, cols, rows, uv, mat, ring) => {
    const g = new THREE.BufferGeometry(), I = [];
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = j * (cols + 1) + i, b = a + cols + 1; ring ? I.push(a, b, a + 1, a + 1, b, b + 1) : I.push(a, a + 1, b, b, a + 1, b + 1); }
    g.setIndex(I); sprung.add(new THREE.Mesh(g, mat));
  };
  const round = rings.flatMap(r => Array.from({ length: seg + 1 }, (_, i) => { const a = i / seg * Math.PI * 2; return [.5 + .5 * r * Math.cos(a), .5 + .5 * r * Math.sin(a)]; }).flat());
  sheet(bonnet, seg, rings.length - 1, round, badge, true); sheet(boot, seg, rings.length - 1, round, badge, true);
  const cells = ({ cols, rows }) => Array.from({ length: (cols + 1) * (rows + 1) }, (_, k) => [k % (cols + 1) / cols, Math.floor(k / (cols + 1)) / rows]).flat();
  sheet(letters, letters.cols, letters.rows, cells(letters), chrome(lettersMap()));
  const m8 = chrome(mBadge('M8', 600)); for (const g of marks) sheet(g, g.cols, g.rows, cells(g), m8);
  const tag = new THREE.Mesh(new THREE.PlaneGeometry(plate[2] - .012, plate[3] - .012), new THREE.MeshStandardMaterial({ map: plateMap(), roughness: .35 }));
  tag.position.set(plate[0] + .0012, plate[1], 0); tag.rotation.y = Math.PI / 2; sprung.add(tag);

  // Displays, the wheel's roundel and the M8 plates in the seats. All of them face the rear, tilted by a.
  const { cluster, screen, climate, wheel: boss, seat } = head.inside, face = ({ p, a, w, h, yaw = 0 }, mat, geo = new THREE.PlaneGeometry(w, h)) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(...p); m.rotation.order = 'YXZ'; m.rotation.set(-a, Math.PI / 2 - yaw, 0); sprung.add(m); return m;
  };
  const glow = (map, power) => { const m = new THREE.MeshStandardMaterial({ color: 0x050607, roughness: .12, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: power }); return m; };
  // Everything printed: symbols on keys, badges, lettering. One mesh.
  const names = head.inside.labels, { map: sheetMap, at: where } = inkSheet([...new Set(names.map(l => l.t))]), ip = [], iN = [], iu = [], ii = [];
  names.forEach(({ t, h, p, r, u }, i) => {
    const [x0, y0, x1, y1, k] = where[t], H = h / 2, W = H * k, n = [r[1] * u[2] - r[2] * u[1], r[2] * u[0] - r[0] * u[2], r[0] * u[1] - r[1] * u[0]];
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { ip.push(...p.map((c, j) => c + r[j] * a * W + u[j] * b * H)); iN.push(...n); iu.push(a < 0 ? x0 : x1, b < 0 ? y0 : y1); }
    ii.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  });
  const ink = new THREE.MeshStandardMaterial({ map: sheetMap, transparent: true, depthWrite: false, roughness: .55, emissive: 0xffffff, emissiveMap: sheetMap, emissiveIntensity: .1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), ig = new THREE.BufferGeometry();
  ig.setAttribute('position', new THREE.Float32BufferAttribute(ip, 3)); ig.setAttribute('normal', new THREE.Float32BufferAttribute(iN, 3)); ig.setAttribute('uv', new THREE.Float32BufferAttribute(iu, 2)); ig.setIndex(ii);
  const printed = new THREE.Mesh(ig, ink); printed.renderOrder = .6; sprung.add(printed);
  M.screens = [glow(clusterMap(), 1.1), glow(screenMap(), 1.0), glow(climateMap(), .7)];
  // The badges inside catch the cabin's own light after dark
  const lit = (m, o) => { m = m.clone(); m.emissive.set(0xffffff); m.emissiveMap = m.map; return Object.assign(m, o); }, sewn = lit(m8, { metalness: 0, roughness: .6 }), hubcap = lit(badge, {}), glassy = M.mirrorIn.color.clone();
  M.cabinLights = n => { sewn.emissiveIntensity = .28 * n; hubcap.emissiveIntensity = .16 * n; M.mirrorIn.color.copy(glassy).multiplyScalar(1 - .72 * n); M.led.emissiveIntensity = .6 + 2.6 * n; M.lamp.emissiveIntensity = .12 + 1.5 * n; ink.emissiveIntensity = .10 + .55 * n; M.screens.forEach((m, i) => { m.emissiveIntensity = [1.1, 1, .7][i] * (1 - .35 * n); }); };
  face(cluster, M.screens[0]); face(screen, M.screens[1]); face(climate, M.screens[2]); face(boss, hubcap, new THREE.CircleGeometry(boss.r, 40));
  for (const s of [1, -1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(seat.w, seat.w * 180 / 600), sewn); m.position.set(seat.p[0] - .003, seat.p[1] + .002, seat.p[2] * s); m.rotation.order = 'YXZ'; m.rotation.set(-seat.a, -Math.PI / 2, 0); sprung.add(m); }

  // Centre the length on the origin; the car faces -x.
  const group = new THREE.Group(); group.add(sprung, unsprung);
  sprung.position.x = unsprung.position.x = -2.4335;
  const spot = p => new THREE.Vector3(p[0] - 2.4335, p[1], p[2]);
  return { group, sprung, wheels, materials: M, lamps: head.lamps.map(spot), tail: spot(head.tails[0]), exhaust: new THREE.Vector3(2.43, .312, .684) };
}

function planarUV(geo, a, b, k, o = 0, kb = k, ob = o) {
  const p = geo.attributes.position, get = ['getX', 'getY', 'getZ'], uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = p[get[a]](i) * 5 * k + o; uv[i * 2 + 1] = p[get[b]](i) * 5 * kb + ob; }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** Round the tyre in u; v runs up the sidewall for the first half and across the tread for the second. */
function tyreUV(geo, flip) {
  const p = geo.attributes.position, I = geo.index, uv = new Float32Array(p.count * 2);
  for (let t = 0; t < I.count; t += 3) {
    const v = [I.getX(t), I.getX(t + 1), I.getX(t + 2)], q = v.map(i => [p.getX(i) * 5, p.getY(i) * 5, p.getZ(i) * 5]);
    const r = q.map(a => Math.hypot(a[0], a[1])), a = q.map(c => Math.atan2(c[1], c[0]) / (Math.PI * 2)), wrap = Math.max(...a) - Math.min(...a) > .5;
    const tread = (r[0] + r[1] + r[2]) / 3 > .3425;
    v.forEach((i, k) => {
      uv[i * 2] = (wrap && a[k] < 0 ? a[k] + 1 : a[k]) * (flip ? -1 : 1);
      uv[i * 2 + 1] = tread ? .5 + Math.min(1, Math.max(0, (q[k][2] + .105) / .21)) * .5 : Math.min(1, (r[k] - .258) / .092) * .5;
    });
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
