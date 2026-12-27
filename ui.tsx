import { ReactNode, useEffect } from 'react'
import { AlertCircle, Loader2, RefreshCw, X } from 'lucide-react'

/* ---------- Button ---------- */
type ButtonVariant = 'primary' | 'navy' | 'secondary' | 'ghost' | 'danger' | 'green'

const buttonStyles: Record<ButtonVariant, string> = {
  primary: 'bg-brand-orange text-white hover:bg-brand-orangeDark shadow-sm',
  navy: 'bg-brand-navy text-white hover:bg-brand-navy2 shadow-sm',
  secondary: 'bg-white text-brand-navy border border-slate-300 hover:bg-slate-50',
  ghost: 'bg-transparent text-slate-600 hover:bg-slate-100',
  danger: 'bg-brand-red text-white hover:bg-red-600 shadow-sm',
  green: 'bg-brand-green text-white hover:bg-emerald-700 shadow-sm',
}

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: 'sm' | 'md' | 'lg' }) {
  const sizeCls = size === 'sm' ? 'px-2.5 py-1.5 text-xs gap-1.5 rounded-lg' : size === 'lg' ? 'px-5 py-3 text-sm gap-2 rounded-xl' : 'px-3.5 py-2 text-sm gap-2 rounded-xl'
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange/50 disabled:opacity-50 disabled:cursor-not-allowed ${sizeCls} ${buttonStyles[variant]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  )
}

/* ---------- Card ---------- */
export function Card({ className = '', children }: { className?: string; children: ReactNode }) {
  return <div className={`card ${className}`}>{children}</div>
}

/* ---------- Badge ---------- */
type Tone = 'green' | 'red' | 'orange' | 'gray' | 'navy' | 'blue'

const tones: Record<Tone, string> = {
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  red: 'bg-red-50 text-red-700 ring-red-600/20',
  orange: 'bg-orange-50 text-orange-700 ring-orange-500/25',
  gray: 'bg-slate-100 text-slate-600 ring-slate-500/15',
  navy: 'bg-slate-900 text-white ring-slate-900/10',
  blue: 'bg-blue-50 text-blue-700 ring-blue-600/20',
}

export function Badge({ tone = 'gray', children, className = '' }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset whitespace-nowrap ${tones[tone]} ${className}`}>
      {children}
    </span>
  )
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { tone: Tone; label: string }> = {
    paid: { tone: 'green', label: 'Paid' },
    partial: { tone: 'blue', label: 'Partial' },
    pending: { tone: 'orange', label: 'Pending' },
    unpaid: { tone: 'gray', label: 'Unpaid' },
    overdue: { tone: 'red', label: 'Overdue' },
    low: { tone: 'orange', label: 'Low stock' },
    out: { tone: 'red', label: 'Out of stock' },
    ok: { tone: 'green', label: 'In stock' },
    completed: { tone: 'green', label: 'OCR done' },
    unavailable: { tone: 'orange', label: 'OCR off' },
    not_applicable: { tone: 'gray', label: 'PDF' },
    pending_ocr: { tone: 'gray', label: 'OCR pending' },
  }
  const item = map[status] || { tone: 'gray' as Tone, label: status }
  return <Badge tone={item.tone}>{item.label}</Badge>
}

/* ---------- Modal ---------- */
const modalSizes = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' }

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  size = 'md',
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  children: ReactNode
  footer?: ReactNode
  size?: keyof typeof modalSizes
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-navy/50 p-3 backdrop-blur-sm sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className={`card flex max-h-[93vh] w-full flex-col overflow-hidden shadow-pop ${modalSizes[size]}`}>
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <h3 className="text-base font-bold text-brand-navy">{title}</h3>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700" aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50/70 px-5 py-3.5">{footer}</div>}
      </div>
    </div>
  )
}

/* ---------- Page header ---------- */
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-brand-navy sm:text-[28px]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

/* ---------- Field ---------- */
export function Field({ label, children, className = '', hint }: { label: string; children: ReactNode; className?: string; hint?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-400">{hint}</span>}
    </label>
  )
}

/* ---------- Loading / error / empty ---------- */
export function Spinner({ className = 'h-5 w-5' }: { className?: string }) {
  return <Loader2 className={`animate-spin ${className}`} />
}

export function LoadingBlock({ text = 'Loading...' }: { text?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
      <Spinner /> {text}
    </div>
  )
}

export function ErrorBlock({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="card flex flex-col items-center justify-center gap-3 p-10 text-center">
      <AlertCircle className="text-brand-red" size={28} />
      <p className="text-sm font-medium text-slate-700">{message}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          <RefreshCw size={14} /> Try again
        </Button>
      )}
    </div>
  )
}

export function EmptyState({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-14 text-center">
      {icon && <div className="mb-1 flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-50 text-brand-orange">{icon}</div>}
      <p className="text-sm font-semibold text-brand-navy">{title}</p>
      {text && <p className="max-w-sm text-sm text-slate-500">{text}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

/* ---------- Stat card ---------- */
export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'navy',
}: {
  label: string
  value: string
  hint?: string
  icon?: ReactNode
  tone?: 'navy' | 'orange' | 'green' | 'red'
}) {
  const iconTone: Record<string, string> = {
    navy: 'bg-slate-100 text-brand-navy',
    orange: 'bg-orange-50 text-brand-orange',
    green: 'bg-emerald-50 text-brand-green',
    red: 'bg-red-50 text-brand-red',
  }
  return (
    <div className="card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
        {icon && <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${iconTone[tone]}`}>{icon}</span>}
      </div>
      <p className="mt-2 text-xl font-extrabold tracking-tight text-brand-navy sm:text-2xl">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  )
}

/* ---------- Toggle chip ---------- */
export function ToggleChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
        active ? 'bg-brand-navy text-white shadow-sm' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
      }`}
    >
      {children}
    </button>
  )
}
