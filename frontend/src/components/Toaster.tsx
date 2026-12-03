import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

import { useUi } from "../store/ui";

const TONES = {
  success: { icon: CheckCircle2, className: "text-ok" },
  error: { icon: AlertCircle, className: "text-danger" },
  info: { icon: Info, className: "text-accent" },
};

export function Toaster() {
  const toasts = useUi((state) => state.toasts);
  const dismiss = useUi((state) => state.dismissToast);

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[min(92vw,22rem)] flex-col gap-2">
      {toasts.map((toast) => {
        const { icon: Icon, className } = TONES[toast.tone];
        return (
          <div
            key={toast.id}
            role="status"
            className="pointer-events-auto flex items-start gap-2.5 rounded-xl border border-line bg-panel px-3.5 py-3 text-sm text-ink shadow-pop animate-slide-in"
          >
            <Icon size={18} className={`mt-0.5 shrink-0 ${className}`} />
            <span className="flex-1 leading-snug">{toast.message}</span>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              className="text-muted transition-colors hover:text-ink"
              aria-label="Dismiss"
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
