import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';
import { Button } from '@/components/common';

export function NotFoundPage() {
  const navigate = useNavigate();

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F8FAFC] p-6 text-center">
      <div className="max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-8 shadow-xs">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#4355DB]/10 text-[#4355DB]">
          <Compass className="h-6 w-6" />
        </div>
        <p className="mt-4 text-xs font-bold uppercase tracking-widest text-[#4355DB]">
          Error 404
        </p>
        <h1 className="mt-1 text-xl font-bold text-[#172554]">Page Not Found</h1>
        <p className="mt-2 text-sm text-[#64748B]">
          The requested Textile ERP route does not exist or has moved.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Button
            variant="outline"
            leftIcon={<ArrowLeft className="h-4 w-4" />}
            onClick={() => navigate(-1)}
          >
            Go Back
          </Button>
          <Button onClick={() => navigate('/dashboard')}>Go to Dashboard</Button>
        </div>
      </div>
    </div>
  );
}
