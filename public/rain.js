// La pluie, dessinée en une seule fois par la carte graphique.
import * as THREE from "three";

const RECTS = 20;
/** Pluie : des traits fins autour du point regardé. Elle ne tombe pas dans les salles, seulement dans le patio et dehors. */
export function createRain(scene, { count = 5200 } = {}) {
  const pos = new Float32Array(count * 6), end = new Float32Array(count * 2), rnd = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const p = [Math.random(), Math.random(), Math.random()], r = Math.random();
    for (const k of [0, 1]) pos.set(p, (i * 2 + k) * 3), (end[i * 2 + k] = k), (rnd[i * 2 + k] = r);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("end", new THREE.BufferAttribute(end, 1));
  geo.setAttribute("rnd", new THREE.BufferAttribute(rnd, 1));
  const uniforms = {
    time: { value: 0 }, power: { value: 0 }, box: { value: new THREE.Vector3(120, 60, 120) }, centre: { value: new THREE.Vector3() }, color: { value: new THREE.Color(0xdfe9ef) },
    rects: { value: Array.from({ length: RECTS }, () => new THREE.Vector4()) }, roof: { value: 0 }, n: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, uniforms,
    vertexShader: `attribute float end; attribute float rnd; uniform float time; uniform vec3 box; uniform vec3 centre; uniform float power; varying vec3 vPos; varying float vA;
      void main(){ vec3 p = position * box; float speed = 26.0 + rnd * 12.0;
        p.y = mod(p.y - time * speed, box.y) + centre.y;
        p.xz = mod(p.xz - centre.xz, box.xz) - box.xz * 0.5 + centre.xz;
        p += end * vec3(0.12, 0.9 + rnd * 0.7, 0.0);
        vPos = p; vA = step(rnd, power) * (0.16 + 0.26 * end);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform vec3 color; uniform vec4 rects[${RECTS}]; uniform int n; uniform float roof; varying vec3 vPos; varying float vA;
      void main(){ if (vA <= 0.0) discard;
        if (vPos.y < roof) for (int i = 0; i < ${RECTS}; i++) { if (i >= n) break; vec4 r = rects[i];
          if (vPos.x > r.x && vPos.x < r.z && vPos.z > r.y && vPos.z < r.w) discard; }
        gl_FragColor = vec4(color, vA); }`,
  });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  lines.visible = false;
  lines.renderOrder = 5;
  lines.userData.live = true;
  scene.add(lines);
  return {
    /** Salles à garder au sec : [{ x0, z0, x1, z1 }], sous la hauteur roof. */
    setRooms(rooms, roof) {
      uniforms.n.value = Math.min(RECTS, rooms.length);
      rooms.slice(0, RECTS).forEach((r, i) => uniforms.rects.value[i].set(r.x0, r.z0, r.x1, r.z1));
      uniforms.roof.value = roof;
    },
    tick(t, power, centre, span, light) {
      lines.visible = power > 0.01;
      if (!lines.visible) return;
      uniforms.time.value = t % 4096;
      uniforms.power.value = power;
      uniforms.box.value.set(span, 60, span);
      uniforms.centre.value.copy(centre);
      uniforms.color.value.setRGB(0.5, 0.58, 0.66).lerp(new THREE.Color(0.93, 0.96, 0.98), light);
    },
  };
}
