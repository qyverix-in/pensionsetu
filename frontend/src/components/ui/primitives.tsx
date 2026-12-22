import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from '@radix-ui/react-slot';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[5px] text-sm font-semibold transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-accent-orange focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 touch-target',
  {
    variants: {
      variant: {
        primary:
          'bg-ink text-paper hover:bg-black dark:bg-paper dark:text-ink dark:hover:bg-paper-sheet',
        secondary:
          'bg-[#2B2925] text-paper hover:bg-ink dark:bg-[#3A3833] dark:hover:bg-[#4A4740]',
        accent:
          'bg-verm text-white hover:bg-verm-ink',
        outline:
          'border border-ink/25 bg-transparent text-ink hover:border-ink/60 hover:bg-paper-sheet dark:border-paper/25 dark:text-paper dark:hover:border-paper/60 dark:hover:bg-white/5',
        ghost:
          'text-ink hover:bg-paper-2 dark:text-paper dark:hover:bg-white/10',
        danger:
          'bg-[#C2321B] text-white hover:bg-[#9E2814]',
      },
      size: {
        sm: 'h-9 px-3.5 text-xs',
        md: 'h-11 px-5 text-sm',
        lg: 'h-12 px-6 text-[0.95rem]',
        icon: 'h-10 w-10 p-0',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        ref={ref}
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';

export const Card = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        'rounded-[6px] border border-border bg-card text-card-foreground',
        className,
      )}
      {...props}
    />
  ),
);
Card.displayName = 'Card';

export const CardHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('p-5 sm:p-6 pb-3 flex flex-col gap-1.5', className)} {...props} />
);

export const CardTitle = ({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
  <h3 className={cn('text-lg font-semibold tracking-tight text-ink dark:text-paper', className)} {...props} />
);

export const CardContent = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('p-5 sm:p-6 pt-2', className)} {...props} />
);

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'flex h-11 w-full rounded-[5px] border border-input bg-paper-sheet px-3.5 py-2 text-base text-ink transition-colors placeholder:text-mute/90 focus-visible:outline-none focus-visible:border-ink focus-visible:ring-2 focus-visible:ring-accent-orange/70 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#1B1A18] dark:text-paper dark:focus-visible:border-paper',
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = 'Input';

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        'flex min-h-[90px] w-full rounded-[5px] border border-input bg-paper-sheet px-3.5 py-2.5 text-base text-ink placeholder:text-mute/90 focus-visible:outline-none focus-visible:border-ink focus-visible:ring-2 focus-visible:ring-accent-orange/70 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#1B1A18] dark:text-paper dark:focus-visible:border-paper',
        className,
      )}
      {...props}
    />
  ),
);
Textarea.displayName = 'Textarea';

export const SelectInput = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(
        'flex h-11 w-full rounded-[5px] border border-input bg-paper-sheet px-3.5 py-2 text-base text-ink focus-visible:outline-none focus-visible:border-ink focus-visible:ring-2 focus-visible:ring-accent-orange/70 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#1B1A18] dark:text-paper dark:focus-visible:border-paper',
        className,
      )}
      {...props}
    >
      {children}
    </select>
  ),
);
SelectInput.displayName = 'SelectInput';

export const Label = ({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) => (
  <label
    className={cn('text-sm font-medium text-ink dark:text-paper/90 block mb-1.5', className)}
    {...props}
  />
);

export const Badge = ({
  className,
  variant = 'default',
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & {
  variant?: 'default' | 'teal' | 'mint' | 'orange' | 'danger' | 'success' | 'neutral';
}) => {
  const styles: Record<string, string> = {
    default: 'bg-paper-2 text-ink border-ink/15 dark:bg-white/5 dark:text-paper dark:border-paper/20',
    teal: 'bg-ink text-paper border-ink dark:bg-paper dark:text-ink dark:border-paper',
    mint: 'bg-doc-pran text-doc-pran-ink border-doc-pran-ink/25 dark:bg-doc-pran/15 dark:text-doc-pran dark:border-doc-pran/30',
    orange: 'bg-doc-note text-doc-note-ink border-doc-note-ink/25 dark:bg-doc-note/15 dark:text-doc-note dark:border-doc-note/30',
    danger: 'bg-doc-form text-[#9E2814] border-[#9E2814]/25 dark:bg-[#C2321B]/15 dark:text-[#F4B5A8] dark:border-[#C2321B]/40',
    success: 'bg-doc-pran text-[#0F5C3E] border-[#147A52]/30 dark:bg-[#147A52]/15 dark:text-[#9FD9BF] dark:border-[#147A52]/40',
    neutral: 'bg-paper-2 text-mute border-ink/10 dark:bg-white/5 dark:text-paper/75 dark:border-paper/15',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-0.5 text-xs font-medium leading-5',
        styles[variant],
        className,
      )}
      {...props}
    />
  );
};

/**
 * A problem with one field. Give `htmlFor` the input's id: the input is then marked invalid
 * and described by this message, so a screen reader says the problem when the field is reached.
 */
export const FieldError = ({ message, htmlFor }: { message?: string | null; htmlFor?: string }) => {
  const errorId = htmlFor ? `${htmlFor}-error` : undefined;
  React.useEffect(() => {
    if (!htmlFor || !message) return;
    const input = document.getElementById(htmlFor);
    if (!input || !errorId) return;
    const before = input.getAttribute('aria-describedby');
    const ids = new Set((before ?? '').split(/\s+/).filter(Boolean));
    ids.add(errorId);
    input.setAttribute('aria-describedby', Array.from(ids).join(' '));
    input.setAttribute('aria-invalid', 'true');
    return () => {
      input.removeAttribute('aria-invalid');
      const rest = (input.getAttribute('aria-describedby') ?? '').split(/\s+/).filter((id) => id && id !== errorId);
      if (rest.length) input.setAttribute('aria-describedby', rest.join(' '));
      else input.removeAttribute('aria-describedby');
    };
  }, [htmlFor, errorId, message]);
  return message ? (
    <p id={errorId} role="alert" className="mt-1.5 text-sm font-medium text-[#B8301A] dark:text-[#F4B5A8]">
      {message}
    </p>
  ) : null;
};

export const Skeleton = ({ className }: { className?: string }) => (
  <div aria-hidden="true" className={cn('skeleton', className)} />
);

export const ProgressBar = ({ value, className, label }: { value: number; className?: string; label?: string }) => {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label || 'Progress'}
      className={cn('h-2 w-full overflow-hidden rounded-[2px] bg-ink/10 dark:bg-white/10', className)}
    >
      <div
        className="h-full rounded-[2px] bg-ink transition-all duration-500 ease-out dark:bg-paper"
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
};

export const ToggleSwitch = ({
  checked,
  onChange,
  label,
  id,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  id?: string;
}) => (
  <button
    id={id}
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={() => onChange(!checked)}
    className={cn(
      'relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-accent-orange focus-visible:ring-offset-2',
      checked ? 'border-ink bg-ink dark:border-paper dark:bg-paper' : 'border-ink/45 bg-paper-2 dark:border-paper/40 dark:bg-white/5',
    )}
  >
    <span
      className={cn(
        'pointer-events-none inline-block h-5 w-5 transform rounded-full transition-transform duration-200 ease-out',
        checked ? 'translate-x-[1.35rem] bg-paper dark:bg-ink' : 'translate-x-[0.2rem] bg-ink/55 dark:bg-paper/60',
      )}
    />
  </button>
);
