"use client";

import type { Row } from "@/lib/types";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useParams, usePathname, useRouter } from "next/navigation";
import Icon from "@/components/Icon";
import FormField from "@/components/FormField";
import Loader from "@/components/Loader";
import { api } from "@/lib/api";
import { useSession } from "@/components/SessionProvider";
import { useToast } from "@/components/ToastProvider";
import { rupees, toPaise, when, words, StatusChip } from "@/lib/format";

// Design studio (doc 04 §4.3, doc 02 D2): 1 artwork → 2 products & colours → 3 details & pricing → 4 publish.
// Placement is not edited here: the backend places the art from each print area's default box when a product is turned on.
const STEPS = ["Artwork", "Products", "Details & Pricing", "Publish"];

export default function DesignStudioPage() {
  const { id } = useParams<{ id: string }>();
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  const { menuFor } = useSession();
  const canEdit = Boolean(menuFor(pathname)?.isWritable);
  const [step, setStep] = useState(0);
  const [design, setDesign] = useState<Row | null>(null);
  const [options, setOptions] = useState<Row | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () => api(`/admin/designs/${id}`).then(({ data }) => setDesign(data)).catch((err) => setError(err.message)),
    [id]
  );
  useEffect(() => {
    load();
    api("/admin/options").then(({ data }) => setOptions(data)).catch((err) => setError(err.message));
  }, [load]);

  // Runs a change, shows the result, and takes the fresh studio view the API returns.
  const run = async (label: string, fn: () => Promise<any>) => {
    setBusy(true);
    try {
      const result = await fn();
      if (result?.data?.listings) setDesign(result.data);
      else await load();
      toast.success(label, result?.message || "Saved.");
      return result;
    } catch (err) {
      toast.error(`Could not ${label.toLowerCase()}`, err.message);
      return null;
    } finally {
      setBusy(false);
    }
  };

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!design || !options) return <div className="page-loading"><Loader size={56} /></div>;

  const props = { design, options, run, busy, canEdit, id, goTo: setStep };
  const enabledCount = design.listings.filter((l: any) => l.enabled).length;
  // A step is "done" by what is really saved, not by where you are.
  const stepState = [
    { done: Boolean(design.originalDesignAssetId), hint: design.originalDesignAssetId ? "Uploaded" : "Upload the print file" },
    { done: enabledCount > 0, hint: enabledCount ? `${enabledCount} product${enabledCount > 1 ? "s" : ""} on` : "Pick what to print on" },
    { done: design.tags.length >= 3, hint: design.tags.length >= 3 ? "Story, tags & SEO set" : "Story, tags, SEO, prices" },
    { done: design.status === "published", hint: design.status === "published" ? "Live in the store" : "Check & go live" },
  ];
  const doneCount = stepState.filter((s) => s.done).length;
  return (
    <section className="studio">
      <header className="studio-head">
        <div className="studio-thumb">
          {design.originalDesignAssetId ? <img src={artworkUrl(design)} alt="" /> : <Icon name="box" size={26} strokeWidth={1.4} />}
        </div>
        <div className="studio-title">
          <h1>{design.title}</h1>
          <p className="studio-meta">
            <StatusChip value={design.status} />
            <span className="studio-slug">/{design.slug}</span>
            {design.publishAt && <span>· publishes {when(design.publishAt)}</span>}
          </p>
          <div className="studio-progress" aria-label={`${doneCount} of ${STEPS.length} steps done`}>
            <span style={{ width: `${(doneCount / STEPS.length) * 100}%` }} />
          </div>
          <span className="muted small">{doneCount} of {STEPS.length} steps done</span>
        </div>
        <button type="button" className="btn btn-outline btn-pill btn-icon studio-back" onClick={() => router.push("/catalog/designs")}>
          <Icon name="chevron" size={17} strokeWidth={1.8} />
          All designs
        </button>
      </header>

      <ol className="stepper studio-steps">
        {STEPS.map((label, index) => (
          <li key={label} className={[index === step ? "current" : "", stepState[index].done ? "done" : ""].join(" ").trim() || undefined} onClick={() => setStep(index)} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setStep(index)} aria-current={index === step ? "step" : undefined}>
            <span className="step-dot">{stepState[index].done ? <Icon name="check" size={12} strokeWidth={3} /> : index + 1}</span>
            <span className="step-text">
              <span className="step-label">{label}</span>
              <span className="step-hint">{stepState[index].hint}</span>
            </span>
          </li>
        ))}
      </ol>

      {step === 0 && <ArtworkStep {...props} />}
      {step === 1 && <ProductsStep {...props} />}
      {step === 2 && <DetailsStep {...props} />}
      {step === 3 && <PublishStep {...props} />}

      <footer className="studio-nav">
        <button type="button" className="btn btn-outline btn-pill" disabled={step === 0} onClick={() => setStep(step - 1)}>← Back</button>
        <span className="muted small">Step {step + 1} of {STEPS.length}</span>
        <button type="button" className="btn btn-primary btn-pill" disabled={step === STEPS.length - 1} onClick={() => setStep(step + 1)}>{step < STEPS.length - 1 ? `Next: ${STEPS[step + 1]} →` : "Done"}</button>
      </footer>
    </section>
  );
}

/** Runs an API call with the page's busy state and toasts, then reloads the design. */
type Run = (label: string, action: () => Promise<any>, options?: any) => Promise<any>;
interface StepProps { design: Row; run: Run; busy: boolean; canEdit: boolean; id: string }

function Section({ icon, title, lead, aside, children }: { icon: string; title: ReactNode; lead?: ReactNode; aside?: ReactNode; children?: ReactNode }) {
  return (
    <section className="form-section">
      <div className="section-head">
        <h3 className="section-title"><Icon name={icon} size={19} strokeWidth={1.6} /><span>{title}</span></h3>
        {aside && <div className="section-aside">{aside}</div>}
      </div>
      {lead && <p className="section-lead">{lead}</p>}
      {children}
    </section>
  );
}

const artworkUrl = (design: any) => `/api/admin/designs/${design.designId}/asset?v=${design.originalDesignAssetId}`;
const currentAsset = (design: any) => design.assets?.find((a: any) => a.designAssetId === design.originalDesignAssetId);

// Step 1: upload. The server checks the file type, size (≥800px short side, blocked below) and warns under 1600px / no alpha.
function ArtworkStep({ design, run, busy, canEdit, id }: StepProps) {
  const [warnings, setWarnings] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const [bg, setBg] = useState("checker");
  const upload = async (file: any) => {
    if (!file) return;
    const result = await run("Artwork uploaded", async () => {
      const response = await fetch(`/api/admin/designs/${id}/asset`, { method: "POST", credentials: "include", headers: { "Content-Type": file.type || "application/octet-stream" }, body: file });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || `Upload failed (${response.status})`);
      return data;
    });
    setWarnings(result?.warnings || []);
  };
  const asset = currentAsset(design);
  const dropzone = canEdit && (
    <label
      htmlFor="artwork"
      className={`dropzone${asset ? " compact" : ""}${dragging ? " dragging" : ""}${busy ? " busy" : ""}`}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => { e.preventDefault(); setDragging(false); upload(e.dataTransfer.files?.[0]); }}
    >
      <input id="artwork" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
      <span className="dropzone-icon"><Icon name="box" size={asset ? 20 : 28} strokeWidth={1.5} /></span>
      <span className="dropzone-text">
        <strong>{busy ? "Uploading…" : asset ? "Replace artwork" : "Drop your artwork here"}</strong>
        <span className="muted">or <u>browse files</u> · PNG, JPG or WebP, up to 50 MB</span>
      </span>
    </label>
  );

  if (!asset) {
    return (
      <Section icon="box" title="Artwork" lead="Upload the file that gets printed. You can replace it any time before publishing.">
        {dropzone}
        <ul className="art-tips">
          <li><span>1</span><div><strong>PNG with a transparent background</strong><small>Otherwise the background box prints on the product too.</small></div></li>
          <li><span>2</span><div><strong>At least 1600px on the short side</strong><small>3000px+ is best for big prints and frames.</small></div></li>
          <li><span>3</span><div><strong>Crop close to the design</strong><small>Empty margins make the print look smaller.</small></div></li>
        </ul>
      </Section>
    );
  }

  // Quality checks from the saved file, so they show after a reload too.
  const shortSide = Math.min(asset.widthPx, asset.heightPx);
  const checks = [
    { ok: shortSide >= 1600, good: "High resolution", bad: "Under 1600px: may print blurry on large products" },
    { ok: asset.hasAlpha, good: "Transparent background", bad: "No transparency: the background will print on garments" },
  ];
  const extra = warnings.filter((w) => !/1600|transparen/i.test(w));
  const kind = ({ "image/png": "PNG", "image/jpeg": "JPG", "image/webp": "WebP" } as Record<string, string>)[asset.mime] || asset.mime;
  const passed = checks.filter((c) => c.ok).length;

  return (
    <Section
      icon="box"
      title="Artwork"
      lead="Check how it looks on light and dark products, then go to the next step."
      aside={<span className={`quality-badge${passed === checks.length && !extra.length ? " ok" : ""}`}>{passed === checks.length && !extra.length ? "Print ready" : `${checks.length - passed + extra.length} thing${checks.length - passed + extra.length > 1 ? "s" : ""} to check`}</span>}
    >
      <div className="artwork-layout">
        <div className="artwork-stage">
          <div className={`artwork-preview bg-${bg}`}>
            <img src={artworkUrl(design)} alt={`${design.title} artwork`} />
          </div>
          <div className="bg-switch" role="group" aria-label="Preview background">
            {[["checker", "Transparent"], ["light", "Light"], ["dark", "Dark"]].map(([v, l]) => (
              <button key={v} type="button" className={bg === v ? "on" : undefined} aria-pressed={bg === v} onClick={() => setBg(v)}>
                <i className={`sw sw-${v}`} aria-hidden="true" />{l}
              </button>
            ))}
          </div>
        </div>
        <div className="artwork-side">
          <dl className="artwork-facts">
            <div><dt>Size</dt><dd>{asset.widthPx} × {asset.heightPx}px</dd></div>
            <div><dt>Format</dt><dd>{kind}</dd></div>
            <div><dt>Uploaded</dt><dd>{when(asset.createdAt)}</dd></div>
          </dl>
          <ul className="quality-checks">
            {checks.map((c) => (
              <li key={c.good} className={c.ok ? "ok" : "warn"}>
                <Icon name={c.ok ? "check" : "alert"} size={16} strokeWidth={2} />
                <span>{c.ok ? c.good : c.bad}</span>
              </li>
            ))}
            {extra.map((w) => (
              <li key={w} className="warn"><Icon name="alert" size={16} strokeWidth={2} /><span>{w}</span></li>
            ))}
          </ul>
          {dropzone}
        </div>
      </div>
    </Section>
  );
}

// Step 2: which products the design is sold on, and in which sub types (styles: Regular, Oversized, Pullover…).
// Colours are not chosen here: every colour stays available. productStyleIds null = all sub types.
// Every active product type you create under Base Products is offered; the icon follows its category.
const CATEGORY_ICON: Record<string, string> = { clothing: "shirt", accessories: "box", prints: "list" };
const asIds = (v: any) => (Array.isArray(v) ? v : typeof v === "string" ? JSON.parse(v || "null") : null)?.map(Number) || null;
const sizesOf = (style: any) => [...new Set((style.skus || []).map((k: any) => k.size))];
const parseBox = (v: any) => { try { return typeof v === "string" ? JSON.parse(v) : v; } catch { return null; } };
const stylePhoto = (st: any) => {
  if (st.imageKey) return `/api/admin/styles/${st.productStyleId}/image?v=${encodeURIComponent(st.imageKey.split("/").pop().slice(0, 12))}`;
  const c = (st.colours || []).find((x: any) => x.imageKey);
  return c ? `/api/admin/styles/${st.productStyleId}/colours/${c.styleColourId}/image?v=${encodeURIComponent(c.imageKey.split("/").pop().slice(0, 12))}` : null;
};

// The product photo with the artwork in its print box, so you see roughly what customers get.
function MiniMockup({ style, art }: { style: Row; art?: string | null }) {
  const photo = stylePhoto(style);
  const areas = style.printAreas || [];
  const box = parseBox((areas.find((a: any) => a.view === "front") || areas.find((a: any) => a.view === "wrap") || areas[0])?.defaultBox) || { x: 0.3, y: 0.28, w: 0.4, h: 0.4 };
  if (!photo) return <div className="mini-mockup empty"><Icon name="shirt" size={28} strokeWidth={1.3} /><small>No photo yet</small></div>;
  return (
    <div className="mini-mockup">
      <img src={photo} alt="" className="mm-photo" />
      {art && <img src={art} alt="" className="mm-art" style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }} />}
    </div>
  );
}

/** One product kind on the Products step. */
interface ProductChoice { slug: string; label: string; icon: string; type: Row }
/** What is ticked for it: on/off, whether it was saved before, and the chosen styles. */
interface ListingChoice { enabled: boolean; had: boolean; styleIds: number[] }

function ProductsStep({ design, options, run, busy, canEdit, id }: StepProps & { options: Row }) {
  const types: ProductChoice[] = options.productTypes.map((type: any) => ({ slug: type.slug, label: type.name, icon: CATEGORY_ICON[type.category] || "box", type }));
  const [rows, setRows] = useState<Record<string, ListingChoice>>(() =>
    Object.fromEntries(types.map(({ type }) => {
      const listing = design.listings.find((l: any) => l.productTypeId === type.productTypeId);
      const all = type.styles.map((st: any) => st.productStyleId);
      const saved = asIds(listing?.productStyleIds);
      return [type.productTypeId, { enabled: Boolean(listing?.enabled), had: Boolean(listing), styleIds: saved?.length ? saved.filter((x: any) => all.includes(x)) : all }];
    }))
  );
  const set = (typeId: number, patch: any) => setRows((prev) => ({ ...prev, [typeId]: { ...prev[typeId], ...patch } }));
  const toggleStyle = (type: Row, styleId: number) => {
    const r = rows[type.productTypeId];
    const next = r.styleIds.includes(styleId) ? r.styleIds.filter((x: any) => x !== styleId) : [...r.styleIds, styleId];
    set(type.productTypeId, { styleIds: next, enabled: next.length > 0 });
  };
  const invalid = types.find(({ type }) => rows[type.productTypeId].enabled && rows[type.productTypeId].styleIds.length === 0);
  const save = () =>
    run("Products saved", () =>
      api(`/admin/designs/${id}/listings`, {
        method: "PUT",
        body: {
          listings: types
            .filter(({ type }) => rows[type.productTypeId].enabled || rows[type.productTypeId].had)
            .map(({ type }) => {
              const r = rows[type.productTypeId];
              const ordered = type.styles.map((st: any) => st.productStyleId).filter((x: any) => r.styleIds.includes(x));
              return { productTypeId: type.productTypeId, enabled: r.enabled, productStyleIds: r.enabled ? ordered : undefined, defaultProductStyleId: ordered[0], styleColourIds: [] };
            }),
        },
      })
    );
  const count = types.filter(({ type }) => rows[type.productTypeId].enabled).length;
  const [initial] = useState(() => JSON.stringify(rows));
  const [savedRows, setSavedRows] = useState(initial);
  const dirty = JSON.stringify(rows) !== savedRows;
  const art = design.originalDesignAssetId ? artworkUrl(design) : null;
  const saveAndMark = async () => { const result = await save(); if (result) setSavedRows(JSON.stringify(rows)); };

  return (
    <Section icon="shirt" title="Products" lead="Turn on what this design is printed on, then pick the types to sell. Every colour and size of a type is included." aside={<span className="count-badge">{count} of {types.length} on</span>}>
      {types.length === 0 && <p className="muted">No products yet. Create them under Catalog → Base Products (product, sub types, colours, sizes and photos).</p>}
      <div className="sell-list">
        {types.map(({ slug, label, icon, type }) => {
          const r = rows[type.productTypeId];
          const on = r.enabled;
          const locked = !canEdit || !type.styles.length;
          return (
            <div key={slug} className={`sell-item${on ? " on" : ""}${locked ? " locked" : ""}`}>
              <button type="button" className="sell-head" aria-pressed={on} disabled={locked} onClick={() => set(type.productTypeId, { enabled: !on, styleIds: !on && r.styleIds.length === 0 ? type.styles.map((st: any) => st.productStyleId) : r.styleIds })}>
                <span className="sell-card-icon"><Icon name={icon} size={24} strokeWidth={1.5} /></span>
                <span className="sell-head-text">
                  <strong>{label}</strong>
                  <span className="muted small">
                    {!type.styles.length ? "Not set up yet" : on ? `${r.styleIds.length} of ${type.styles.length} type${type.styles.length > 1 ? "s" : ""} selected` : `${type.styles.length} type${type.styles.length > 1 ? "s" : ""} available`}
                  </span>
                </span>
                <span className={`switch${on ? " on" : ""}`} aria-hidden="true"><span /></span>
              </button>
              {on && (
                <div className="subtype-wrap">
                <div className="subtype-tools">
                  <span className="muted small">Types to sell</span>
                  {canEdit && type.styles.length > 1 && (
                    <button type="button" className="link-btn" onClick={() => set(type.productTypeId, { styleIds: r.styleIds.length === type.styles.length ? [] : type.styles.map((st: any) => st.productStyleId), enabled: r.styleIds.length !== type.styles.length })}>
                      {r.styleIds.length === type.styles.length ? "Clear all" : "Select all"}
                    </button>
                  )}
                </div>
                <div className="subtype-grid">
                  {type.styles.map((st: any) => {
                    const picked = r.styleIds.includes(st.productStyleId);
                    const sizes = sizesOf(st);
                    return (
                      <button key={st.productStyleId} type="button" className={`subtype${picked ? " on" : ""}`} aria-pressed={picked} disabled={!canEdit} onClick={() => toggleStyle(type, st.productStyleId)}>
                        <span className="sell-card-check">{picked && <Icon name="check" size={12} strokeWidth={3} />}</span>
                        <MiniMockup style={st} art={art} />
                        <span className="subtype-body">
                          <strong>{st.name}</strong>
                          <span className="subtype-price">{rupees(st.defaultPrice)}</span>
                          <span className="subtype-meta">
                            {(st.colours || []).length > 0 && <span className="subtype-dots">{st.colours.slice(0, 6).map((c: any) => <i key={c.styleColourId} style={{ background: c.hex }} title={c.name} />)}{st.colours.length > 6 && <em>+{st.colours.length - 6}</em>}</span>}
                            {sizes.length > 0 && <span className="muted small">{sizes.length > 4 ? `${sizes[0]}–${sizes[sizes.length - 1]}` : sizes.join(" · ")}</span>}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {canEdit && (
        <div className={`save-bar${dirty ? " dirty" : ""}`}>
          <span>{invalid ? <><span className="dot" /> Pick at least one {invalid.label} type</> : dirty ? <><span className="dot" /> You have unsaved changes</> : <><Icon name="checkCircle" size={16} /> Products saved</>}</span>
          <button type="button" className="btn btn-primary btn-pill" disabled={busy || Boolean(invalid) || !dirty} onClick={saveAndMark}>Save products</button>
        </div>
      )}
    </Section>
  );
}

// Step 3: title, slug (locked after first publish), story, SEO, tags (3–25), collections; per-style prices (owner only).
const splitTags = (text: string) => [...new Set(String(text || "").split(",").map((t) => t.trim()).filter(Boolean))];

// Tags as removable chips; Enter or comma adds one. Stored as a comma-separated string.
function TagInput({ value, onChange, disabled, suggestions }: { value: string; onChange: (tags: string) => void; disabled?: boolean; suggestions: Row[] }) {
  const tags = splitTags(value);
  const [draft, setDraft] = useState("");
  const add = (raw: string) => {
    const next = splitTags([...tags, ...raw.split(",")].join(","));
    onChange(next.join(", "));
    setDraft("");
  };
  const remove = (tag: string) => onChange(tags.filter((t) => t !== tag).join(", "));
  return (
    <div className={`tag-input${disabled ? " disabled" : ""}`} onClick={(e) => e.currentTarget.querySelector("input")?.focus()}>
      {tags.map((tag) => (
        <span key={tag} className="tag-chip">
          {tag}
          {!disabled && <button type="button" aria-label={`Remove ${tag}`} onClick={() => remove(tag)}><Icon name="x" size={12} strokeWidth={2.4} /></button>}
        </span>
      ))}
      {!disabled && (
        <input
          id="d-tags"
          value={draft}
          list="tag-suggestions"
          placeholder={tags.length ? "Add tag…" : "Type a tag and press Enter, e.g. mandala"}
          onChange={(e) => (e.target.value.includes(",") ? add(e.target.value) : setDraft(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); if (draft.trim()) add(draft); }
            if (e.key === "Backspace" && !draft && tags.length) remove(tags[tags.length - 1]);
          }}
          onBlur={() => draft.trim() && add(draft)}
        />
      )}
      <datalist id="tag-suggestions">{suggestions.filter((t) => !tags.includes(t.name)).map((t) => <option key={t.tagId} value={t.name} />)}</datalist>
    </div>
  );
}

// Step 3: what the customer reads (title, story, tags), how Google shows it (SEO), and the selling prices.
function DetailsStep({ design, options, run, busy, canEdit, id }: StepProps & { options: Row }) {
  const fromDesign = () => ({
    title: design.title || "",
    slug: design.slug || "",
    story: design.story || "",
    seoTitle: design.seoTitle || "",
    seoDescription: design.seoDescription || "",
    tags: design.tags.map((t: any) => t.name).join(", "),
    collectionIds: design.collections.map((c: any) => c.collectionId),
  });
  const [details, setDetails] = useState(fromDesign);
  const set = (patch: any) => setDetails((prev) => ({ ...prev, ...patch }));
  const saved = fromDesign();
  const norm = (d: any) => JSON.stringify({ ...d, tags: splitTags(d.tags), collectionIds: [...d.collectionIds].sort() });
  const dirty = norm(details) !== norm(saved);

  // AI suggestions: fill story, tags and SEO fields from the artwork; nothing is saved until "Save details".
  const [ai, setAi] = useState<{ busy: boolean; error: string; note: string; undo: Row | null; filled: string[] }>({ busy: false, error: "", note: "", undo: null, filled: [] });
  const suggest = async () => {
    setAi({ busy: true, error: "", note: "", undo: null, filled: [] });
    try {
      const { data } = await api(`/admin/designs/${id}/suggest-details`, { method: "POST", body: { title: details.title, story: details.story } });
      const before = { story: details.story, tags: details.tags, seoTitle: details.seoTitle, seoDescription: details.seoDescription };
      const mergedTags = splitTags([...splitTags(details.tags), ...data.tags].join(",")).slice(0, 25);
      set({ story: data.story, tags: mergedTags.join(", "), seoTitle: data.seoTitle, seoDescription: data.seoDescription });
      setAi({ busy: false, error: "", undo: before, filled: ["story", "tags", "seoTitle", "seoDescription"], note: data.usedImage ? "Written from your artwork and title." : "Written from the title only (the artwork was missing or too large to send)." });
    } catch (err) {
      setAi({ busy: false, error: err.message, note: "", undo: null, filled: [] });
    }
  };
  const undoAi = () => { set(ai.undo); setAi({ busy: false, error: "", note: "", undo: null, filled: [] }); };
  const aiMark = (field: string) => (ai.filled.includes(field) ? " ai-filled" : "");
  const tagCount = splitTags(details.tags).length;
  const saveDetails = async () => {
    const body = { ...details };
    if (design.everPublished) delete body.slug;
    const result = await run("Details saved", () => api(`/admin/designs/${id}`, { method: "PUT", body }));
    if (result) setAi((prev) => ({ ...prev, undo: null, filled: [] }));
  };

  const [prices, setPrices] = useState(() =>
    Object.fromEntries(design.listings.flatMap((l: any) => l.styles.map((s: any) => [`${l.listingId}:${s.productStyleId}`, s.overridden ? { price: String(s.price / 100), mrp: String(s.mrp / 100) } : { price: "", mrp: "" }])))
  );
  const savePrices = (listing: any) =>
    run("Prices saved", () =>
      api(`/admin/designs/listings/${listing.listingId}/prices`, {
        method: "PUT",
        body: { prices: listing.styles.map((s: any) => { const p = prices[`${listing.listingId}:${s.productStyleId}`]; return { productStyleId: s.productStyleId, price: toPaise(p.price), mrp: toPaise(p.mrp || p.price) }; }) },
      })
    );
  const enabled = design.listings.filter((l: any) => l.enabled);
  const seoTitleShown = details.seoTitle || details.title || "Your SEO title";
  const seoDescShown = details.seoDescription || (details.story || "").slice(0, 160) || "Your SEO description shows here, under the title.";

  return (
    <>
      {canEdit && (
        <div className={`ai-card${ai.busy ? " busy" : ""}`}>
          <div className="ai-card-main">
            <span className="ai-card-icon" aria-hidden="true">✨</span>
            <div>
              <strong>Not sure what to write? Let AI draft it.</strong>
              <ol className="ai-how">
                <li>Click <b>Suggest with AI</b>. It looks at your artwork and title.</li>
                <li>It fills the <b>story, tags, SEO title and SEO description</b> (highlighted in pink).</li>
                <li>Edit anything you like, then click <b>Save details</b>.</li>
              </ol>
            </div>
          </div>
          <button type="button" className="btn btn-primary btn-pill ai-btn" disabled={ai.busy || busy} onClick={suggest}>
            {ai.busy ? <><span className="ai-spinner" aria-hidden="true" /> Writing…</> : ai.undo ? "✨ Suggest again" : "✨ Suggest with AI"}
          </button>
        </div>
      )}
      {ai.error && <div className="alert alert-error" role="alert"><Icon name="alert" size={18} /><span>{ai.error}</span></div>}
      {ai.undo && (
        <div className="ai-done" role="status">
          <Icon name="checkCircle" size={18} />
          <span>AI filled the highlighted fields. {ai.note} Not saved yet.</span>
          <button type="button" className="link-btn" onClick={undoAi}>Undo</button>
        </div>
      )}

      <Section icon="edit" title="Basics">
        <p className="section-lead">The name customers see, and the address of its page in the store.</p>
        <div className="form-grid">
          <FormField id="d-title" label="Title" icon="edit" required hint={`${details.title.length} / 60`}><input id="d-title" value={details.title} maxLength={60} disabled={!canEdit} onChange={(e) => set({ title: e.target.value })} /></FormField>
          <FormField id="d-slug" label="Store link" icon="idCard" hint={design.everPublished ? "Locked after publishing, so old links keep working" : <>Shown in the page address: <code>…/{details.slug || "…"}</code></>}><input id="d-slug" value={details.slug} disabled={!canEdit || design.everPublished} onChange={(e) => set({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, "-") })} /></FormField>
        </div>
        {options.collections.length > 0 && (
          <div className="field-block">
            <span className="field-label">Collections <span className="muted small">· groups shown together in the store</span></span>
            <div className="chip-toggles">
              {options.collections.map((c: any) => {
                const on = details.collectionIds.includes(c.collectionId);
                return (
                  <button key={c.collectionId} type="button" className={`chip-toggle${on ? " on" : ""}`} aria-pressed={on} disabled={!canEdit} onClick={() => set({ collectionIds: on ? details.collectionIds.filter((x: any) => x !== c.collectionId) : [...details.collectionIds, c.collectionId] })}>
                    {on && <Icon name="check" size={12} strokeWidth={3} />} {c.title}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </Section>

      <Section icon="tag" title="Story & tags">
        <p className="section-lead">The story sits on the product page. Tags help customers find it in search and filters.</p>
        <div className={`field-block${aiMark("story")}`}>
          <FormField id="d-story" label="Story" hint={`${(details.story || "").length} / 1000 · the inspiration and meaning behind the design`}>
            <textarea id="d-story" rows={7} value={details.story || ""} maxLength={1000} disabled={!canEdit} onChange={(e) => set({ story: e.target.value })} placeholder="e.g. The lotus rises clean from muddy water. This mandala is drawn around it as a reminder to stay calm…" />
          </FormField>
        </div>
        <div className={`field-block${aiMark("tags")}`}>
          <label className="field-label" htmlFor="d-tags">
            Tags <span className={`count-pill${tagCount >= 3 && tagCount <= 25 ? " ok" : ""}`}>{tagCount} / 3–25</span>
          </label>
          <TagInput value={details.tags} onChange={(tags) => set({ tags })} disabled={!canEdit} suggestions={options.tags} />
          <span className="muted small">Press Enter after each tag. You need 3 to 25 to publish.</span>
        </div>
      </Section>

      <Section icon="search" title="Google search (SEO)">
        <p className="section-lead">How this design appears in Google results. Left blank, the title and story are used.</p>
        <div className="seo-layout">
          <div className="seo-fields">
            <div className={`field-block${aiMark("seoTitle")}`}>
              <FormField id="d-seo-title" label="SEO title" icon="search" hint={<CharMeter n={details.seoTitle.length} max={70} />}><input id="d-seo-title" value={details.seoTitle} maxLength={70} disabled={!canEdit} onChange={(e) => set({ seoTitle: e.target.value })} placeholder={details.title} /></FormField>
            </div>
            <div className={`field-block${aiMark("seoDescription")}`}>
              <FormField id="d-seo-desc" label="SEO description" icon="search" hint={<CharMeter n={details.seoDescription.length} max={160} />}><textarea id="d-seo-desc" rows={3} value={details.seoDescription} maxLength={160} disabled={!canEdit} onChange={(e) => set({ seoDescription: e.target.value })} /></FormField>
            </div>
          </div>
          <div className="serp-preview" aria-label="Google preview">
            <span className="serp-label">Preview in Google</span>
            <span className="serp-url">shunya › {details.slug || "…"}</span>
            <span className="serp-title">{seoTitleShown}</span>
            <span className="serp-desc">{seoDescShown}</span>
          </div>
        </div>
      </Section>

      {canEdit && (
        <div className={`save-bar${dirty ? " dirty" : ""}`}>
          <span>{dirty ? <><span className="dot" /> You have unsaved changes</> : <><Icon name="checkCircle" size={16} /> All details saved</>}</span>
          <div className="row-actions">
            {dirty && <button type="button" className="btn btn-ghost btn-pill btn-sm" disabled={busy} onClick={() => { setDetails(saved); setAi({ busy: false, error: "", note: "", undo: null, filled: [] }); }}>Discard</button>}
            <button type="button" className="btn btn-primary btn-pill" disabled={busy || !dirty} onClick={saveDetails}>Save details</button>
          </div>
        </div>
      )}

      <Section icon="cart" title="Pricing">
        <p className="section-lead">Leave a price blank to use the product&apos;s default. <b>Margin</b> is what you keep after GST, printing, average shipping and the payment fee. Only the owner can change prices.</p>
        {enabled.length === 0 && <p className="empty-note">Turn on a product in step 2 to set its prices.</p>}
        {enabled.map((listing: any) => (
          <div key={listing.listingId} className="price-block">
            <h4>{listing.productType?.name}</h4>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Type</th><th className="align-right">Now selling at</th><th>Your price (₹)</th><th>MRP (₹)</th><th className="align-right">Cost</th><th className="align-right">Margin</th></tr></thead>
                <tbody>
                  {listing.styles.map((s: any) => {
                    const key = `${listing.listingId}:${s.productStyleId}`;
                    const p = prices[key];
                    return (
                      <tr key={s.productStyleId}>
                        <td><strong>{s.name}</strong></td>
                        <td className="align-right">{rupees(s.price)} <span className="muted small">{s.overridden ? "custom" : "default"} · MRP {rupees(s.mrp)}</span></td>
                        <td><input type="number" min={0} step="0.01" value={p.price} placeholder={String(s.price / 100)} disabled={!canEdit} onChange={(e) => setPrices({ ...prices, [key]: { ...p, price: e.target.value } })} aria-label={`${s.name} price`} /></td>
                        <td><input type="number" min={0} step="0.01" value={p.mrp} placeholder={String(s.mrp / 100)} disabled={!canEdit} onChange={(e) => setPrices({ ...prices, [key]: { ...p, mrp: e.target.value } })} aria-label={`${s.name} MRP`} /></td>
                        <td className="align-right">{rupees(s.productionCost)}</td>
                        <td className="align-right"><span className={`margin-pill${s.marginHint < 0 ? " bad" : ""}`}>{rupees(s.marginHint)}</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {canEdit && <button type="button" className="btn btn-outline btn-pill btn-sm" disabled={busy} onClick={() => savePrices(listing)}>Save {listing.productType?.name} prices</button>}
          </div>
        ))}
      </Section>
    </>
  );
}

function CharMeter({ n, max }: { n: number; max: number }) {
  const state = n === 0 ? "" : n > max * 0.9 ? " full" : " ok";
  return <span className={`char-meter${state}`}><span className="char-track"><span style={{ width: `${Math.min(100, (n / max) * 100)}%` }} /></span><em>{n} / {max}</em></span>;
}

// Step 4: checks, publish / unpublish / schedule, and the status history.
function PublishStep({ design, run, busy, canEdit, id, goTo }: StepProps & { goTo: (step: any) => void }) {
  const [publishAt, setPublishAt] = useState("");
  const enabled = design.listings.filter((l: any) => l.enabled);
  const checks = [
    { ok: Boolean(design.originalDesignAssetId), text: "Artwork uploaded", step: 0 },
    { ok: enabled.length > 0, text: `At least one product turned on (has ${enabled.length})`, step: 1 },
    { ok: design.tags.length >= 3 && design.tags.length <= 25, text: `3–25 tags saved (has ${design.tags.length})`, step: 2 },
    { ok: enabled.every((l: any) => l.placements.some((p: any) => p.productStyleId === l.defaultProductStyleId)), text: "Art placed on each product (automatic)", step: 1 },
  ];
  const ready = checks.every((c) => c.ok);
  const live = design.status === "published";
  return (
    <>
      <Section icon="checkCircle" title={live ? "This design is live" : ready ? "Ready to publish" : "Almost there"}>
        <ul className="checklist">
          {checks.map((c) => (
            <li key={c.text} className={c.ok ? "ok" : "todo"}>
              <span className="check-icon"><Icon name={c.ok ? "check" : "alert"} size={14} strokeWidth={2.6} /></span>
              <span>{c.text}</span>
              {!c.ok && <button type="button" className="link-btn" onClick={() => goTo(c.step)}>Fix in step {c.step + 1} →</button>}
            </li>
          ))}
        </ul>
        <p className="muted small">The server checks these again when you publish. Publishing also makes the product mockups.</p>
        {canEdit && (
          <div className="row-actions">
            {!live && <button type="button" className="btn btn-primary btn-pill" disabled={busy || !ready} onClick={() => run("Published", () => api(`/admin/designs/${id}/publish`, { method: "POST" }))}>Publish now</button>}
            {live && <button type="button" className="btn btn-danger btn-pill" disabled={busy} onClick={() => run("Unpublished", () => api(`/admin/designs/${id}/unpublish`, { method: "POST" }))}>Unpublish</button>}
          </div>
        )}
      </Section>
      {canEdit && !live && (
        <Section icon="bell" title="Or schedule it">
          <p className="section-lead">Pick a date and time and it goes live by itself.</p>
          <div className="form-grid">
            <FormField id="publish-at" label="Publish at" icon="check" hint={design.publishAt ? `Scheduled for ${when(design.publishAt)}` : "A future date and time"}>
              <input id="publish-at" type="datetime-local" value={publishAt} onChange={(e) => setPublishAt(e.target.value)} />
            </FormField>
          </div>
          <div className="row-actions">
            <button type="button" className="btn btn-outline btn-pill btn-sm" disabled={busy || !publishAt || !ready} onClick={() => run("Scheduled", () => api(`/admin/designs/${id}/schedule`, { method: "POST", body: { publishAt: new Date(publishAt).toISOString() } }))}>Schedule</button>
            {design.publishAt && <button type="button" className="btn btn-ghost btn-pill btn-sm" disabled={busy} onClick={() => run("Schedule cleared", () => api(`/admin/designs/${id}/schedule`, { method: "POST", body: { publishAt: null } }))}>Clear schedule</button>}
          </div>
        </Section>
      )}
      <Section icon="list" title="History">
        {design.events.length === 0 ? <p className="empty-note">No status changes yet.</p> : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>When</th><th>From</th><th>To</th></tr></thead>
              <tbody>
                {design.events.map((e: any) => (
                  <tr key={e.designEventId}><td>{when(e.at || e.createdAt)}</td><td>{words(e.fromStatus)}</td><td><StatusChip value={e.toStatus} /></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </>
  );
}
