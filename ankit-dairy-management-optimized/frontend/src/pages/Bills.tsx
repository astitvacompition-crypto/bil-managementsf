import { FormEvent, useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Download, Eye, FileDown, IndianRupee, Pencil, Plus, ReceiptText, Trash2, X,
} from 'lucide-react'
import { api, Bill, BillDetail, BillType, downloadFromApi, errorMessage, Party, Payment } from '../lib/api'
import { addDaysISO, money, PAYMENT_METHODS, shortDate, todayISO } from '../lib/format'
import {
  Badge, Button, Card, EmptyState, ErrorBlock, Field, LoadingBlock, Modal, PageHeader,
  Spinner, StatusBadge, ToggleChip,
} from '../components/ui'

interface ItemRow {
  description: string
  quantity: string
  unit: string
  unit_price: string
}

interface BillForm {
  bill_type: BillType
  bill_number: string
  party_id: string
  bill_date: string
  due_date: string
  discount: string
  tax_amount: string
  notes: string
  items: ItemRow[]
}

function emptyItem(): ItemRow {
  return { description: '', quantity: '1', unit: 'pcs', unit_price: '' }
}

function emptyForm(type: BillType): BillForm {
  return {
    bill_type: type,
    bill_number: '',
    party_id: '',
    bill_date: todayISO(),
    due_date: '',
    discount: '0',
    tax_amount: '0',
    notes: '',
    items: [emptyItem()],
  }
}

const STATUS_TABS = [
  { value: 'all', label: 'All' },
  { value: 'paid', label: 'Paid' },
  { value: 'pending', label: 'Pending' },
  { value: 'unpaid', label: 'Unpaid' },
  { value: 'partial', label: 'Partial' },
  { value: 'overdue', label: 'Overdue' },
]

export default function Bills() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [bills, setBills] = useState<Bill[]>([])
  const [parties, setParties] = useState<Party[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [typeFilter, setTypeFilter] = useState('')
  const [search, setSearch] = useState('')

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<BillDetail | null>(null)
  const [form, setForm] = useState<BillForm>(emptyForm('purchase'))
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [payAmount, setPayAmount] = useState('')
  const [payDate, setPayDate] = useState(todayISO())
  const [payMethod, setPayMethod] = useState('cash')
  const [payRef, setPayRef] = useState('')
  const [paying, setPaying] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await api.get<{ items: Bill[] }>('/bills', {
        status: statusFilter === 'all' ? undefined : statusFilter,
        bill_type: typeFilter || undefined,
        search: search.trim() || undefined,
      })
      setBills(res.items)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [statusFilter, typeFilter, search])

  useEffect(() => {
    const timer = window.setTimeout(load, search ? 250 : 0)
    return () => window.clearTimeout(timer)
  }, [load, search])

  useEffect(() => {
    api.get<{ items: Party[] }>('/parties').then((res) => setParties(res.items)).catch(() => undefined)
  }, [])

  const fetchNextNumber = async (type: BillType) => {
    try {
      const res = await api.get<{ bill_number: string }>('/bills/meta/next-number', { bill_type: type })
      setForm((f) => (f.bill_number.trim() ? f : { ...f, bill_number: res.bill_number }))
    } catch {
      // Keep the field empty; the server also generates a number on save.
    }
  }

  const openNew = (type: BillType) => {
    setEditing(null)
    setForm(emptyForm(type))
    setFormError('')
    setModalOpen(true)
    fetchNextNumber(type)
  }

  const populateForm = (bill: BillDetail): BillForm => ({
    bill_type: bill.bill_type,
    bill_number: bill.bill_number,
    party_id: bill.party_id ? String(bill.party_id) : '',
    bill_date: bill.bill_date || todayISO(),
    due_date: bill.due_date || '',
    discount: String(bill.discount ?? 0),
    tax_amount: String(bill.tax_amount ?? 0),
    notes: bill.notes || '',
    items: bill.items.length > 0
      ? bill.items.map((i) => ({ description: i.description, quantity: String(i.quantity), unit: i.unit || 'pcs', unit_price: String(i.unit_price) }))
      : [emptyItem()],
  })

  const openBill = useCallback(async (id: number) => {
    try {
      const bill = await api.get<BillDetail>(`/bills/${id}`)
      setEditing(bill)
      setForm(populateForm(bill))
      setPayAmount(String(bill.balance > 0 ? bill.balance : ''))
      setPayDate(todayISO())
      setPayMethod('cash')
      setPayRef('')
      setFormError('')
      setModalOpen(true)
    } catch (err) {
      window.alert(errorMessage(err))
    }
  }, [])

  useEffect(() => {
    const openId = searchParams.get('open')
    const newType = searchParams.get('new')
    if (openId) {
      openBill(Number(openId))
      setSearchParams({}, { replace: true })
    } else if (newType) {
      openNew(newType === 'sale' ? 'sale' : 'purchase')
      setSearchParams({}, { replace: true })
    }
    // Run only when the page is opened with a query parameter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  const changeType = (type: BillType) => {
    setForm((f) => ({ ...f, bill_type: type, party_id: '', bill_number: '' }))
    if (!editing) fetchNextNumber(type)
  }

  const updateItem = (index: number, patch: Partial<ItemRow>) => {
    setForm((f) => ({ ...f, items: f.items.map((it, i) => (i === index ? { ...it, ...patch } : it)) }))
  }

  const addItem = () => setForm((f) => ({ ...f, items: [...f.items, emptyItem()] }))

  const removeItem = (index: number) => {
    setForm((f) => ({ ...f, items: f.items.length > 1 ? f.items.filter((_, i) => i !== index) : [emptyItem()] }))
  }

  const subtotal = form.items.reduce((sum, it) => sum + (Number(it.quantity) || 0) * (Number(it.unit_price) || 0), 0)
  const discount = Number(form.discount) || 0
  const tax = Number(form.tax_amount) || 0
  const total = Math.max(subtotal - discount + tax, 0)

  const partyOptions = parties.filter((p) => p.kind === (form.bill_type === 'sale' ? 'customer' : 'supplier'))
  const currentPartyMissing = form.party_id && !partyOptions.some((p) => String(p.id) === form.party_id)

  const saveBill = async (e: FormEvent) => {
    e.preventDefault()
    setFormError('')
    const items = form.items
      .filter((it) => it.description.trim() || Number(it.unit_price))
      .map((it) => ({
        description: it.description.trim() || 'Item',
        quantity: Number(it.quantity) || 0,
        unit: it.unit || 'pcs',
        unit_price: Number(it.unit_price) || 0,
      }))
    if (items.length === 0) {
      setFormError('Add at least one item with a description and rate. For a quick entry, use "As per bill" as the description.')
      return
    }
    if (items.some((it) => it.quantity <= 0)) {
      setFormError('Item quantity must be greater than zero.')
      return
    }
    setSaving(true)
    try {
      const payload = {
        bill_type: form.bill_type,
        bill_number: form.bill_number.trim() || null,
        party_id: form.party_id ? Number(form.party_id) : null,
        bill_date: form.bill_date || todayISO(),
        due_date: form.due_date || null,
        discount,
        tax_amount: tax,
        notes: form.notes.trim() || null,
        items,
      }
      if (editing) {
        await api.put(`/bills/${editing.id}`, payload)
      } else {
        await api.post('/bills', payload)
      }
      setModalOpen(false)
      setEditing(null)
      await load()
    } catch (err) {
      setFormError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const deleteBill = async () => {
    if (!editing) return
    if (!window.confirm(`Delete bill ${editing.bill_number}? Its payments will also be deleted. This cannot be undone.`)) return
    try {
      await api.del(`/bills/${editing.id}`)
      setModalOpen(false)
      setEditing(null)
      await load()
    } catch (err) {
      window.alert(errorMessage(err))
    }
  }

  const refreshEditing = async (id: number) => {
    const bill = await api.get<BillDetail>(`/bills/${id}`)
    setEditing(bill)
    setPayAmount(String(bill.balance > 0 ? bill.balance : ''))
  }

  const recordPayment = async () => {
    if (!editing) return
    const amount = Number(payAmount)
    if (!amount || amount <= 0) {
      window.alert('Enter a payment amount greater than zero.')
      return
    }
    setPaying(true)
    try {
      await api.post('/payments', {
        bill_id: editing.id,
        amount,
        pay_date: payDate || todayISO(),
        method: payMethod,
        reference: payRef.trim() || null,
      })
      setPayRef('')
      await refreshEditing(editing.id)
      await load()
    } catch (err) {
      window.alert(errorMessage(err))
    } finally {
      setPaying(false)
    }
  }

  const removePayment = async (payment: Payment) => {
    if (!editing) return
    if (!window.confirm(`Delete payment of ${money(payment.amount)}?`)) return
    try {
      await api.del(`/payments/${payment.id}`)
      await refreshEditing(editing.id)
      await load()
    } catch (err) {
      window.alert(errorMessage(err))
    }
  }

  const downloadPdf = async (bill: Bill) => {
    try {
      await downloadFromApi(`/bills/${bill.id}/pdf`, undefined, `${bill.bill_number}.pdf`)
    } catch (err) {
      window.alert(errorMessage(err))
    }
  }

  return (
    <div>
      <PageHeader
        title="Bills"
        subtitle="Purchase and sale bills with payment tracking"
        actions={
          <>
            <Button variant="secondary" onClick={() => downloadFromApi('/export/bills', undefined, 'ledgerly-bills.xlsx').catch((e) => window.alert(errorMessage(e)))}>
              <Download size={15} /> Export Excel
            </Button>
            <Button variant="navy" onClick={() => openNew('purchase')}><Plus size={16} /> Purchase bill</Button>
            <Button onClick={() => openNew('sale')}><Plus size={16} /> Sale bill</Button>
          </>
        }
      />

      <Card className="mb-5 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-wrap gap-1.5">
            {STATUS_TABS.map((tab) => (
              <ToggleChip key={tab.value} active={statusFilter === tab.value} onClick={() => setStatusFilter(tab.value)}>{tab.label}</ToggleChip>
            ))}
          </div>
          <select className="input !w-auto !py-2" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="">All types</option>
            <option value="purchase">Purchases</option>
            <option value="sale">Sales</option>
          </select>
          <input className="input min-w-[180px] flex-1 !py-2 sm:max-w-xs" placeholder="Search bill no, party, notes..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </Card>

      {loading ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorBlock message={error} onRetry={load} />
      ) : bills.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ReceiptText size={22} />}
            title="No bills found"
            text="Create a purchase bill from a supplier or a sale bill for a customer. You can also scan a bill and convert it automatically."
            action={<Button onClick={() => openNew('purchase')}><Plus size={16} /> Create bill</Button>}
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Bill</th><th>Party</th><th>Date</th><th>Due</th>
                  <th className="text-right">Total</th><th className="text-right">Balance</th><th>Status</th><th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {bills.map((bill) => (
                  <tr key={bill.id} className="cursor-pointer" onClick={() => openBill(bill.id)}>
                    <td>
                      <p className="font-semibold text-brand-navy">{bill.bill_number}</p>
                      <Badge tone={bill.bill_type === 'sale' ? 'green' : 'navy'} className="mt-1">{bill.bill_type === 'sale' ? 'Sale' : 'Purchase'}</Badge>
                    </td>
                    <td className="text-slate-600">{bill.party_name || <span className="text-slate-400">No party</span>}</td>
                    <td className="whitespace-nowrap text-slate-500">{shortDate(bill.bill_date)}</td>
                    <td className="whitespace-nowrap text-slate-500">{shortDate(bill.due_date)}</td>
                    <td className="text-right font-semibold">{money(bill.total_amount)}</td>
                    <td className={`text-right font-semibold ${bill.balance > 0 ? 'text-brand-red' : 'text-brand-green'}`}>{money(bill.balance)}</td>
                    <td><StatusBadge status={bill.status} /></td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-end gap-1">
                        <button onClick={() => openBill(bill.id)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-brand-navy" title="Open bill" aria-label="Open bill"><Pencil size={15} /></button>
                        <button onClick={() => downloadPdf(bill)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-brand-navy" title="Download PDF" aria-label="Download PDF"><FileDown size={15} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal
        open={modalOpen}
        onClose={() => { setModalOpen(false); setEditing(null) }}
        title={editing ? `Bill ${editing.bill_number}` : form.bill_type === 'sale' ? 'New sale bill' : 'New purchase bill'}
        size="lg"
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div>
              {editing && (
                <Button variant="ghost" size="sm" className="!text-brand-red hover:!bg-red-50" onClick={deleteBill}><Trash2 size={14} /> Delete bill</Button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button variant="secondary" onClick={() => { setModalOpen(false); setEditing(null) }}>Cancel</Button>
              <Button type="submit" form="bill-form" disabled={saving}>{saving ? <Spinner className="h-4 w-4" /> : null} {saving ? 'Saving...' : editing ? 'Save bill' : 'Create bill'}</Button>
            </div>
          </div>
        }
      >
        {formError && <div className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-brand-red">{formError}</div>}

        <form id="bill-form" onSubmit={saveBill} className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Bill type">
              <select className="input" value={form.bill_type} onChange={(e) => changeType(e.target.value as BillType)}>
                <option value="purchase">Purchase (from supplier)</option>
                <option value="sale">Sale (to customer)</option>
              </select>
            </Field>
            <Field label="Bill number" hint="Auto-generated if left empty.">
              <input className="input" value={form.bill_number} onChange={(e) => setForm({ ...form, bill_number: e.target.value })} placeholder="PUR-2026-0001" />
            </Field>
            <Field label={form.bill_type === 'sale' ? 'Customer' : 'Supplier'} className="sm:col-span-2">
              <select className="input" value={form.party_id} onChange={(e) => setForm({ ...form, party_id: e.target.value })}>
                <option value="">No party (cash / walk-in)</option>
                {currentPartyMissing && editing?.party && <option value={form.party_id}>{editing.party.name}</option>}
                {partyOptions.map((p) => <option key={p.id} value={p.id}>{p.name}{p.outstanding ? ` (outstanding ${money(p.outstanding)})` : ''}</option>)}
              </select>
            </Field>
            <Field label="Bill date">
              <input type="date" className="input" value={form.bill_date} onChange={(e) => setForm({ ...form, bill_date: e.target.value })} />
            </Field>
            <Field label="Due date" hint="Leave empty for an immediate (unpaid) bill.">
              <div className="flex gap-1.5">
                <input type="date" className="input" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} />
                <button type="button" onClick={() => setForm({ ...form, due_date: addDaysISO(7) })} className="shrink-0 rounded-xl border border-slate-300 px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50">+7d</button>
              </div>
            </Field>
            <div className="hidden lg:block" />
          </div>

          {/* Items */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-bold text-brand-navy">Items</p>
              <Button variant="secondary" size="sm" onClick={addItem}><Plus size={14} /> Add item</Button>
            </div>
            <div className="space-y-2">
              {form.items.map((item, index) => {
                const amount = (Number(item.quantity) || 0) * (Number(item.unit_price) || 0)
                return (
                  <div key={index} className="grid grid-cols-12 items-end gap-2 rounded-xl bg-slate-50 p-2.5">
                    <div className="col-span-12 sm:col-span-5">
                      <span className="mb-1 block text-[11px] font-semibold uppercase text-slate-400">Description</span>
                      <input className="input !py-2" value={item.description} onChange={(e) => updateItem(index, { description: e.target.value })} placeholder="e.g. Milk 500ml crate" />
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <span className="mb-1 block text-[11px] font-semibold uppercase text-slate-400">Qty</span>
                      <input type="number" step="0.001" min="0" className="input !py-2" value={item.quantity} onChange={(e) => updateItem(index, { quantity: e.target.value })} />
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <span className="mb-1 block text-[11px] font-semibold uppercase text-slate-400">Unit</span>
                      <input className="input !py-2" value={item.unit} onChange={(e) => updateItem(index, { unit: e.target.value })} placeholder="pcs" />
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <span className="mb-1 block text-[11px] font-semibold uppercase text-slate-400">Rate</span>
                      <input type="number" step="0.01" min="0" className="input !py-2" value={item.unit_price} onChange={(e) => updateItem(index, { unit_price: e.target.value })} placeholder="0.00" />
                    </div>
                    <div className="col-span-10 flex items-center justify-end gap-1 sm:col-span-1">
                      <button type="button" onClick={() => removeItem(index)} className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-brand-red" aria-label="Remove item"><X size={16} /></button>
                    </div>
                    <div className="col-span-2 text-right text-xs font-bold text-brand-navy sm:hidden">{money(amount)}</div>
                  </div>
                )
              })}
            </div>
            <p className="mt-1.5 text-[11px] text-slate-400">Tip: for a quick bill without item details, use "As per bill" as the description, qty 1 and the bill total as rate.</p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="Discount">
              <input type="number" step="0.01" min="0" className="input" value={form.discount} onChange={(e) => setForm({ ...form, discount: e.target.value })} />
            </Field>
            <Field label="Tax / GST amount">
              <input type="number" step="0.01" min="0" className="input" value={form.tax_amount} onChange={(e) => setForm({ ...form, tax_amount: e.target.value })} />
            </Field>
            <div className="rounded-xl bg-brand-navy px-4 py-3 text-white">
              <div className="flex justify-between text-xs text-slate-300"><span>Subtotal</span><span>{money(subtotal)}</span></div>
              <div className="mt-1 flex justify-between text-xs text-slate-300"><span>Discount</span><span>- {money(discount)}</span></div>
              <div className="mt-1 flex justify-between text-xs text-slate-300"><span>Tax</span><span>+ {money(tax)}</span></div>
              <div className="mt-2 flex justify-between border-t border-white/15 pt-2 text-base font-extrabold"><span>Total</span><span className="text-brand-orange">{money(total)}</span></div>
            </div>
          </div>

          <Field label="Notes">
            <textarea className="input min-h-[70px]" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Optional notes, transport details, reference..." />
          </Field>
        </form>

        {/* Payments (edit mode) */}
        {editing && (
          <div className="mt-6 border-t border-slate-200 pt-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-bold text-brand-navy"><IndianRupee size={16} className="text-brand-orange" /> Payments</h3>
                <p className="mt-0.5 text-xs text-slate-500">Total {money(editing.total_amount)} · Paid {money(editing.paid_amount)} · Balance <span className={editing.balance > 0 ? 'font-semibold text-brand-red' : 'font-semibold text-brand-green'}>{money(editing.balance)}</span></p>
              </div>
              <StatusBadge status={editing.status} />
            </div>

            {editing.payments.length > 0 ? (
              <div className="mb-3 overflow-hidden rounded-xl border border-slate-200">
                <table className="table-base">
                  <thead><tr><th>Date</th><th>Method</th><th>Reference</th><th className="text-right">Amount</th><th /></tr></thead>
                  <tbody>
                    {editing.payments.map((p) => (
                      <tr key={p.id}>
                        <td className="whitespace-nowrap text-slate-600">{shortDate(p.pay_date)}</td>
                        <td className="capitalize text-slate-600">{p.method}</td>
                        <td className="text-slate-500">{p.reference || '-'}</td>
                        <td className="text-right font-semibold text-brand-green">{money(p.amount)}</td>
                        <td className="text-right">
                          <button onClick={() => removePayment(p)} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-brand-red" aria-label="Delete payment"><Trash2 size={14} /></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="mb-3 text-sm text-slate-500">No payments recorded for this bill yet.</p>
            )}

            {editing.balance > 0 ? (
              <div className="rounded-xl bg-slate-50 p-3.5">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Record a payment</p>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                  <Field label="Amount"><input type="number" step="0.01" min="0" className="input !py-2" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} /></Field>
                  <Field label="Date"><input type="date" className="input !py-2" value={payDate} onChange={(e) => setPayDate(e.target.value)} /></Field>
                  <Field label="Method">
                    <select className="input !py-2" value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                      {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </Field>
                  <Field label="Reference"><input className="input !py-2" value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="UPI / cheque no" /></Field>
                  <div className="flex items-end">
                    <Button className="w-full" onClick={recordPayment} disabled={paying}>{paying ? 'Saving...' : 'Add payment'}</Button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">This bill is fully paid.</div>
            )}
          </div>
        )}

        {editing?.document && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
            <span className="flex items-center gap-2 text-slate-600"><Eye size={15} /> Linked document: <span className="font-semibold text-brand-navy">{editing.document.doc_number}</span> {editing.document.name}</span>
            <a href={editing.document.file_url} target="_blank" rel="noreferrer" className="text-xs font-semibold text-brand-orange hover:underline">Open PDF</a>
          </div>
        )}
      </Modal>
    </div>
  )
}
