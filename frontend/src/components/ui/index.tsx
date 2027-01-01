import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/utils/format';
import { Loader2 } from 'lucide-react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'gold' | 'success';
  size?: 'sm' | 'md' | 'lg' | 'icon';
  loading?: boolean;
}

export const Button: React.FC<ButtonProps> = ({
  className,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  children,
  ...props
}) => {
  const variants: Record<string, string> = {
    primary: 'bg-tam-brown-900 text-white hover:bg-tam-brown-800 border border-transparent shadow-sm',
    gold: 'bg-gradient-to-r from-sky-600 to-blue-600 text-white hover:from-sky-700 hover:to-blue-700 font-semibold border border-sky-500/30 shadow-sm',
    secondary: 'bg-tam-gold-soft text-tam-bronze-dark hover:bg-sky-200/70 border border-sky-200',
    outline: 'bg-white text-tam-brown-800 hover:bg-tam-canvas border border-tam-sand',
    ghost: 'bg-transparent text-tam-brown-700 hover:bg-tam-sand/50',
    danger: 'bg-red-600 text-white hover:bg-red-700 border border-transparent',
    success: 'bg-emerald-600 text-white hover:bg-emerald-700 border border-transparent',
  };
  const sizes: Record<string, string> = {
    sm: 'px-2.5 py-1.5 text-xs rounded-md gap-1.5',
    md: 'px-3.5 py-2 text-sm rounded-lg gap-2',
    lg: 'px-5 py-2.5 text-sm rounded-lg gap-2',
    icon: 'p-2 rounded-lg',
  };

  return (
    <button
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center font-medium transition-all duration-150 active:scale-[0.97] focus:outline-none focus:ring-2 focus:ring-tam-gold/40 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap',
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
};

export const Card: React.FC<{ className?: string; children: React.ReactNode }> = ({ className, children }) => (
  <div className={cn('tam-card', className)}>{children}</div>
);

export const Badge: React.FC<{
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'neutral' | 'gold' | 'brown';
  className?: string;
  children: React.ReactNode;
}> = ({ variant = 'default', className, children }) => {
  const styles: Record<string, string> = {
    default: 'bg-tam-canvas text-tam-brown-800 border-tam-sand',
    success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    warning: 'bg-amber-50 text-amber-800 border-amber-200',
    danger: 'bg-red-50 text-red-700 border-red-200',
    neutral: 'bg-stone-100 text-stone-600 border-stone-200',
    gold: 'bg-tam-gold-soft text-tam-bronze-dark border-tam-gold/50',
    brown: 'bg-tam-brown-800 text-tam-gold-light border-tam-brown-700',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap',
        styles[variant],
        className
      )}
    >
      {children}
    </span>
  );
};

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | 'full';
  children: React.ReactNode;
  footer?: React.ReactNode;
}> = ({ open, onClose, title, subtitle, size = 'lg', children, footer }) => {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;
  const maxWidths: Record<string, string> = {
    sm: 'max-w-md',
    md: 'max-w-xl',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
    '2xl': 'max-w-6xl',
    full: 'max-w-[95vw]',
  };
  return createPortal(
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="tam-backdrop-enter fixed inset-0 z-[80] flex items-center justify-center bg-tam-brown-950/60 backdrop-blur-[2px] p-3 sm:p-4"
    >
      <div
        className={cn(
          'tam-modal-enter w-full bg-white rounded-2xl border border-tam-sand shadow-elevated flex flex-col max-h-[92vh]',
          maxWidths[size]
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-tam-sand px-5 py-4">
          <div>
            <h3 className="text-base font-bold text-tam-brown-900">{title}</h3>
            {subtitle && <p className="text-xs text-tam-muted mt-0.5">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-stone-400 hover:bg-tam-canvas hover:text-stone-700 transition"
            aria-label="Tutup"
          >
            ✕
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="flex items-center justify-end gap-2 border-t border-tam-sand bg-tam-canvas/60 px-5 py-3 rounded-b-2xl">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};

export const ConfirmDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  loading?: boolean;
  variant?: 'danger' | 'primary' | 'success';
}> = ({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Ya, Lanjutkan',
  loading = false,
  variant = 'danger',
}) => (
  <Modal
    open={open}
    onClose={onClose}
    title={title}
    size="sm"
    footer={
      <>
        <Button variant="outline" onClick={onClose} disabled={loading}>
          Batal
        </Button>
        <Button variant={variant} onClick={onConfirm} loading={loading}>
          {confirmLabel}
        </Button>
      </>
    }
  >
    <p className="text-sm text-stone-700 leading-relaxed">{description}</p>
  </Modal>
);

export const EmptyState: React.FC<{
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
    {icon && (
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-tam-gold-soft text-tam-bronze">
        {icon}
      </div>
    )}
    <h4 className="text-sm font-semibold text-tam-brown-900">{title}</h4>
    {description && <p className="mt-1 max-w-md text-xs text-tam-muted">{description}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const Skeleton: React.FC<{ className?: string }> = ({ className }) => (
  <div className={cn('animate-pulse rounded-lg bg-tam-sand/60', className)} />
);

export const Pagination: React.FC<{
  page: number;
  totalPages: number;
  total: number;
  onPageChange: (page: number) => void;
}> = ({ page, totalPages, total, onPageChange }) => (
  <div className="no-print flex flex-col sm:flex-row items-center justify-between gap-2 pt-3 border-t border-tam-sand text-xs text-tam-muted">
    <span>
      Menampilkan halaman <strong className="text-tam-brown-900">{page}</strong> dari{' '}
      <strong className="text-tam-brown-900">{totalPages}</strong> (total{' '}
      <strong className="text-tam-brown-900">{total}</strong> data)
    </span>
    <div className="flex items-center gap-1.5">
      <Button
        variant="outline"
        size="sm"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        Sebelumnya
      </Button>
      <Button
        variant="outline"
        size="sm"
        disabled={page >= totalPages}
        onClick={() => onPageChange(page + 1)}
      >
        Berikutnya
      </Button>
    </div>
  </div>
);
