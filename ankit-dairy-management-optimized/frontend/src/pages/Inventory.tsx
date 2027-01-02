import { FormEvent, useCallback, useEffect, useState } from 'react'
import {
  ArrowDownToLine, ArrowUpFromLine, Download, History, Package, Pencil, Plus, Trash2,
} from 'lucide-react'
import {
  api, downloadFromApi, errorMessage, InventorySummary, Product, StockMovement,
} from '../lib/api'
import { bytes, dateTime, money, num, UNITS } from '../lib/format'
import {
  Badge, Button, Card, EmptyState, ErrorBlock, Field, LoadingBlock, Modal, PageHeader,
  Spinner, StatCard, StatusBadge, ToggleChip,
} from '../components/ui'

interface ProductForm {
  name: string
  sku: string
  category: string
  unit: string
  purchase_price: string
  sale_price: string
  stock: string
  min_stock: string
}

const emptyProduct = (): ProductForm => ({
  name: '', sku: '', category: '', unit: 'pcs', purchase_price: '', sale_price: '', stock: '0', min_stock: '0',
})

export default function Inventory() {
  const [products, setProducts] = useState<Product[]>([])
  const [summary, setSummary] = useState<InventorySummary | null>(null)
  const [movements, setMovements] = useState<StockMovement[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')

  const [productModal, setProductModal] = useState(false)
  const [editing, setEditing] = useState<Product | null>(null)
  const [form, setForm] = useState<ProductForm>(emptyProduct())
  const [saving, setSaving] = useState(false)

  const [stockModal, setStockModal] = useState(false)
  const [stockProduct, setStockProduct] = useState<Product | null>(null)
  const [stockKind, setStockKind] = useState<'in' | 'out'>('in')
  const [stockQty, setStockQty] = useState('')
  const [stockPrice, setStockPrice] = useState('')
  const [stockNote, setStockNote] = useState('')

  const [historyProduct, setHistoryProduct] = useState<Product | null>(null)
  const [historyItems, setHistoryItems] = useState<StockMovement[]>([])

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [p, s, m] = await Promise.all([
        api.get<{ items: Product[] }>('/inventory/products', {
          search: search.trim() || undefined,
          status: statusFilter || undefined,
        }),
        api.get<InventorySummary>('/inventory/summary'),
        api.get<{ items: StockMovement[] }>('/inventory/movements', { limit: 12 }),
      ])
      setProducts(p.items)
      setSummary(s)
      setMovements(m.items)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [search, statusFilter])

  useEffect(() => {
    const timer = window.setTimeout(load, search ? 250 : 0)
    return () => window.clearTimeout(timer)
  }, [load, search])

  const openProduct = (product?: Product) => {
    if (product) {
      setEditing(product)
      setForm({
        name: product.name,
        sku: product.sku || '',
        category: product.category || '',
        unit: product.unit || 'pcs',
        purchase_price: String(product.purchase_price),
        sale_price: String(product.sale_price),
        stock: String(product.stock),
        min_stock: String(product.min_stock),
      })
    } else {
      setEditing(null)
      setForm(emptyProduct())
    }
    setProductModal(true)
  }

  const submitProduct = async (e: FormEvent) => {
    e.preventDefault()
    if (!form.name.trim()) {
      window.alert('Enter a product name.')
      return
    }
    setSaving(true)
    try {
      const payload = {
        name: form.name.trim(),
        sku: form.sku.trim() || null,
        category: form.category.trim() || null,
        unit: form.unit.trim() || 'pcs',
        purchase_price: Number(form.purchase_price) || 0,
        sale_price: Number(form.sale_price) || 0,
        min_stock: Number(form.min_stock) || 0,
      }
      if (editing) {
        await api.put(`/inventory/products/${editing.id}`, payload)
      } else {
        await api.post('/inventory/products', { ...payload, stock: Number(form.stock) || 0 })
      }
      setProductModal(false)
      await load()
    } catch (err) {
      window.alert(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const deleteProduct = async (product: Product) => {
    if (!window.confirm(`Delete product "${product.name}" and its stock history?`)) return
    try {
      await api.del(`/inventory/products/${product.id}`)
      await load()
    } catch (err) {
      window.alert(errorMessage(err))
    }
  }

  const openStock = (product: Product, kind: 'in' | 'out') => {
    setStockProduct(product)
    setStockKind(kind)
    setStockQty('')
    setStockPrice(kind === 'in' ? String(product.purchase_price || '') : String(product.sale_price || ''))
    setStockNote('')
    setStockModal(true)
  }

  const submitStock = async (e: FormEvent) => {
    e.preventDefault()
    if (!stockProduct) return
    if (!Number(stockQty) || Number(stockQty) <= 0) {
      window.alert('Enter a quantity greater than zero.')
      return
    }
    setSaving(true)
    try {
      await api.post(`/inventory/products/${stockProduct.id}/stock`, {
        kind: stockKind,
        quantity: Number(stockQty),
        unit_price: Number(stockPrice) || 0,
        note: stockNote.trim() || null,
      })
      setStockModal(false)
      await load()
    } catch (err) {
      window.alert(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const openHistory = async (product: Product) => {
    setHistoryProduct(product)
    setHistoryItems([])
    try {
      const res = await api.get<{ items: StockMovement[] }>(`/inventory/products/${product.id}/movements`)
      setHistoryItems(res.items)
    } catch (err) {
      window.alert(errorMessage(err))
    }
  }

  const stockPreview = stockProduct
    ? Math.round(((stockProduct.stock || 0) + (stockKind === 'in' ? 1 : -1) * (Number(stockQty) || 0)) * 1000) / 1000
    : 0

  return (
    <div>
      <PageHeader
        title="Inventory"
        subtitle="Products, stock in/out and automatic stock value"
        actions={
          <>
            <Button variant="secondary" onClick={() => downloadFromApi('/export/inventory', undefined, 'ledgerly-inventory.xlsx').catch((e) => window.alert(errorMessage(e)))}><Download size={15} /> Export Excel</Button>
            <Button onClick={() => openProduct()}><Plus size={16} /> Add product</Button>
          </>
        }
      />

      {summary && (
        <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <StatCard label="Products" value={String(summary.total_products)} hint={`${num(summary.total_units, 2)} total units`} tone="navy" icon={<Package size={18} />} />
          <StatCard label="Stock value" value={money(summary.stock_value)} hint="Stock × purchase price" tone="green" icon={<Package size={18} />} />
          <StatCard label="Low stock" value={String(summary.low_stock_count)} hint="At or below minimum level" tone="orange" icon={<Package size={18} />} />
          <StatCard label="Out of stock" value={String(summary.out_of_stock_count)} hint="Zero or less stock" tone="red" icon={<Package size={18} />} />
        </div>
      )}

      <Card className="mb-5 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <ToggleChip active={statusFilter === ''} onClick={() => setStatusFilter('')}>All</ToggleChip>
          <ToggleChip active={statusFilter === 'low'} onClick={() => setStatusFilter('low')}>Low stock</ToggleChip>
          <ToggleChip active={statusFilter === 'out'} onClick={() => setStatusFilter('out')}>Out of stock</ToggleChip>
          <ToggleChip active={statusFilter === 'ok'} onClick={() => setStatusFilter('ok')}>In stock</ToggleChip>
          <input className="input min-w-[180px] max-w-xs flex-1 !py-2" placeholder="Search name, SKU, category..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </Card>

      {loading ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorBlock message={error} onRetry={load} />
      ) : products.length === 0 ? (
        <Card>
          <EmptyState icon={<Package size={22} />} title="No products yet" text="Add the items you buy and sell. Then record stock in when goods arrive and stock out when they are sold or used." action={<Button onClick={() => openProduct()}><Plus size={16} /> Add product</Button>} />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Product</th><th>Category</th><th className="text-right">Stock</th><th className="text-right">Min</th>
                  <th className="text-right">Purchase</th><th className="text-right">Sale</th><th className="text-right">Value</th><th>Status</th><th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <p className="font-semibold text-brand-navy">{p.name}</p>
                      {p.sku && <p className="text-[11px] text-slate-400">SKU {p.sku}</p>}
                    </td>
                    <td className="text-slate-600">{p.category || '-'}</td>
                    <td className="text-right font-bold text-brand-navy">{num(p.stock, 3)} <span className="text-xs font-normal text-slate-400">{p.unit}</span></td>
                    <td className="text-right text-slate-500">{num(p.min_stock, 2)}</td>
                    <td className="text-right text-slate-600">{money(p.purchase_price)}</td>
                    <td className="text-right text-slate-600">{money(p.sale_price)}</td>
                    <td className="text-right font-semibold">{money(p.stock_value)}</td>
                    <td><StatusBadge status={p.stock_status} /></td>
                    <td>
                      <div className="flex flex-wrap justify-end gap-1">
                        <Button variant="green" size="sm" onClick={() => openStock(p, 'in')}><ArrowDownToLine size={13} /> In</Button>
                        <Button variant="navy" size="sm" onClick={() => openStock(p, 'out')}><ArrowUpFromLine size={13} /> Out</Button>
                        <button onClick={() => openHistory(p)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-brand-navy" title="Stock history" aria-label="Stock history"><History size={15} /></button>
                        <button onClick={() => openProduct(p)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-brand-navy" title="Edit product" aria-label="Edit product"><Pencil size={15} /></button>
                        <button onClick={() => deleteProduct(p)} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-brand-red" title="Delete product" aria-label="Delete product"><Trash2 size={15} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Recent movements */}
      <Card className="mt-5 overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-sm font-bold text-brand-navy">Recent stock movements</h2>
          <p className="text-xs text-slate-500">Every stock in/out updates the product stock and value automatically.</p>
        </div>
        {movements.length === 0 ? (
          <EmptyState icon={<History size={22} />} title="No stock movements yet" text="Use the In or Out buttons on a product to record stock changes." />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead><tr><th>Date</th><th>Product</th><th>Type</th><th className="text-right">Qty</th><th className="text-right">Unit price</th><th>Note</th></tr></thead>
              <tbody>
                {movements.map((m) => (
                  <tr key={m.id}>
                    <td className="whitespace-nowrap text-slate-500">{dateTime(m.created_at)}</td>
                    <td className="font-medium text-brand-navy">{m.product_name || '-'}</td>
                    <td><Badge tone={m.kind === 'in' ? 'green' : 'orange'}>{m.kind === 'in' ? 'Stock in' : 'Stock out'}</Badge></td>
                    <td className={`text-right font-semibold ${m.kind === 'in' ? 'text-brand-green' : 'text-brand-navy'}`}>{m.kind === 'in' ? '+' : '-'}{num(m.quantity, 3)}</td>
                    <td className="text-right text-slate-600">{money(m.unit_price)}</td>
                    <td className="text-slate-500">{m.note || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Product modal */}
      <Modal
        open={productModal}
        onClose={() => setProductModal(false)}
        title={editing ? 'Edit product' : 'Add product'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setProductModal(false)}>Cancel</Button>
            <Button type="submit" form="product-form" disabled={saving}>{saving ? 'Saving...' : editing ? 'Save changes' : 'Add product'}</Button>
          </>
        }
      >
        <form id="product-form" onSubmit={submitProduct} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Product name" className="sm:col-span-2">
            <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Amul Butter 500g" />
          </Field>
          <Field label="SKU / code">
            <input className="input" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} placeholder="Optional" />
          </Field>
          <Field label="Category">
            <input className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="e.g. Dairy" />
          </Field>
          <Field label="Unit">
            <input className="input" list="unit-list" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
            <datalist id="unit-list">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
          </Field>
          <Field label="Minimum stock level" hint="Shows a low stock alert at or below this level.">
            <input type="number" step="0.001" min="0" className="input" value={form.min_stock} onChange={(e) => setForm({ ...form, min_stock: e.target.value })} />
          </Field>
          <Field label="Purchase price">
            <input type="number" step="0.01" min="0" className="input" value={form.purchase_price} onChange={(e) => setForm({ ...form, purchase_price: e.target.value })} />
          </Field>
          <Field label="Sale price">
            <input type="number" step="0.01" min="0" className="input" value={form.sale_price} onChange={(e) => setForm({ ...form, sale_price: e.target.value })} />
          </Field>
          {!editing && (
            <Field label="Opening stock" className="sm:col-span-2">
              <input type="number" step="0.001" min="0" className="input" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} />
            </Field>
          )}
        </form>
      </Modal>

      {/* Stock modal */}
      <Modal
        open={stockModal}
        onClose={() => setStockModal(false)}
        title={stockKind === 'in' ? 'Stock in' : 'Stock out'}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setStockModal(false)}>Cancel</Button>
            <Button type="submit" form="stock-form" variant={stockKind === 'in' ? 'green' : 'navy'} disabled={saving}>{saving ? 'Saving...' : stockKind === 'in' ? 'Add to stock' : 'Remove from stock'}</Button>
          </>
        }
      >
        {stockProduct && (
          <form id="stock-form" onSubmit={submitStock} className="space-y-4">
            <div className="rounded-xl bg-slate-50 p-3.5 text-sm">
              <p className="font-bold text-brand-navy">{stockProduct.name}</p>
              <p className="text-xs text-slate-500">Current stock: <span className="font-semibold text-brand-navy">{num(stockProduct.stock, 3)} {stockProduct.unit}</span></p>
            </div>
            <Field label={`Quantity (${stockProduct.unit})`}>
              <input type="number" step="0.001" min="0" className="input" value={stockQty} onChange={(e) => setStockQty(e.target.value)} autoFocus />
            </Field>
            <Field label="Unit price (optional)">
              <input type="number" step="0.01" min="0" className="input" value={stockPrice} onChange={(e) => setStockPrice(e.target.value)} />
            </Field>
            <Field label="Note">
              <input className="input" value={stockNote} onChange={(e) => setStockNote(e.target.value)} placeholder={stockKind === 'in' ? 'Supplier, bill no...' : 'Sold, damaged, used...'} />
            </Field>
            {Number(stockQty) > 0 && (
              <p className="text-xs text-slate-500">
                New stock after saving: <span className={`font-bold ${stockPreview < 0 ? 'text-brand-red' : 'text-brand-navy'}`}>{num(stockPreview, 3)} {stockProduct.unit}</span>
                {stockKind === 'in' && Number(stockPrice) > 0 && <> · Stock value {money(stockPreview * Number(stockPrice))}</>}
              </p>
            )}
          </form>
        )}
      </Modal>

      {/* History modal */}
      <Modal open={!!historyProduct} onClose={() => setHistoryProduct(null)} title={`Stock history · ${historyProduct?.name || ''}`} size="lg">
        {historyItems.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">No stock movements for this product yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="table-base">
              <thead><tr><th>Date</th><th>Type</th><th className="text-right">Qty</th><th className="text-right">Unit price</th><th>Note</th></tr></thead>
              <tbody>
                {historyItems.map((m) => (
                  <tr key={m.id}>
                    <td className="whitespace-nowrap text-slate-500">{dateTime(m.created_at)}</td>
                    <td><Badge tone={m.kind === 'in' ? 'green' : 'orange'}>{m.kind === 'in' ? 'Stock in' : 'Stock out'}</Badge></td>
                    <td className="text-right font-semibold">{m.kind === 'in' ? '+' : '-'}{num(m.quantity, 3)}</td>
                    <td className="text-right text-slate-600">{money(m.unit_price)}</td>
                    <td className="text-slate-500">{m.note || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>
    </div>
  )
}
