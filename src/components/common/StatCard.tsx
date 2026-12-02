import type { ReactNode } from 'react';
import CountUp from '@/components/ui/reactbits/CountUp';
import { SpotlightCard } from '@/components/ui/reactbits/SpotlightCard';
import { cn } from '@/utils/cn';

export interface StatCardProps {
  label: string;
  value: number;
  prefix?: string;
  suffix?: string;
  subtitle?: string;
  icon: ReactNode;
  accent?: 'navy' | 'blue' | 'purple' | 'emerald' | 'amber';
  highlight?: boolean;
  className?: string;
}

const ACCENT_STYLES = {
  navy: 'bg-[#172554]/10 text-[#172554]',
  blue: 'bg-[#4355DB]/10 text-[#4355DB]',
  purple: 'bg-[#7C3AED]/10 text-[#7C3AED]',
  emerald: 'bg-emerald-50 text-emerald-700',
  amber: 'bg-amber-50 text-amber-700',
};

export function StatCard({
  label,
  value,
  prefix = '',
  suffix = '',
  subtitle,
  icon,
  accent = 'blue',
  highlight = false,
  className,
}: StatCardProps) {
  const inner = (
    <div className="flex items-start justify-between gap-3">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">{label}</p>
        <div className="mt-2 text-2xl font-bold tracking-tight text-[#1E293B]">
          <CountUp
            to={value}
            prefix={prefix}
            suffix={suffix}
            separator=","
            duration={0.45}
            trigger="load"
          />
        </div>
        {subtitle && <p className="mt-1 text-xs text-[#64748B]">{subtitle}</p>}
      </div>
      <div
        className={cn(
          'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg',
          ACCENT_STYLES[accent]
        )}
      >
        {icon}
      </div>
    </div>
  );

  if (highlight) {
    return (
      <SpotlightCard theme="light" className={cn('p-4', className)}>
        {inner}
      </SpotlightCard>
    );
  }

  return (
    <div
      className={cn(
        'rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-2xs transition-colors hover:border-[#CBD5E1]',
        className
      )}
    >
      {inner}
    </div>
  );
}
