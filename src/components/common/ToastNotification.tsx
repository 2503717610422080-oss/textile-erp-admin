import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { AnimatedList } from '@/components/ui/unlumen/AnimatedList';
import { useToast, type ToastType } from '@/context/ToastContext';

const TOAST_ICONS: Record<ToastType, typeof CheckCircle2> = {
  success: CheckCircle2,
  error: XCircle,
  warning: AlertTriangle,
  info: Info,
};

const TOAST_STYLES: Record<ToastType, string> = {
  success: 'border-emerald-200 bg-white text-emerald-800',
  error: 'border-rose-200 bg-white text-rose-800',
  warning: 'border-amber-200 bg-white text-amber-800',
  info: 'border-indigo-200 bg-white text-[#172554]',
};

export function ToastViewport() {
  const { toasts, dismissToast } = useToast();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="no-print pointer-events-none fixed inset-x-4 bottom-4 z-50 sm:inset-x-auto sm:right-4 sm:w-full sm:max-w-sm"
    >
      <AnimatedList
        items={toasts}
        maxVisible={5}
        gap={8}
        animation="slide"
        renderItem={(toast) => {
          const Icon = TOAST_ICONS[toast.type];
          return (
            <div
              className={`pointer-events-auto flex items-start gap-3 rounded-xl border p-3.5 shadow-lg ${TOAST_STYLES[toast.type]}`}
            >
              <Icon className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[#1E293B]">{toast.title}</p>
                {toast.description && (
                  <p className="mt-0.5 text-xs text-[#64748B]">{toast.description}</p>
                )}
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismissToast(toast.id)}
                className="rounded p-0.5 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#1E293B]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        }}
      />
    </div>
  );
}
