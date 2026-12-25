// The car rolls in: its near wheels spin, smear with their own speed, and coast to a stop.
// Each rim is photographed once, then that picture is turned and blurred along the turn. The real rims take over at rest.
import * as THREE from 'three';

export function createCoast(renderer, scene, wheels, stop) {
  const R = .262, rt = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const turning = wheels.map(({ wheel, hub }) => [hub, ...wheel.children.filter(c => ['rim', 'face', 'steel'].includes(c.name))]), at = new THREE.Vector3(), box = new THREE.Scene(), cam = new THREE.OrthographicCamera(-R, R, R, -R, .1, 2);
  wheels[0].wheel.getWorldPosition(at); cam.position.set(at.x, at.y, at.z + 1); box.environment = scene.environment;
  const homes = turning[0].map(o => { const h = o.parent; o.updateWorldMatrix(true, false); const m = o.matrixWorld.clone(), c = o.clone(); c.matrixAutoUpdate = false; c.matrix.copy(m); box.add(c); return h; });
  if (homes.length) { renderer.setRenderTarget(rt); renderer.clear(); renderer.render(box, cam); renderer.setRenderTarget(null); }
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { rim: { value: rt.texture }, angle: { value: 0 }, smear: { value: 0 }, power: { value: 1 } },
    vertexShader: 'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform sampler2D rim;uniform float angle,smear,power;varying vec2 u;
      void main(){float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));vec4 c=vec4(0.);
        for(int i=0;i<16;i++){float a=angle+smear*((float(i)+j)/16.-.5),s=sin(a),k=cos(a);c+=texture2D(rim,vec2(u.x*k+u.y*s,u.y*k-u.x*s)*.5+.5);}
        c/=16.;gl_FragColor=vec4(c.rgb/max(c.a,.001)*power,c.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const discs = wheels.map(({ wheel }) => { const d = new THREE.Mesh(new THREE.CircleGeometry(.2555 , 72), mat), p = d.geometry.attributes.uv; for (let i = 0; i < p.count; i++) p.setXY(i, (p.getX(i) - .5) * .2555 / R + .5, (p.getY(i) - .5) * .2555 / R + .5); wheel.getWorldPosition(d.position); d.position.z += .1192; d.renderOrder = .8; d.layers.enable(2); scene.add(d); return d; });
  const show = v => turning.flat().forEach(o => { o.visible = v; });
  show(false); let done = false;
  return {
    /** t: seconds since the car appeared. */
    at(t) {
      if (done) return;
      if (t >= stop) { done = true; show(true); discs.forEach(d => { scene.remove(d); d.geometry.dispose(); }); mat.dispose(); rt.dispose(); return; }
      const left = stop - t, k = 9; mat.uniforms.angle.value = -k * left ** 2.4; mat.uniforms.smear.value = Math.min(1.1, k * 2.4 * left ** 1.4 * .022); mat.uniforms.power.value = scene.environmentIntensity;
    },
  };
}
