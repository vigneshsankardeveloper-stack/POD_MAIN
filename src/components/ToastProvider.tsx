"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Icon from "@/components/Icon";

export interface ConfirmOptions {
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "default";
}
interface Dialog extends ConfirmOptions { resolve: (answer: boolean) => void; leaving?: boolean }
interface Toast { id: string; type: "success" | "error"; title: string; message?: ReactNode; leaving?: boolean }
interface ToastApi {
  success: (title: string, message?: ReactNode) => void;
  error: (title: string, message?: ReactNode) => void;
  /** Resolves to true when the user confirms. */
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const ToastContext = createContext<ToastApi | null>(null);

// Success / error notifications in the top-right corner. Errors stay a little longer.
// confirm({ title, message, confirmLabel, cancelLabel, tone: "danger" | "default" }) -> Promise<boolean>:
// an in-app dialog used instead of the browser's confirm().
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [dialog, setDialog] = useState<Dialog | null>(null); // { title, message, confirmLabel, cancelLabel, tone, resolve, leaving }
  const confirmRef = useRef<HTMLButtonElement>(null);

  const confirm = useCallback(
    (options: ConfirmOptions) => new Promise<boolean>((resolve) => setDialog({ confirmLabel: "Confirm", cancelLabel: "Cancel", tone: "default", ...options, resolve })),
    []
  );
  const answer = useCallback((result: boolean) => {
    setDialog((current) => {
      if (!current || current.leaving) return current;
      current.resolve(result);
      setTimeout(() => setDialog(null), 180);
      return { ...current, leaving: true };
    });
  }, []);

  useEffect(() => {
    if (!dialog || dialog.leaving) return undefined;
    confirmRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); answer(false); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [dialog, answer]);

  // Slide the toast out first (toast-out in globals.css, 260ms), then remove it.
  const dismiss = useCallback((id: string) => {
    setToasts((list) => list.map((toast) => (toast.id === id ? { ...toast, leaving: true } : toast)));
    setTimeout(() => setToasts((list) => list.filter((toast) => toast.id !== id)), 260);
  }, []);

  const push = useCallback(
    (type: Toast["type"], title: string, message?: ReactNode) => {
      const id = `${Date.now()}-${Math.random()}`;
      setToasts((list) => [...list.slice(-3), { id, type, title, message }]);
      setTimeout(() => dismiss(id), type === "error" ? 7000 : 4500);
    },
    [dismiss]
  );

  const value = useMemo(
    () => ({
      success: (title: string, message?: ReactNode) => push("success", title, message),
      error: (title: string, message?: ReactNode) => push("error", title, message),
      confirm,
    }),
    [push, confirm]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-region" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast toast-${toast.type}${toast.leaving ? " leaving" : ""}`} role={toast.type === "error" ? "alert" : "status"}>
            <Icon name={toast.type === "error" ? "alert" : "checkCircle"} size={20} />
            <div className="toast-text">
              <strong>{toast.title}</strong>
              {toast.message && <span>{toast.message}</span>}
            </div>
            <button type="button" className="toast-close" onClick={() => dismiss(toast.id)} aria-label="Dismiss notification">
              <Icon name="x" size={16} />
            </button>
          </div>
        ))}
      </div>
      {dialog && (
        <div className={`confirm-overlay${dialog.leaving ? " leaving" : ""}`} onMouseDown={(e) => e.target === e.currentTarget && answer(false)}>
          <div className={`confirm-box tone-${dialog.tone}`} role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-message">
            <span className="confirm-icon"><Icon name={dialog.tone === "danger" ? "trash" : "alert"} size={22} strokeWidth={1.7} /></span>
            <h2 id="confirm-title">{dialog.title}</h2>
            {dialog.message && <p id="confirm-message">{dialog.message}</p>}
            <div className="confirm-actions">
              <button type="button" className="btn btn-outline btn-pill" onClick={() => answer(false)}>{dialog.cancelLabel}</button>
              <button type="button" ref={confirmRef} className={`btn btn-pill ${dialog.tone === "danger" ? "btn-danger" : "btn-primary"}`} onClick={() => answer(true)}>{dialog.confirmLabel}</button>
            </div>
          </div>
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const value = useContext(ToastContext);
  if (!value) throw new Error("useToast must be used inside <ToastProvider>");
  return value;
}
