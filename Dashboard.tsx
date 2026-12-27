import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bar, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import {
  AlertTriangle, ArrowRight, CheckSquare, FileText, Package, ReceiptText,
  TrendingDown, TrendingUp, Wallet,
} from 'lucide-react'
import { api, DashboardData, errorMessage } from '../lib/api'
import { money, num, shortDate } from '../lib/format'
import { Card, EmptyState, ErrorBlock, LoadingBlock, PageHeader, StatCard, StatusBadge } from '../components/ui'

const PIE_COLORS = ['#FF8A32', '#101827', '#16A36A', '#E5484D', '#6366F1', '#F59E0B', '#14B8A6', '#8B5CF6']

function compact(value: number): string {
  if (Math.abs(value) >= 10000000) return `${(value / 10000000).toFixed(1)}Cr`
  if (Math.abs(value) >= 100000) return `${(value / 100000).toFixed(1)}L`
  if (Math.abs(value) >= 1000) return `${(value / 1000).toFixed(0)}k`
  return String(value)
}

export default function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setData(await api.get<DashboardData>('/dashboard'))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  if (loading) return <LoadingBlock text="Loading dashboard..." />
  if (error || !data) return <ErrorBlock message={error || 'No data'} onRetry={load} />

  const { stats } = data
  const hasMonthly = data.monthly.some((m) => m.sales || m.purchases || m.expenses)
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle={today}
        actions={
          <>
            <Link to="/bills?new=purchase" className="inline-flex items-center gap-2 rounded-xl bg-brand-orange px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-orangeDark">
              <ReceiptText size={16} /> New bill
            </Link>
            <Link to="/scanner" className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-brand-navy transition hover:bg-slate-50">
              Scan document
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Sales" value={money(stats.sales)} hint={`${data.type_counts.sale ?? 0} sale bills`} tone="green" icon={<TrendingUp size={18} />} />
        <StatCard label="Purchases" value={money(stats.purchases)} hint={`${data.type_counts.purchase ?? 0} purchase bills`} tone="navy" icon={<ReceiptText size={18} />} />
        <StatCard label="Expenses" value={money(stats.expenses)} hint="Maintenance and running costs" tone="red" icon={<Wallet size={18} />} />
        <StatCard
          label="Net Profit"
          value={money(stats.profit)}
          hint="Sales - purchases - expenses"
          tone={stats.profit >= 0 ? 'green' : 'red'}
          icon={stats.profit >= 0 ? <TrendingUp size={18} /> : <TrendingDown size={18} />}
        />
        <StatCard label="Pending Payments" value={money(stats.pending_payments)} hint={`Receivable ${money(stats.receivable)} · Payable ${money(stats.payable)}`} tone="orange" icon={<FileText size={18} />} />
        <StatCard label="Overdue Amount" value={money(stats.overdue)} hint="Unpaid bills past due date" tone="red" icon={<AlertTriangle size={18} />} />
        <StatCard label="Customers Owe" value={money(stats.receivable)} hint={`${stats.customers} customers`} tone="green" icon={<ArrowRight size={18} />} />
        <StatCard label="We Owe Suppliers" value={money(stats.payable)} hint={`${stats.suppliers} suppliers`} tone="navy" icon={<Package size={18} />} />
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-3">
        <Card className="p-5 xl:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-brand-navy">Sales, purchases and expenses</h2>
              <p className="text-xs text-slate-500">Last 6 months</p>
            </div>
          </div>
          {hasMonthly ? (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={data.monthly} margin={{ top: 6, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8ECF3" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} tickFormatter={(v) => compact(Number(v))} />
                  <Tooltip formatter={(value) => money(Number(value))} contentStyle={{ borderRadius: 12, border: '1px solid #E2E8F0', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="sales" name="Sales" fill="#16A36A" radius={[5, 5, 0, 0]} maxBarSize={26} />
                  <Bar dataKey="purchases" name="Purchases" fill="#101827" radius={[5, 5, 0, 0]} maxBarSize={26} />
                  <Bar dataKey="expenses" name="Expenses" fill="#E5484D" radius={[5, 5, 0, 0]} maxBarSize={26} />
                  <Line type="monotone" dataKey="profit" name="Profit" stroke="#FF8A32" strokeWidth={3} dot={{ r: 3, fill: '#FF8A32' }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState
              icon={<TrendingUp size={22} />}
              title="No financial activity yet"
              text="Add your first sale or purchase bill. Charts will appear here."
              action={<Link to="/bills?new=sale" className="text-sm font-semibold text-brand-orange hover:underline">Create a bill</Link>}
            />
          )}
        </Card>

        <Card className="p-5">
          <h2 className="text-sm font-bold text-brand-navy">Expenses by category</h2>
          <p className="text-xs text-slate-500">All recorded expenses</p>
          {data.expense_breakdown.length > 0 ? (
            <>
              <div className="mt-3 h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={data.expense_breakdown} dataKey="value" nameKey="name" innerRadius={48} outerRadius={76} paddingAngle={2}>
                      {data.expense_breakdown.map((entry, i) => (
                        <Cell key={entry.name} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value) => money(Number(value))} contentStyle={{ borderRadius: 12, border: '1px solid #E2E8F0', fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 space-y-1.5">
                {data.expense_breakdown.slice(0, 5).map((item, i) => (
                  <div key={item.name} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-slate-600">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />
                      {item.name}
                    </span>
                    <span className="font-semibold text-brand-navy">{money(item.value)}</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <EmptyState icon={<Wallet size={22} />} title="No expenses yet" text="Record shop expenses such as rent or maintenance in Finance." />
          )}
        </Card>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-3">
        <Card className="overflow-hidden xl:col-span-2">
          <div className="flex items-center justify-between px-5 py-4">
            <h2 className="text-sm font-bold text-brand-navy">Recent bills</h2>
            <Link to="/bills" className="text-xs font-semibold text-brand-orange hover:underline">View all</Link>
          </div>
          {data.recent_bills.length === 0 ? (
            <EmptyState icon={<ReceiptText size={22} />} title="No bills yet" text="Create a purchase or sale bill to start tracking payments." />
          ) : (
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr><th>Bill</th><th>Party</th><th>Date</th><th className="text-right">Total</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {data.recent_bills.map((b) => (
                    <tr key={b.id}>
                      <td>
                        <Link to={`/bills?open=${b.id}`} className="font-semibold text-brand-navy hover:text-brand-orange">{b.bill_number}</Link>
                        <p className="text-[11px] text-slate-400 capitalize">{b.bill_type}</p>
                      </td>
                      <td className="text-slate-600">{b.party_name || '-'}</td>
                      <td className="whitespace-nowrap text-slate-500">{shortDate(b.bill_date)}</td>
                      <td className="text-right font-semibold">{money(b.total_amount)}</td>
                      <td><StatusBadge status={b.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="space-y-5">
          <Card className="p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-brand-navy">Low stock alerts</h2>
              <Link to="/inventory" className="text-xs font-semibold text-brand-orange hover:underline">Inventory</Link>
            </div>
            {data.low_stock.length === 0 ? (
              <p className="flex items-center gap-2 py-2 text-sm text-slate-500"><Package size={16} className="text-brand-green" /> All products are above their minimum stock.</p>
            ) : (
              <ul className="space-y-2.5">
                {data.low_stock.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-brand-navy">{p.name}</p>
                      <p className="text-xs text-slate-500">Min {num(p.min_stock, 2)} {p.unit}</p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${p.stock <= 0 ? 'bg-red-50 text-brand-red' : 'bg-orange-50 text-brand-orangeDark'}`}>
                      {num(p.stock, 2)} {p.unit}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-brand-navy">Upcoming tasks</h2>
              <Link to="/tasks" className="text-xs font-semibold text-brand-orange hover:underline">All tasks</Link>
            </div>
            {data.upcoming_tasks.length === 0 ? (
              <p className="flex items-center gap-2 py-2 text-sm text-slate-500"><CheckSquare size={16} className="text-brand-green" /> No pending tasks. You are all caught up.</p>
            ) : (
              <ul className="space-y-3">
                {data.upcoming_tasks.map((t) => (
                  <li key={t.id} className="flex items-start gap-3">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${t.overdue ? 'bg-brand-red' : t.priority === 'high' ? 'bg-brand-orange' : 'bg-slate-300'}`} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-brand-navy">{t.title}</p>
                      <p className={`text-xs ${t.overdue ? 'font-semibold text-brand-red' : 'text-slate-500'}`}>
                        {t.due_date ? `${t.overdue ? 'Overdue · ' : ''}${shortDate(t.due_date)}` : 'No due date'}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <p className="mt-6 text-center text-xs text-slate-400">
        {stats.documents} documents · {stats.archived_documents} archived · {stats.products} products · Bills Manage works offline on your computer
      </p>
    </div>
  )
}
