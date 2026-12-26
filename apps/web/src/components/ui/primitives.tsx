'use client';

import { m, useReducedMotion, type HTMLMotionProps } from 'motion/react';
import { Slot } from '@radix-ui/react-slot';
import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Info, X } from 'lucide-react';
import { useModalDialog } from './useModalDialog';
import { useI18n } from '@/i18n/I18nProvider';
import { BoslaBrandLogo } from '@/components/layout/BoslaBrand';

export function Button({
  variant = 'primary',
  size = 'md',
  asChild = false,
  loading = false,
  disabled,
  'aria-busy': ariaBusy,
  className = '',
  children,
  ...props
}: Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onDrag' | 'onDragStart' | 'onDragEnd' | 'onAnimationStart'> & {
  variant?:
    | 'primary'
    | 'secondary'
    | 'navy'
    | 'gold'
    | 'success'
    | 'outline'
    | 'glass'
    | 'danger'
    | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  asChild?: boolean;
}) {
  const hasCustomSurface = /(?:^|\s)!?(?:bg-|text-|!text-)/.test(className);
  const variants: Record<string, string> = {
    primary:
      'bg-bosla-primary text-bosla-ctaInk font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_8px_20px_-8px_rgba(94,34,220,0.35)] hover:bg-bosla-primaryHover active:scale-[0.97] disabled:opacity-50',
    secondary: hasCustomSurface
      ? 'border border-bosla-line font-semibold active:scale-[0.97] disabled:opacity-50'
      : 'border border-bosla-controlBorder bg-bosla-secondary text-bosla-secondaryInk font-semibold shadow-[inset_0_1px_0_rgba(238,240,255,0.07)] hover:border-bosla-borderActive hover:bg-bosla-surfaceHover active:scale-[0.97] disabled:opacity-50',
    navy: 'border border-bosla-line bg-bosla-deep text-bosla-ink font-semibold hover:border-bosla-borderActive hover:bg-bosla-surfaceHover active:scale-[0.97] disabled:opacity-50',
    gold: 'border border-bosla-warning/45 bg-bosla-warning/15 text-bosla-warning font-semibold hover:bg-bosla-warning/25 active:scale-[0.97] disabled:opacity-50',
    success:
      'bg-bosla-success text-bosla-onSuccess font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.28)] hover:opacity-90 active:scale-[0.97] disabled:opacity-50',
    outline: hasCustomSurface
      ? 'border border-bosla-line font-semibold active:scale-[0.97] disabled:opacity-50'
      : 'border border-bosla-controlBorder bg-bosla-secondary text-bosla-secondaryInk font-semibold hover:border-bosla-borderActive hover:bg-bosla-surfaceHover active:scale-[0.97] disabled:opacity-50',
    glass:
      'border border-bosla-line bg-bosla-surface/80 text-bosla-ink font-semibold hover:border-bosla-borderActive hover:bg-bosla-surfaceHover active:scale-[0.97] disabled:opacity-50',
    danger:
      'border border-bosla-danger/40 bg-bosla-danger/15 text-bosla-danger font-semibold hover:bg-bosla-danger/25 active:scale-[0.97] disabled:opacity-50',
    ghost:
      'text-bosla-muted font-medium hover:bg-bosla-surfaceHover hover:text-bosla-ink active:scale-[0.97]',
  };
  const sizes: Record<string, string> = {
    sm: 'min-h-[40px] px-3.5 py-2 text-xs sm:text-sm',
    md: 'min-h-[44px] px-4 py-2.5 text-sm',
    lg: 'min-h-[48px] px-6 py-3 text-base',
  };
  const sharedClassName = `bosla-ui-btn-${variant} inline-flex items-center justify-center gap-2 rounded-lg transition-[color,background-color,border-color,box-shadow] duration-150 ease-crisp motion-reduce:transition-none cursor-pointer disabled:cursor-not-allowed ${variants[variant].replace('active:scale-[0.97]', '')} ${sizes[size]} ${className}`;
  if (asChild) {
    return <Slot {...props} className={sharedClassName} aria-busy={ariaBusy ?? (loading || undefined)}>{children}</Slot>;
  }
  return (
    <m.button
      {...props}
      disabled={Boolean(disabled || loading)}
      whileTap={disabled || loading ? undefined : { scale: 0.98 }}
      aria-busy={ariaBusy ?? (loading || undefined)}
      className={sharedClassName}
    >
      {children}
    </m.button>
  );
}

export const IconButton = React.forwardRef<
  HTMLButtonElement,
  React.ComponentPropsWithoutRef<'button'>
>(function IconButton({ className = '', type = 'button', ...props }, ref) {
  return (
    <button
      {...props}
      ref={ref}
      type={type}
      className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-bosla-line bg-bosla-surface text-bosla-ink transition-colors hover:border-bosla-borderActive focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bosla-borderActive cursor-pointer disabled:cursor-not-allowed ${className}`}
    />
  );
});

const statusIconTones = {
  info: 'border-bosla-primary/35 bg-bosla-primary/15 text-bosla-tealText',
  warning: 'border-bosla-warning/35 bg-bosla-warning/15 text-bosla-warning',
  success: 'border-bosla-success/35 bg-bosla-success/15 text-bosla-success',
  danger: 'border-bosla-danger/35 bg-bosla-danger/15 text-bosla-danger',
} as const;

export function StatusIcon({ tone, children }: {
  tone: keyof typeof statusIconTones;
  children: React.ReactNode;
}) {
  return (
    <span aria-hidden="true" className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border ${statusIconTones[tone]}`}>
      {children}
    </span>
  );
}

export function Badge({
  tone = 'neutral',
  className = '',
  children,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & {
  tone?: 'neutral' | 'info' | 'warning' | 'success' | 'danger' | 'purple';
  className?: string;
  children: React.ReactNode;
}) {
  const tones: Record<string, string> = {
    neutral: 'bg-bosla-deep text-bosla-muted border-bosla-line',
    info: 'bg-bosla-primary/15 text-bosla-tealText border-bosla-primary/35',
    warning: 'bg-bosla-warning/15 text-bosla-warning border-bosla-warning/35',
    success: 'bg-bosla-success/15 text-bosla-success border-bosla-success/35',
    danger: 'bg-bosla-danger/15 text-bosla-danger border-bosla-danger/35',
    purple: 'bg-bosla-purple/15 text-bosla-tealText border-bosla-purple/35',
  };
  return (
    <span
      {...props}
      className={`bosla-ui-badge-${tone} inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function Card({
  id,
  className = '',
  spotlight = false,
  children,
  ...props
}: HTMLMotionProps<'div'> & {
  id?: string;
  className?: string;
  spotlight?: boolean;
  children: React.ReactNode;
}) {
  const hasCustomBg = /(?:^|\s)!?bg-/.test(className);
  const hasCustomBorder = /(?:^|\s)!?border-(?!t-|b-|s-|e-|x-|y-|\d)/.test(className);
  return (
    <m.div
      whileHover={spotlight ? { y: -2 } : undefined}
      {...props}
      id={id}
      data-sc-spotlight={spotlight ? '' : undefined}
      className={`rounded-2xl border ${hasCustomBorder ? '' : 'border-bosla-line'} ${
        hasCustomBg ? '' : 'bosla-liquid-glass'
      } text-bosla-ink transition-colors duration-200 ${className}`}
    >
      {children}
    </m.div>
  );
}

export function SkeletonBlock({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`bosla-ui-skeleton animate-pulse rounded-xl bg-bosla-surfaceHover/65 ${className}`}
    />
  );
}

export function SkeletonDashboardGrid() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 space-y-6" aria-busy="true">
      <div className="grid gap-4 sm:grid-cols-3">
        <SkeletonBlock className="h-28 w-full" />
        <SkeletonBlock className="h-28 w-full" />
        <SkeletonBlock className="h-28 w-full" />
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <SkeletonBlock className="h-64 w-full" />
        <SkeletonBlock className="h-64 w-full" />
        <SkeletonBlock className="h-64 w-full" />
      </div>
    </div>
  );
}

export function Field({
  id,
  label,
  labelI18nKey,
  hint,
  error,
  required,
  children,
}: {
  id?: string;
  label: string;
  labelI18nKey?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  const autoId = React.useId();
  const fieldId = id || autoId;
  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={fieldId}
        data-bosla-i18n-key={labelI18nKey}
        className="text-sm font-semibold text-bosla-ink"
      >
        {label}
        {required && <span className="text-bosla-danger ms-1" aria-hidden="true">*</span>}
      </label>
      {children}
      {hint && !error && (
        <p id={`${fieldId}-hint`} className="text-xs sm:text-sm text-bosla-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${fieldId}-error`} role="alert" className="text-xs sm:text-sm font-semibold text-bosla-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export const inputClassName =
  'w-full min-h-[44px] rounded-xl border border-bosla-controlBorder bg-bosla-surface px-3.5 py-2.5 text-sm sm:text-base text-bosla-ink placeholder:text-bosla-muted transition-colors duration-150 focus:border-bosla-borderActive focus:ring-2 focus:ring-bosla-primary/25 focus:outline-none';

export const textareaClassName = `${inputClassName} min-h-[96px] resize-y`;

export function PasswordInput({
  id,
  value,
  onChange,
  placeholder,
  autoComplete,
  required,
  disabled,
  name,
  ariaInvalid,
  ariaDescribedBy,
}: {
  id: string;
  value?: string;
  onChange?: React.ChangeEventHandler<HTMLInputElement>;
  placeholder?: string;
  autoComplete?: string;
  required?: boolean;
  disabled?: boolean;
  name?: string;
  ariaInvalid?: boolean;
  ariaDescribedBy?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative flex items-center">
      <input
        id={id}
        name={name}
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        autoComplete={autoComplete}
        required={required}
        disabled={disabled}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
        className={`${inputClassName} pe-12 [&::-ms-reveal]:hidden`}
        dir="ltr"
      />
      <button
        type="button"
        disabled={disabled}
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Hide password / إخفاء كلمة المرور' : 'Show password / إظهار كلمة المرور'}
        aria-pressed={visible}
        className="absolute end-1.5 inline-flex h-10 w-10 items-center justify-center rounded-lg text-bosla-muted hover:bg-bosla-surfaceHover hover:text-bosla-ink cursor-pointer"
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

export function AlertBanner({
  tone = 'info',
  title,
  children,
  className = '',
  ...rest
}: React.HTMLAttributes<HTMLDivElement> & {
  tone?: 'info' | 'success' | 'warning' | 'danger';
  title?: string;
  children: React.ReactNode;
}) {
  const styles: Record<string, string> = {
    info: 'border-bosla-borderActive/40 bg-bosla-surface text-bosla-ink',
    success: 'border-bosla-success/45 bg-bosla-surface text-bosla-success',
    warning: 'border-bosla-warning/45 bg-bosla-surface text-bosla-warning',
    danger: 'border-bosla-danger/45 bg-bosla-surface text-bosla-danger',
  };
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={`rounded-xl border p-4 text-sm ${styles[tone]} ${className}`.trim()}
      {...rest}
    >
      <div className="flex items-start gap-2.5">
        {tone === 'success' ? (
          <CheckCircle2 className="h-5 w-5 shrink-0 text-bosla-success mt-0.5" />
        ) : tone === 'danger' ? (
          <AlertCircle className="h-5 w-5 shrink-0 text-bosla-danger mt-0.5" />
        ) : tone === 'warning' ? (
          <AlertCircle className="h-5 w-5 shrink-0 text-bosla-warning mt-0.5" />
        ) : (
          <Info className="h-5 w-5 shrink-0 text-bosla-tealText mt-0.5" />
        )}
        <div className="flex-1">
          {title && <p className="font-semibold mb-1">{title}</p>}
          <div className="text-bosla-ink/90">{children}</div>
        </div>
      </div>
    </div>
  );
}

export function NativeModal({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  const { t } = useI18n();
  const reducedMotion = useReducedMotion();
  const dialogRef = useModalDialog(open);
  const headingId = React.useId();

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      {...({ closedby: 'any' } as any)}
      aria-labelledby={headingId}
      className="bosla-dash-dialog open:flex open:flex-col max-h-[92dvh] w-[min(94vw,760px)] overflow-hidden rounded-2xl border border-bosla-line bosla-liquid-glass bosla-overlay-elevation p-0 text-bosla-ink"
    >
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-bosla-line bg-bosla-deep px-4 py-3 sm:px-6 text-bosla-ink">
        <h2 id={headingId} className="bosla-title-dialog min-w-0 break-words text-bosla-ink">
          {title}
        </h2>
        <IconButton onClick={onClose} aria-label={t('a11y.closeModal')}>
          <X className="h-5 w-5" aria-hidden="true" />
        </IconButton>
      </div>
      <m.div
        initial={reducedMotion ? false : { opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        className="min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 text-bosla-ink"
      >
        {children}
      </m.div>
    </dialog>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <Card className="p-8 text-center">
      {icon ? (
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-bosla-line bg-bosla-deep text-bosla-tealText">
          {icon}
        </div>
      ) : (
        <div className="mx-auto mb-4 inline-flex h-16 w-16 items-center justify-center rounded-2xl border border-bosla-line bg-bosla-deep p-3 shadow-sm">
          <BoslaBrandLogo alt="" className="h-10 w-10 object-contain opacity-90" />
        </div>
      )}
      <p className="text-lg font-semibold text-bosla-ink mb-2">{title}</p>
      <p className="text-sm text-bosla-muted max-w-md mx-auto mb-5">{description}</p>
      {action}
    </Card>
  );
}

export const EmptyStateCard = EmptyState;

export function EmptyNotice({ children }: { children: React.ReactNode }) {
  return <Card className="p-6 text-sm text-bosla-muted">{children}</Card>;
}

export const selectClassName =
  'min-h-[44px] w-full rounded-xl border border-bosla-controlBorder bg-bosla-surface px-3.5 py-2.5 text-sm text-bosla-ink focus:border-bosla-borderActive focus:outline-none disabled:opacity-55';

export function StatCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: string | number;
  icon?: React.ReactNode;
}) {
  return (
    <Card className="p-4 flex items-center justify-between gap-3">
      <div>
        <p className="text-xs font-semibold text-bosla-muted">{label}</p>
        <p className="mt-1 text-xl font-extrabold text-bosla-ink tabular-nums">{value}</p>
      </div>
      {icon && (
        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-bosla-line bg-bosla-deep text-bosla-tealText">
          {icon}
        </div>
      )}
    </Card>
  );
}
