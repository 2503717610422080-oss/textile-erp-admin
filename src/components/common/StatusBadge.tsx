import { cn } from '@/utils/cn';

const STATUS_STYLE_MAP: Record<string, string> = {
  // Positive / Completed
  active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  delivered: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  received: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  fulfilled: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  issued: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  sellable: 'bg-emerald-50 text-emerald-700 border-emerald-200',

  // In Progress / Primary Blue
  confirmed: 'bg-indigo-50 text-[#4355DB] border-indigo-200',
  processing: 'bg-indigo-50 text-[#4355DB] border-indigo-200',
  packed: 'bg-indigo-50 text-[#4355DB] border-indigo-200',
  shipped: 'bg-blue-50 text-blue-700 border-blue-200',
  ordered: 'bg-blue-50 text-blue-700 border-blue-200',
  reserved: 'bg-indigo-50 text-[#4355DB] border-indigo-200',
  inspected: 'bg-violet-50 text-[#7C3AED] border-violet-200',
  'out for delivery': 'bg-blue-50 text-blue-700 border-blue-200',

  // Pending / Partial / Warning
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  requested: 'bg-amber-50 text-amber-700 border-amber-200',
  'ready for dispatch': 'bg-indigo-50 text-[#4355DB] border-indigo-200',
  'awaiting dispatch': 'bg-amber-50 text-amber-700 border-amber-200',
  dispatched: 'bg-blue-50 text-blue-700 border-blue-200',
  'in transit': 'bg-blue-50 text-blue-700 border-blue-200',
  'partially received': 'bg-amber-50 text-amber-700 border-amber-200',
  'partially refunded': 'bg-amber-50 text-amber-700 border-amber-200',
  partially_fulfilled: 'bg-amber-50 text-amber-700 border-amber-200',
  'low stock': 'bg-amber-50 text-amber-700 border-amber-200',
  quarantined: 'bg-amber-50 text-amber-700 border-amber-200',

  // Neutral / Draft / Released
  draft: 'bg-slate-100 text-slate-700 border-slate-200',
  inactive: 'bg-slate-100 text-slate-600 border-slate-200',
  released: 'bg-slate-100 text-slate-700 border-slate-200',
  none: 'bg-slate-100 text-slate-600 border-slate-200',
  refunded: 'bg-violet-50 text-[#7C3AED] border-violet-200',
  processed: 'bg-violet-50 text-[#7C3AED] border-violet-200',

  // Negative / Danger
  failed: 'bg-rose-50 text-rose-700 border-rose-200',
  cancelled: 'bg-rose-50 text-rose-700 border-rose-200',
  rejected: 'bg-rose-50 text-rose-700 border-rose-200',
  damaged: 'bg-rose-50 text-rose-700 border-rose-200',
  returned: 'bg-orange-50 text-orange-700 border-orange-200',
  'delivery failed': 'bg-rose-50 text-rose-700 border-rose-200',
  'returned to sender': 'bg-orange-50 text-orange-700 border-orange-200',
};

export interface StatusBadgeProps {
  status: string;
  className?: string;
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const key = status.trim().toLowerCase();
  const display = status.replace(/_/g, ' ');
  const style =
    STATUS_STYLE_MAP[key] ?? 'bg-slate-100 text-slate-700 border-slate-200';

  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize whitespace-nowrap',
        style,
        className
      )}
    >
      {display}
    </span>
  );
}
