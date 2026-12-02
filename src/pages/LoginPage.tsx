import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Lock,
  ShieldCheck,
  Shirt,
  User,
} from 'lucide-react';
import { Button, FormField, Input, Modal } from '@/components/common';
import { Spotlight } from '@/components/ui/aceternity/Spotlight';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, rememberedUsername } = useAuth();
  const { showToast } = useToast();

  const [username, setUsername] = useState(rememberedUsername || 'admin');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(Boolean(rememberedUsername));
  const [errorMessage, setErrorMessage] = useState('');
  const [forgotOpen, setForgotOpen] = useState(false);

  const redirectTo =
    (location.state as { from?: string } | null)?.from ?? '/dashboard';

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    const result = login(username, password, remember);
    if (!result.ok) {
      setErrorMessage(result.error ?? 'Invalid demo credentials.');
      return;
    }

    showToast({
      type: 'success',
      title: 'Welcome to TEXTILE ERP',
      description: 'Signed in to frontend demonstration workspace.',
    });
    navigate(redirectTo, { replace: true });
  };

  const handleFillDemo = () => {
    setUsername('admin');
    setPassword('Textile@Admin2026');
    setErrorMessage('');
  };

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-[#1E293B]">
      {/* Left Brand Panel (Aceternity Spotlight) */}
      <div className="relative hidden w-5/12 flex-col justify-between overflow-hidden bg-[#172554] p-10 text-white lg:flex">
        <Spotlight className="-top-32 -left-24" fill="#4355DB" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#4355DB] shadow-md">
            <Shirt className="h-5 w-5 text-white" />
          </div>
          <div>
            <p className="text-lg font-bold tracking-wider">TEXTILE ERP</p>
            <p className="text-xs text-indigo-200">Business Admin Operations Panel</p>
          </div>
        </div>

        <div className="relative z-10 space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-indigo-100">
            <ShieldCheck className="h-3.5 w-3.5 text-[#7C3AED]" />
            <span>FRONTEND DEMONSTRATION • NO BACKEND</span>
          </div>
          <h1 className="text-3xl font-bold leading-tight tracking-tight">
            Centralized Operations for Children&apos;s Apparel Retail &amp; Warehousing
          </h1>
          <p className="text-sm leading-relaxed text-indigo-200">
            Manage online orders, multi-warehouse variant inventory, commercial invoicing,
            courier dispatches, return inspections, and supplier procurement in INR.
          </p>
        </div>

        <div className="relative z-10 rounded-xl border border-white/15 bg-white/8 p-4 text-xs text-indigo-100">
          <p className="font-semibold text-white">Demo Notice</p>
          <p className="mt-1 leading-relaxed text-indigo-200">
            Authentication and permissions on this portal are frontend-only demonstrations.
            Demo session state is saved locally without storing plaintext passwords.
          </p>
        </div>
      </div>

      {/* Right Login Card */}
      <div className="flex flex-1 flex-col items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-6">
          {/* Mobile Brand Header */}
          <div className="flex items-center justify-center gap-2.5 lg:hidden">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#172554] text-white">
              <Shirt className="h-5 w-5" />
            </div>
            <span className="text-lg font-bold tracking-wider text-[#172554]">
              TEXTILE ERP
            </span>
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-xs sm:p-8">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-xl font-bold text-[#172554]">Admin Sign In</h2>
                <p className="mt-1 text-xs text-[#64748B]">
                  Enter demo credentials to access the ERP workspace.
                </p>
              </div>
              <span className="shrink-0 whitespace-nowrap rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700">
                Demo Only
              </span>
            </div>

            <div className="mt-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs text-[#475569]">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#172554]">
                  <Info className="h-3.5 w-3.5 text-[#4355DB]" />
                  Demo Credentials
                </span>
                <button
                  type="button"
                  onClick={handleFillDemo}
                  className="font-semibold text-[#4355DB] hover:underline"
                >
                  Auto-fill
                </button>
              </div>
              <p className="mt-1.5">
                Username: <code className="rounded bg-white px-1.5 py-0.5 font-semibold">admin</code>{' '}
                • Password:{' '}
                <code className="rounded bg-white px-1.5 py-0.5 font-semibold">
                  Textile@Admin2026
                </code>
              </p>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <FormField label="Username" htmlFor="erp-login-username" required>
                <Input
                  id="erp-login-username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter username"
                  autoComplete="username"
                  leftIcon={<User className="h-4 w-4" />}
                  required
                />
              </FormField>

              <FormField label="Password" htmlFor="erp-login-password" required>
                <Input
                  id="erp-login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter demo password"
                  autoComplete="current-password"
                  leftIcon={<Lock className="h-4 w-4" />}
                  rightElement={
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="text-[#64748B] hover:text-[#1E293B]"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  }
                  required
                />
              </FormField>

              <div className="flex items-center justify-between text-xs">
                <label className="inline-flex cursor-pointer items-center gap-2 text-[#475569]">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                    className="h-4 w-4 rounded border-[#CBD5E1] text-[#4355DB] focus:ring-[#4355DB]"
                  />
                  <span>Remember username</span>
                </label>

                <button
                  type="button"
                  onClick={() => setForgotOpen(true)}
                  className="font-medium text-[#4355DB] hover:underline"
                >
                  Forgot password?
                </button>
              </div>

              <Button type="submit" className="w-full" size="lg">
                Sign In to Demo ERP
              </Button>
            </form>
          </div>

          <p className="text-center text-xs text-[#64748B]">
            TEXTILE ERP Business Admin • Frontend-Only Demonstration (Not Production Auth)
          </p>
        </div>
      </div>

      {/* Forgot Password Demo Modal */}
      <Modal
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        title="Demo Password Recovery"
        subtitle="Frontend-only demonstration notice"
        size="sm"
        footer={
          <Button variant="primary" onClick={() => setForgotOpen(false)}>
            Got it
          </Button>
        }
      >
        <div className="flex items-start gap-3 text-sm text-[#475569]">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-[#4355DB]">
            <KeyRound className="h-4 w-4" />
          </div>
          <div className="space-y-2">
            <p>
              This application runs completely on the frontend with no backend authentication
              server or email delivery service.
            </p>
            <p className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-xs">
              Use demo username <strong>admin</strong> and password{' '}
              <strong>Textile@Admin2026</strong>.
            </p>
          </div>
        </div>
      </Modal>
    </div>
  );
}
