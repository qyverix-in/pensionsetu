import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from '@radix-ui/react-slot';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-orange focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 touch-target',
  {
    variants: {
      variant: {
        primary:
          'bg-teal-deep text-white hover:bg-teal-primary active:scale-[0.99] shadow-sm dark:bg-mint dark:text-teal-deep dark:hover:bg-white',
        secondary:
          'bg-teal-primary text-white hover:bg-teal-hover active:scale-[0.99] shadow-sm',
        accent:
          'bg-accent-orange text-teal-deep hover:bg-accent-amber active:scale-[0.99] shadow-sm',
        outline:
          'border border-teal-deep/25 bg-white text-teal-deep hover:bg-teal-soft dark:border-mint/30 dark:bg-transparent dark:text-mint dark:hover:bg-white/10',
        ghost:
          'text-ink hover:bg-teal-soft/80 dark:text-[#EEF7F5] dark:hover:bg-white/10',
        danger:
          'bg-rose-700 text-white hover:bg-rose-800 active:scale-[0.99] shadow-sm',
      },
      size: {
        sm: 'h-9 px-3.5 text-xs rounded-lg',
        md: 'h-11 px-5 text-sm',
        lg: 'h-12 px-6 text-base',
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
        'rounded-2xl border border-border bg-card text-card-foreground shadow-card',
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
  <h3 className={cn('text-lg font-bold tracking-tight text-teal-deep dark:text-white', className)} {...props} />
);

export const CardContent = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('p-5 sm:p-6 pt-2', className)} {...props} />
);

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'flex h-11 w-full rounded-xl border border-input bg-white px-3.5 py-2 text-sm text-ink shadow-xs transition-colors placeholder:text-muted-foreground/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-primary disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#0A292A] dark:text-[#EEF7F5]',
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
        'flex min-h-[90px] w-full rounded-xl border border-input bg-white px-3.5 py-2.5 text-sm text-ink shadow-xs placeholder:text-muted-foreground/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-primary disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#0A292A] dark:text-[#EEF7F5]',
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
        'flex h-11 w-full rounded-xl border border-input bg-white px-3.5 py-2 text-sm text-ink shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-primary disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#0A292A] dark:text-[#EEF7F5]',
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
    className={cn('text-sm font-semibold text-teal-deep dark:text-mint/95 block mb-1.5', className)}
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
    default: 'bg-teal-soft text-teal-deep border-mint dark:bg-teal-deep dark:text-mint dark:border-teal-primary',
    teal: 'bg-teal-deep text-white border-teal-deep dark:bg-mint dark:text-teal-deep',
    mint: 'bg-mint/45 text-teal-deep border-mint dark:bg-mint/20 dark:text-mint dark:border-mint/30',
    orange: 'bg-accent-orange/25 text-[#6D350A] border-accent-orange/60 dark:bg-accent-orange/20 dark:text-accent-orange',
    danger: 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800',
    success: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800',
    neutral: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold leading-5',
        styles[variant],
        className,
      )}
      {...props}
    />
  );
};

export const FieldError = ({ message }: { message?: string | null }) =>
  message ? (
    <p role="alert" className="mt-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
      {message}
    </p>
  ) : null;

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
      className={cn('h-2.5 w-full overflow-hidden rounded-full bg-teal-deep/10 dark:bg-white/10', className)}
    >
      <div
        className="h-full rounded-full bg-teal-primary transition-all duration-500 ease-out dark:bg-mint"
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
      'relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-orange',
      checked ? 'bg-teal-primary dark:bg-mint' : 'bg-teal-deep/20 dark:bg-white/20',
    )}
  >
    <span
      className={cn(
        'pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform dark:bg-teal-deep',
        checked ? 'translate-x-5' : 'translate-x-0.5',
      )}
    />
  </button>
);
