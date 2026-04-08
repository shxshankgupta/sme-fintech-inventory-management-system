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
              className={`pointer-events-auto rounded-2xl border bg-surface px-4 py-3 ${
                toast.tone === 'success'
                  ? 'border-primary/30'
                  : toast.tone === 'error'
                    ? 'border-error/40'
                    : 'border-border'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-foreground">{toast.title}</p>
                  {toast.description ? (
                    <p className="mt-1 text-sm font-normal text-secondary">{toast.description}</p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => removeToast(toast.id)}
                  className="rounded-xl border border-border bg-card px-2.5 py-1 text-xs font-normal text-secondary transition hover:text-foreground"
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
