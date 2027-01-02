export type BillStatus = 'paid' | 'unpaid' | 'pending' | 'partial' | 'overdue'
export type BillType = 'purchase' | 'sale'

export interface Folder {
  id: number
  name: string
  parent_id: number | null
  color: string
  icon: string
  is_system: boolean
  document_count: number
  children: Folder[]
}

export interface BillItem {
  id?: number
  description: string
  quantity: number
  unit: string
  unit_price: number
  amount?: number
}

export interface Bill {
  id: number
  bill_number: string
  bill_type: BillType
  party_id: number | null
  party_name: string | null
  bill_date: string | null
  due_date: string | null
  subtotal: number
  discount: number
  tax_amount: number
  total_amount: number
  paid_amount: number
  balance: number
  status: BillStatus
  notes: string | null
  document_id: number | null
  created_at: string | null
  items?: BillItem[]
}

export interface BillDetail extends Bill {
  items: BillItem[]
  payments: Payment[]
  party: { id: number; name: string; kind: string; phone?: string | null; gstin?: string | null } | null
  document: { id: number; doc_number: string; name: string; file_url: string } | null
}

export interface Party {
  id: number
  kind: 'supplier' | 'customer'
  name: string
  contact_person: string | null
  phone: string | null
  email: string | null
  address: string | null
  gstin: string | null
  opening_balance: number
  credit_limit: number
  notes: string | null
  outstanding: number
  bill_count: number
  created_at: string | null
}

export interface PartyDetail extends Party {
  bills: Bill[]
  payments: Payment[]
}

export interface Payment {
  id: number
  bill_id: number | null
  bill_number: string | null
  bill_type: BillType | null
  party_id: number | null
  party_name: string | null
  direction: 'in' | 'out'
  amount: number
  pay_date: string | null
  method: string | null
  reference: string | null
  notes: string | null
  created_at: string | null
}

export interface Expense {
  id: number
  category: string
  amount: number
  expense_date: string | null
  description: string | null
  vendor: string | null
  payment_method: string | null
  reference: string | null
  created_at: string | null
}

export interface Product {
  id: number
  name: string
  sku: string | null
  category: string | null
  unit: string
  purchase_price: number
  sale_price: number
  stock: number
  min_stock: number
  stock_value: number
  stock_status: 'ok' | 'low' | 'out'
  created_at: string | null
}

export interface StockMovement {
  id: number
  product_id: number
  product_name: string | null
  kind: 'in' | 'out'
  quantity: number
  unit_price: number
  note: string | null
  created_at: string | null
}

export interface AppDocument {
  id: number
  doc_number: string
  name: string
  category: string
  folder_id: number | null
  folder_name: string | null
  party_id: number | null
  mime: string
  size: number
  pages: number
  tags: string[]
  is_important: boolean
  is_archived: boolean
  version: number
  ocr_status: 'pending' | 'completed' | 'not_applicable' | 'unavailable' | string
  thumbnail_url: string | null
  file_url: string
  created_at: string | null
  updated_at: string | null
}

export interface DocVersion {
  id: number
  version: number
  changes: string | null
  created_at: string | null
  is_current: boolean
}

export interface AppDocumentDetail extends AppDocument {
  ocr_text: string | null
  original_url: string | null
  versions: DocVersion[]
  bill: Bill | null
  bill_id: number | null
}

export interface Task {
  id: number
  title: string
  notes: string | null
  due_date: string | null
  due_time: string | null
  priority: 'low' | 'medium' | 'high'
  status: 'pending' | 'done'
  kind: string
  bill_id: number | null
  overdue: boolean
  created_at: string | null
}

export interface TaskListResponse {
  items: Task[]
  today?: string
}

export interface Settings {
  business_name: string
  business_address: string
  business_phone: string
  business_gstin: string
  currency: string
  currency_symbol: string
  sync_mode: string
  [key: string]: string
}

export interface OcrSuggestion {
  bill_number: string | null
  bill_date: string | null
  gstin: string | null
  total_amount: number | null
  tax_amount: number | null
  party_name: string | null
}

export interface BackupInfo {
  filename: string
  size: number
  created_at: string
  manifest?: Record<string, unknown>
}

export interface DashboardData {
  stats: {
    sales: number
    purchases: number
    expenses: number
    profit: number
    receivable: number
    payable: number
    pending_payments: number
    overdue: number
    documents: number
    archived_documents: number
    suppliers: number
    customers: number
    products: number
    low_stock_count: number
  }
  status_counts: Record<string, number>
  type_counts: Record<string, number>
  monthly: { label: string; sales: number; purchases: number; expenses: number; profit: number }[]
  expense_breakdown: { name: string; value: number }[]
  recent_bills: Bill[]
  low_stock: Product[]
  upcoming_tasks: Task[]
}

export interface FinanceSummary {
  received: number
  paid_out: number
  net_cash: number
  expenses: number
  receivable: number
  payable: number
  overdue: number
  status_counts: Record<string, number>
}

export interface InventorySummary {
  total_products: number
  stock_value: number
  low_stock_count: number
  out_of_stock_count: number
  total_units: number
}

export interface PageResult<T> {
  items: T[]
  total: number
}

type Query = Record<string, string | number | boolean | null | undefined>

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

function buildQuery(params?: Query): string {
  if (!params) return ''
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value))
    }
  }
  const text = search.toString()
  return text ? `?${text}` : ''
}

async function parseError(res: Response): Promise<string> {
  try {
    const data = await res.json()
    if (typeof data?.detail === 'string') return data.detail
    if (Array.isArray(data?.detail)) {
      return data.detail.map((d: { msg?: string }) => d.msg || 'Invalid value').join(', ')
    }
    return JSON.stringify(data)
  } catch {
    return `Request failed (${res.status})`
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api${path}`, init)
  } catch {
    throw new ApiError('Cannot reach the local server. Make sure the Bills Manage backend is running.', 0)
  }
  if (!res.ok) {
    throw new ApiError(await parseError(res), res.status)
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

function jsonInit(method: string, body?: unknown): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }
}

export const api = {
  get: <T>(path: string, params?: Query) => request<T>(`${path}${buildQuery(params)}`, { cache: 'no-store' }),
  post: <T>(path: string, body?: unknown, params?: Query) => request<T>(`${path}${buildQuery(params)}`, jsonInit('POST', body ?? {})),
  put: <T>(path: string, body?: unknown) => request<T>(path, jsonInit('PUT', body ?? {})),
  patch: <T>(path: string, body?: unknown) => request<T>(path, jsonInit('PATCH', body ?? {})),
  del: <T>(path: string, params?: Query) => request<T>(`${path}${buildQuery(params)}`, { method: 'DELETE' }),
  upload: <T>(path: string, form: FormData) => request<T>(path, { method: 'POST', body: form }),
  raw: (path: string, init?: RequestInit) => fetch(`/api${path}${''}`, init),
}

export function filenameFromDisposition(header: string | null, fallback: string): string {
  if (!header) return fallback
  const star = /filename\*=UTF-8''([^;]+)/i.exec(header)
  if (star) return decodeURIComponent(star[1])
  const plain = /filename="?([^";]+)"?/i.exec(header)
  return plain ? plain[1] : fallback
}

export async function downloadFromApi(path: string, params?: Query, fallbackName = 'download'): Promise<void> {
  let res: Response
  try {
    res = await fetch(`/api${path}${buildQuery(params)}`)
  } catch {
    throw new ApiError('Cannot reach the local server.', 0)
  }
  if (!res.ok) throw new ApiError(await parseError(res), res.status)
  const blob = await res.blob()
  const name = filenameFromDisposition(res.headers.get('Content-Disposition'), fallbackName)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message
  return 'Something went wrong'
}
