"use client";

import { useRef, useState } from "react";
import Avatar from "@/components/Avatar";
import Icon from "@/components/Icon";

const MAX_MB = 10;

interface UserPhotoFieldProps {
  name: string;
  photoKey: string;
  onChange: (key: string) => void;
  onBusy: (uploading: boolean) => void;
  error?: string;
}

// Profile photo in the user form, with the upload and remove buttons on the photo itself (the photo opens the file picker too).
// The file uploads straight away; the user gets it when the form is saved.
// onBusy(uploading) lets the form hold back Save until the upload is done.
export default function UserPhotoField({ name, photoKey, onChange, onBusy, error: formError }: UserPhotoFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const pickRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const upload = async (file?: File) => {
    if (!file) return;
    setError("");
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) return setError("Choose a PNG, JPG or WebP image");
    if (file.size > MAX_MB * 1024 * 1024) return setError(`Choose an image smaller than ${MAX_MB} MB`);
    setBusy(true);
    onBusy(true);
    try {
      const response = await fetch("/api/users/photo", { method: "POST", credentials: "include", headers: { "Content-Type": file.type }, body: file });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || `Upload failed (${response.status})`);
      onChange(result.data.key);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      onBusy(false);
    }
  };

  const remove = () => {
    setError("");
    onChange("");
    pickRef.current?.focus(); // the remove button is gone now
  };

  const problem = error || formError;
  const action = photoKey ? "Change photo" : "Upload photo";
  return (
    <div className="photo-field">
      <div className={`photo-frame${busy ? " busy" : ""}${problem ? " has-error" : ""}`}>
        <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" hidden aria-label="Profile photo file" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
        <button ref={pickRef} type="button" className="photo-pick" disabled={busy} aria-label={action} title={action} aria-describedby="user-photo-note" onClick={() => inputRef.current?.click()}>
          {photoKey || name.trim() ? <Avatar name={name.trim()} photoKey={photoKey} className="avatar photo-preview" /> : <span className="avatar photo-preview photo-empty"><Icon name="user" size={42} strokeWidth={1.2} /></span>}
          <span className="photo-badge">{busy ? <span className="spinner" aria-hidden="true" /> : <Icon name="camera" size={16} strokeWidth={1.8} />}</span>
        </button>
        {photoKey && !busy && (
          <button type="button" className="photo-remove" onClick={remove} aria-label="Remove photo" title="Remove photo">
            <Icon name="trash" size={15} strokeWidth={1.8} />
          </button>
        )}
      </div>
      <div className="photo-text">
        <strong>Profile photo</strong>
        <small id="user-photo-note" className={problem ? "error-text" : "field-hint"} role={problem ? "alert" : undefined}>
          {problem || (busy ? "Uploading the photo…" : `Optional. PNG, JPG or WebP, up to ${MAX_MB} MB. It is cropped to a square.`)}
        </small>
      </div>
    </div>
  );
}
