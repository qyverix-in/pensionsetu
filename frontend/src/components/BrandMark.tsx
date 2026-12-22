import { cn } from '@/lib/utils';

interface BrandMarkProps {
  className?: string;
  showWordmark?: boolean;
  inverted?: boolean;
}

export function BrandMark({ className, showWordmark = true, inverted = false }: BrandMarkProps) {
  return (
    <span className={cn('inline-flex items-center gap-2 sm:gap-2.5 select-none shrink-0', className)}>
      <svg
        width="32"
        height="32"
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className="shrink-0 sm:w-9 sm:h-9"
      >
        <rect
          width="64"
          height="64"
          rx="16"
          fill={inverted ? '#FFFFFF' : '#083B3C'}
        />
        <path
          d="M12 41C16 25 24 19 32 19C40 19 48 25 52 41"
          stroke={inverted ? '#087F78' : '#A6E4D3'}
          strokeWidth="5"
          strokeLinecap="round"
        />
        <path
          d="M10 41H54"
          stroke="#FFAA6A"
          strokeWidth="4.2"
          strokeLinecap="round"
        />
        <path
          d="M22 41V31M32 41V21M42 41V31"
          stroke={inverted ? '#083B3C' : '#A6E4D3'}
          strokeWidth="3"
          strokeLinecap="round"
          opacity="0.9"
        />
        <circle cx="32" cy="14" r="3.6" fill="#FFAA6A" />
      </svg>
      {showWordmark && (
        <span className="flex flex-col leading-none">
          <span
            className={cn(
              'text-[1.08rem] font-extrabold tracking-tight',
              inverted ? 'text-white' : 'text-teal-deep dark:text-white',
            )}
          >
            Pension<span className={inverted ? 'text-mint' : 'text-teal-primary dark:text-mint'}>Setu</span>
          </span>
          <span
            className={cn(
              'text-[0.65rem] font-semibold tracking-wide uppercase mt-0.5',
              inverted ? 'text-mint/85' : 'text-teal-primary/80 dark:text-mint/70',
            )}
          >
            Digital NPS Onboarding
          </span>
        </span>
      )}
    </span>
  );
}
