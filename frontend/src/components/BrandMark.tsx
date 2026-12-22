import { cn } from '@/lib/utils';

interface BrandMarkProps {
  className?: string;
  showWordmark?: boolean;
  /** For use on an ink background. */
  inverted?: boolean;
}

/**
 * PensionSetu in the Qyverix family style: a line-drawn bridge ("setu") with a vermilion
 * keystone, and the product name with its second half in vermilion (as BusinessOS does).
 */
export function BrandMark({ className, showWordmark = true, inverted = false }: BrandMarkProps) {
  const ink = inverted ? '#F1EEE6' : 'currentColor';
  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 select-none shrink-0',
        inverted ? 'text-paper' : 'text-ink dark:text-paper',
        className,
      )}
    >
      <svg width="30" height="30" viewBox="0 0 64 64" fill="none" aria-hidden="true" className="shrink-0">
        <path d="M9 47C13 29 21.5 21 32 21C42.5 21 51 29 55 47" stroke={ink} strokeWidth="5.5" strokeLinecap="round" />
        <path d="M5 47H59" stroke={ink} strokeWidth="5.5" strokeLinecap="round" />
        <path d="M21 47V35M32 47V30M43 47V35" stroke={ink} strokeWidth="4" strokeLinecap="round" />
        <circle cx="32" cy="11" r="5" fill="#E2452A" />
      </svg>
      {showWordmark && (
        <span className="text-[1.15rem] font-semibold leading-none tracking-[-0.03em]">
          Pension<span className="text-verm">Setu</span>
        </span>
      )}
    </span>
  );
}
