"use client";
import { useEffect } from "react";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <section className="empty">
      <h1>Something went wrong</h1>
      <p className="muted">This page didn&apos;t load properly. Your cart and wishlist are safe.</p>
      <button type="button" className="btn" onClick={() => retry()}>Try again</button>
    </section>
  );
}
