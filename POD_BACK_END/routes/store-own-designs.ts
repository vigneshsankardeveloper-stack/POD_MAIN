// A shopper's own picture, to be printed on what the shop sells. No sign-in is needed until checkout.
import express, { type NextFunction, type Request, type Response } from "express";
import { pod } from "../models/pod";
import { createOwnDesign, ownPreview, sellableBlanks } from "../services/artwork";
import { getSettings, handle, need } from "../services/platform";
import { buyableStyles } from "./store";
import { limit } from "./store-customer";

const router = express.Router();
const raw = express.raw({ type: () => true, limit: "25mb" });
const readPicture = (req: Request, res: Response, next: NextFunction) => raw(req, res, (error?: any) => {
  if (!error) return next();
  const big = error.type === "entity.too.large";
  return res.status(big ? 413 : 400).json({ status: big ? 413 : 400, message: big ? "This file is over 25 MB. Save it a little smaller and try again." : "The upload did not finish. Please try again." });
});

// GET /store/blanks: the products an own design can go on, with styles, colours, sizes and prices (the same shape as a product page).
router.get("/blanks", handle(async (req) => {
  const m = pod(req.sequelize);
  const data = await Promise.all((await sellableBlanks(m)).map(async (b) => ({
    listingId: 0, title: "Your design", story: null, design: "", tags: [], seoTitle: null, seoDescription: null, image: null,
    productType: { name: b.productType.name, slug: b.productType.slug, category: b.productType.category },
    defaultProductStyleId: b.defaultProductStyleId, defaultStyleColourId: b.defaultStyleColourId,
    styles: await buyableStyles(m, { productTypeId: b.productTypeId, productStyleIds: b.styleIds, colours: (b.colourIds || []).map((styleColourId: number) => ({ styleColourId })), prices: [] }),
  })));
  return { data: data.filter((b) => b.styles.length) };
}));

// POST /store/own-designs: the picture as the body. Answers with its secret key and a listing per product type.
router.post("/own-designs", limit(6), readPicture, handle(async (req) => {
  need(!(await getSettings(req.sequelize)).get("store.maintenanceMode"), "The store is closed for a short while. Please try again soon.", 503);
  return { status: 201, data: await createOwnDesign(req.sequelize, req.body) };
}));

router.get("/own-designs/:key/artwork", handle(async (req, res) => {
  const file = await ownPreview(pod(req.sequelize), String(req.params.key));
  res.setHeader("Content-Type", "image/webp");
  res.setHeader("Cache-Control", "private, max-age=86400");
  res.setHeader("X-Robots-Tag", "noindex");
  await new Promise<void>((resolve, reject) => res.sendFile(file, (err) => (err ? reject(err) : resolve())));
}));

export default router;
