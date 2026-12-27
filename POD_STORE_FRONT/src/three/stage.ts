// What every 3D view on the store shares: a clear canvas, soft studio light, and a loop that rests while the view is off screen.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

export interface Stage {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  /** begins the loop, once the scene is filled */
  start: (frame: (seconds: number, step: number) => void, onSize: (w: number, h: number) => void) => void;
  /** draws again; needed only when the loop is not running */
  draw: () => void;
  dispose: () => void;
}

export const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Throws when the browser has no WebGL; the caller then keeps its still picture. */
export function createStage(canvas: HTMLCanvasElement): Stage {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
  const room = new RoomEnvironment();
  const light = new THREE.PMREMGenerator(renderer);
  const env = light.fromScene(room, 0.03);
  scene.environment = env.texture;
  light.dispose();

  let frame: (seconds: number, step: number) => void = () => {};
  let onSize: (w: number, h: number) => void = () => {};
  let last = 0;
  let clock = 0;
  const step = (now: number) => {
    const passed = Math.min(0.05, last ? (now - last) / 1000 : 0);
    last = now;
    clock += passed;
    frame(clock, passed);
    renderer.render(scene, camera);
  };
  const draw = () => { frame(clock, 0); renderer.render(scene, camera); };

  const size = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, w > 900 ? 1.5 : 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    onSize(w, h);
    camera.updateProjectionMatrix();
    draw();
  };
  const sizes = new ResizeObserver(size);
  const seen = new IntersectionObserver((all) => { last = 0; renderer.setAnimationLoop(all[all.length - 1].isIntersecting && !calm() ? step : null); });

  return {
    scene, camera, renderer, draw,
    start(f, s) { frame = f; onSize = s; size(); sizes.observe(canvas); seen.observe(canvas); },
    dispose: () => {
      seen.disconnect();
      sizes.disconnect();
      renderer.setAnimationLoop(null);
      scene.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.Points) { o.geometry.dispose(); [o.material].flat().forEach((m: THREE.Material) => m.dispose()); } });
      env.dispose();
      room.dispose();
      renderer.dispose();
    },
  };
}

/** Turning by hand: follow the pointer, keep a little speed when let go, then ease back to the resting side. */
export function createTurn(el: HTMLElement, onMove: () => void) {
  let held = 0;
  let speed = 0;
  let from = 0;
  let down = false;
  const start = (e: PointerEvent) => { down = true; from = e.clientX; speed = 0; el.setPointerCapture(e.pointerId); };
  const move = (e: PointerEvent) => {
    if (!down) return;
    speed = (e.clientX - from) * 0.011;
    held += speed;
    from = e.clientX;
    onMove();
  };
  const end = () => { down = false; };
  el.addEventListener("pointerdown", start);
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
  return {
    /** the angle added by hand, moved on by one frame */
    angle(step: number) {
      if (!down && step) {
        held += speed;
        speed *= 0.94;
        const home = Math.round(held / (Math.PI * 2)) * Math.PI * 2;
        if (Math.abs(speed) < 0.004) held += (home - held) * Math.min(1, step * 1.6);
      }
      return held;
    },
    get busy() { return down || Math.abs(speed) > 0.004; },
    dispose() {
      el.removeEventListener("pointerdown", start);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", end);
      el.removeEventListener("pointercancel", end);
    },
  };
}
