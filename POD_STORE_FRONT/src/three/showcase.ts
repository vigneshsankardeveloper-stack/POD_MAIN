// The Customize studio in 3D: the chosen product on a round stage, swaying so the print stays in view until someone turns it by hand.
import * as THREE from "three";
import type { Spot } from "@/lib/types";
import { buildFrame, buildMug, buildShirt, discard } from "./models";
import { calm, createStage, createTurn } from "./stage";

export interface Piece { type: string; hex: string; art: string; box: { x: number; y: number; w: number; h: number } | null; spot?: Spot | null }
export const HAS_MODEL = ["mug", "frame", "t-shirt"];

const FLOOR = -1.3;
const build = ({ type, hex, art, box, spot }: Piece) => (type === "mug" ? buildMug(hex, art, spot) : type === "frame" ? buildFrame(hex, art, spot) : buildShirt(hex, art, box || { x: 0.35, y: 0.25, w: 0.3, h: 0.42 }, spot));

export function startShowcase(canvas: HTMLCanvasElement) {
  const still = calm();
  let now: { model: THREE.Group; age: number; lift: number; size: number } | undefined;
  let leaving: { model: THREE.Group; age: number; size: number } | undefined;
  let asked = 0;
  let last: Piece | undefined;

  const stage = createStage(canvas);
  const turn = createTurn(canvas, stage.draw);
  const frame = (t: number, step: number) => {
    const hand = turn.angle(step);
    if (now) {
      now.age += step;
      const k = still ? 1 : 1 - (1 - Math.min(1, now.age / 0.9)) ** 4;
      now.model.rotation.y = -0.22 + (still ? 0 : Math.sin(now.age * 0.6) * 0.55) + hand - (1 - k) * 2.6;
      now.model.scale.setScalar(now.size * (0.6 + 0.4 * k));
      now.model.position.y = now.lift + (1 - k) * 0.5 + (now.lift > 0.1 && !still ? Math.sin(t * 1.2) * 0.03 : 0);
    }
    if (leaving) {
      leaving.age += step;
      leaving.model.scale.setScalar(Math.max(0.001, leaving.size * (1 - leaving.age / 0.22)));
      leaving.model.rotation.y += step * 9;
      if (leaving.age > 0.22) { discard(leaving.model); leaving = undefined; }
    }
  };
  const { scene, camera, renderer } = stage;

  renderer.shadowMap.enabled = true;
  scene.environmentIntensity = 0.62;
  const sun = new THREE.DirectionalLight("#fff3e8", 2.6);
  sun.position.set(-3.4, 5.5, 4.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 6;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -3.4, right: 3.4, top: 3.4, bottom: -3.4, near: 1, far: 16 });
  scene.add(sun);

  const stone = new THREE.MeshStandardMaterial({ color: "#eec9c4", roughness: 0.8 });
  const gold = new THREE.MeshStandardMaterial({ color: "#d9a860", roughness: 0.28, metalness: 0.9 });
  for (const [r, h, y] of [[2.1, 0.26, FLOOR - 0.13], [2.65, 0.24, FLOOR - 0.38]]) {
    const step = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 96), stone);
    step.position.y = y;
    step.receiveShadow = step.castShadow = true;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.014, 8, 128), gold);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = y + h / 2 - 0.02;
    scene.add(step, rim);
  }

  stage.start(frame, (w, h) => {
    const half = Math.tan((camera.fov * Math.PI) / 360);
    const z = Math.max(2.5 / half, 2.95 / (half * (w / h)));
    camera.position.set(0, z * 0.17, z);
    camera.lookAt(0, -0.24, 0);
  });

  return {
    async show(piece: Piece) {
      const mine = ++asked;
      // The same piece with the picture moved: only the print is drawn again, so it follows the hand.
      const again = piece.spot && last?.spot && (["type", "hex", "art"] as const).every((k) => piece[k] === last![k]) && JSON.stringify([piece.box, piece.spot.w, piece.spot.h]) === JSON.stringify([last.box, last.spot.w, last.spot.h]);
      if (again && now) { now.model.userData.paint(piece.spot); last = piece; stage.draw(); return; }
      const model = await build(piece);
      if (mine !== asked) return discard(model);
      model.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = !o.material.transparent; o.receiveShadow = true; } });
      const foot = new THREE.Box3().setFromObject(model).min.y;
      if (now) { if (leaving) discard(leaving.model); if (still) discard(now.model); else leaving = { model: now.model, age: 0, size: now.size }; }
      const size = piece.type === "mug" ? 1 : 1.16;
      last = piece;
      if (piece.spot) model.userData.paint(piece.spot);
      now = { model, age: 0, size, lift: piece.type === "t-shirt" ? 0.22 : FLOOR - foot * size };
      scene.add(model);
      stage.draw();
    },
    dispose() { asked++; turn.dispose(); stage.dispose(); },
  };
}
