import { FormEvent, useCallback, useEffect, useState } from 'react'
import {
  Eye, IndianRupee, Pencil, Phone, Plus, Trash2, Users,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { api, errorMessage, Party, PartyDetail } from '../lib/api'
import { money, shortDate } from '../lib/format'
import {
  Badge, Button, Card, EmptyState, ErrorBlock, Field, LoadingBlock, Modal, PageHeader,
  Spinner, StatusBadge, ToggleChip,
} from '../components/ui'

interface PartyForm {
  kind: 'supplier' | 'customer'
  name: string
  contact_person: string
  phone: string
  email: string
  gstin: string
  address: string
  opening_balance: string
  credit_limit: string
  notes: string
}

const emptyForm = (kind: 'supplier' | 'customer'): PartyForm => ({
  kind, name: '', contact_person: '', phone: '', email: '', gstin: '', address: '', opening_balance: '0', credit_limit: '0', notes: '',
})

export default function Contacts() {
  const navigate = useNavigate()
  const [tab, setTab] = useState<'supplier' | 'customer'>('supplier')
  const [parties, setParties] = useState<Party[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Party | null>(null)
  const [form, setForm] = useState<PartyForm>(emptyForm('supplier'))
  const [saving, setSaving] = useState(false)

  const [detail, setDetail] = useState<PartyDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await api.get<{ items: Party[] }>('/parties')
      setParties(res.items)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const openNew = () => {
    setEditing(null)
    setForm(emptyForm(tab))
    setModalOpen(true)
  }

  const openEdit = (party: Party) => {
    setEditing(party)
    setForm({
      kind: party.kind,
      name: party.name,
      contact_person: party.contact_person || '',
      phone: party.phone || '',
      email: party.email || '',
      gstin: party.gstin || '',
      address: party.address || '',
      opening_balance: String(party.opening_balance),
      credit_limit: String(party.credit_limit),
      notes: party.notes || '',
    })
    setModalOpen(true)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!form.name.trim()) {
      window.alert('Enter a name.')
      return
    }
    setSaving(true)
    try {
      const payload = {
        kind: form.kind,
        name: form.name.trim(),
        contact_person: form.contact_person.trim() || null,
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        gstin: form.gstin.trim() || null,
        address: form.address.trim() || null,
        opening_balance: Number(form.opening_balance) || 0,
        credit_limit: Number(form.credit_limit) || 0,
        notes: form.notes.trim() || null,
      }
      if (editing) {
        await api.put(`/parties/${editing.id}`, payload)
      } else {
        await api.post('/parties', payload)
      }
      setModalOpen(false)
      await load()
    } catch (err) {
      window.alert(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const remove = async (party: Party) => {
    if (!window.confirm(`Delete ${party.kind} "${party.name}"?`)) return
    try {
      await api.del(`/parties/${party.id}`)
      await load()
    } catch (err) {
      window.alert(errorMessage(err))
    }
  }

  const openDetail = async (party: Party) => {
    setDetailLoading(true)
    try {
      setDetail(await api.get<PartyDetail>(`/parties/${party.id}`))
    } catch (err) {
      window.alert(errorMessage(err))
    } finally {
      setDetailLoading(false)
    }
  }

  const q = search.trim().toLowerCase()
  const visible = parties.filter((p) => {
    if (p.kind !== tab) return false
    if (!q) return true
    return [p.name, p.phone, p.contact_person, p.gstin, p.email].some((v) => (v || '').toLowerCase().includes(q))
  })
  const tabParties = parties.filter((p) => p.kind === tab)
  const totalOutstanding = tabParties.reduce((sum, p) => sum + (p.outstanding || 0), 0)

  return (
    <div>
      <PageHeader
        title="Suppliers & Customers"
        subtitle="Contacts, transaction history and outstanding balances"
        actions={<Button onClick={openNew}><Plus size={16} /> Add {tab}</Button>}
      />

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="flex gap-1.5">
          <ToggleChip active={tab === 'supplier'} onClick={() => setTab('supplier')}>Suppliers ({parties.filter((p) => p.kind === 'supplier').length})</ToggleChip>
          <ToggleChip active={tab === 'customer'} onClick={() => setTab('customer')}>Customers ({parties.filter((p) => p.kind === 'customer').length})</ToggleChip>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-3">
          <span className="rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-600 shadow-card">
            {tab === 'supplier' ? 'We owe suppliers' : 'Customers owe us'}: <span className={totalOutstanding > 0 ? 'text-brand-red' : 'text-brand-green'}>{money(totalOutstanding)}</span>
          </span>
          <input className="input !w-auto min-w-[180px] !py-2" placeholder="Search name, phone, GSTIN..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      {loading ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorBlock message={error} onRetry={load} />
      ) : visible.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Users size={22} />}
            title={`No ${tab}s found`}
            text={tab === 'supplier' ? 'Add the shops and wholesalers you buy from. Their unpaid purchase bills show as outstanding.' : 'Add the people and shops you sell to. Their unpaid sale bills show as outstanding.'}
            action={<Button onClick={openNew}><Plus size={16} /> Add {tab}</Button>}
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr><th>Name</th><th>Contact</th><th>Phone</th><th>GSTIN</th><th className="text-right">Bills</th><th className="text-right">Outstanding</th><th className="text-right">Actions</th></tr>
              </thead>
              <tbody>
                {visible.map((p) => (
                  <tr key={p.id} className="cursor-pointer" onClick={() => openDetail(p)}>
                    <td>
                      <p className="font-semibold text-brand-navy">{p.name}</p>
                      {p.contact_person && <p className="text-[11px] text-slate-400">{p.contact_person}</p>}
                    </td>
                    <td className="text-slate-600">{p.email || '-'}</td>
                    <td className="whitespace-nowrap text-slate-600">{p.phone || '-'}</td>
                    <td className="text-slate-500">{p.gstin || '-'}</td>
                    <td className="text-right text-slate-600">{p.bill_count}</td>
                    <td className={`text-right font-bold ${p.outstanding > 0 ? 'text-brand-red' : 'text-brand-green'}`}>{money(p.outstanding)}</td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-end gap-1">
                        <button onClick={() => openDetail(p)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-brand-navy" title="View history" aria-label="View history"><Eye size={15} /></button>
                        <button onClick={() => openEdit(p)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-brand-navy" title="Edit contact" aria-label="Edit contact"><Pencil size={15} /></button>
                        <button onClick={() => remove(p)} className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-brand-red" title="Delete contact" aria-label="Delete contact"><Trash2 size={15} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Add / edit contact */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.kind}` : `Add ${form.kind}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" form="party-form" disabled={saving}>{saving ? <Spinner className="h-4 w-4" /> : null} {saving ? 'Saving...' : editing ? 'Save changes' : 'Add contact'}</Button>
          </>
        }
      >
        <form id="party-form" onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Contact type">
            <select className="input" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as 'supplier' | 'customer' })}>
              <option value="supplier">Supplier (we buy from them)</option>
              <option value="customer">Customer (they buy from us)</option>
            </select>
          </Field>
          <Field label="Name">
            <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Shop or person name" autoFocus />
          </Field>
          <Field label="Contact person">
            <input className="input" value={form.contact_person} onChange={(e) => setForm({ ...form, contact_person: e.target.value })} />
          </Field>
          <Field label="Phone">
            <input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </Field>
          <Field label="Email">
            <input type="email" className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label="GSTIN">
            <input className="input" value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} />
          </Field>
          <Field label="Address" className="sm:col-span-2">
            <textarea className="input min-h-[70px]" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </Field>
          <Field label="Opening balance" hint="Old dues before using Ledgerly Pro. Positive = amount owed.">
            <input type="number" step="0.01" className="input" value={form.opening_balance} onChange={(e) => setForm({ ...form, opening_balance: e.target.value })} />
          </Field>
          <Field label="Credit limit">
            <input type="number" step="0.01" min="0" className="input" value={form.credit_limit} onChange={(e) => setForm({ ...form, credit_limit: e.target.value })} />
          </Field>
          <Field label="Notes" className="sm:col-span-2">
            <textarea className="input min-h-[70px]" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </Field>
        </form>
      </Modal>

      {/* Contact detail */}
      <Modal
        open={!!detail || detailLoading}
        onClose={() => setDetail(null)}
        title={detail ? `${detail.kind === 'supplier' ? 'Supplier' : 'Customer'} · ${detail.name}` : 'Loading contact...'}
        size="lg"
        footer={
          detail && (
            <>
              <Button variant="secondary" onClick={() => { setDetail(null); openEdit(detail) }}><Pencil size={15} /> Edit contact</Button>
              <Button variant="navy" onClick={() => navigate('/finance')}><IndianRupee size={15} /> Go to payments</Button>
            </>
          )
        }
      >
        {detailLoading && !detail ? (
          <LoadingBlock />
        ) : detail ? (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[11px] font-semibold uppercase text-slate-400">Outstanding</p>
                <p className={`mt-1 text-lg font-extrabold ${detail.outstanding > 0 ? 'text-brand-red' : 'text-brand-green'}`}>{money(detail.outstanding)}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[11px] font-semibold uppercase text-slate-400">Bills</p>
                <p className="mt-1 text-lg font-extrabold text-brand-navy">{detail.bills.length}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[11px] font-semibold uppercase text-slate-400">Opening balance</p>
                <p className="mt-1 text-lg font-extrabold text-brand-navy">{money(detail.opening_balance)}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[11px] font-semibold uppercase text-slate-400">Credit limit</p>
                <p className="mt-1 text-lg font-extrabold text-brand-navy">{money(detail.credit_limit)}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 text-sm text-slate-600 sm:grid-cols-2">
              {detail.phone && <p className="flex items-center gap-2"><Phone size={14} className="text-brand-orange" /> {detail.phone}</p>}
              {detail.email && <p>{detail.email}</p>}
              {detail.gstin && <p>GSTIN: <span className="font-semibold text-brand-navy">{detail.gstin}</span></p>}
              {detail.address && <p className="sm:col-span-2">{detail.address}</p>}
              {detail.notes && <p className="sm:col-span-2 italic text-slate-500">{detail.notes}</p>}
            </div>

            <div>
              <h3 className="mb-2 text-sm font-bold text-brand-navy">Bills</h3>
              {detail.bills.length === 0 ? (
                <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500">No bills with this contact yet.</p>
              ) : (
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <table className="table-base">
                    <thead><tr><th>Bill</th><th>Date</th><th className="text-right">Total</th><th className="text-right">Balance</th><th>Status</th><th /></tr></thead>
                    <tbody>
                      {detail.bills.map((b) => (
                        <tr key={b.id}>
                          <td className="font-semibold text-brand-navy">{b.bill_number} <Badge tone={b.bill_type === 'sale' ? 'green' : 'navy'} className="ml-1">{b.bill_type}</Badge></td>
                          <td className="whitespace-nowrap text-slate-500">{shortDate(b.bill_date)}</td>
                          <td className="text-right font-semibold">{money(b.total_amount)}</td>
                          <td className="text-right text-slate-600">{money(b.balance)}</td>
                          <td><StatusBadge status={b.status} /></td>
                          <td className="text-right">
                            <button onClick={() => { setDetail(null); navigate(`/bills?open=${b.id}`) }} className="text-xs font-semibold text-brand-orange hover:underline">Open</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div>
              <h3 className="mb-2 text-sm font-bold text-brand-navy">Payment history</h3>
              {detail.payments.length === 0 ? (
                <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500">No payments with this contact yet.</p>
              ) : (
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <table className="table-base">
                    <thead><tr><th>Date</th><th>Direction</th><th>Bill</th><th>Method</th><th className="text-right">Amount</th></tr></thead>
                    <tbody>
                      {detail.payments.map((p) => (
                        <tr key={p.id}>
                          <td className="whitespace-nowrap text-slate-500">{shortDate(p.pay_date)}</td>
                          <td><Badge tone={p.direction === 'in' ? 'green' : 'orange'}>{p.direction === 'in' ? 'Received' : 'Paid out'}</Badge></td>
                          <td className="text-slate-600">{p.bill_number || '-'}</td>
                          <td className="capitalize text-slate-600">{p.method || '-'}</td>
                          <td className="text-right font-semibold">{money(p.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  )
}
