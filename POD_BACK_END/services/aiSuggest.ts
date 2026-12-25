// AI suggestions for a design's listing copy: SEO title, SEO description, tags and story.
// Looks at the artwork image plus the design's title and products, and returns structured JSON.
// Credentials: the key saved in Admin Config > API Keys, else ANTHROPIC_API_KEY or a profile from `ant auth login`
// (the SDK picks either up when no key is passed).
import type { ImageMime } from "../utils/imageInfo";
import fs from "fs";
import Anthropic from "@anthropic-ai/sdk";

import { credential, onCredentialsChange } from "./credentials";

let cached: Anthropic | undefined;
onCredentialsChange(() => { cached = undefined; });
const anthropic = () => {
  const apiKey = credential("ANTHROPIC_API_KEY");
  return (cached ||= apiKey ? new Anthropic({ apiKey }) : new Anthropic());
};
const MODEL = "claude-opus-5-5";
const MAX_IMAGE_BYTES = 4.5 * 1024 * 1024; // the API's per-image limit is 5 MB

const SCHEMA = {
  type: "object",
  properties: {
    seoTitle: { type: "string", description: "Search title, at most 70 characters" },
    seoDescription: { type: "string", description: "Search snippet, at most 160 characters" },
    tags: { type: "array", items: { type: "string" }, description: "8 to 15 short lowercase tags" },
    story: { type: "string", description: "Product story for the product page, at most 1000 characters" },
  },
  required: ["seoTitle", "seoDescription", "tags", "story"],
  additionalProperties: false,
};

const SYSTEM = `You write product listing copy for an Indian print-on-demand store that sells original designs printed on T-shirts, hoodies, mugs and framed prints.
Write natural, specific copy that describes what is actually in the artwork (subject, style, colours, mood) and who would enjoy it. Avoid hype words like "amazing", "perfect", "best" and avoid claims you cannot see in the artwork.
- seoTitle: at most 70 characters. Lead with the design's subject and style, then the product type if one is given. No brand name, no ALL CAPS, no emoji.
- seoDescription: at most 160 characters. One or two plain sentences a shopper would click on from search results.
- tags: 8 to 15 short lowercase tags (1 to 3 words each) shoppers would search for: subject, style, theme, occasion, audience. No duplicates, no "#".
- story: 2 to 4 short paragraphs, at most 1000 characters in total, about the design's idea and feel, written for the product page. Plain text, no markdown.`;

// design: { title, story, tags: [names], products: [names] }; artworkPath / artworkMime: the original upload, if any.
interface SuggestInput {
  design: { title?: string | null; story?: string | null; tags: string[]; products: string[] };
  artworkPath?: string | null;
  artworkMime?: string | null;
}
async function suggestDesignDetails({ design, artworkPath, artworkMime }: SuggestInput) {
  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  let usedImage = false;
  if (artworkPath && fs.existsSync(artworkPath) && fs.statSync(artworkPath).size <= MAX_IMAGE_BYTES) {
    content.push({ type: "image", source: { type: "base64", media_type: artworkMime as ImageMime, data: fs.readFileSync(artworkPath).toString("base64") } });
    usedImage = true;
  }
  const facts = [
    `Design title: ${design.title || "(none yet)"}`,
    design.products.length ? `Sold on: ${design.products.join(", ")}` : "",
    design.story ? `Current story (improve it, keep any facts): ${design.story}` : "",
    design.tags.length ? `Current tags (keep the good ones): ${design.tags.join(", ")}` : "",
    usedImage ? "The image above is the design's artwork." : "No artwork image is available; work from the title.",
  ].filter(Boolean);
  content.push({ type: "text", text: `${facts.join("\n")}\n\nWrite the listing copy for this design.` });

  const response = await anthropic().beta.messages.create({
    model: MODEL,
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default", // if the model declines, the API retries on a suitable fallback model
    system: SYSTEM,
    output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
    messages: [{ role: "user", content }],
  });

  if (response.stop_reason === "refusal") {
    throw Object.assign(new Error("The AI could not write suggestions for this design. Please write them yourself."), { status: 422 });
  }
  const text = response.content.find((b) => b.type === "text")?.text;
  if (!text) throw Object.assign(new Error("The AI returned no suggestions. Try again."), { status: 502 });
  const raw = JSON.parse(text);

  // Enforce the field limits the store saves with.
  const clip = (s: unknown, n: number) => {
    const v = String(s || "").trim();
    if (v.length <= n) return v;
    const cut = v.slice(0, n);
    const space = cut.lastIndexOf(" ");
    return (space > n * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:-]+$/, "");
  };
  const tags = [...new Set(((raw.tags || []) as unknown[]).map((t) => String(t).toLowerCase().replace(/^#/, "").trim()).filter(Boolean))].slice(0, 25);
  return {
    seoTitle: clip(raw.seoTitle, 70),
    seoDescription: clip(raw.seoDescription, 160),
    tags,
    story: clip(raw.story, 1000),
    usedImage,
  };
}

export { suggestDesignDetails };
