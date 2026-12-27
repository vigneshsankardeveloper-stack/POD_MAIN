"use client";

import type { DrawerConfig, DrawerMode, Field, FieldType, Option, Row } from "@/lib/types";
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import Icon from "@/components/Icon";
import { useToast } from "@/components/ToastProvider";
import FormField from "@/components/FormField";
import { day } from "@/lib/format";

const CLOSE_MS = 240; // matches the drawer-out animation in globals.css
const dateTime = new Intl.DateTimeFormat(undefined, { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const formatDateTime = (value?: string | number | Date | null) => (value ? dateTime.format(new Date(value)) : "—");

// Field types beyond text/number/select: the form shows one value, the API gets another.
// money: rupees in the form, integer paise in the API. percent: % in the form, basis points in the API.
// boolean: Yes/No select. date: YYYY-MM-DD. datetime: local date-time input, ISO in the API. json: JSON text.
const pad = (n: number) => String(n).padStart(2, "0");
interface Converter {
  toForm: (v: any) => string;
  toApi: (v: any) => unknown;
  show: (v: any) => string;
  check?: (v: string) => string;
}
const TYPES: Partial<Record<FieldType, Converter>> = {
  money: { toForm: (v) => (v === null || v === undefined || v === "" ? "" : String(Number(v) / 100)), toApi: (v) => (String(v).trim() === "" ? null : Math.round(Number(v) * 100)), show: (v) => (v === null || v === undefined || v === "" ? "" : `₹${(Number(v) / 100).toLocaleString("en-IN")}`), check: (v) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? "" : "Enter an amount in rupees") },
  percent: { toForm: (v) => (v === null || v === undefined || v === "" ? "" : String(Number(v) / 100)), toApi: (v) => (String(v).trim() === "" ? null : Math.round(Number(v) * 100)), show: (v) => (v === null || v === undefined || v === "" ? "" : `${Number(v) / 100}%`), check: (v) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? "" : "Enter a percentage") },
  boolean: { toForm: (v) => (v === true || v === 1 || v === "1" || v === "true" ? "true" : "false"), toApi: (v) => v === "true", show: (v) => (v === true || v === 1 || v === "1" || v === "true" ? "Yes" : "No") },
  date: { toForm: (v) => (v ? String(v).slice(0, 10) : ""), toApi: (v) => v || null, show: (v) => (v ? day(v) : "") },
  datetime: {
    toForm: (v) => { if (!v) return ""; const d = new Date(v); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; },
    toApi: (v) => (v ? new Date(v).toISOString() : null),
    show: (v) => (v ? formatDateTime(v) : ""),
  },
  json: { toForm: (v) => (v === null || v === undefined || v === "" ? "" : typeof v === "string" ? v : JSON.stringify(v)), toApi: (v) => (String(v).trim() ? JSON.parse(v) : null), show: (v) => (v === null || v === undefined || v === "" ? "" : typeof v === "string" ? v : JSON.stringify(v)), check: (v) => { try { JSON.parse(v); return ""; } catch { return "Enter valid JSON"; } } },
};
// upload field: uploads the chosen image to f.uploadPath(values) (raw body) and stores the returned data.key.
interface UploadKeyInputProps {
  id: string;
  value: string;
  onChange: (key: string) => void;
  disabled?: boolean;
  uploadPath?: string | null;
  viewPath?: (key: string) => string;
}
function UploadKeyInput({ id, value, onChange, disabled, uploadPath, viewPath }: UploadKeyInputProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const upload = async (file?: File) => {
    if (!file || !uploadPath) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api${uploadPath}`, { method: "POST", credentials: "include", headers: { "Content-Type": file.type || "application/octet-stream" }, body: file });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || `Upload failed (${response.status})`);
      onChange(data.data.key);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className={`upload-key${disabled || !uploadPath ? " disabled" : ""}`}>
        {value && viewPath ? <img src={`/api${viewPath(value)}`} alt="" /> : null}
        <span className="upload-key-name">{busy ? "Uploading…" : !uploadPath ? "Choose a style first" : value ? "Own image uploaded" : "None (optional)"}</span>
        {value && !disabled && <button type="button" className="link-btn small" onClick={() => onChange("")}>Remove</button>}
        <label htmlFor={id} className="upload-key-btn">{value ? "Replace" : "Upload"}</label>
        <input id={id} type="file" accept="image/png,image/jpeg,image/webp" hidden disabled={disabled || busy || !uploadPath} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
      {error && <small className="error-text" role="alert">{error}</small>}
    </>
  );
}
const converterOf = (f: Field) => (f.type ? TYPES[f.type] : undefined);
const BOOLEAN_OPTIONS = [{ value: "true", label: "Yes" }, { value: "false", label: "No" }];

/*
  View / edit drawer for a simple record (roles, menus), same look as the user drawer.

  config: {
    noun: "Role", icon: "shieldCheck", titleKey: "roleName", subtitle(record),
    fields: [{ key, label, icon, type?: "text" | "number" | "select", options?, required?, readOnly?, hint?, maxLength?, validate?(value) }],
    type may also be money | percent | boolean | date | datetime | json (see TYPES).
    hideStatus?: true for records without Active/Inactive (settings).
    statusLock?(record) -> reason string when Active/Inactive must not change
  }
    options may also be a function (rows, record) -> options, e.g. parent menus from the table's rows.
    extra?({ record, editing, canEdit }) -> extra section (e.g. role permissions), not shown while creating
  }
  mode: "view" | "edit" | "create" (readOnly fields are editable while creating); onSave(values) returns a promise.
*/
interface RecordDrawerProps {
  config: DrawerConfig;
  record: any;
  rows?: any[];
  mode: DrawerMode;
  canEdit: boolean;
  /** saved: closed after a successful save */
  onClose: (saved?: boolean) => void;
  onSave: (body: Row) => Promise<unknown>;
  onError?: (message: string) => void;
}
export default function RecordDrawer({ config, record, rows = [], mode: initialMode, canEdit, onClose, onSave, onError }: RecordDrawerProps) {
  const toast = useToast();
  const [mode, setMode] = useState(initialMode);
  const [closing, setClosing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [serverError, setServerError] = useState("");
  const drawerRef = useRef<HTMLElement>(null);
  const creating = mode === "create";
  const editing = mode !== "view";
  const locked = (f: Field) => Boolean(f.readOnly) && !creating;
  const optionsOf = (f: Field): Option[] => (typeof f.options === "function" ? f.options(rows, record) : f.options || []);
  const statusLock = config.statusLock?.(record);

  const initial = useMemo(() => {
    const values: Row = { isActive: Boolean(record.isActive) };
    config.fields.forEach((f) => (values[f.key] = converterOf(f)?.toForm(record[f.key]) ?? record[f.key] ?? ""));
    return values;
  }, [config, record]);
  const [values, setValues] = useState(initial);
  const dirty = Object.keys(initial).some((key) => String(initial[key]) !== String(values[key]));

  const errors: Record<string, string> = {};
  config.fields.forEach((f) => {
    if (locked(f)) return;
    const value = String(values[f.key] ?? "").trim();
    if (f.required && !value) errors[f.key] = `${f.label} is required`;
    else if (value) {
      const message = converterOf(f)?.check?.(value) || f.validate?.(value, values);
      if (message) errors[f.key] = message;
    }
  });

  const finish = (callback: () => void) => {
    setClosing(true);
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.setTimeout(callback, reduceMotion ? 0 : CLOSE_MS);
  };
  const askingRef = useRef(false); // a discard dialog is open
  const requestClose = async () => {
    if (saving || closing || askingRef.current) return;
    if (editing && dirty) {
      askingRef.current = true;
      const discard = await toast.confirm({ title: "Discard changes?", message: "What you entered will be lost.", confirmLabel: "Discard", cancelLabel: "Keep editing", tone: "danger" });
      askingRef.current = false;
      if (!discard) return;
    }
    finish(() => onClose());
  };

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.body.classList.add("drawer-open");
    const onKeyDown = (event: KeyboardEvent) => event.key === "Escape" && requestClose();
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.classList.remove("drawer-open");
      window.removeEventListener("keydown", onKeyDown);
    };
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    setServerError("");
    if (Object.keys(errors).length) {
      drawerRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    const body: Row = config.hideStatus ? {} : { isActive: values.isActive };
    config.fields.forEach((f) => {
      if (locked(f)) return;
      const value = values[f.key];
      body[f.key] = converterOf(f) ? converterOf(f)!.toApi(value) : f.type === "number" ? (String(value).trim() === "" ? null : Number(value)) : String(value).trim() || null;
    });
    setSaving(true);
    try {
      await onSave(body);
      finish(() => onClose(true));
    } catch (err) {
      setServerError(err.message);
      onError?.(err.message);
      setSaving(false);
    }
  };

  const title = record[config.titleKey];
  const fieldId = (key: string) => `record-${key}`;

  const renderControl = (f: Field) => {
    const props = {
      id: fieldId(f.key),
      value: values[f.key],
      onChange: (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setValues((prev) => ({ ...prev, [f.key]: e.target.value })),
      disabled: locked(f),
      "aria-invalid": Boolean(submitted && errors[f.key]),
    };
    if (f.type === "select" || f.type === "boolean") {
      return (
        <select {...props}>
          {(f.type === "boolean" ? BOOLEAN_OPTIONS : optionsOf(f)).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      );
    }
    if (f.type === "upload") {
      return <UploadKeyInput id={props.id} value={values[f.key]} disabled={locked(f)} uploadPath={f.uploadPath?.(values)} viewPath={f.viewPath} onChange={(key) => setValues((prev) => ({ ...prev, [f.key]: key }))} />;
    }
    if (f.type === "textarea") return <textarea {...props} value={props.value ?? ""} rows={f.rows || 6} maxLength={f.maxLength} />;
    const numeric = f.type === "number" || f.type === "money" || f.type === "percent";
    return <input {...props} type={f.type === "datetime" ? "datetime-local" : f.type === "date" ? "date" : numeric ? "number" : "text"} step={f.type === "money" || f.type === "percent" ? "0.01" : undefined} maxLength={f.maxLength} min={numeric ? 0 : undefined} />;
  };

  return (
    <div className={`drawer-overlay${closing ? " closing" : ""}`} onMouseDown={(e) => e.target === e.currentTarget && requestClose()}>
      <aside ref={drawerRef} className="drawer" role="dialog" aria-modal="true" aria-labelledby="record-drawer-title">
        <header className="drawer-header">
          <span className="drawer-icon"><Icon name={creating ? "plus" : editing ? "edit" : config.icon} size={22} strokeWidth={1.6} /></span>
          <div className="drawer-heading">
            <h2 id="record-drawer-title">{creating ? config.createText?.title || `Add ${config.noun}` : editing ? `Edit ${config.noun}` : title}</h2>
            <p>{creating ? config.createText?.subtitle || `Fill in the new ${config.noun.toLowerCase()}'s details.` : editing ? `Update ${title}.` : config.subtitle(record)}</p>
          </div>
          <button type="button" className="drawer-close" onClick={requestClose} aria-label="Close" disabled={saving}>
            <Icon name="x" size={22} strokeWidth={1.6} />
          </button>
        </header>

        {editing ? (
          <form id="record-drawer-form" className="drawer-body" onSubmit={submit} noValidate key="edit">
            <fieldset disabled={saving}>
              <section className="form-section">
                <h3 className="section-title"><Icon name={config.icon} size={19} strokeWidth={1.6} /><span>{config.noun} Details</span></h3>
                <div className="form-grid">
                  {config.fields.map((f) => (
                    <FormField
                      key={f.key}
                      className={f.type === "textarea" || f.wide ? "span-2" : ""}
                      id={fieldId(f.key)}
                      label={f.label}
                      required={f.required && !locked(f)}
                      icon={f.icon}
                      error={submitted ? errors[f.key] : ""}
                      hint={locked(f) ? "Cannot be changed" : f.hint}
                    >
                      {renderControl(f)}
                    </FormField>
                  ))}
                </div>
              </section>
              {!config.hideStatus && (
              <section className="form-section">
                <h3 className="section-title section-title-plain"><span>Status</span></h3>
                <div className={`status-toggle${values.isActive ? " on" : ""}`}>
                  <button
                    type="button"
                    role="switch"
                    id="record-isActive"
                    aria-checked={values.isActive}
                    className="switch"
                    onClick={() => setValues((prev) => ({ ...prev, isActive: !prev.isActive }))}
                    disabled={Boolean(statusLock)}
                  >
                    <span className="switch-knob" />
                  </button>
                  <label htmlFor="record-isActive" className="status-text">
                    <strong>{values.isActive ? "Active" : "Inactive"}</strong>
                    <span>{statusLock || `Enable or disable this ${config.noun.toLowerCase()}`}</span>
                  </label>
                </div>
              </section>
              )}
              {!creating && config.extra?.({ record, editing: true, canEdit })}
              {serverError && (
                <div className="alert alert-error form-alert" role="alert">
                  <Icon name="alert" size={18} />
                  <span>{serverError}</span>
                </div>
              )}
            </fieldset>
          </form>
        ) : (
          <div className="drawer-body" key="view">
            <section className="form-section">
              <h3 className="section-title"><Icon name={config.icon} size={19} strokeWidth={1.6} /><span>{config.noun} Details</span></h3>
              <dl className="detail-grid">
                {config.fields.map((f) => (
                  <div className="detail-item" key={f.key}>
                    <dt><Icon name={f.icon} size={15} strokeWidth={1.7} />{f.label}</dt>
                    <dd style={f.type === "textarea" ? { whiteSpace: "pre-line", overflowWrap: "anywhere" } : undefined}>{f.type === "upload" ? (record[f.key] ? (f.viewPath ? <img src={`/api${f.viewPath(record[f.key])}`} alt={f.label} style={{ maxWidth: "100%", maxHeight: 160, borderRadius: 8 }} /> : "Uploaded") : "—") : (f.type === "select" ? optionsOf(f).find((o) => String(o.value) === String(record[f.key]))?.label : converterOf(f) ? converterOf(f)!.show(record[f.key]) : record[f.key]) || "—"}</dd>
                  </div>
                ))}
                {!config.hideStatus && (
                <div className="detail-item">
                  <dt><Icon name="power" size={15} strokeWidth={1.7} />Status</dt>
                  <dd><span className={`status ${record.isActive ? "on" : "off"}`}>{record.isActive ? "Active" : "Inactive"}</span></dd>
                </div>
                )}
              </dl>
            </section>
            {config.extra?.({ record, editing: false, canEdit })}
            <section className="form-section">
              <h3 className="section-title"><Icon name="info" size={19} strokeWidth={1.6} /><span>Record History</span></h3>
              <dl className="detail-grid">
                <div className="detail-item"><dt><Icon name="check" size={15} strokeWidth={1.7} />Created At</dt><dd>{formatDateTime(record.createdAt)}</dd></div>
                <div className="detail-item"><dt><Icon name="edit" size={15} strokeWidth={1.7} />Updated At</dt><dd>{formatDateTime(record.updatedAt)}</dd></div>
              </dl>
            </section>
          </div>
        )}

        <footer className="drawer-footer">
          <button type="button" className="btn btn-outline btn-pill" onClick={requestClose} disabled={saving}>
            {editing ? "Cancel" : "Close"}
          </button>
          {/* separate keys: a click on Edit must not turn into a Save of the new form */}
          {editing ? (
            <button key="save" type="submit" form="record-drawer-form" className="btn btn-primary btn-pill btn-icon" disabled={saving}>
              {saving ? <span className="spinner" aria-hidden="true" /> : <Icon name="check" size={18} strokeWidth={1.8} />}
              {saving ? "Saving…" : creating ? config.createText?.button || `Add ${config.noun}` : "Save Changes"}
            </button>
          ) : (
            canEdit && (
              <button key="edit" type="button" className="btn btn-primary btn-pill btn-icon" onClick={() => setMode("edit")}>
                <Icon name="edit" size={18} strokeWidth={1.7} />
                Edit {config.noun}
              </button>
            )
          )}
        </footer>
      </aside>
    </div>
  );
}
