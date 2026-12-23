"use client";

import { useState } from "react";

// Round user picture: the uploaded photo, or the first letter of the name when there is none (or it fails to load).
// className sets the size and colours (avatar-sm, card-avatar, ...).
export default function Avatar({ name, photoKey, className = "avatar" }: { name?: string | null; photoKey?: string | null; className?: string }) {
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const file = photoKey?.split("/").pop();
  return (
    <span className={`${className} avatar-photo`} aria-hidden="true">
      {file && failedKey !== photoKey ? (
        <img src={`/api/users/photos/${file}`} alt="" onError={() => setFailedKey(photoKey || null)} />
      ) : (
        (name || "?").charAt(0).toUpperCase()
      )}
    </span>
  );
}
