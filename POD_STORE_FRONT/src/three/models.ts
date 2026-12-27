// The three products as 3D models, measured from their photos, with a design printed where the real print goes.
// Each stands around the origin with its front to +z and is about 2.4 high.
import * as THREE from "three";

const loader = new THREE.TextureLoader();
const kept = new Map<string, Promise<THREE.Texture>>();
export const loadTexture = (src: string) => {
  if (!kept.has(src)) {
    kept.set(src, loader.loadAsync(src).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }));
    kept.get(src)!.catch(() => kept.delete(src));
  }
  return kept.get(src)!;
};

const shape = (t: THREE.Texture) => { const { width, height } = t.image as HTMLImageElement; return width / height; };

/** Takes a model off the stage and frees it. */
export const discard = (g: THREE.Object3D) => { g.removeFromParent(); g.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); o.material.dispose(); } }); };

/** Glazed mug: body turned on a lathe, a bent handle on its right, the print wrapped on the front. */
export async function buildMug(hex: string, art: string): Promise<THREE.Group> {
  const map = await loadTexture(art);
  const g = new THREE.Group();
  const glaze = { roughness: 0.22, clearcoat: 0.7, clearcoatRoughness: 0.08 };
  const body = new THREE.MeshPhysicalMaterial({ color: hex, side: THREE.DoubleSide, ...glaze });
  const profile = [[0, -1.08], [0.78, -1.08], [0.87, -1], [0.9, 1.15], [0.915, 1.205], [0.95, 1.225], [0.985, 1.205], [1, 1.15], [1, -1.08], [0.985, -1.16], [0.93, -1.215], [0.84, -1.225], [0, -1.2]];
  g.add(new THREE.Mesh(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 96), body));
  const bend = new THREE.CatmullRomCurve3([[0.93, 0.74], [1.2, 0.82], [1.55, 0.68], [1.76, 0.3], [1.76, -0.14], [1.58, -0.56], [1.27, -0.8], [0.93, -0.8]].map(([x, y]) => new THREE.Vector3(x, y, 0)));
  const handle = new THREE.TubeGeometry(bend, 72, 0.115, 20);
  handle.scale(1, 1, 1.45);
  g.add(new THREE.Mesh(handle, body));
  // The print area is 200 × 85 mm; a wider picture gets lower, not longer.
  const h = Math.min(1.72, (1.72 * 200) / 85 / shape(map));
  const angle = h * shape(map);
  const print = new THREE.Mesh(new THREE.CylinderGeometry(1.004, 1.004, h, 48, 1, true, -angle / 2, angle), new THREE.MeshPhysicalMaterial({ map, transparent: true, depthWrite: false, ...glaze }));
  print.position.y = -0.06;
  g.add(print);
  return g;
}

/** Framed print: four sides cut as one, paper behind. */
export async function buildFrame(hex: string, art: string): Promise<THREE.Group> {
  const map = await loadTexture(art);
  const g = new THREE.Group();
  const [w, h, side] = [0.76, 1.36, 0.155];
  const wood = new THREE.Shape([[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) => new THREE.Vector2(x, y)));
  wood.holes.push(new THREE.Path([[-w + side, -h + side], [-w + side, h - side], [w - side, h - side], [w - side, -h + side]].map(([x, y]) => new THREE.Vector2(x, y))));
  const cut = new THREE.ExtrudeGeometry(wood, { depth: 0.15, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 });
  cut.translate(0, 0, -0.075);
  g.add(new THREE.Mesh(cut, new THREE.MeshStandardMaterial({ color: hex, roughness: 0.42 })));
  const paper = new THREE.Mesh(new THREE.BoxGeometry((w - side) * 2.04, (h - side) * 2.02, 0.04), new THREE.MeshStandardMaterial({ color: "#fffdf8", roughness: 0.9 }));
  paper.position.z = -0.03;
  g.add(paper);
  const pw = Math.min(1.02, 2.2 * shape(map)); // a very tall picture stays on the paper
  const print = new THREE.Mesh(new THREE.PlaneGeometry(pw, pw / shape(map)), new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 0.9 }));
  print.position.z = -0.008;
  g.add(print);
  return g;
}

/** T-shirt: the outline and folds of the real shirt photo, filled out with a height map, front and back. The print follows the cloth. */
export async function buildShirt(hex: string, art: string, box: { x: number; y: number; w: number; h: number }): Promise<THREE.Group> {
  const [cloth, puff, design] = await Promise.all([loadTexture("/models/shirt.webp"), loadTexture("/models/shirt-height.png"), loadTexture(art)]);
  const N = 256;
  const c = Object.assign(document.createElement("canvas"), { width: N, height: N });
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(puff.image as HTMLImageElement, 0, 0, N, N);
  const depth = ctx.getImageData(0, 0, N, N).data;
  const S = 2.75;
  const front = new THREE.PlaneGeometry(S, S, 96, 96);
  const [at, uv] = [front.attributes.position, front.attributes.uv];
  for (let i = 0; i < at.count; i++) {
    const [x, y] = [Math.min(N - 1, Math.round(uv.getX(i) * (N - 1))), Math.min(N - 1, Math.round((1 - uv.getY(i)) * (N - 1)))];
    at.setZ(i, (depth[(y * N + x) * 4] / 255) * 0.34);
  }
  front.computeVertexNormals();
  const back = front.clone().scale(1, 1, -1);

  const sheet = Object.assign(document.createElement("canvas"), { width: 1400, height: 1400 });
  const image = design.image as HTMLImageElement;
  const fit = Math.min((box.w * 1400) / image.width, (box.h * 1400) / image.height);
  const [dw, dh] = [image.width * fit, image.height * fit];
  sheet.getContext("2d")!.drawImage(image, (box.x + box.w / 2) * 1400 - dw / 2, (box.y + box.h / 2) * 1400 - dh / 2, dw, dh);
  const map = new THREE.CanvasTexture(sheet);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const cotton = new THREE.MeshStandardMaterial({ map: cloth, color: hex, roughness: 0.92, side: THREE.DoubleSide, alphaTest: 0.5, alphaToCoverage: true });
  const g = new THREE.Group();
  g.add(new THREE.Mesh(front, cotton), new THREE.Mesh(back, cotton));
  const print = new THREE.Mesh(front.clone(), new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 0.85 }));
  print.position.z = 0.006;
  g.add(print);
  return g;
}
