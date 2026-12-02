import { Info } from 'lucide-react';
import { cn } from '@/utils/cn';

export function DemoBanner({
  message = 'FRONTEND DEMO ONLY — Simulated online textile ERP data persisted locally in your browser (LocalStorage). No backend, real payments, or live courier APIs.',
  className,
}: {
  message?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex items-center gap-2.5 rounded-xl border border-[#4355DB]/20 bg-[#4355DB]/5 px-3.5 py-2.5 text-xs text-[#172554]',
        className
      )}
    >
      <Info className="h-4 w-4 shrink-0 text-[#4355DB]" />
      <span className="leading-relaxed">
        <strong className="font-semibold">DEMO ONLY:</strong> {message}
      </span>
    </div>
  );
}
