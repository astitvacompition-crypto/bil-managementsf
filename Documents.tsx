import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  Archive, ArchiveRestore, Download, ExternalLink, FileImage, FileText, FileDown, Folder as FolderIcon,
  FolderPlus, Grid3X3, List, MoveRight, Pencil, Plus, ReceiptText, RotateCcw, ScanLine, Star,
  Tags, Trash2, Upload, Wand2, X,
} from 'lucide-react'
import {
  api, AppDocument, AppDocumentDetail, errorMessage, filenameFromDisposition, Folder,
} from '../lib/api'
import { bytes, dateTime, docCategoryLabel, DOC_CATEGORIES, shortDate } from '../lib/format'
import {
  Badge, Button, Card, EmptyState, ErrorBlock, Field, LoadingBlock, Modal, PageHeader,
  StatusBadge, ToggleChip,
} from '../components/ui'

interface FlatFolder {
  id: number
  name: string
  depth: number
}

function flatten(folders: Folder[], depth = 0, out: FlatFolder[] = []): FlatFolder[] {
  for (const f of folders) {
    out.push({ id: f.id, name: f.name, depth })
    if (f.children?.length) flatten(f.children, depth + 1, out)
  }
  return out
}

/* ---------- Folder tree ---------- */
function FolderNode({
  folder,
  depth,
  activeId,
  onSelect,
  onAdd,
  onEdit,
  onDelete,
}: {
  folder: Folder
  depth: number
  activeId: string
  onSelect: (id: number) => void
  onAdd: (parentId: number) => void
  onEdit: (folder: Folder) => void
  onDelete: (folder: Folder) => void
}) {
  const active = activeId === String(folder.id)
  return (
    <div>
      <div
        className={`group flex items-center gap-1 rounded-xl px-2 py-1.5 text-sm transition ${active ? 'bg-orange-50 font-bold text-brand-orangeDark' : 'text-slate-600 hover:bg-slate-100'}`}
        style={{ paddingLeft: `${depth * 14 + 8}px` }}
      >
        <button type="button" onClick={() => onSelect(folder.id)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <FolderIcon size={16} style={{ color: folder.color }} className="shrink-0" fill={active ? folder.color : 'none'} fillOpacity={active ? 0.25 : 0} />
          <span className="truncate">{folder.name}</span>
          {folder.document_count > 0 && <span className={`ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${active ? 'bg-brand-orange text-white' : 'bg-slate-200 text-slate-600'}`}>{folder.document_count}</span>}
        </button>
        <div className="flex shrink-0 items-center gap-0.5 opacity-60 transition group-hover:opacity-100">
          <button type="button" onClick={() => onAdd(folder.id)} className="rounded-md p-1 hover:bg-white hover:text-brand-navy" title="Add subfolder" aria-label="Add subfolder"><Plus size={13} /></button>
          {!folder.is_system && (
            <>
              <button type="button" onClick={() => onEdit(folder)} className="rounded-md p-1 hover:bg-white hover:text-brand-navy" title="Rename folder" aria-label="Rename folder"><Pencil size={12} /></button>
              <button type="button" onClick={() => onDelete(folder)} className="rounded-md p-1 hover:bg-white hover:text-brand-red" title="Delete folder" aria-label="Delete folder"><Trash2 size={12} /></button>
            </>
          )}
        </div>
      </div>
      {folder.children?.map((child) => (
        <FolderNode key={child.id} folder={child} depth={depth + 1} activeId={activeId} onSelect={onSelect} onAdd={onAdd} onEdit={onEdit} onDelete={onDelete} />
      ))}
    </div>
  )
}

export default function Documents() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const fileRef = useRef<HTMLInputElement>(null)

  const [folders, setFolders] = useState<Folder[]>([])
  const [allTags, setAllTags] = useState<string[]>([])
  const [docs, setDocs] = useState<AppDocument[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [uploading, setUploading] = useState(false)

  const [search, setSearch] = useState(searchParams.get('search') || '')
  const [folderFilter, setFolderFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [tagFilter, setTagFilter] = useState('')
  const [archived, setArchived] = useState(false)
  const [view, setView] = useState<'grid' | 'list'>('grid')
  const [selected, setSelected] = useState<Set<number>>(new Set())

  // Folder modal
  const [folderModal, setFolderModal] = useState(false)
  const [editingFolder, setEditingFolder] = useState<Folder | null>(null)
  const [folderForm, setFolderForm] = useState({ name: '', parent_id: '', color: '#FF8A32' })

  // Detail modal
  const [detail, setDetail] = useState<AppDocumentDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailForm, setDetailForm] = useState({ name: '', category: 'bill', folder_id: '', tags: '' })
  const [detailBusy, setDetailBusy] = useState('')

  // Bulk tag modal
  const [tagModal, setTagModal] = useState(false)
  const [tagInput, setTagInput] = useState('')
  const [bulkMove, setBulkMove] = useState('')

  const flatFolders = useMemo(() => flatten(folders), [folders])

  const loadMeta = useCallback(async () => {
    try {
      const [f, t] = await Promise.all([
        api.get<Folder[]>('/folders'),
        api.get<{ tags: string[] }>('/documents/meta/tags'),
      ])
      setFolders(f)
      setAllTags(t.tags)
    } catch {
      // Metadata errors are shown by the documents load.
    }
  }, [])

  const loadDocs = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await api.get<{ items: AppDocument[] }>('/documents', {
        search: search.trim() || undefined,
        folder_id: folderFilter || undefined,
        category: categoryFilter || undefined,
        tag: tagFilter || undefined,
        archived: archived ? true : undefined,
      })
      setDocs(res.items)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [search, folderFilter, categoryFilter, tagFilter, archived])

  useEffect(() => {
    loadMeta()
  }, [loadMeta])

  useEffect(() => {
    const timer = window.setTimeout(loadDocs, search ? 250 : 0)
    return () => window.clearTimeout(timer)
  }, [loadDocs, search])

  useEffect(() => {
    setSelected(new Set())
  }, [folderFilter, categoryFilter, tagFilter, archived])

  const refresh = async () => {
    await Promise.all([loadDocs(), loadMeta()])
  }

  const applyDetailForm = (doc: AppDocumentDetail) => {
    setDetailForm({
      name: doc.name,
      category: doc.category,
      folder_id: doc.folder_id ? String(doc.folder_id) : '',
      tags: (doc.tags || []).join(', '),
    })
  }

  const openDetail = useCallback(async (id: number) => {
    setDetailLoading(true)
    try {
      const doc = await api.get<AppDocumentDetail>(`/documents/${id}`)
      setDetail(doc)
      setDetailForm({
        name: doc.name,
        category: doc.category,
        folder_id: doc.folder_id ? String(doc.folder_id) : '',
        tags: (doc.tags || []).join(', '),
      })
    } catch (err) {
      window.alert(errorMessage(err))
    } finally {
      setDetailLoading(false)
    }
  }, [])

  useEffect(() => {
    const openId = searchParams.get('open')
    if (openId) {
      openDetail(Number(openId))
      setSearchParams({}, { replace: true })
    } else if (searchParams.get('search')) {
      setSearchParams({}, { replace: true })
    }
    // Only when arriving from a link with query parameters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  /* ---------- Upload ---------- */
  const onUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (files.length === 0) return
    setUploading(true)
    try {
      const fd = new FormData()
      files.forEach((file) => fd.append('files', file))
      if (folderFilter && folderFilter !== '0') fd.append('folder_id', folderFilter)
      fd.append('category', categoryFilter || 'bill')
      fd.append('tags', '')
      fd.append('run_ocr', 'true')
      const res = await api.upload<{ items: AppDocument[] }>('/documents/upload', fd)
      await refresh()
      window.alert(`${res.items.length} file${res.items.length === 1 ? '' : 's'} uploaded.${res.items.some((d) => d.mime === 'application/pdf') ? ' PDF text is not read by OCR. Scan pages to read text.' : ''}`)
    } catch (err) {
      window.alert(errorMessage(err))
    } finally {
      setUploading(false)
    }
  }

  /* ---------- Folders ---------- */
  const openNewFolder = (parentId?: number) => {
    setEditingFolder(null)
    const parent = flatFolders.find((f) => f.id === parentId)
    setFolderForm({
      name: '',
      parent_id: parentId ? String(parentId) : (folderFilter && folderFilter !== '0' ? folderFilter : ''),
      color: parent ? '#FF8A32' : '#FF8A32',
    })
    setFolderModal(true)
  }

  const openEditFolder = (folder: Folder) => {
    setEditingFolder(folder)
    setFolderForm({ name: folder.name, parent_id: folder.parent_id ? String(folder.parent_id) : '', color: folder.color || '#FF8A32' })
    setFolderModal(true)
  }

  const submitFolder = async (e: FormEvent) => {
    e.preventDefault()
    if (!folderForm.name.trim()) {
      window.alert('Enter a folder name.')
      return
    }
    try {
      const payload = { name: folderForm.name.trim(), parent_id: folderForm.parent_id ? Number(folderForm.parent_id) : null, color: folderForm.color }
      if (editingFolder) {
        await api.patch(`/folders/${editingFolder.id}`, payload)
      } else {
        await api.post('/folders', payload)
      }
      setFolderModal(false)
      await loadMeta()
    } catch (err) {
      window.alert(errorMessage(err))
    }
  }

  const removeFolder = async (folder: Folder) => {
    if (!window.confirm(`Delete folder "${folder.name}"? Documents inside move to its parent folder.`)) return
    try {
      await api.del(`/folders/${folder.id}`)
      if (folderFilter === String(folder.id)) setFolderFilter('')
      await refresh()
    } catch (err) {
      window.alert(errorMessage(err))
    }
  }

  /* ---------- Selection / bulk ---------- */
  const toggleSelect = (id: number) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const allSelected = docs.length > 0 && docs.every((d) => selected.has(d.id))

  const toggleSelectAll = () => {
    setSelected(allSelected ? new Set() : new Set(docs.map((d) => d.id)))
  }

  const runBulk = async (body: Record<string, unknown>) => {
    try {
      await api.post('/documents/bulk', { ids: Array.from(selected), ...body })
      setSelected(new Set())
      await refresh()
    } catch (err) {
      window.alert(errorMessage(err))
    }
  }

  const applyBulkTag = async () => {
    const values = tagInput.split(',').map((t) => t.trim()).filter(Boolean)
    if (values.length === 0) {
      window.alert('Enter at least one tag.')
      return
    }
    await runBulk({ action: 'tag', values })
    setTagModal(false)
    setTagInput('')
  }

  const applyBulkMove = async () => {
    await runBulk({ action: 'move', folder_id: bulkMove === '' ? null : Number(bulkMove) })
    setBulkMove('')
  }

  const bulkExport = async () => {
    try {
      const res = await fetch('/api/documents/bulk/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: Array.from(selected) }),
      })
      if (!res.ok) throw new Error('Export failed')
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filenameFromDisposition(res.headers.get('Content-Disposition'), 'ledgerly-documents.zip')
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 2000)
    } catch (err) {
      window.alert(errorMessage(err))
    }
  }

  /* ---------- Single document actions ---------- */
  const toggleImportant = async (doc: AppDocument) => {
    try {
      const updated = await api.patch<AppDocument>(`/documents/${doc.id}`, { is_important: !doc.is_important })
      setDocs((prev) => prev.map((d) => (d.id === doc.id ? { ...d, is_important: updated.is_important } : d)))
      if (detail?.id === doc.id) setDetail({ ...detail, is_important: updated.is_important })
    } catch (err) {
      window.alert(errorMessage(err))
    }
  }

  const archiveDocument = async (doc: AppDocument) => {
    try {
      if (doc.is_archived) {
        await api.post(`/documents/${doc.id}/restore`)
      } else {
        await api.patch(`/documents/${doc.id}`, { is_archived: true })
      }
      setDetail(null)
      await refresh()
    } catch (err) {
      window.alert(errorMessage(err))
    }
  }

  const deletePermanent = async (doc: AppDocument) => {
    if (!window.confirm(`Permanently delete "${doc.name}" and its stored file? This cannot be undone.`)) return
    setDetailBusy('delete')
    try {
      await api.del(`/documents/${doc.id}`, { permanent: true })
      setDetail(null)
      await refresh()
    } catch (err) {
      window.alert(errorMessage(err))
    } finally {
      setDetailBusy('')
    }
  }

  const downloadDoc = async (doc: AppDocument) => {
    try {
      const res = await fetch(`/api/documents/${doc.id}/download`)
      if (!res.ok) throw new Error('Download failed')
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filenameFromDisposition(res.headers.get('Content-Disposition'), doc.doc_number)
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 2000)
    } catch (err) {
      window.alert(errorMessage(err))
    }
  }

  const saveDetail = async () => {
    if (!detail) return
    if (!detailForm.name.trim()) {
      window.alert('Document name is required.')
      return
    }
    setDetailBusy('save')
    try {
      const updated = await api.patch<AppDocumentDetail>(`/documents/${detail.id}`, {
        name: detailForm.name.trim(),
        category: detailForm.category,
        folder_id: detailForm.folder_id ? Number(detailForm.folder_id) : null,
        tags: detailForm.tags.split(',').map((t) => t.trim()).filter(Boolean),
      })
      setDetail(updated)
      applyDetailForm(updated)
      await refresh()
    } catch (err) {
      window.alert(errorMessage(err))
    } finally {
      setDetailBusy('')
    }
  }

  const runOcrNow = async () => {
    if (!detail) return
    setDetailBusy('ocr')
    try {
      const res = await api.post<{ document: AppDocumentDetail; message: string }>(`/documents/${detail.id}/ocr`)
      setDetail(res.document)
      applyDetailForm(res.document)
      await refresh()
      if (res.message) window.alert(res.message)
    } catch (err) {
      window.alert(errorMessage(err))
    } finally {
      setDetailBusy('')
    }
  }

  const restoreVersion = async (versionId: number) => {
    if (!detail) return
    if (!window.confirm('Restore this version? Current details are saved as a new version first.')) return
    setDetailBusy('version')
    try {
      const updated = await api.post<AppDocumentDetail>(`/documents/${detail.id}/versions/${versionId}/restore`)
      setDetail(updated)
      applyDetailForm(updated)
      await refresh()
    } catch (err) {
      window.alert(errorMessage(err))
    } finally {
      setDetailBusy('')
    }
  }

  const convertToBill = async (billType: 'purchase' | 'sale') => {
    if (!detail) return
    setDetailBusy(billType)
    try {
      const res = await api.post<{ bill: { id: number } }>(`/documents/${detail.id}/convert-to-bill`, {}, { bill_type: billType })
      setDetail(null)
      navigate(`/bills?open=${res.bill.id}`)
    } catch (err) {
      window.alert(errorMessage(err))
    } finally {
      setDetailBusy('')
    }
  }

  const activeFolderName = folderFilter === '0' ? 'Unfiled' : flatFolders.find((f) => String(f.id) === folderFilter)?.name || 'All documents'
  const isPdf = detail?.mime === 'application/pdf'

  return (
    <div>
      <PageHeader
        title="Documents"
        subtitle="Folders, tags, OCR text, PDF preview, versions and archive"
        actions={
          <>
            <input ref={fileRef} type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.bmp,.tif,.tiff" className="hidden" onChange={onUpload} />
            <Button variant="secondary" onClick={() => openNewFolder()}><FolderPlus size={15} /> New folder</Button>
            <Button variant="navy" onClick={() => fileRef.current?.click()} disabled={uploading}><Upload size={15} /> {uploading ? 'Uploading...' : 'Upload files'}</Button>
            <Button onClick={() => navigate('/scanner')}><ScanLine size={15} /> Scan</Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[250px_1fr]">
        {/* Folders */}
        <Card className="h-fit p-3 lg:sticky lg:top-24">
          <p className="px-2 pb-2 pt-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">Folders</p>
          <button
            type="button"
            onClick={() => setFolderFilter('')}
            className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-sm transition ${folderFilter === '' ? 'bg-brand-navy font-semibold text-white' : 'text-slate-600 hover:bg-slate-100'}`}
          >
            <FolderIcon size={16} /> All documents
          </button>
          <button
            type="button"
            onClick={() => setFolderFilter('0')}
            className={`mt-1 flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-sm transition ${folderFilter === '0' ? 'bg-brand-navy font-semibold text-white' : 'text-slate-600 hover:bg-slate-100'}`}
          >
            <FolderIcon size={16} /> Unfiled
          </button>
          <div className="mt-2 space-y-0.5 border-t border-slate-100 pt-2">
            {folders.map((f) => (
              <FolderNode
                key={f.id}
                folder={f}
                depth={0}
                activeId={folderFilter}
                onSelect={(id) => setFolderFilter(String(id))}
                onAdd={openNewFolder}
                onEdit={openEditFolder}
                onDelete={removeFolder}
              />
            ))}
            {folders.length === 0 && <p className="px-2 py-3 text-xs text-slate-400">No folders yet.</p>}
          </div>
        </Card>

        {/* Documents area */}
        <div className="min-w-0">
          <Card className="mb-4 p-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <input className="input min-w-[180px] max-w-xs flex-1 !py-2" placeholder="Search name, OCR text, tags..." value={search} onChange={(e) => setSearch(e.target.value)} />
              <select className="input !w-auto !py-2" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
                <option value="">All categories</option>
                {DOC_CATEGORIES.map((c) => <option key={c} value={c}>{docCategoryLabel(c)}</option>)}
              </select>
              <select className="input !w-auto !py-2" value={tagFilter} onChange={(e) => setTagFilter(e.target.value)}>
                <option value="">All tags</option>
                {allTags.map((t) => <option key={t} value={t}>#{t}</option>)}
              </select>
              <div className="flex gap-1.5">
                <ToggleChip active={!archived} onClick={() => setArchived(false)}>Active</ToggleChip>
                <ToggleChip active={archived} onClick={() => setArchived(true)}>Archive</ToggleChip>
              </div>
              <div className="ml-auto flex items-center gap-1 rounded-xl border border-slate-200 p-1">
                <button onClick={() => setView('grid')} className={`rounded-lg p-1.5 ${view === 'grid' ? 'bg-brand-navy text-white' : 'text-slate-500 hover:bg-slate-100'}`} title="Grid view" aria-label="Grid view"><Grid3X3 size={16} /></button>
                <button onClick={() => setView('list')} className={`rounded-lg p-1.5 ${view === 'list' ? 'bg-brand-navy text-white' : 'text-slate-500 hover:bg-slate-100'}`} title="List view" aria-label="List view"><List size={16} /></button>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-semibold text-brand-navy">{activeFolderName}</span>
              <span>·</span>
              <span>{docs.length} document{docs.length === 1 ? '' : 's'}</span>
              {docs.length > 0 && (
                <button onClick={toggleSelectAll} className="ml-2 font-semibold text-brand-orange hover:underline">{allSelected ? 'Clear selection' : 'Select all'}</button>
              )}
            </div>
          </Card>

          {/* Bulk bar */}
          {selected.size > 0 && (
            <Card className="mb-4 border-brand-orange/40 bg-orange-50/50 p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="mr-1 text-sm font-bold text-brand-navy">{selected.size} selected</span>
                <Button variant="secondary" size="sm" onClick={() => setTagModal(true)}><Tags size={14} /> Tag</Button>
                <div className="flex items-center gap-1">
                  <select className="input !w-auto !py-1.5 text-xs" value={bulkMove} onChange={(e) => setBulkMove(e.target.value)}>
                    <option value="">No folder</option>
                    {flatFolders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                  </select>
                  <Button variant="secondary" size="sm" onClick={applyBulkMove}><MoveRight size={14} /> Move</Button>
                </div>
                <Button variant="secondary" size="sm" onClick={() => runBulk({ action: archived ? 'restore' : 'archive' })}>
                  {archived ? <><ArchiveRestore size={14} /> Restore</> : <><Archive size={14} /> Archive</>}
                </Button>
                <Button variant="secondary" size="sm" onClick={bulkExport}><Download size={14} /> Export ZIP</Button>
                <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}><X size={14} /> Clear</Button>
              </div>
            </Card>
          )}

          {loading ? (
            <LoadingBlock text="Loading documents..." />
          ) : error ? (
            <ErrorBlock message={error} onRetry={loadDocs} />
          ) : docs.length === 0 ? (
            <Card>
              <EmptyState
                icon={<FileText size={22} />}
                title={archived ? 'Archive is empty' : 'No documents here'}
                text={archived ? 'Archived documents are kept safe here. Open one and restore it to active documents.' : 'Upload bill photos or PDFs, or use the Smart Scanner to capture pages and create a multi-page PDF with OCR.'}
                action={!archived ? <Button onClick={() => navigate('/scanner')}><ScanLine size={16} /> Open Smart Scanner</Button> : undefined}
              />
            </Card>
          ) : view === 'grid' ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4">
              {docs.map((doc) => (
                <Card key={doc.id} className={`group overflow-hidden transition hover:-translate-y-0.5 hover:shadow-md ${selected.has(doc.id) ? 'ring-2 ring-brand-orange' : ''}`}>
                  <div className="relative h-36 cursor-pointer bg-slate-100" onClick={() => openDetail(doc.id)}>
                    {doc.thumbnail_url ? (
                      <img src={doc.thumbnail_url} alt={doc.name} loading="lazy" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-slate-400">
                        {doc.mime === 'application/pdf' ? <FileText size={38} /> : <FileImage size={38} />}
                        <span className="text-[10px] font-bold uppercase tracking-wide">{doc.mime === 'application/pdf' ? `${doc.pages} page PDF` : 'Image'}</span>
                      </div>
                    )}
                    <label className="absolute left-2 top-2 flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg bg-white/95 shadow-sm" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" className="h-4 w-4 accent-brand-orange" checked={selected.has(doc.id)} onChange={() => toggleSelect(doc.id)} />
                    </label>
                    <button
                      onClick={(e) => { e.stopPropagation(); toggleImportant(doc) }}
                      className={`absolute right-2 top-2 rounded-lg bg-white/95 p-1.5 shadow-sm transition ${doc.is_important ? 'text-brand-orange' : 'text-slate-400 hover:text-brand-orange'}`}
                      title="Mark important"
                      aria-label="Mark important"
                    >
                      <Star size={14} fill={doc.is_important ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                  <div className="cursor-pointer p-3" onClick={() => openDetail(doc.id)}>
                    <p className="line-clamp-2 text-sm font-semibold leading-snug text-brand-navy">{doc.name}</p>
                    <p className="mt-1 text-[11px] text-slate-400">{doc.doc_number}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <Badge tone="orange">{docCategoryLabel(doc.category)}</Badge>
                      {doc.ocr_status === 'completed' && <Badge tone="green">OCR</Badge>}
                      {doc.ocr_status === 'unavailable' && <Badge tone="gray">No OCR</Badge>}
                    </div>
                    {doc.tags?.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {doc.tags.slice(0, 3).map((t) => <span key={t} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">#{t}</span>)}
                        {doc.tags.length > 3 && <span className="text-[10px] text-slate-400">+{doc.tags.length - 3}</span>}
                      </div>
                    )}
                    <p className="mt-2 text-[11px] text-slate-400">{shortDate(doc.created_at)}</p>
                  </div>
                </Card>
              ))}
            </div>
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th className="w-10"><input type="checkbox" className="h-4 w-4 accent-brand-orange" checked={allSelected} onChange={toggleSelectAll} aria-label="Select all" /></th>
                      <th>Document</th><th>Category</th><th>Folder</th><th>Tags</th><th>Date</th><th className="text-right">Size</th><th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {docs.map((doc) => (
                      <tr key={doc.id} className={`cursor-pointer ${selected.has(doc.id) ? 'bg-orange-50/50' : ''}`} onClick={() => openDetail(doc.id)}>
                        <td onClick={(e) => e.stopPropagation()}>
                          <input type="checkbox" className="h-4 w-4 accent-brand-orange" checked={selected.has(doc.id)} onChange={() => toggleSelect(doc.id)} aria-label={`Select ${doc.name}`} />
                        </td>
                        <td>
                          <div className="flex items-center gap-2.5">
                            {doc.thumbnail_url ? (
                              <img src={doc.thumbnail_url} alt="" className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 object-cover" />
                            ) : (
                              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400"><FileText size={18} /></span>
                            )}
                            <div className="min-w-0">
                              <p className="flex items-center gap-1.5 truncate font-semibold text-brand-navy">
                                {doc.is_important && <Star size={12} className="shrink-0 text-brand-orange" fill="currentColor" />}
                                {doc.name}
                              </p>
                              <p className="text-[11px] text-slate-400">{doc.doc_number}</p>
                            </div>
                          </div>
                        </td>
                        <td><Badge tone="orange">{docCategoryLabel(doc.category)}</Badge></td>
                        <td className="text-slate-600">{doc.folder_name || '-'}</td>
                        <td className="text-xs text-slate-500">{doc.tags?.length ? doc.tags.map((t) => `#${t}`).join(' ') : '-'}</td>
                        <td className="whitespace-nowrap text-slate-500">{shortDate(doc.created_at)}</td>
                        <td className="whitespace-nowrap text-right text-slate-500">{bytes(doc.size)}</td>
                        <td onClick={(e) => e.stopPropagation()}>
                          <div className="flex justify-end gap-1">
                            <button onClick={() => toggleImportant(doc)} className={`rounded-lg p-1.5 hover:bg-slate-100 ${doc.is_important ? 'text-brand-orange' : 'text-slate-400'}`} title="Mark important" aria-label="Mark important"><Star size={15} fill={doc.is_important ? 'currentColor' : 'none'} /></button>
                            <button onClick={() => downloadDoc(doc)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-brand-navy" title="Download" aria-label="Download"><Download size={15} /></button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      </div>

      {/* Folder modal */}
      <Modal
        open={folderModal}
        onClose={() => setFolderModal(false)}
        title={editingFolder ? 'Edit folder' : folderForm.parent_id ? 'New subfolder' : 'New folder'}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setFolderModal(false)}>Cancel</Button>
            <Button type="submit" form="folder-form">{editingFolder ? 'Save folder' : 'Create folder'}</Button>
          </>
        }
      >
        <form id="folder-form" onSubmit={submitFolder} className="space-y-4">
          <Field label="Folder name">
            <input className="input" value={folderForm.name} onChange={(e) => setFolderForm({ ...folderForm, name: e.target.value })} placeholder="e.g. December bills" autoFocus />
          </Field>
          <Field label="Inside folder">
            <select className="input" value={folderForm.parent_id} onChange={(e) => setFolderForm({ ...folderForm, parent_id: e.target.value })}>
              <option value="">Top level (no parent)</option>
              {flatFolders.filter((f) => f.id !== editingFolder?.id).map((f) => (
                <option key={f.id} value={f.id}>{`${'\u00A0\u00A0'.repeat(f.depth)}${f.name}`}</option>
              ))}
            </select>
          </Field>
          <Field label="Folder colour">
            <div className="flex items-center gap-3">
              <input type="color" value={folderForm.color} onChange={(e) => setFolderForm({ ...folderForm, color: e.target.value })} className="h-10 w-14 cursor-pointer rounded-lg border border-slate-300 bg-white p-1" />
              <div className="flex gap-1.5">
                {['#FF8A32', '#101827', '#16A36A', '#E5484D', '#6366F1', '#0EA5E9'].map((c) => (
                  <button key={c} type="button" onClick={() => setFolderForm({ ...folderForm, color: c })} className={`h-6 w-6 rounded-full ring-2 ring-offset-2 ${folderForm.color === c ? 'ring-brand-orange' : 'ring-transparent'}`} style={{ background: c }} aria-label={`Colour ${c}`} />
                ))}
              </div>
            </div>
          </Field>
        </form>
      </Modal>

      {/* Bulk tag modal */}
      <Modal
        open={tagModal}
        onClose={() => setTagModal(false)}
        title={`Tag ${selected.size} document${selected.size === 1 ? '' : 's'}`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setTagModal(false)}>Cancel</Button>
            <Button onClick={applyBulkTag}><Tags size={15} /> Add tags</Button>
          </>
        }
      >
        <Field label="Tags" hint="Separate tags with commas. Existing tags are kept.">
          <input className="input" value={tagInput} onChange={(e) => setTagInput(e.target.value)} placeholder="urgent, december, supplier" autoFocus />
        </Field>
        {allTags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {allTags.map((t) => (
              <button key={t} type="button" onClick={() => setTagInput((prev) => (prev.trim() ? `${prev.trim()}, ${t}` : t))} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-orange-50 hover:text-brand-orangeDark">#{t}</button>
            ))}
          </div>
        )}
      </Modal>

      {/* Document detail modal */}
      <Modal
        open={!!detail || detailLoading}
        onClose={() => setDetail(null)}
        title={detail ? `${detail.doc_number} · ${docCategoryLabel(detail.category)}` : 'Loading document...'}
        size="xl"
        footer={
          detail && (
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <Button variant="ghost" size="sm" className="!text-brand-red hover:!bg-red-50" onClick={() => deletePermanent(detail)} disabled={detailBusy === 'delete'}>
                <Trash2 size={14} /> Delete permanently
              </Button>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="secondary" size="sm" onClick={() => downloadDoc(detail)}><Download size={14} /> Download</Button>
                <Button variant="navy" size="sm" onClick={saveDetail} disabled={detailBusy === 'save'}>{detailBusy === 'save' ? 'Saving...' : 'Save changes'}</Button>
              </div>
            </div>
          )
        }
      >
        {detailLoading && !detail ? (
          <LoadingBlock />
        ) : detail ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
            {/* Preview */}
            <div className="lg:col-span-3">
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                {isPdf ? (
                  <iframe title="Document PDF preview" src={detail.file_url} className="h-[55vh] min-h-[380px] w-full bg-white lg:h-[68vh]" />
                ) : (
                  <div className="flex max-h-[68vh] min-h-[300px] items-center justify-center p-2">
                    <img src={detail.file_url} alt={detail.name} className="max-h-[65vh] w-auto max-w-full rounded-lg object-contain" />
                  </div>
                )}
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>{isPdf ? `${detail.pages}-page PDF` : 'Image'} · {bytes(detail.size)} · uploaded {shortDate(detail.created_at)}</span>
                <a href={detail.file_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-orange hover:underline">Open original <ExternalLink size={12} /></a>
              </div>
            </div>

            {/* Metadata */}
            <div className="space-y-4 lg:col-span-2">
              <Field label="Document name">
                <input className="input" value={detailForm.name} onChange={(e) => setDetailForm({ ...detailForm, name: e.target.value })} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Category">
                  <select className="input" value={detailForm.category} onChange={(e) => setDetailForm({ ...detailForm, category: e.target.value })}>
                    {DOC_CATEGORIES.map((c) => <option key={c} value={c}>{docCategoryLabel(c)}</option>)}
                  </select>
                </Field>
                <Field label="Folder">
                  <select className="input" value={detailForm.folder_id} onChange={(e) => setDetailForm({ ...detailForm, folder_id: e.target.value })}>
                    <option value="">No folder</option>
                    {flatFolders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                  </select>
                </Field>
              </div>
              <Field label="Tags" hint="Separate tags with commas.">
                <input className="input" value={detailForm.tags} onChange={(e) => setDetailForm({ ...detailForm, tags: e.target.value })} placeholder="bill, december" />
              </Field>

              <div className="flex flex-wrap gap-2">
                <Button variant={detail.is_important ? 'primary' : 'secondary'} size="sm" onClick={() => toggleImportant(detail)}>
                  <Star size={14} fill={detail.is_important ? 'currentColor' : 'none'} /> {detail.is_important ? 'Important' : 'Mark important'}
                </Button>
                <Button variant="secondary" size="sm" onClick={() => archiveDocument(detail)}>
                  {detail.is_archived ? <><ArchiveRestore size={14} /> Restore</> : <><Archive size={14} /> Archive</>}
                </Button>
                <Button variant="secondary" size="sm" onClick={runOcrNow} disabled={detailBusy === 'ocr' || isPdf} title={isPdf ? 'OCR works on scanned images' : 'Run OCR again'}>
                  <Wand2 size={14} /> {detailBusy === 'ocr' ? 'Reading...' : 'Run OCR'}
                </Button>
              </div>

              {/* Bill actions */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Bill management</p>
                {detail.bill ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-brand-navy">{detail.bill.bill_number}</p>
                      <div className="mt-1 flex gap-1.5"><StatusBadge status={detail.bill.status} /><Badge tone="navy">{detail.bill.bill_type}</Badge></div>
                    </div>
                    <Button size="sm" variant="navy" onClick={() => { setDetail(null); navigate(`/bills?open=${detail.bill_id}`) }}><ReceiptText size={14} /> Open bill</Button>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => convertToBill('purchase')} disabled={!!detailBusy}><ReceiptText size={14} /> Create purchase bill</Button>
                    <Button size="sm" variant="green" onClick={() => convertToBill('sale')} disabled={!!detailBusy}><ReceiptText size={14} /> Create sale bill</Button>
                  </div>
                )}
              </div>

              {/* OCR text */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <p className="label !mb-0">OCR text</p>
                  <StatusBadge status={detail.ocr_status === 'pending' ? 'pending_ocr' : detail.ocr_status} />
                </div>
                {detail.ocr_text ? (
                  <pre className="max-h-44 overflow-auto whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">{detail.ocr_text}</pre>
                ) : (
                  <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-xs text-slate-500">
                    {isPdf ? 'OCR text is available for scanned images. PDFs keep their original text.' : detail.ocr_status === 'unavailable' ? 'Tesseract OCR is not installed on this computer, so text was not read. The original file is preserved.' : 'No text read yet. Use Run OCR on an image document.'}
                  </p>
                )}
              </div>

              {/* Version history */}
              <div>
                <p className="label">Version history</p>
                <ul className="max-h-44 space-y-1.5 overflow-auto">
                  {detail.versions.map((v) => (
                    <li key={v.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-brand-navy">v{v.version} {v.is_current && <span className="ml-1 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">Current</span>}</p>
                        <p className="truncate text-slate-500">{v.changes || 'Saved version'}</p>
                        <p className="text-[10px] text-slate-400">{dateTime(v.created_at)}</p>
                      </div>
                      {!v.is_current && (
                        <button onClick={() => restoreVersion(v.id)} disabled={detailBusy === 'version'} className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-100 px-2 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-orange-50 hover:text-brand-orangeDark">
                          <RotateCcw size={12} /> Restore
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  )
}
