import { useState } from 'react'
import {
  Download, FileSpreadsheet, Landmark, Package, ReceiptText, Users, Wallet,
} from 'lucide-react'
import { downloadFromApi, errorMessage } from '../lib/api'
import { Button, Card, Field, PageHeader } from '../components/ui'

const REPORTS = [
  { kind: 'bills', title: 'Bills & bill items', description: 'All purchase and sale bills with paid, balance and status. Includes a second sheet with line items.', icon: ReceiptText, tone: 'bg-orange-50 text-brand-orange', useDates: true },
  { kind: 'expenses', title: 'Expenses', description: 'Shop expenses by category, vendor and payment method.', icon: Wallet, tone: 'bg-red-50 text-brand-red', useDates: true },
  { kind: 'inventory', title: 'Inventory', description: 'Product list with stock, prices and value, plus full stock in/out movement history.', icon: Package, tone: 'bg-emerald-50 text-brand-green', useDates: false },
  { kind: 'payments', title: 'Payments', description: 'Money received from customers and paid to suppliers, linked to bills.', icon: Landmark, tone: 'bg-blue-50 text-blue-600', useDates: true },
  { kind: 'contacts', title: 'Suppliers & customers', description: 'Contact details and current outstanding balance for every party.', icon: Users, tone: 'bg-slate-100 text-brand-navy', useDates: false },
  { kind: 'financial', title: 'Financial report', description: 'Summary of sales, purchases, expenses and profit, with monthly breakdown, bills and expenses sheets.', icon: FileSpreadsheet, tone: 'bg-orange-50 text-brand-orange', useDates: true, featured: true },
]

export default function Reports() {
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState('')

  const run = async (kind: string) => {
    setBusy(kind)
    setMessage('')
    try {
      await downloadFromApi(`/export/${kind}`, { date_from: dateFrom || undefined, date_to: dateTo || undefined }, `ledgerly-${kind}.xlsx`)
      setMessage('Excel file downloaded. Open it in Excel, LibreOffice Calc or Google Sheets.')
    } catch (err) {
      window.alert(errorMessage(err))
    } finally {
      setBusy('')
    }
  }

  return (
    <div>
      <PageHeader title="Reports & Export" subtitle="Download Excel workbooks for your accountant, bank or records" />

      <Card className="mb-5 p-5">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <p className="text-sm font-bold text-brand-navy">Date range (optional)</p>
            <p className="text-xs text-slate-500">Used for bills, expenses, payments and the financial report.</p>
          </div>
          <Field label="From" className="w-full sm:w-44">
            <input type="date" className="input" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
          </Field>
          <Field label="To" className="w-full sm:w-44">
            <input type="date" className="input" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          </Field>
          {(dateFrom || dateTo) && (
            <Button variant="ghost" size="sm" onClick={() => { setDateFrom(''); setDateTo('') }}>Clear dates</Button>
          )}
        </div>
        {message && <p className="mt-4 rounded-xl bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-700">{message}</p>}
      </Card>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {REPORTS.map((report) => {
          const Icon = report.icon
          return (
            <Card key={report.kind} className={`flex flex-col p-5 ${report.featured ? 'ring-2 ring-brand-orange/60' : ''}`}>
              <div className={`mb-4 flex h-11 w-11 items-center justify-center rounded-xl ${report.tone}`}>
                <Icon size={22} />
              </div>
              <h2 className="text-base font-bold text-brand-navy">{report.title}</h2>
              <p className="mt-1 flex-1 text-sm leading-relaxed text-slate-500">{report.description}</p>
              {report.useDates && (dateFrom || dateTo) && (
                <p className="mt-3 text-xs text-slate-400">Range: {dateFrom || 'start'} to {dateTo || 'today'}</p>
              )}
              <Button className="mt-4 w-full" variant={report.featured ? 'primary' : 'navy'} disabled={busy === report.kind} onClick={() => run(report.kind)}>
                <Download size={16} /> {busy === report.kind ? 'Preparing...' : 'Export Excel (.xlsx)'}
              </Button>
            </Card>
          )
        })}
      </div>

      <p className="mt-6 text-xs text-slate-400">
        Document backups, individual bills as PDF and document ZIP exports are on the Bills, Documents and Backup pages.
      </p>
    </div>
  )
}
