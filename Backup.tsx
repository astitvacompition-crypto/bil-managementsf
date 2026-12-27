import { ChangeEvent, FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import {
  CloudOff, DatabaseBackup, Download, HardDriveDownload, RefreshCw, RotateCcw, Save, Trash2, Upload,
} from 'lucide-react'
import { api, BackupInfo, downloadFromApi, errorMessage, Settings } from '../lib/api'
import { bytes, dateTime } from '../lib/format'
import {
  Badge, Button, Card, EmptyState, Field, LoadingBlock, PageHeader,
} from '../components/ui'

export default function Backup() {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [form, setForm] = useState<Record<string, string>>({})
  const [backups, setBackups] = useState<BackupInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [restoreAfterImport, setRestoreAfterImport] = useState(true)
  const fileRef = useRef<HTMLInputElement>(null)

  const loadAll = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [s, b] = await Promise.all([
        api.get<Settings>('/settings'),
        api.get<{ items: BackupInfo[] }>('/backup/list'),
      ])
      setSettings(s)
      setForm({ ...s })
      setBackups(b.items)
      if (s.currency_symbol) localStorage.setItem('lp_currency_symbol', s.currency_symbol)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  const saveSettings = async (e: FormEvent) => {
    e.preventDefault()
    setBusy('settings')
    setNotice('')
    try {
      const saved = await api.put<Settings>('/settings', form)
      setSettings(saved)
      setForm({ ...saved })
      if (saved.currency_symbol) localStorage.setItem('lp_currency_symbol', saved.currency_symbol)
      setNotice('Settings saved.')
    } catch (err) {
      window.alert(errorMessage(err))
    } finally {
      setBusy('')
    }
  }

  const saveSyncMode = async (mode: string) => {
    try {
      const saved = await api.put<Settings>('/settings', { sync_mode: mode })
      setSettings(saved)
      setForm({ ...saved })
      setNotice('Sync preference saved. No cloud service is used.')
    } catch (err) {
      window.alert(errorMessage(err))
    }
  }

  const createBackup = async () => {
    setBusy('create')
    setNotice('')
    try {
      const info = await api.post<BackupInfo>('/backup/create')
      setNotice(`Backup created: ${info.filename} (${bytes(info.size)})`)
      const b = await api.get<{ items: BackupInfo[] }>('/backup/list')
      setBackups(b.items)
    } catch (err) {
      window.alert(errorMessage(err))
    } finally {
      setBusy('')
    }
  }

  const downloadBackup = async (b: BackupInfo) => {
    try {
      await downloadFromApi(`/backup/${encodeURIComponent(b.filename)}/download`, undefined, b.filename)
    } catch (err) {
      window.alert(errorMessage(err))
    }
  }

  const restoreBackup = async (b: BackupInfo) => {
    if (!window.confirm(`Restore "${b.filename}"?\n\nThis replaces all current data and stored files with the backup.`)) return
    setBusy('restore')
    try {
      await api.post(`/backup/${encodeURIComponent(b.filename)}/restore`)
      window.alert('Backup restored. The page will reload with the restored data.')
      window.location.reload()
    } catch (err) {
      window.alert(errorMessage(err))
    } finally {
      setBusy('')
    }
  }

  const deleteBackup = async (b: BackupInfo) => {
    if (!window.confirm(`Delete backup "${b.filename}"?`)) return
    try {
      await api.del(`/backup/${encodeURIComponent(b.filename)}`)
      setBackups((prev) => prev.filter((x) => x.filename !== b.filename))
    } catch (err) {
      window.alert(errorMessage(err))
    }
  }

  const importBackup = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setBusy('import')
    setNotice('')
    try {
      const fd = new FormData()
      fd.append('file', file)
      fd.append('restore', String(restoreAfterImport))
      const res = await api.upload<{ backup: BackupInfo; restored: boolean }>('/backup/import', fd)
      if (res.restored) {
        window.alert('Backup imported and restored. The page will reload.')
        window.location.reload()
        return
      }
      setNotice(`Backup "${res.backup.filename}" imported. Use Restore to load it.`)
      const b = await api.get<{ items: BackupInfo[] }>('/backup/list')
      setBackups(b.items)
    } catch (err) {
      window.alert(errorMessage(err))
    } finally {
      setBusy('')
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const downloadSnapshot = async () => {
    try {
      await downloadFromApi('/sync/snapshot', undefined, 'ledgerly-sync-snapshot.json')
    } catch (err) {
      window.alert(errorMessage(err))
    }
  }

  if (loading) return <LoadingBlock text="Loading settings..." />
  if (error) return <div className="card p-6 text-sm text-brand-red">{error} <button className="ml-2 font-semibold underline" onClick={loadAll}>Retry</button></div>

  return (
    <div>
      <PageHeader title="Backup & Settings" subtitle="Shop profile, data backups, version-safe restore and optional sync" />

      {notice && <div className="mb-5 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">{notice}</div>}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {/* Business settings */}
        <Card className="p-5">
          <h2 className="mb-1 flex items-center gap-2 text-base font-bold text-brand-navy"><Save size={18} className="text-brand-orange" /> Shop profile</h2>
          <p className="mb-4 text-xs text-slate-500">These details appear on bill PDFs and keep amounts formatted your way.</p>
          <form onSubmit={saveSettings} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Business name" className="sm:col-span-2">
              <input className="input" value={form.business_name || ''} onChange={(e) => setForm({ ...form, business_name: e.target.value })} placeholder="e.g. Ankit Dairy" />
            </Field>
            <Field label="Phone">
              <input className="input" value={form.business_phone || ''} onChange={(e) => setForm({ ...form, business_phone: e.target.value })} />
            </Field>
            <Field label="GSTIN">
              <input className="input" value={form.business_gstin || ''} onChange={(e) => setForm({ ...form, business_gstin: e.target.value })} />
            </Field>
            <Field label="Address" className="sm:col-span-2">
              <textarea className="input min-h-[70px]" value={form.business_address || ''} onChange={(e) => setForm({ ...form, business_address: e.target.value })} />
            </Field>
            <Field label="Currency code">
              <input className="input" value={form.currency || ''} onChange={(e) => setForm({ ...form, currency: e.target.value })} placeholder="INR" />
            </Field>
            <Field label="Currency symbol">
              <input className="input" value={form.currency_symbol || ''} onChange={(e) => setForm({ ...form, currency_symbol: e.target.value })} placeholder="Rs. or ₹ or $" />
            </Field>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={busy === 'settings'}><Save size={16} /> {busy === 'settings' ? 'Saving...' : 'Save settings'}</Button>
            </div>
          </form>
        </Card>

        {/* Optional sync */}
        <Card className="flex flex-col p-5">
          <div className="mb-1 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-bold text-brand-navy"><CloudOff size={18} className="text-brand-orange" /> Optional device sync</h2>
            <Badge tone={settings?.sync_mode === 'manual' ? 'orange' : 'green'}>{settings?.sync_mode === 'manual' ? 'Manual bundles' : 'Off · local only'}</Badge>
          </div>
          <p className="text-xs text-slate-500">No cloud service is required. Bills Manage is offline-first and all data stays on this computer.</p>

          <div className="mt-4 space-y-3 text-sm text-slate-600">
            <div className="rounded-xl bg-slate-50 p-3.5">
              <p className="font-semibold text-brand-navy">How to move data to another device</p>
              <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-slate-600">
                <li>Create a backup on this device.</li>
                <li>Copy the backup file with a pen drive, LAN folder or your own storage.</li>
                <li>On the other device, open Backup &amp; Settings, import the file and restore it.</li>
              </ol>
            </div>
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Sync mode</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => saveSyncMode('off')} className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${settings?.sync_mode !== 'manual' ? 'bg-brand-navy text-white' : 'border border-slate-200 bg-white text-slate-600'}`}>Off (recommended)</button>
                <button type="button" onClick={() => saveSyncMode('manual')} className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${settings?.sync_mode === 'manual' ? 'bg-brand-navy text-white' : 'border border-slate-200 bg-white text-slate-600'}`}>Manual bundle sync</button>
              </div>
            </div>
            {settings?.sync_mode === 'manual' && (
              <div className="rounded-xl border border-orange-200 bg-orange-50/60 p-3.5">
                <p className="text-xs text-slate-600">Download a portable JSON snapshot. It contains parties, bills, expenses, products and tasks for future two-way sync tools.</p>
                <Button variant="navy" size="sm" className="mt-2.5" onClick={downloadSnapshot}><Download size={14} /> Download sync snapshot</Button>
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* Backups */}
      <Card className="mt-5 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-brand-navy"><DatabaseBackup size={18} className="text-brand-orange" /> Backups</h2>
            <p className="text-xs text-slate-500">A backup is a ZIP file with the SQLite database, original documents, PDFs and thumbnails.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={createBackup} disabled={busy === 'create'}><RefreshCw size={15} className={busy === 'create' ? 'animate-spin' : ''} /> {busy === 'create' ? 'Creating...' : 'Create backup'}</Button>
          </div>
        </div>

        {backups.length === 0 ? (
          <EmptyState icon={<DatabaseBackup size={22} />} title="No backups yet" text="Create your first backup to protect your bills and documents." action={<Button onClick={createBackup}><RefreshCw size={15} /> Create backup</Button>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr><th>Backup file</th><th>Created</th><th>Size</th><th className="text-right">Actions</th></tr>
              </thead>
              <tbody>
                {backups.map((b) => (
                  <tr key={b.filename}>
                    <td className="font-semibold text-brand-navy"><span className="break-all">{b.filename}</span></td>
                    <td className="whitespace-nowrap text-slate-500">{dateTime(b.created_at)}</td>
                    <td className="whitespace-nowrap text-slate-500">{bytes(b.size)}</td>
                    <td>
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <Button variant="secondary" size="sm" onClick={() => downloadBackup(b)}><Download size={13} /> Download</Button>
                        <Button variant="navy" size="sm" disabled={busy === 'restore'} onClick={() => restoreBackup(b)}><RotateCcw size={13} /> Restore</Button>
                        <Button variant="ghost" size="sm" onClick={() => deleteBackup(b)} className="!text-brand-red hover:!bg-red-50"><Trash2 size={14} /></Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-4 border-t border-slate-200 bg-slate-50/70 px-5 py-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-brand-navy"><HardDriveDownload size={17} /> Import a backup file</div>
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input type="checkbox" checked={restoreAfterImport} onChange={(e) => setRestoreAfterImport(e.target.checked)} className="h-4 w-4 rounded border-slate-300 accent-brand-orange" />
            Restore right after import (replaces current data)
          </label>
          <input ref={fileRef} type="file" accept=".zip" className="hidden" onChange={importBackup} />
          <Button variant="secondary" size="sm" disabled={busy === 'import'} onClick={() => fileRef.current?.click()}>
            <Upload size={14} /> {busy === 'import' ? 'Importing...' : 'Choose backup (.zip)'}
          </Button>
        </div>
      </Card>
    </div>
  )
}
