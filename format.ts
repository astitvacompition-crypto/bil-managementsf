export function money(value: number | string | null | undefined): string {
  const n = Number(value ?? 0)
  const symbol = localStorage.getItem('lp_currency_symbol') || 'Rs.'
  const formatted = (Number.isFinite(n) ? n : 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  return symbol.length > 1 ? `${symbol} ${formatted}` : `${symbol}${formatted}`
}

export function num(value: number | string | null | undefined, digits = 2): string {
  const n = Number(value ?? 0)
  return (Number.isFinite(n) ? n : 0).toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  })
}

export function todayISO(): string {
  const d = new Date()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

export function addDaysISO(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() + days)
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

export function shortDate(iso: string | null | undefined): string {
  if (!iso) return '-'
  const d = new Date(iso.length <= 10 ? `${iso}T00:00:00` : iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function dateTime(iso: string | null | undefined): string {
  if (!iso) return '-'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export function bytes(size: number | null | undefined): string {
  const n = Number(size || 0)
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / (1024 * 1024)).toFixed(2)} MB`
}

export function docCategoryLabel(category: string): string {
  const map: Record<string, string> = {
    bill: 'Bill',
    invoice: 'Invoice',
    receipt: 'Receipt',
    purchase_bill: 'Purchase bill',
    sales_bill: 'Sales bill',
    expense: 'Expense',
    contract: 'Contract',
    id_proof: 'ID proof',
    other: 'Other',
  }
  return map[category] || category
}

export const DOC_CATEGORIES = [
  'bill', 'invoice', 'receipt', 'purchase_bill', 'sales_bill', 'expense', 'contract', 'id_proof', 'other',
] as const

export const EXPENSE_CATEGORIES = [
  'Maintenance', 'Rent', 'Electricity', 'Salary', 'Transport', 'Purchase', 'Office', 'Marketing', 'Repair', 'Other',
]

export const PAYMENT_METHODS = ['cash', 'upi', 'bank transfer', 'card', 'cheque', 'other']

export const UNITS = ['pcs', 'kg', 'g', 'ltr', 'ml', 'box', 'pack', 'dozen', 'meter', 'hour']

export function fileAcceptForDocs(): string {
  return '.pdf,.jpg,.jpeg,.png,.webp,.bmp,.tif,.tiff'
}

export function formatDateForInput(iso: string | null | undefined): string {
  if (!iso) return ''
  return iso.slice(0, 10)
}
