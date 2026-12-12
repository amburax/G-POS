"use client";

import React, { useState, useEffect, useCallback } from "react";
import { CheckCircle2, AlertTriangle, AlertCircle, Info, X } from "lucide-react";

export type ToastType = "success" | "warning" | "error" | "info";

export interface ToastMessage {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
  durationMs?: number;
  action?: {
    label: string;
    onClick: () => void;
  };
}

type ToastListener = (toast: ToastMessage) => void;
const listeners = new Set<ToastListener>();

export function subscribeToToasts(listener: ToastListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function dispatchToast(toast: ToastMessage): void {
  for (const listener of listeners) {
    listener(toast);
  }
}

export function showToast(options: Omit<ToastMessage, "id"> & { id?: string }): string {
  const id = options.id || `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  dispatchToast({
    ...options,
    id,
    durationMs: options.durationMs ?? 4000,
  });
  return id;
}

export function ToastContainer() {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeToToasts((toast) => {
      setToasts((prev) => [...prev.filter((t) => t.id !== toast.id), toast]);

      if (toast.durationMs && toast.durationMs > 0) {
        setTimeout(() => {
          removeToast(toast.id);
        }, toast.durationMs);
      }
    });

    return unsubscribe;
  }, [removeToast]);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-4 right-4 z-50 flex max-w-sm flex-col gap-2 p-2 sm:max-w-md"
    >
      {toasts.map((toast) => {
        const isAlert = toast.type === "error" || toast.type === "warning";
        const role = isAlert ? "alert" : "status";

        let borderBg = "border-emerald-200 bg-white text-slate-800";
        let icon = <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />;

        if (toast.type === "warning") {
          borderBg = "border-amber-200 bg-white text-slate-800";
          icon = <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" />;
        } else if (toast.type === "error") {
          borderBg = "border-rose-200 bg-white text-slate-800";
          icon = <AlertCircle className="h-5 w-5 text-rose-600 shrink-0" />;
        } else if (toast.type === "info") {
          borderBg = "border-sky-200 bg-white text-slate-800";
          icon = <Info className="h-5 w-5 text-sky-600 shrink-0" />;
        }

        return (
          <div
            key={toast.id}
            role={role}
            className={`pointer-events-auto flex items-start gap-3 rounded-xl border p-3.5 shadow-xl backdrop-blur-md transition-all ${borderBg}`}
          >
            {icon}
            <div className="min-w-0 flex-1 pt-0.5">
              <h4 className="text-[13px] font-bold text-slate-900">{toast.title}</h4>
              {toast.message && (
                <p className="mt-0.5 text-[12px] font-medium text-slate-600 whitespace-pre-line">
                  {toast.message}
                </p>
              )}
              {toast.action && (
                <button
                  type="button"
                  onClick={() => {
                    toast.action?.onClick();
                    removeToast(toast.id);
                  }}
                  className="mt-2 inline-flex items-center rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white transition-colors hover:bg-slate-800"
                >
                  {toast.action.label}
                </button>
              )}
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => removeToast(toast.id)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
