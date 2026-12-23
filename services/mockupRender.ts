// Realistic mockups: renders a design onto a blank product photo using a mockup template (doc 04 §4.4, F-21/F-22).
//
// Steps, per output pixel inside the template's quad:
//   1. Displacement map (optional) nudges the sample point so the design follows folds or a mug's curve.
//   2. A perspective transform maps the point back into the artwork (fitted inside the quad, aspect kept).
//   3. Mask (optional) cuts the design to the printable pixels.
//   4. Shading: the shading layer, or by default the photo's own light and shadow, is multiplied in;
//      the highlight layer (optional) is screened on top, so the print looks printed on, not pasted on.
// Results are cached on disk by template + artwork, so each pair is rendered once.
import type { PodModels } from "../models/pod";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import sharp from "sharp";
import { productImagePath } from "../utils/productImages";
import { ROOT } from "../utils/paths";

const RENDER_VERSION = 2; // bump to invalidate cached renders after changing this file
const MAX_SIDE = 1600; // renders are capped to this on the long side
const CACHE_DIR = path.join(ROOT, "private", "renders");

type Point = [number, number];
type Quad = [Point, Point, Point, Point]; // TL, TR, BR, BL
export interface Box { x: number; y: number; w: number; h: number }
interface Raster { data: Buffer; width: number; height: number }
export interface RenderInput { template: any; artFile: string; box?: Box | string | null }

const parseJson = (v: any) => (typeof v === "string" ? JSON.parse(v) : v) || null;

// Homography taking the unit square (0,0)(1,0)(1,1)(0,1) to quad p0..p3 (TL, TR, BR, BL).
const squareToQuad = ([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]: Quad): number[] => {
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  let g = 0, h = 0;
  if (dx3 !== 0 || dy3 !== 0) {
    const den = dx1 * dy2 - dx2 * dy1;
    g = (dx3 * dy2 - dx2 * dy3) / den;
    h = (dx1 * dy3 - dx3 * dy1) / den;
  }
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
};
const invert3 = ([a, b, c, d, e, f, g, h, i]: number[]): number[] => {
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, -(a * f - c * d) / det, C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
};

const readRaw = async (input: string, width?: number, height?: number, blur = 0): Promise<Raster> => {
  let img = sharp(input).rotate();
  if (width) img = img.resize(width, height, { fit: "fill" });
  if (blur) img = img.blur(blur);
  const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
};

// Default quad: the print area box (fractions of the photo) scaled to pixels.
const quadFromBox = (box: Box, width: number, height: number): Quad => {
  const x0 = box.x * width, y0 = box.y * height, x1 = (box.x + box.w) * width, y1 = (box.y + box.h) * height;
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
};

const imageSize = async (file: string) => {
  const meta = await sharp(file).rotate().metadata();
  const swap = (meta.orientation || 1) >= 5;
  return { width: swap ? meta.height : meta.width, height: swap ? meta.width : meta.height };
};

// template: MockupTemplate row (or plain object); artFile: path to the design image; box: fallback print area { x, y, w, h }.
const render = async ({ template, artFile, box }: RenderInput): Promise<Buffer> => {
  const baseFile = productImagePath(template.baseImageKey);
  if (!baseFile) throw Object.assign(new Error("Template has no base photo"), { status: 404 });
  const size = await imageSize(baseFile);
  const scale = Math.min(1, MAX_SIDE / Math.max(size.width, size.height));
  const W = Math.round(size.width * scale), H = Math.round(size.height * scale);

  let quad: Quad | null = parseJson(template.quad);
  if (!quad && box) quad = quadFromBox(parseJson(box), size.width, size.height);
  if (!quad) throw Object.assign(new Error("Template has no print quad and the style has no print area"), { status: 400 });
  const corners = quad.map(([x, y]) => [x * scale, y * scale]) as Quad;

  const layer = async (key: string | null | undefined) => { const f = productImagePath(key); return f ? readRaw(f, W, H) : null; };
  // Soft copy of the photo for default shading: broad light and shadow, without grain or fine texture.
  const [base, art, mask, disp, shade, light, soft] = await Promise.all([
    readRaw(baseFile, W, H), readRaw(artFile), layer(template.maskKey), layer(template.displacementKey), layer(template.shadingKey), layer(template.highlightKey),
    template.shadingKey ? null : readRaw(baseFile, W, H, Math.max(2, W / 250)),
  ]);

  // Fit the artwork inside the quad (contain), in unit-square coordinates.
  const edge = (a: number, b: number) => Math.hypot(corners[b][0] - corners[a][0], corners[b][1] - corners[a][1]);
  const quadAspect = (edge(0, 1) + edge(3, 2)) / (edge(0, 3) + edge(1, 2));
  const artAspect = art.width / art.height;
  let uw = 1, vh = 1;
  if (artAspect > quadAspect) vh = quadAspect / artAspect; else uw = artAspect / quadAspect;
  const u0 = (1 - uw) / 2, v0 = (1 - vh) / 2;

  const inv = invert3(squareToQuad(corners));
  const strength = Number(template.displacementStrength || 0) * scale;
  const lum = (d: Buffer, i: number) => (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);

  const xs = corners.map((p) => p[0]), ys = corners.map((p) => p[1]);
  const pad = Math.ceil(Math.abs(strength)) + 1;
  const bx0 = Math.max(0, Math.floor(Math.min(...xs)) - pad), bx1 = Math.min(W - 1, Math.ceil(Math.max(...xs)) + pad);
  const by0 = Math.max(0, Math.floor(Math.min(...ys)) - pad), by1 = Math.min(H - 1, Math.ceil(Math.max(...ys)) + pad);

  // Reference brightness of the print area, so default shading keeps the design's own colours on average.
  const softData = soft ? soft.data : base.data; // soft is only skipped when the template has its own shading layer
  let ref = 0, n = 0;
  if (!shade) {
    for (let y = by0; y <= by1; y += 2) for (let x = bx0; x <= bx1; x += 2) { ref += lum(softData, (y * W + x) * 4); n += 1; }
    ref = Math.max(1, n ? ref / n : 255);
  }

  const out = base.data; // composited in place
  const aw = art.width, ah = art.height, ad = art.data;
  const sample = (fx: number, fy: number, c: number[]) => { // bilinear, transparent outside
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    const px = (x: number, y: number) => (x < 0 || y < 0 || x >= aw || y >= ah ? null : (y * aw + x) * 4);
    let r = 0, g = 0, b = 0, a = 0;
    for (const [x, y, w] of [[x0, y0, (1 - tx) * (1 - ty)], [x0 + 1, y0, tx * (1 - ty)], [x0, y0 + 1, (1 - tx) * ty], [x0 + 1, y0 + 1, tx * ty]]) {
      const i = px(x, y);
      if (i === null || w === 0) continue;
      const wa = w * ad[i + 3];
      r += ad[i] * wa; g += ad[i + 1] * wa; b += ad[i + 2] * wa; a += wa;
    }
    if (a <= 0) return false;
    c[0] = r / a; c[1] = g / a; c[2] = b / a; c[3] = a / 255;
    return true;
  };

  const c = [0, 0, 0, 0];
  for (let y = by0; y <= by1; y++) {
    for (let x = bx0; x <= bx1; x++) {
      const i = (y * W + x) * 4;
      let sx = x + 0.5, sy = y + 0.5;
      if (disp && strength) { sx += ((disp.data[i] - 128) / 128) * strength; sy += ((disp.data[i + 1] - 128) / 128) * strength; }
      const w = inv[6] * sx + inv[7] * sy + inv[8];
      const u = (inv[0] * sx + inv[1] * sy + inv[2]) / w, v = (inv[3] * sx + inv[4] * sy + inv[5]) / w;
      const au = (u - u0) / uw, av = (v - v0) / vh;
      if (au < -0.01 || au > 1.01 || av < -0.01 || av > 1.01) continue;
      if (!sample(au * aw - 0.5, av * ah - 0.5, c)) continue;
      let alpha = c[3];
      if (mask) alpha *= lum(mask.data, i) / 255;
      if (alpha <= 0) continue;
      // Default shading: darken or lighten by how far the soft photo is from the print area's average
      // (difference, not ratio, so dark products don't amplify noise), plus the photo's sharp glare on top.
      let shadeF: number, glare = 0;
      if (shade) shadeF = lum(shade.data, i) / 255;
      else {
        const ls = lum(softData, i);
        shadeF = Math.min(1.12, Math.max(0.6, 1 + (ls - ref) / 255));
        glare = Math.min(0.85, Math.max(0, (lum(out, i) - Math.max(ref, ls) - 35) / 160));
      }
      for (let k = 0; k < 3; k++) {
        let v2 = Math.min(255, c[k] * shadeF);
        if (glare) v2 += (255 - v2) * glare;
        if (light) { const l = light.data[i + k]; v2 = 255 - ((255 - v2) * (255 - l)) / 255; }
        out[i + k] = out[i + k] * (1 - alpha) + v2 * alpha;
      }
    }
  }
  return sharp(out, { raw: { width: W, height: H, channels: 4 } }).removeAlpha().jpeg({ quality: 88, mozjpeg: true }).toBuffer();
};

// Cached render: returns the file path of the JPEG for this template + artwork.
const renderCached = async ({ template, artFile, artId, box }: RenderInput & { artId: string | number }): Promise<string> => {
  const hash = crypto.createHash("sha1").update(JSON.stringify([RENDER_VERSION, template.mockupTemplateId, template.baseImageKey, artId, template.quad ? null : box || null])).digest("hex");
  const file = path.join(CACHE_DIR, `${hash}.jpg`);
  if (fs.existsSync(file)) return file;
  const buf = await render({ template, artFile, box });
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(`${file}.tmp`, buf);
  fs.renameSync(`${file}.tmp`, file);
  return file;
};

// A test card artwork (grid with a circle), for previewing a template without a design.
const testArt = async (): Promise<string> => {
  const file = path.join(CACHE_DIR, "test-art.png");
  if (fs.existsSync(file)) return file;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800"><defs><pattern id="g" width="100" height="100" patternUnits="userSpaceOnUse"><rect width="100" height="100" fill="#f4c2cc"/><rect width="50" height="50" fill="#b9506e"/><rect x="50" y="50" width="50" height="50" fill="#b9506e"/></pattern></defs><rect width="800" height="800" fill="url(#g)"/><circle cx="400" cy="400" r="220" fill="#1f4d36" stroke="#fff" stroke-width="16"/><text x="400" y="430" font-family="sans-serif" font-size="90" font-weight="bold" fill="#fff" text-anchor="middle">TEST</text></svg>`;
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  await sharp(Buffer.from(svg)).png().toFile(file);
  return file;
};

// Fills a template's blanks from the product: base photo = the colour's photo (else the style's main photo),
// print box = the style's print area for that view (used when the template has no quad of its own).
const templateInputs = async (m: PodModels, template: any): Promise<{ template: any; box: Box | null }> => {
  const t = typeof template.get === "function" ? template.get({ plain: true }) : { ...template };
  if (!t.baseImageKey) {
    const colour = await m.StyleColour.findByPk(t.styleColourId, { attributes: ["imageKey"] });
    const style = await m.ProductStyle.findByPk(t.productStyleId, { attributes: ["imageKey"] });
    t.baseImageKey = colour?.imageKey || style?.imageKey || null;
  }
  const area = await m.PrintArea.findOne({ where: { productStyleId: t.productStyleId, view: t.view, isRemoved: false }, attributes: ["defaultBox"] });
  return { template: t, box: area ? parseJson(area.defaultBox) : null };
};

export { templateInputs, render, renderCached, testArt, quadFromBox, imageSize };
