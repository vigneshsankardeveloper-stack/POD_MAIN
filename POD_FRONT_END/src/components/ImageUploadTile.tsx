"use client";
// Square image tile: shows the current photo (or an empty drop area), uploads a new one on drop / click, and can remove it.
// The upload is sent as the raw request body to uploadPath; src is the image URL (null when there is none).
import { useState } from "react";
import Icon from "@/components/Icon";

interface ImageUploadTileProps {
  src?: string | null;
  label: string;
  uploadPath: string;
  onDone?: (result: any) => unknown;
  onRemove?: () => void;
  disabled?: boolean;
  swatch?: string | null;
}

export default function ImageUploadTile({ src, label, uploadPath, onDone, onRemove, disabled, swatch }: ImageUploadTileProps) {
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [failed, setFailed] = useState(false);
  const inputId = `img-${uploadPath.replace(/[^a-z0-9]/gi, "-")}`;

  const upload = async (file?: File) => {
    if (!file || disabled) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api${uploadPath}`, { method: "POST", credentials: "include", headers: { "Content-Type": file.type || "application/octet-stream" }, body: file });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || `Upload failed (${response.status})`);
      setFailed(false);
      await onDone?.(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const hasImage = src && !failed;
  return (
    <div className="img-tile">
      <label
        htmlFor={inputId}
        className={`img-tile-box${hasImage ? " has-image" : ""}${dragging ? " dragging" : ""}${busy ? " busy" : ""}${disabled ? " disabled" : ""}`}
        onDragOver={(e) => { e.preventDefault(); if (!disabled) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); upload(e.dataTransfer.files?.[0]); }}
      >
        <input id={inputId} type="file" accept="image/png,image/jpeg,image/webp" disabled={disabled || busy} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
        {hasImage ? (
          <>
            <img src={src} alt={label} onError={() => setFailed(true)} />
            {!disabled && <span className="img-tile-hover"><Icon name="edit" size={18} /> Replace</span>}
          </>
        ) : (
          <span className="img-tile-empty">
            <Icon name="box" size={24} strokeWidth={1.5} />
            <span>{busy ? "Uploading…" : disabled ? "No photo" : "Add photo"}</span>
          </span>
        )}
        {busy && hasImage && <span className="img-tile-hover show">Uploading…</span>}
      </label>
      <div className="img-tile-meta">
        {swatch && <span className="colour-dot" style={{ background: swatch }} />}
        <span className="img-tile-label">{label}</span>
        {hasImage && onRemove && !disabled && (
          <button type="button" className="link-btn small" onClick={onRemove} disabled={busy}>Remove</button>
        )}
      </div>
      {error && <small className="error-text" role="alert">{error}</small>}
    </div>
  );
}
