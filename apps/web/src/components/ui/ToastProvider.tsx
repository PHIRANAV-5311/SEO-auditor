'use client';

import { createContext, useCallback, useContext, useState } from 'react';
import { CheckCircle2, Info, X, XCircle } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'info';

interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
}

interface ToastContextValue {
  pushToast: (message: string, type?: ToastType) => void;
}

const ToastContext = createContext<ToastContextValue>({
  pushToast: () => undefined,
});

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (message: string, type: ToastType = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
      setTimeout(() => dismiss(id), 4000);
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={{ pushToast }}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0"
      >
        {toasts.map((t) => {
          const Icon = t.type === 'success' ? CheckCircle2 : t.type === 'error' ? XCircle : Info;
          const fg =
            t.type === 'success'
              ? 'var(--status-success-fg)'
              : t.type === 'error'
                ? 'var(--status-danger-fg)'
                : 'var(--status-info-fg)';
          const border =
            t.type === 'success'
              ? 'var(--status-success-border)'
              : t.type === 'error'
                ? 'var(--status-danger-border)'
                : 'var(--status-info-border)';

          return (
            <div
              key={t.id}
              role="status"
              className="seonexa-card pointer-events-auto flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-xs"
              style={{ borderColor: border, boxShadow: 'var(--shadow-popover)' }}
            >
              <div className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0" style={{ color: fg }} aria-hidden="true" />
                <span style={{ color: 'var(--text-primary)' }}>{t.message}</span>
              </div>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                aria-label="Dismiss notification"
                className="rounded p-0.5 transition hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-secondary)' }}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
