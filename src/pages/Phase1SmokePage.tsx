import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { CheckCircle2, Layers, Plus, ShieldCheck } from 'lucide-react';
import { Spotlight } from '@/components/ui/aceternity/Spotlight';
import { SkiperToggleButton } from '@/components/ui/skiper/SkiperToggle';
import { AnimatedList } from '@/components/ui/unlumen/AnimatedList';
import CountUp from '@/components/ui/reactbits/CountUp';
import { SpotlightCard } from '@/components/ui/reactbits/SpotlightCard';

interface FeedEntry {
  id: string;
  label: string;
  time: string;
}

const ERP_ROUTE_LINKS = [
  { label: 'Dashboard', path: '/dashboard' },
  { label: 'Products', path: '/products' },
  { label: 'Categories', path: '/categories' },
  { label: 'Orders', path: '/orders' },
  { label: 'Inventory & Warehouse', path: '/inventory' },
  { label: 'Customers', path: '/customers' },
  { label: 'Payments', path: '/payments' },
  { label: 'Invoices', path: '/invoices' },
  { label: 'Shipping & Delivery', path: '/shipping' },
  { label: 'Returns & Exchanges', path: '/returns' },
  { label: 'Offers & Discounts', path: '/offers' },
  { label: 'Suppliers', path: '/suppliers' },
  { label: 'Purchase Management', path: '/purchases' },
  { label: 'Reports & Analytics', path: '/reports' },
  { label: 'Staff Management', path: '/staff' },
  { label: 'Audit Logs', path: '/audit-logs' },
  { label: 'Notifications', path: '/notifications' },
  { label: 'Settings', path: '/settings' },
];

export function Phase1SmokePage() {
  const location = useLocation();
  const [compactPreview, setCompactPreview] = useState(false);
  const [feedItems, setFeedItems] = useState<FeedEntry[]>([
    { id: '1', label: 'Phase 1 Foundation & Tooling initialized', time: 'Just now' },
    { id: '2', label: '4 UI libraries verified on motion/react', time: '1m ago' },
  ]);

  const handleAddItem = () => {
    const nextId = String(feedItems.length + 1);
    setFeedItems((prev) => [
      { id: nextId, label: `UI library smoke check #${nextId}`, time: 'Live' },
      ...prev,
    ]);
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#1E293B]">
      {/* Aceternity UI Spotlight Verification Banner */}
      <header className="relative overflow-hidden bg-[#172554] px-6 py-8 text-white">
        <Spotlight className="-top-40 left-0 md:-top-20 md:left-40" fill="#4355DB" />
        <div className="relative z-10 mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium">
              <ShieldCheck className="h-3.5 w-3.5 text-[#7C3AED]" />
              <span>TEXTILE ERP — PHASE 1 FOUNDATION (DEMO ONLY)</span>
            </div>
            <h1 className="mt-3 text-2xl font-bold tracking-tight">
              Foundation, Routing &amp; 4-Library Smoke Verification
            </h1>
            <p className="mt-1 text-sm text-slate-300">
              Active Route:{' '}
              <code className="rounded bg-white/10 px-1.5 py-0.5">{location.pathname}</code>
            </p>
          </div>

          <div className="flex items-center gap-3 rounded-xl bg-white/10 px-3.5 py-2 backdrop-blur-sm">
            <span className="text-xs font-medium text-slate-200">
              Skiper UI Toggle ({compactPreview ? 'Compact' : 'Standard'})
            </span>
            <SkiperToggleButton
              active={compactPreview}
              onToggle={setCompactPreview}
              label="Toggle compact preview"
            />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 p-6">
        {/* React Bits SpotlightCard + CountUp Verification */}
        <section className="grid gap-4 md:grid-cols-3">
          <SpotlightCard theme="light">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              Configured ERP Modules
            </p>
            <div className="mt-2 text-3xl font-bold text-[#172554]">
              <CountUp to={18} duration={0.8} trigger="load" />
            </div>
            <p className="mt-1 text-xs text-[#64748B]">
              React Bits SpotlightCard + CountUp verified
            </p>
          </SpotlightCard>

          <SpotlightCard theme="light">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              Verified Free UI Libraries
            </p>
            <div className="mt-2 text-3xl font-bold text-[#4355DB]">
              <CountUp to={4} duration={0.8} trigger="load" />
            </div>
            <p className="mt-1 text-xs text-[#64748B]">
              Aceternity, Skiper, Unlumen &amp; React Bits
            </p>
          </SpotlightCard>

          <SpotlightCard theme="light">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              Demo Revenue Preview
            </p>
            <div className="mt-2 text-3xl font-bold text-[#7C3AED]">
              <CountUp to={248500} prefix="₹" separator="," duration={1} trigger="load" />
            </div>
            <p className="mt-1 text-xs text-[#64748B]">
              INR formatting &amp; motion/react runtime active
            </p>
          </SpotlightCard>
        </section>

        {/* Unlumen UI AnimatedList Verification */}
        <section className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-[#4355DB]" />
                <h2 className="text-sm font-semibold text-[#1E293B]">
                  Unlumen UI AnimatedList Smoke Test
                </h2>
              </div>
              <button
                type="button"
                onClick={handleAddItem}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#4355DB] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#172554]"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Event
              </button>
            </div>

            <AnimatedList
              items={feedItems}
              maxVisible={4}
              gap={8}
              animation="scale"
              renderItem={(item) => (
                <div className="flex items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm">
                  <span className="flex items-center gap-2 font-medium text-[#1E293B]">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    {item.label}
                  </span>
                  <span className="text-xs text-[#64748B]">{item.time}</span>
                </div>
              )}
            />
          </div>

          {/* React Router 18 Routes Skeleton Check */}
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <h2 className="mb-3 text-sm font-semibold text-[#1E293B]">
              Configured Router Skeleton (18 Modules + Login)
            </h2>
            <div className="flex flex-wrap gap-2">
              <Link
                to="/login"
                className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-xs font-medium text-[#172554] hover:border-[#4355DB]"
              >
                /login
              </Link>
              {ERP_ROUTE_LINKS.map((item) => {
                const active = location.pathname === item.path;
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                      active
                        ? 'border-[#4355DB] bg-[#4355DB] text-white'
                        : 'border-[#E2E8F0] bg-white text-[#1E293B] hover:border-[#4355DB]/60'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

