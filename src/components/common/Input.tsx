import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/utils/cn';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
  leftIcon?: ReactNode;
  rightElement?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ hasError = false, leftIcon, rightElement, className, ...rest }, ref) => {
    return (
      <div className="relative flex items-center">
        {leftIcon && (
          <span className="pointer-events-none absolute left-3 text-[#64748B]">{leftIcon}</span>
        )}
        <input
          ref={ref}
          className={cn(
            'h-9 w-full rounded-lg border bg-white px-3 text-sm text-[#1E293B] placeholder:text-[#94A3B8] transition-colors focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-[#F8FAFC] disabled:text-[#64748B]',
            hasError
              ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
              : 'border-[#E2E8F0] focus:border-[#4355DB] focus:ring-[#4355DB]/15',
            leftIcon ? 'pl-9' : '',
            rightElement ? 'pr-9' : '',
            className
          )}
          {...rest}
        />
        {rightElement && <span className="absolute right-2.5 flex items-center">{rightElement}</span>}
      </div>
    );
  }
);

Input.displayName = 'Input';
