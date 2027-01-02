import { FormEvent, useCallback, useEffect, useState } from 'react'
import {
  ArrowDownLeft, ArrowUpRight, Download, Landmark, Pencil, Plus, Trash2, Wallet,
} from 'lucide-react'
import {
  api, Bill, Expense, FinanceSummary, Party, Payment, downloadFromApi, errorMessage,
} from '../lib/api'
import {
  EXPENSE_CATEGORIES, money, PAYMENT_METHODS, shortDate, todayISO,
} from '../lib/format'
import {
  Badge, Button, Card, EmptyState, ErrorBlock, Field, LoadingBlock, Modal, PageHeader,
  Spinner, StatCard, ToggleChip,
} from '../components/ui'

interface PaymentForm {
  direction: 'in' | 'out'
  party_id: string
  bill_id: string
  amount: string
  pay_date: string
  method: string
  reference: string
  notes: string
}

interface ExpenseForm {
  category: string
  amount: string
  expense_date: string
  vendor: string
  payment_method: string
  reference: string
  description: string
}

const emptyPayment = (): PaymentForm => ({
  direction: 'out', party_id: '', bill_id: '', amount: '', pay_date: todayISO(), method: 'cash', reference: '', notes: '',
})

const emptyExpense = (): ExpenseForm => ({
  category: 'Maintenance', amount: '', expense_date: todayISO(), vendor: '', payment_method: 'cash', reference: '', description: '',
})

export default function Finance() {
  const [tab, setTab] = useState<'payments' | 'expenses'>('payments')
  const [summary, setSummary] = useState<FinanceSummary | null>(null)
  const [payments, setPayments] = useState<Payment[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [parties, setParties] = useState<Party[]>([])
  const [openBills, setOpenBills] = useState<Bill[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [dirFilter, setDirFilter] = useState<'all' | 'in' | 'out'>('all')
  const [paySearch, setPaySearch] = useState('')
  const [expSearch, setExpSearch] = useState('')
  const [expCategory, setExpCategory] = useState('')

  const [payModal, setPayModal] = useState(false)
  const [payForm, setPayForm] = useState<PaymentForm>(emptyPayment())
  const [expModal, setExpModal] = useState(false)
  const [expEditing, setExpEditing] = useState<Expense | null>(null)
  const [expForm, setExpForm] = useState<ExpenseForm>(emptyExpense())
  const [saving, setSaving] = useState(false)

  const loadAll = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [sum, pays, exps, billsRes] = await Promise.all([
        api.get<FinanceSummary>('/finance/summary'),
        api.get<{ items: Payment[] }>('/payments'),
        api.get<{ items: Expense[] }>('/expenses'),
        api.get<{ items: Bill[] }>('/bills'),
      ])
      setSummary(sum)
      setPayments(pays.items)
      setExpenses(exps.items)
      setOpenBills(billsRes.items.filter((b) => b.balance > 0))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadAll()
    api.get<{ items: Party[] }>('/parties').then((res) => setParties(res.items)).catch(() => undefined)
  }, [loadAll])

  /* ---------- Payments ---------- */
  const openPayment = (direction: 'in' | 'out' = 'out') => {
    setPayForm({ ...emptyPayment(), direction })
    setPayModal(true)
  }

  const paymentBills = openBills.filter((b) => b.bill_type === (payForm.direction === 'in' ? 'sale' : 'purchase'))
  const paymentParties = parties.filter((p) => p.kind === (payForm.direction === 'in' ? 'customer' : 'supplier'))

  const onPickBill = (billId: string) => {
    const bill = openBills.find((b) => String(b.id) === billId)
    setPayForm((f) => ({
      ...f,
      bill_id: billId,
      party_id: bill?.party_id ? String(bill.party_id) : f.party_id,
      amount: bill ? String(bill.balance) : f.amount,
    }))
  }

  const submitPayment = async (e: FormEvent) => {
    e.preventDefault()
    if (!Number(payForm.amount) || Number(payForm.amount) <= 0) {
      window.alert('Enter an amount greater than zero.')
      return
    }
    setSaving(true)
    try {
      await api.post('/payments', {
        direction: payForm.direction,
        party_id: payForm.party_id ? Number(payForm.party_id) : null,
        bill_id: payForm.bill_id ? Number(payForm.bill_id) : null,
        amount: Number(payForm.amount),
        pay_date: payForm.pay_date || todayISO(),
        method: payForm.method,
        reference: payForm.reference.trim() || null,
        notes: payForm.notes.trim() || null,
      })
      setPayModal(false)
      await loadAll()
    } catch (err) {
      window.alert(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const deletePayment = async (p: Payment) => {
    if (!window.confirm(`Delete payment of ${money(p.amount)}?`)) return
    try {
      await api.del(`/payments/${p.id}`)
      await loadAll()
    } catch (err) {
      window.alert(errorMessage(err))
    }
  }

  const filteredPayments = payments.filter((p) => {
    if (dirFilter !== 'all' && p.direction !== dirFilter) return false
    const q = paySearch.trim().toLowerCase()
    if (!q) return true
    return [p.party_name, p.bill_number, p.method, p.reference, p.notes].some((v) => (v || '').toLowerCase().includes(q))
  })

  /* ---------- Expenses ---------- */
  const openExpense = (exp?: Expense) => {
    if (exp) {
      setExpEditing(exp)
      setExpForm({
        category: exp.category,
        amount: String(exp.amount),
        expense_date: exp.expense_date || todayISO(),
        vendor: exp.vendor || '',
        payment_method: exp.payment_method || 'cash',
        reference: exp.reference || '',
        description: exp.description || '',
      })
    } else {
      setExpEditing(null)
      setExpForm(emptyExpense())
    }
    setExpModal(true)
  }

  const submitExpense = async (e: FormEvent) => {
    e.preventDefault()
    if (!Number(expForm.amount) || Number(expForm.amount) <= 0) {
      window.alert('Enter an amount greater than zero.')
      return
    }
    setSaving(true)
    try {
      const payload = {
        category: expForm.category,
        amount: Number(expForm.amount),
        expense_date: expForm.expense_date || todayISO(),
        vendor: expForm.vendor.trim() || null,
        payment_method: expForm.payment_method,
        reference: expForm.reference.trim() || null,
        description: expForm.description.trim() || null,
      }
      if (expEditing) {
        await api.put(`/expenses/${expEditing.id}`, payload)
      } else {
        await api.post('/expenses', payload)
      }
      setExpModal(false)
      await loadAll()
    } catch (err) {
      window.alert(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const deleteExpense = async (exp: Expense) => {
    if (!window.confirm(`Delete expense of ${money(exp.amount)} (${exp.category})?`)) return
    try {
      await api.del(`/expenses/${exp.id}`)
      await loadAll()
    } catch (err) {
      window.alert(errorMessage(err))
    }
  }

  const filteredExpenses = expenses.filter((e) => {
    if (expCategory && e.category !== expCategory) return false
    const q = expSearch.trim().toLowerCase()
    if (!q) return true
    return [e.description, e.vendor, e.category, e.reference].some((v) => (v || '').toLowerCase().includes(q))
  })

  const expenseTotal = filteredExpenses.reduce((s, e) => s + e.amount, 0)

  if (loading && !summary) return <LoadingBlock text="Loading finance..." />
  if (error && !summary) return <ErrorBlock message={error} onRetry={loadAll} />

  return (
    <div>
      <PageHeader
        title="Finance"
        subtitle="Payments, receivables, payables and shop expenses"
        actions={
          <>
            <Button variant="secondary" onClick={() => downloadFromApi('/export/payments', undefined, 'ledgerly-payments.xlsx').catch((e) => window.alert(errorMessage(e)))}><Download size={15} /> Payments Excel</Button>
            <Button variant="navy" onClick={() => openPayment('out')}><Plus size={16} /> Record payment</Button>
            <Button onClick={() => openExpense()}><Plus size={16} /> Add expense</Button>
          </>
        }
      />

      {summary && (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
          <StatCard label="Money received" value={money(summary.received)} hint="Customer payments" tone="green" icon={<ArrowDownLeft size={18} />} />
          <StatCard label="Money paid out" value={money(summary.paid_out)} hint="Supplier payments" tone="navy" icon={<ArrowUpRight size={18} />} />
          <StatCard label="Expenses" value={money(summary.expenses)} hint="Maintenance and running costs" tone="red" icon={<Wallet size={18} />} />
          <StatCard label="Receivable" value={money(summary.receivable)} hint="Unpaid sale bills" tone="orange" icon={<Landmark size={18} />} />
          <StatCard label="Payable" value={money(summary.payable)} hint="Unpaid purchase bills" tone="navy" icon={<Landmark size={18} />} />
          <StatCard label="Overdue" value={money(summary.overdue)} hint="Past due date" tone="red" icon={<Landmark size={18} />} />
        </div>
      )}

      <div className="mt-6 mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1.5">
          <ToggleChip active={tab === 'payments'} onClick={() => setTab('payments')}>Payments ({payments.length})</ToggleChip>
          <ToggleChip active={tab === 'expenses'} onClick={() => setTab('expenses')}>Expenses ({expenses.length})</ToggleChip>
        </div>
        {summary && (
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {Object.entries(summary.status_counts).map(([status, count]) => (
              <Badge key={status} tone={status === 'paid' ? 'green' : status === 'overdue' ? 'red' : status === 'pending' ? 'orange' : status === 'partial' ? 'blue' : 'gray'}>
                {status}: {count}
              </Badge>
            ))}
          </div>
        )}
      </div>

      {tab === 'payments' ? (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-4">
            <div className="flex gap-1.5">
              {(['all', 'in', 'out'] as const).map((d) => (
                <ToggleChip key={d} active={dirFilter === d} onClick={() => setDirFilter(d)}>
                  {d === 'all' ? 'All' : d === 'in' ? 'Received' : 'Paid out'}
                </ToggleChip>
              ))}
            </div>
            <input className="input min-w-[180px] max-w-xs flex-1 !py-2" placeholder="Search party, bill, reference..." value={paySearch} onChange={(e) => setPaySearch(e.target.value)} />
          </div>
          {filteredPayments.length === 0 ? (
            <EmptyState icon={<Landmark size={22} />} title="No payments yet" text="Record a payment against a bill or a contact. Bill balances update automatically." action={<Button onClick={() => openPayment('out')}><Plus size={16} /> Record payment</Button>} />
          ) : (
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead><tr><th>Date</th><th>Type</th><th>Party</th><th>Bill</th><th>Method</th><th>Reference</th><th className="text-right">Amount</th><th /></tr></thead>
                <tbody>
                  {filteredPayments.map((p) => (
                    <tr key={p.id}>
                      <td className="whitespace-nowrap text-slate-500">{shortDate(p.pay_date)}</td>
                      <td><Badge tone={p.direction === 'in' ? 'green' : 'orange'}>{p.direction === 'in' ? 'Received' : 'Paid out'}</Badge></td>
                      <td className="font-medium text-brand-navy">{p.party_name || '-'}</td>
                      <td className="text-slate-500">{p.bill_number || '-'}</td>
                      <td className="capitalize text-slate-600">{p.method || '-'}</td>
                      <td className="text-slate-500">{p.reference || '-'}</td>
                      <td className={`text-right font-bold ${p.direction === 'in' ? 'text-brand-green' : 'text-brand-navy'}`}>{money(p.amount)}</td>
                      <td className="text-right">
                        <button onClick={() => deletePayment(p)} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-brand-red" aria-label="Delete payment"><Trash2 size={15} /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-4">
            <select className="input !w-auto !py-2" value={expCategory} onChange={(e) => setExpCategory(e.target.value)}>
              <option value="">All categories</option>
              {Array.from(new Set([...EXPENSE_CATEGORIES, ...expenses.map((e) => e.category)])).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <input className="input min-w-[180px] max-w-xs flex-1 !py-2" placeholder="Search vendor, description..." value={expSearch} onChange={(e) => setExpSearch(e.target.value)} />
            <div className="ml-auto flex items-center gap-3">
              <span className="text-xs text-slate-500">Showing total: <span className="text-sm font-bold text-brand-navy">{money(expenseTotal)}</span></span>
              <Button variant="secondary" size="sm" onClick={() => downloadFromApi('/export/expenses', undefined, 'ledgerly-expenses.xlsx').catch((e) => window.alert(errorMessage(e)))}><Download size={14} /> Excel</Button>
            </div>
          </div>
          {filteredExpenses.length === 0 ? (
            <EmptyState icon={<Wallet size={22} />} title="No expenses found" text="Add maintenance, rent, electricity, salary and other shop expenses here." action={<Button onClick={() => openExpense()}><Plus size={16} /> Add expense</Button>} />
          ) : (
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead><tr><th>Date</th><th>Category</th><th>Vendor / Description</th><th>Method</th><th>Reference</th><th className="text-right">Amount</th><th className="text-right">Actions</th></tr></thead>
                <tbody>
                  {filteredExpenses.map((exp) => (
                    <tr key={exp.id}>
                      <td className="whitespace-nowrap text-slate-500">{shortDate(exp.expense_date)}</td>
                      <td><Badge tone="orange">{exp.category}</Badge></td>
                      <td>
                        <p className="font-medium text-brand-navy">{exp.vendor || '-'}</p>
                        {exp.description && <p className="text-xs text-slate-500">{exp.description}</p>}
                      </td>
                      <td className="capitalize text-slate-600">{exp.payment_method || '-'}</td>
                      <td className="text-slate-500">{exp.reference || '-'}</td>
                      <td className="text-right font-bold text-brand-navy">{money(exp.amount)}</td>
                      <td>
                        <div className="flex justify-end gap-1">
                          <button onClick={() => openExpense(exp)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-brand-navy" aria-label="Edit expense"><Pencil size={15} /></button>
                          <button onClick={() => deleteExpense(exp)} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-brand-red" aria-label="Delete expense"><Trash2 size={15} /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Payment modal */}
      <Modal
        open={payModal}
        onClose={() => setPayModal(false)}
        title="Record payment"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPayModal(false)}>Cancel</Button>
            <Button type="submit" form="payment-form" disabled={saving}>{saving ? 'Saving...' : 'Save payment'}</Button>
          </>
        }
      >
        <form id="payment-form" onSubmit={submitPayment} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Payment type" className="sm:col-span-2">
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setPayForm({ ...emptyPayment(), direction: 'in' })} className={`rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${payForm.direction === 'in' ? 'border-brand-green bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-white text-slate-600'}`}>Received from customer</button>
              <button type="button" onClick={() => setPayForm({ ...emptyPayment(), direction: 'out' })} className={`rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${payForm.direction === 'out' ? 'border-brand-orange bg-orange-50 text-orange-700' : 'border-slate-200 bg-white text-slate-600'}`}>Paid to supplier</button>
            </div>
          </Field>
          <Field label="Against bill (optional)" className="sm:col-span-2" hint="Selecting a bill fills the party and the remaining balance.">
            <select className="input" value={payForm.bill_id} onChange={(e) => onPickBill(e.target.value)}>
              <option value="">No bill (advance / general payment)</option>
              {paymentBills.map((b) => (
                <option key={b.id} value={b.id}>{b.bill_number} · {b.party_name || 'No party'} · balance {money(b.balance)}</option>
              ))}
            </select>
          </Field>
          <Field label={payForm.direction === 'in' ? 'Customer' : 'Supplier'}>
            <select className="input" value={payForm.party_id} onChange={(e) => setPayForm({ ...payForm, party_id: e.target.value })}>
              <option value="">No contact</option>
              {paymentParties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="Amount">
            <input type="number" step="0.01" min="0" className="input" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} placeholder="0.00" />
          </Field>
          <Field label="Date">
            <input type="date" className="input" value={payForm.pay_date} onChange={(e) => setPayForm({ ...payForm, pay_date: e.target.value })} />
          </Field>
          <Field label="Method">
            <select className="input" value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}>
              {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </Field>
          <Field label="Reference" className="sm:col-span-2">
            <input className="input" value={payForm.reference} onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })} placeholder="UPI ref, cheque no, receipt no..." />
          </Field>
          <Field label="Notes" className="sm:col-span-2">
            <textarea className="input min-h-[70px]" value={payForm.notes} onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })} />
          </Field>
        </form>
      </Modal>

      {/* Expense modal */}
      <Modal
        open={expModal}
        onClose={() => setExpModal(false)}
        title={expEditing ? 'Edit expense' : 'Add expense'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setExpModal(false)}>Cancel</Button>
            <Button type="submit" form="expense-form" disabled={saving}>{saving ? <Spinner className="h-4 w-4" /> : null} {saving ? 'Saving...' : expEditing ? 'Save changes' : 'Add expense'}</Button>
          </>
        }
      >
        <form id="expense-form" onSubmit={submitExpense} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Category">
            <select className="input" value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}>
              {Array.from(new Set([...EXPENSE_CATEGORIES, expForm.category])).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Amount">
            <input type="number" step="0.01" min="0" className="input" value={expForm.amount} onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })} placeholder="0.00" />
          </Field>
          <Field label="Date">
            <input type="date" className="input" value={expForm.expense_date} onChange={(e) => setExpForm({ ...expForm, expense_date: e.target.value })} />
          </Field>
          <Field label="Vendor / Paid to">
            <input className="input" value={expForm.vendor} onChange={(e) => setExpForm({ ...expForm, vendor: e.target.value })} placeholder="e.g. Electrician, Landlord" />
          </Field>
          <Field label="Payment method">
            <select className="input" value={expForm.payment_method} onChange={(e) => setExpForm({ ...expForm, payment_method: e.target.value })}>
              {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </Field>
          <Field label="Reference">
            <input className="input" value={expForm.reference} onChange={(e) => setExpForm({ ...expForm, reference: e.target.value })} placeholder="Bill / receipt no" />
          </Field>
          <Field label="Description" className="sm:col-span-2">
            <textarea className="input min-h-[80px]" value={expForm.description} onChange={(e) => setExpForm({ ...expForm, description: e.target.value })} placeholder="What was this expense for?" />
          </Field>
        </form>
      </Modal>
    </div>
  )
}
