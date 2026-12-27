// The home hero in 3D, drawn over the room photo: one unit is one pixel, so the mug lands exactly where the still picture of it stood.
import * as THREE from "three";
import { buildMug, discard } from "./models";
import { calm, createStage, createTurn } from "./stage";

const REST = -0.3; // the side the mug shows when nobody turns it: print in front, handle in view

// A comet of light that runs round the ring: bright at its head, with a soft tail.
const ringMaterial = (strength: number, offset: number) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
  uniforms: { time: { value: 0 }, grow: { value: 0 }, strength: { value: strength }, offset: { value: offset } },
  vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `varying vec2 vUv; uniform float time, grow, strength, offset;
    void main() {
      float tail = pow(fract(vUv.x - time * 0.14 + offset), 2.6);
      vec3 colour = mix(vec3(1.0, 0.36, 0.55), vec3(1.0, 0.93, 0.95), tail);
      gl_FragColor = vec4(colour, strength * (0.3 + 0.7 * tail) * step(vUv.x, grow));
    }`,
});

export interface HeroMug { hex: string; art: string }

export async function startHero(canvas: HTMLCanvasElement, place: HTMLElement, section: HTMLElement, shade: HTMLElement, first: HeroMug) {
  const still = calm();
  let mug = await buildMug(first.hex, first.art).catch(() => buildMug(first.hex, "/brand/lotus.png"));
  let swapped = -9; // when another mug took its place; it turns in from the side

  const holder = new THREE.Group(); // where the mug floats; the light goes round this, not round the turning mug
  const tilt = new THREE.Group();
  tilt.add(mug);
  holder.add(tilt);

  const rings: THREE.ShaderMaterial[] = [];
  const orbit = new THREE.Group();
  orbit.rotation.set(0.34, 0, 0.2);
  for (const [radius, y, offset, tubes] of [[1.95, -0.35, 0, [[0.014, 1], [0.045, 0.32], [0.1, 0.13]]], [1.62, -0.78, 0.45, [[0.008, 0.75], [0.03, 0.2]]]] as [number, number, number, [number, number][]][]) {
    for (const [thick, strength] of tubes) {
      const m = ringMaterial(strength, offset);
      rings.push(m);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, thick, 10, 220), m);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = y;
      ring.renderOrder = 3;
      orbit.add(ring);
    }
  }
  holder.add(orbit);

  // Dust of light along the ring
  const count = 90;
  const spots = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 1.95 + (Math.random() - 0.5) * 0.5;
    spots.set([Math.cos(a) * r, -0.35 + (Math.random() - 0.5) * 0.55, Math.sin(a) * r], i * 3);
  }
  const dustShape = new THREE.BufferGeometry();
  dustShape.setAttribute("position", new THREE.BufferAttribute(spots, 3));
  const dust = new THREE.Points(dustShape, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { time: { value: 0 }, size: { value: 5 } },
    vertexShader: "varying float a; uniform float time, size; void main() { a = 0.5 + 0.5 * sin(time * 1.7 + position.x * 37.0 + position.z * 11.0); gl_PointSize = size * (0.4 + a); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "varying float a; void main() { float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(1.0, 0.86, 0.9, a * smoothstep(0.5, 0.05, d)); }",
  }));
  dust.renderOrder = 4;
  orbit.add(dust);

  let [w, h, unit, topGap, now, asked] = [1, 1, 1, 0, 0, 0];
  const pointer = { x: 0, y: 0 };
  const stage = createStage(canvas);
  const turn = createTurn(place, stage.draw);
  const ease = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

  const frame = (t: number, step: number) => {
    const scrolled = still ? 0 : Math.min(1, Math.max(0, window.scrollY / section.offsetHeight));
    const bob = still ? 0 : Math.sin(t * 1.05);
    now = t;
    const enter = still ? 1 : ease(t / 1.7);
    holder.position.y = topGap + (bob * 0.05 + scrolled * 0.35 - (1 - enter) * 0.25) * unit;
    mug.rotation.y = REST + (still ? 0 : Math.sin(t * 0.55) * 0.28 + scrolled * 1.5 - (1 - ease((t - swapped) / 1.1)) * 2.6) + turn.angle(step);
    tilt.rotation.z += (0.11 - pointer.x * 0.1 + bob * 0.02 - tilt.rotation.z) * (step ? 0.08 : 1);
    tilt.rotation.x += (0.13 + pointer.y * 0.22 - tilt.rotation.x) * (step ? 0.08 : 1);
    orbit.rotation.z = 0.2 + pointer.x * 0.06;
    for (const m of rings) { m.uniforms.time.value = t; m.uniforms.grow.value = still ? 1 : ease((t - 0.5) / 1.8); }
    (dust.material as THREE.ShaderMaterial).uniforms.time.value = t;
    dust.visible = still || t > 1.4;
    shade.style.transform = `scale(${1 - bob * 0.06 - scrolled * 0.3})`;
    shade.style.opacity = String(0.85 - bob * 0.15 - scrolled * 0.5);
  };

  const layout = (cw: number, ch: number) => {
    [w, h] = [cw, ch];
    const [box, spot] = [canvas.getBoundingClientRect(), place.getBoundingClientRect()];
    unit = spot.width * 0.345; // the mug's body is this wide in its photo, the rest is the handle
    holder.scale.setScalar(unit);
    holder.position.x = spot.left - box.left + unit * 1.06 - w / 2;
    topGap = h / 2 - (spot.top - box.top + spot.height / 2);
    (dust.material as THREE.ShaderMaterial).uniforms.size.value = unit * 0.045 * stage.renderer.getPixelRatio();
    stage.camera.position.z = h / 2 / Math.tan((stage.camera.fov * Math.PI) / 360);
    stage.camera.far = stage.camera.position.z * 3;
    stage.camera.near = stage.camera.position.z / 20;
  };

  const sun = new THREE.DirectionalLight("#fff1e2", 2.2);
  sun.position.set(-3, 4, 5);
  stage.scene.add(holder, sun);
  stage.start(frame, layout);

  const look = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || still) return;
    const box = canvas.getBoundingClientRect();
    pointer.x = (e.clientX - box.left) / w - 0.5;
    pointer.y = (e.clientY - box.top) / h - 0.5;
  };
  section.addEventListener("pointermove", look);
  return {
    /** Puts another mug in the same place. The last one asked for wins. */
    async show(next: HeroMug) {
      const mine = ++asked;
      const model = await buildMug(next.hex, next.art);
      if (mine !== asked) return discard(model);
      discard(mug);
      mug = model;
      tilt.add(mug);
      swapped = now;
      stage.draw();
    },
    dispose() { asked = -1; section.removeEventListener("pointermove", look); turn.dispose(); stage.dispose(); },
  };
}
