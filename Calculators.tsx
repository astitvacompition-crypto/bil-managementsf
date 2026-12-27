import { useState } from 'react'
import { Calculator, Coins, RotateCcw, Scale } from 'lucide-react'
import { Button, Card, Field, PageHeader } from '../components/ui'
import { money } from '../lib/format'

function toNumber(value: string): number {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : 0
}

function qty(value: number, digits = 3): string {
  return value.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: digits })
}

type RateUnit = 'kg' | 'ltr' | 'dozen' | 'pcs'

const RATE_UNITS: { value: RateUnit; label: string; short: string }[] = [
  { value: 'kg', label: 'Kilogram (kg)', short: 'kg' },
  { value: 'ltr', label: 'Litre (ltr)', short: 'ltr' },
  { value: 'dozen', label: 'Dozen (12 pcs)', short: 'dozen' },
  { value: 'pcs', label: 'Piece (pcs)', short: 'pcs' },
]

interface QtyResult {
  main: string
  alt: string
  formula: string
}

function quantityFromAmount(amount: number, rate: number, unit: RateUnit): QtyResult {
  const base = amount / rate
  if (unit === 'kg') {
    const grams = base * 1000
    return {
      main: `${qty(grams)} g`,
      alt: `= ${qty(base, 3)} kg`,
      formula: `${qty(amount)} ÷ ${qty(rate)} × 1000 = ${qty(grams)} grams`,
    }
  }
  if (unit === 'ltr') {
    const ml = base * 1000
    return {
      main: `${qty(ml)} ml`,
      alt: `= ${qty(base, 3)} ltr`,
      formula: `${qty(amount)} ÷ ${qty(rate)} × 1000 = ${qty(ml)} ml`,
    }
  }
  if (unit === 'dozen') {
    const pieces = base * 12
    return {
      main: `${qty(pieces)} pcs`,
      alt: `= ${qty(base, 3)} dozen`,
      formula: `${qty(amount)} ÷ ${qty(rate)} × 12 = ${qty(pieces)} pieces`,
    }
  }
  return {
    main: `${qty(base)} pcs`,
    alt: '',
    formula: `${qty(amount)} ÷ ${qty(rate)} = ${qty(base)} pieces`,
  }
}

export default function Calculators() {
  // Cash return calculator
  const [itemCount, setItemCount] = useState('')
  const [itemsTotal, setItemsTotal] = useState('')
  const [cashGiven, setCashGiven] = useState('')

  const total = toNumber(itemsTotal)
  const given = cashGiven.trim() === '' ? 0 : Number(cashGiven) || 0
  const cashReady = total > 0 && cashGiven.trim() !== ''
  const change = given - total

  const resetCash = () => {
    setItemCount('')
    setItemsTotal('')
    setCashGiven('')
  }

  // Quantity from amount calculator
  const [productName, setProductName] = useState('')
  const [rate, setRate] = useState('')
  const [amount, setAmount] = useState('')
  const [unit, setUnit] = useState<RateUnit>('kg')

  const rateValue = toNumber(rate)
  const amountValue = toNumber(amount)
  const qtyReady = rateValue > 0 && amountValue > 0
  const qtyResult = qtyReady ? quantityFromAmount(amountValue, rateValue, unit) : null
  const unitShort = RATE_UNITS.find((u) => u.value === unit)?.short || unit

  const resetQty = () => {
    setProductName('')
    setRate('')
    setAmount('')
    setUnit('kg')
  }

  return (
    <div>
      <PageHeader title="Calculators" subtitle="Quick shop maths: cash to return and quantity for a given amount" />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {/* Cash return */}
        <Card className="p-5">
          <div className="mb-4 flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-50 text-brand-orange"><Coins size={20} /></span>
            <div>
              <h2 className="text-base font-bold text-brand-navy">Cash return calculator</h2>
              <p className="text-xs text-slate-500">Total price of items minus cash given by customer</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Total items taken (count)" hint="Optional. Only for your record.">
              <input
                type="number"
                min="0"
                step="1"
                inputMode="numeric"
                className="input"
                value={itemCount}
                onChange={(e) => setItemCount(e.target.value)}
                placeholder="e.g. 5"
              />
            </Field>
            <Field label="Total price of items">
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                className="input"
                value={itemsTotal}
                onChange={(e) => setItemsTotal(e.target.value)}
                placeholder="e.g. 650"
              />
            </Field>
            <Field label="Cash given by customer" className="sm:col-span-2">
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                className="input"
                value={cashGiven}
                onChange={(e) => setCashGiven(e.target.value)}
                placeholder="e.g. 1000"
              />
            </Field>
          </div>

          <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
            {!cashReady ? (
              <p className="text-sm text-slate-500">Enter the total price and the cash given to see the result.</p>
            ) : (
              <>
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      {change >= 0 ? 'Cash to return to customer' : 'Cash short from customer'}
                    </p>
                    <p className={`mt-1 text-3xl font-extrabold tracking-tight ${change >= 0 ? 'text-brand-green' : 'text-brand-red'}`}>
                      {money(Math.abs(change))}
                    </p>
                  </div>
                  <div className="rounded-lg bg-white px-3 py-2 text-xs text-slate-600 ring-1 ring-slate-200">
                    {Number(itemCount) > 0 && <span className="mr-3 font-semibold text-brand-navy">{qty(Number(itemCount), 0)} items</span>}
                    {money(total)} − {money(given)} = {change >= 0 ? '' : '−'}{money(Math.abs(change))}
                  </div>
                </div>
                <p className="mt-3 text-xs text-slate-500">
                  Formula: total price of items − cash given by customer = cash to return
                </p>
              </>
            )}
          </div>

          <div className="mt-4 flex justify-end">
            <Button variant="secondary" size="sm" onClick={resetCash}><RotateCcw size={14} /> Reset</Button>
          </div>
        </Card>

        {/* Quantity by amount */}
        <Card className="p-5">
          <div className="mb-4 flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-50 text-brand-orange"><Scale size={20} /></span>
            <div>
              <h2 className="text-base font-bold text-brand-navy">Quantity for amount</h2>
              <p className="text-xs text-slate-500">How much quantity the customer gets for a given amount</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Product name" className="sm:col-span-2" hint="Optional. Example: Paneer, Ghee, Milk.">
              <input
                className="input"
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="e.g. Paneer"
              />
            </Field>
            <Field label="Unit of rate">
              <select className="input" value={unit} onChange={(e) => setUnit(e.target.value as RateUnit)}>
                {RATE_UNITS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
              </select>
            </Field>
            <Field label={`Price per 1 ${unitShort}`}>
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                className="input"
                value={rate}
                onChange={(e) => setRate(e.target.value)}
                placeholder={unit === 'kg' ? 'e.g. 400' : 'e.g. 60'}
              />
            </Field>
            <Field label="Amount customer wants to buy" className="sm:col-span-2">
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                className="input"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="e.g. 100"
              />
            </Field>
          </div>

          <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
            {!qtyResult ? (
              <p className="text-sm text-slate-500">Enter the price per {unitShort} and the amount to see the quantity.</p>
            ) : (
              <>
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Quantity for {productName.trim() || 'the product'} · {money(amountValue)}
                    </p>
                    <p className="mt-1 text-3xl font-extrabold tracking-tight text-brand-navy">{qtyResult.main}</p>
                    {qtyResult.alt && <p className="mt-0.5 text-xs font-medium text-slate-500">{qtyResult.alt}</p>}
                  </div>
                </div>
                <p className="mt-3 rounded-lg bg-white px-3 py-2 text-xs text-slate-700 ring-1 ring-slate-200">
                  {qtyResult.formula}
                </p>
                <p className="mt-3 text-xs text-slate-500">
                  Formula: amount ÷ price per {unitShort} {unit === 'kg' || unit === 'ltr' ? '× 1000' : unit === 'dozen' ? '× 12' : ''} = quantity
                </p>
              </>
            )}
          </div>

          <div className="mt-4 flex justify-end">
            <Button variant="secondary" size="sm" onClick={resetQty}><RotateCcw size={14} /> Reset</Button>
          </div>
        </Card>
      </div>

      <Card className="mt-5 p-5">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-brand-navy"><Calculator size={20} /></span>
          <div className="text-sm text-slate-600">
            <h2 className="text-sm font-bold text-brand-navy">Examples</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>Items total Rs. 650. Customer gives Rs. 1000. Cash to return = 650 − 1000 = Rs. 350.</li>
              <li>Paneer is Rs. 400 per kg. Customer asks for Rs. 100. Quantity = 100 ÷ 400 × 1000 = 250 grams.</li>
              <li>Ghee is Rs. 600 per ltr. Customer asks for Rs. 150. Quantity = 150 ÷ 600 × 1000 = 250 ml.</li>
            </ul>
          </div>
        </div>
      </Card>
    </div>
  )
}
