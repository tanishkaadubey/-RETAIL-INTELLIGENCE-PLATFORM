import { AlertCircleIcon, CheckCircleIcon } from './Icons';

export function Spinner({ size = 'md', className = '' }) {
  const sizes = {
    sm: 'h-4 w-4 border-2',
    md: 'h-5 w-5 border-2',
    lg: 'h-8 w-8 border-[2.5px]',
  };

  return (
    <span
      role="status"
      aria-label="Loading"
      className={`inline-block animate-spin rounded-full border-current border-t-transparent ${sizes[size] || sizes.md} ${className}`}
    />
  );
}

export function Badge({ children, variant = 'neutral', className = '' }) {
  const variants = {
    neutral:
      'bg-slate-100 text-slate-700 ring-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700',
    primary:
      'bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:ring-blue-500/30',
    violet:
      'bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-500/30',
    cyan:
      'bg-cyan-50 text-cyan-700 ring-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:ring-cyan-500/30',
    success:
      'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30',
    warning:
      'bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30',
    danger:
      'bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-500/30',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${variants[variant] || variants.neutral} ${className}`}
    >
      {children}
    </span>
  );
}

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  type = 'button',
  disabled = false,
  loading = false,
  className = '',
  ...props
}) {
  const variants = {
    primary:
      'bg-blue-600 text-white shadow-sm hover:bg-blue-700 focus-visible:outline-blue-600 disabled:bg-blue-400 dark:bg-blue-600 dark:hover:bg-blue-500 dark:disabled:bg-blue-800',
    secondary:
      'bg-white text-slate-700 shadow-sm ring-1 ring-inset ring-slate-300 hover:bg-slate-50 focus-visible:outline-blue-600 disabled:opacity-60 dark:bg-[#222634] dark:text-slate-200 dark:ring-[#2e3446] dark:hover:bg-[#2a2f40]',
    ghost:
      'bg-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-blue-600 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white',
    danger:
      'bg-rose-600 text-white shadow-sm hover:bg-rose-700 focus-visible:outline-rose-600 disabled:bg-rose-400',
  };

  const sizes = {
    sm: 'px-3 py-1.5 text-xs font-medium rounded-lg',
    md: 'px-4 py-2 text-sm font-medium rounded-lg',
    lg: 'px-5 py-2.5 text-sm font-semibold rounded-xl',
  };

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex cursor-pointer items-center justify-center gap-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed ${variants[variant] || variants.primary} ${sizes[size] || sizes.md} ${className}`}
      {...props}
    >
      {loading && <Spinner size="sm" />}
      {children}
    </button>
  );
}

export function Card({ children, className = '', padding = 'p-4 sm:p-6' }) {
  return (
    <div
      className={`rounded-xl border border-slate-200/90 bg-white shadow-xs dark:border-[#2e3446] dark:bg-[#1a1d27] ${padding} ${className}`}
    >
      {children}
    </div>
  );
}

export function MetricCard({
  label,
  value,
  supporting,
  icon: Icon,
  iconClassName = '',
  indicatorColor,
  labelClassName = '',
  valueClassName = '',
  className = '',
}) {
  const labelColorClass =
    labelClassName || 'text-slate-500 dark:text-slate-400';
  const valueColorClass =
    valueClassName || 'text-slate-900 dark:text-slate-50';

  return (
    <Card
      padding="p-4 sm:p-5"
      className={`flex h-full min-h-[132px] flex-col ${className}`}
    >
      <div className="flex min-h-8 items-start justify-between gap-2">
        <p
          title={typeof label === 'string' ? label : undefined}
          className={`line-clamp-2 min-w-0 flex-1 text-[11px] font-semibold uppercase leading-4 tracking-wide ${labelColorClass}`}
        >
          {label}
        </p>
        {Icon && (
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${iconClassName}`}
          >
            <Icon className="h-4 w-4" />
          </div>
        )}
        {!Icon && indicatorColor && (
          <span
            className="mt-1 h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: indicatorColor }}
            aria-hidden="true"
          />
        )}
      </div>
      <p
        className={`mt-1 flex min-h-8 items-center break-words text-[clamp(1.125rem,1.35vw,1.5rem)] font-bold leading-tight tracking-tight tabular-nums ${valueColorClass}`}
      >
        {value}
      </p>
      <div className="mt-auto min-h-5 pt-1 text-xs leading-4 text-slate-500 dark:text-slate-400">
        {supporting}
      </div>
    </Card>
  );
}

export function Alert({
  variant = 'info',
  title,
  children,
  action,
  className = '',
}) {
  const styles = {
    error: {
      container:
        'border-rose-200 bg-rose-50/90 text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200',
      icon: 'text-rose-600 dark:text-rose-400',
      Icon: AlertCircleIcon,
    },
    warning: {
      container:
        'border-amber-200 bg-amber-50/90 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200',
      icon: 'text-amber-600 dark:text-amber-400',
      Icon: AlertCircleIcon,
    },
    success: {
      container:
        'border-emerald-200 bg-emerald-50/90 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200',
      icon: 'text-emerald-600 dark:text-emerald-400',
      Icon: CheckCircleIcon,
    },
    info: {
      container:
        'border-blue-200 bg-blue-50/90 text-blue-900 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-200',
      icon: 'text-blue-600 dark:text-blue-400',
      Icon: AlertCircleIcon,
    },
  };

  const config = styles[variant] || styles.info;
  const StatusIcon = config.Icon;

  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={`flex flex-col gap-3 rounded-xl border px-4 py-3 text-sm sm:flex-row sm:items-start sm:justify-between ${config.container} ${className}`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <StatusIcon className={`mt-0.5 h-4 w-4 shrink-0 ${config.icon}`} />
        <div className="min-w-0 space-y-0.5">
          {title && <p className="font-semibold break-words">{title}</p>}
          {children && <div className="text-sm opacity-90 break-words">{children}</div>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className = '',
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-6 py-12 text-center dark:border-[#2e3446] dark:bg-[#222634]/50 ${className}`}
    >
      {Icon && (
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-white text-blue-600 shadow-xs ring-1 ring-slate-200 dark:bg-[#1a1d27] dark:text-blue-400 dark:ring-[#2e3446]">
          <Icon className="h-5 w-5" />
        </div>
      )}
      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
        {title}
      </h3>
      {description && (
        <p className="mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, description, badge, actions }) {
  return (
    <div className="flex flex-col gap-3 border-b border-slate-200/80 pb-5 dark:border-[#2e3446] sm:flex-row sm:items-center sm:justify-between">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 sm:text-2xl">
            {title}
          </h1>
          {badge}
        </div>
        {description && (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="no-print flex flex-wrap items-center gap-2.5">
          {actions}
        </div>
      )}
    </div>
  );
}
