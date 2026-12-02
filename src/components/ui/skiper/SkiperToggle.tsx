/**
 * Source: Skiper UI (https://skiper-ui.com/components/skiper4) — Free Component
 * Author: @gurvinder-singh02 (https://skiper-ui.com)
 * Inspired by https://toggles.dev/ (Open Source CSS Theme Toggles by Alfie Jones).
 * License: Free to use and modify in personal and commercial projects with attribution to Skiper UI.
 * Adapted to normalize `framer-motion` -> `motion/react`, unique SVG clipPath IDs, and Textile ERP tokens.
 */
import { useId, useState } from 'react';
import { motion } from 'motion/react';
import { cn } from '@/utils/cn';

export interface SkiperToggleButtonProps {
  active?: boolean;
  onToggle?: (next: boolean) => void;
  className?: string;
  label?: string;
}

export const SkiperToggleButton = ({
  active,
  onToggle,
  className = '',
  label = 'Toggle view mode',
}: SkiperToggleButtonProps) => {
  const [internalActive, setInternalActive] = useState(false);
  const clipId = useId().replace(/:/g, '');
  const isToggled = active ?? internalActive;

  const handleClick = () => {
    const next = !isToggled;
    if (active === undefined) {
      setInternalActive(next);
    }
    onToggle?.(next);
  };

  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={isToggled}
      className={cn(
        'inline-flex items-center justify-center rounded-lg border border-[#E2E8F0] p-1.5 transition-all duration-200 active:scale-95',
        isToggled
          ? 'bg-[#172554] text-white border-[#172554]'
          : 'bg-white text-[#1E293B] hover:border-[#4355DB]/50',
        className
      )}
      onClick={handleClick}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        fill="currentColor"
        strokeLinecap="round"
        viewBox="0 0 32 32"
        className="h-5 w-5"
      >
        <clipPath id={`skiper-clip-${clipId}`}>
          <motion.path
            initial={false}
            animate={{ y: isToggled ? 10 : 0, x: isToggled ? -12 : 0 }}
            transition={{ ease: 'easeInOut', duration: 0.35 }}
            d="M0-5h30a1 1 0 0 0 9 13v24H0Z"
          />
        </clipPath>
        <g clipPath={`url(#skiper-clip-${clipId})`}>
          <motion.circle
            r={8}
            initial={{ r: isToggled ? 10 : 8 }}
            animate={{ r: isToggled ? 10 : 8 }}
            transition={{ ease: 'easeInOut', duration: 0.35 }}
            cx="16"
            cy="16"
          />
          <motion.g
            initial={false}
            animate={{
              rotate: isToggled ? -100 : 0,
              scale: isToggled ? 0.5 : 1,
              opacity: isToggled ? 0 : 1,
            }}
            transition={{ ease: 'easeInOut', duration: 0.35 }}
            stroke="currentColor"
            strokeWidth="1.5"
          >
            <path d="M16 5.5v-4" />
            <path d="M16 30.5v-4" />
            <path d="M1.5 16h4" />
            <path d="M26.5 16h4" />
            <path d="m23.4 8.6 2.8-2.8" />
            <path d="m5.7 26.3 2.9-2.9" />
            <path d="m5.8 5.8 2.8 2.8" />
            <path d="m23.4 23.4 2.9 2.9" />
          </motion.g>
        </g>
      </svg>
    </button>
  );
};

