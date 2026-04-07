'use client';

import { createContext, useContext, useEffect, useState } from 'react';

const ToastContext = createContext(null);

let toastId = 0;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const pushToast = ({ title, description = '', tone = 'default' }) => {
    const id = ++toastId;

    setToasts((currentToasts) => [
      ...currentToasts,
      {
        id,
        title,
        description,
        tone,
      },
    ]);

    return id;
  };

  const removeToast = (id) => {
    setToasts((currentToasts) => currentToasts.filter((toast) => toast.id !== id));
  };

  useEffect(() => {
    if (toasts.length === 0) {
      return undefined;
    }

    const timeout = window.setTimeout(() => {
      removeToast(toasts[0].id);
    }, 3600);

    return () => window.clearTimeout(timeout);
  }, [toasts]);

  return (
    <ToastContext.Provider value={{ pushToast, removeToast }}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-4 z-50 flex justify-center px-4">
        <div className="flex w-full max-w-md flex-col gap-3">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`pointer-events-auto rounded-2xl border px-4 py-3 shadow-2xl backdrop-blur transition-all ${
                toast.tone === 'success'
                  ? 'border-emerald-400/30 bg-emerald-500/15 text-emerald-50'
                  : toast.tone === 'error'
                    ? 'border-rose-400/30 bg-rose-500/15 text-rose-50'
                    : 'border-white/15 bg-slate-950/85 text-slate-50 dark:bg-slate-950/85'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">{toast.title}</p>
                  {toast.description ? (
                    <p className="mt-1 text-sm text-current/80">{toast.description}</p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => removeToast(toast.id)}
                  className="rounded-full px-2 py-1 text-xs text-current/70 transition hover:text-current"
                >
                  Close
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);

  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }

  return context;
}
