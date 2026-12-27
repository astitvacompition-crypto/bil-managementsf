import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowDown, ArrowUp, Camera, CameraOff, CheckCircle2, FileImage, FolderOpen, ImagePlus,
  ReceiptText, RotateCcw, Save, ScanLine, SwitchCamera, Trash2, Upload, Wand2, X,
} from 'lucide-react'
import { api, AppDocumentDetail, errorMessage, Folder, OcrSuggestion, PageResult } from '../lib/api'
import { DOC_CATEGORIES, docCategoryLabel } from '../lib/format'
import { Badge, Button, Card, Field, PageHeader, Spinner } from '../components/ui'

interface ScanPage {
  id: string
  blob: Blob
  url: string
}

interface Detected {
  found: boolean
  corners: number[][] | null
  width: number
  height: number
}

interface Pending {
  blob: Blob
  url: string
  corners: number[][] | null
  width: number
  height: number
  found: boolean
}

interface ScanResult {
  document: AppDocumentDetail
  suggestion: OcrSuggestion
  ocr_message: string
}

const MODES = [
  { value: 'color', label: 'Colour' },
  { value: 'grayscale', label: 'Grayscale' },
  { value: 'bw', label: 'Black & white' },
  { value: 'photo', label: 'Original photo' },
]

function flattenFolders(folders: Folder[], depth = 0): { id: number; name: string; depth: number }[] {
  const out: { id: number; name: string; depth: number }[] = []
  for (const f of folders) {
    out.push({ id: f.id, name: f.name, depth })
    if (f.children?.length) out.push(...flattenFolders(f.children, depth + 1))
  }
  return out
}

export default function Scanner() {
  const navigate = useNavigate()
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const [cameraOn, setCameraOn] = useState(false)
  const [facing, setFacing] = useState<'environment' | 'user'>('environment')
  const [pending, setPending] = useState<Pending | null>(null)
  const [keepFull, setKeepFull] = useState(false)
  const [pages, setPages] = useState<ScanPage[]>([])
  const [mode, setMode] = useState('color')
  const [processing, setProcessing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const [name, setName] = useState('')
  const [category, setCategory] = useState('bill')
  const [folderId, setFolderId] = useState('')
  const [tags, setTags] = useState('')
  const [runOcr, setRunOcr] = useState(true)
  const [folders, setFolders] = useState<{ id: number; name: string; depth: number }[]>([])
  const [result, setResult] = useState<ScanResult | null>(null)
  const [converting, setConverting] = useState('')

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    if (videoRef.current) videoRef.current.srcObject = null
    setCameraOn(false)
  }, [])

  useEffect(() => {
    api.get<Folder[]>('/folders').then((f) => setFolders(flattenFolders(f))).catch(() => undefined)
    return () => {
      stopCamera()
    }
  }, [stopCamera])

  // Free page preview URLs when leaving the page.
  const pagesRef = useRef<ScanPage[]>([])
  pagesRef.current = pages
  useEffect(() => {
    return () => {
      pagesRef.current.forEach((p) => URL.revokeObjectURL(p.url))
    }
  }, [])

  const startCamera = async (facingMode: 'environment' | 'user' = facing) => {
    setError('')
    stopCamera()
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera API is not available in this browser.')
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facingMode }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      })
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play().catch(() => undefined)
      }
      setFacing(facingMode)
      setCameraOn(true)
    } catch (err) {
      setError(`Camera could not start. Allow camera access and open the app on localhost or HTTPS. (${errorMessage(err)})`)
    }
  }

  const addPage = (blob: Blob) => {
    const page: ScanPage = { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, blob, url: URL.createObjectURL(blob) }
    setPages((prev) => [...prev, page])
  }

  const processAndAdd = async (source: Blob, corners: number[][] | null, auto: boolean, filename = 'capture.jpg') => {
    setProcessing(true)
    setError('')
    try {
      const fd = new FormData()
      fd.append('file', source, filename)
      fd.append('mode', mode)
      if (corners) fd.append('corners', JSON.stringify(corners))
      fd.append('auto', auto ? 'true' : 'false')
      const res = await api.raw('/scan/process', { method: 'POST', body: fd })
      if (!res.ok) {
        let msg = 'Could not process the image.'
        try {
          const body = await res.json()
          msg = body.detail || msg
        } catch {
          // ignore
        }
        throw new Error(msg)
      }
      addPage(await res.blob())
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setProcessing(false)
    }
  }

  const preparePending = async (blob: Blob, width: number, height: number) => {
    setProcessing(true)
    setError('')
    try {
      const fd = new FormData()
      fd.append('file', blob, 'capture.jpg')
      const detected = await api.upload<Detected>('/scan/detect', fd)
      setKeepFull(!detected.found)
      setPending({
        blob,
        url: URL.createObjectURL(blob),
        corners: detected.corners,
        width: detected.width || width,
        height: detected.height || height,
        found: detected.found,
      })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setProcessing(false)
    }
  }

  const capture = () => {
    const video = videoRef.current
    if (!video || !video.videoWidth) {
      setError('Camera is not ready yet.')
      return
    }
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 1920 / Math.max(video.videoWidth, video.videoHeight))
    canvas.width = Math.round(video.videoWidth * scale)
    canvas.height = Math.round(video.videoHeight * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    canvas.toBlob((blob) => {
      if (blob) preparePending(blob, canvas.width, canvas.height)
    }, 'image/jpeg', 0.92)
  }

  const confirmPending = async () => {
    if (!pending) return
    const corners = keepFull ? null : pending.corners
    const auto = !keepFull && !pending.corners
    await processAndAdd(pending.blob, corners, auto)
    URL.revokeObjectURL(pending.url)
    setPending(null)
    setKeepFull(false)
  }

  const retake = () => {
    if (pending) URL.revokeObjectURL(pending.url)
    setPending(null)
    setKeepFull(false)
  }

  const onPickFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (files.length === 0) return
    stopCamera()
    for (const file of files) {
      if (!file.type.startsWith('image/')) {
        setError(`${file.name} is not an image. Use Documents for PDF uploads.`)
        continue
      }
      await processAndAdd(file, null, true, file.name)
    }
  }

  const removePage = (id: string) => {
    setPages((prev) => {
      const target = prev.find((p) => p.id === id)
      if (target) URL.revokeObjectURL(target.url)
      return prev.filter((p) => p.id !== id)
    })
  }

  const movePage = (index: number, dir: -1 | 1) => {
    setPages((prev) => {
      const next = [...prev]
      const target = index + dir
      if (target < 0 || target >= next.length) return prev
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })
  }

  const clearPages = () => {
    pages.forEach((p) => URL.revokeObjectURL(p.url))
    setPages([])
  }

  const saveDocument = async () => {
    if (pages.length === 0) {
      setError('Add at least one scanned page before saving.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const fd = new FormData()
      pages.forEach((page, i) => fd.append('pages', page.blob, `page-${i + 1}.jpg`))
      fd.append('name', name.trim())
      fd.append('category', category)
      if (folderId) fd.append('folder_id', folderId)
      fd.append('tags', tags)
      fd.append('run_ocr', String(runOcr))
      const res = await api.upload<ScanResult>('/documents/scan', fd)
      clearPages()
      setName('')
      setTags('')
      setResult(res)
      stopCamera()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const convertToBill = async (billType: 'purchase' | 'sale') => {
    if (!result) return
    setConverting(billType)
    try {
      const res = await api.post<{ bill: { id: number } }>(`/documents/${result.document.id}/convert-to-bill`, {}, { bill_type: billType })
      navigate(`/bills?open=${res.bill.id}`)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setConverting('')
    }
  }

  const folderOptions = useMemo(
    () => folders.map((f) => <option key={f.id} value={f.id}>{`${'\u00A0\u00A0'.repeat(f.depth)}${f.name}`}</option>),
    [folders],
  )

  const usedCorners = keepFull ? null : pending?.corners || null

  return (
    <div>
      <PageHeader title="Smart Scanner" subtitle="Capture documents, auto-detect edges, crop, correct perspective and combine pages into one PDF" />

      {error && (
        <div className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-brand-red">
          <span>{error}</span>
          <button onClick={() => setError('')} aria-label="Dismiss"><X size={16} /></button>
        </div>
      )}

      {result ? (
        <Card className="p-6">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-brand-green"><CheckCircle2 size={24} /></div>
            <div>
              <h2 className="text-lg font-bold text-brand-navy">Document saved</h2>
              <p className="text-sm text-slate-500">{result.document.name} · {result.document.doc_number} · {result.document.pages} page PDF</p>
            </div>
          </div>

          {result.ocr_message ? (
            <p className="mt-4 rounded-xl bg-orange-50 px-4 py-3 text-sm text-orange-800">
              OCR is off: {result.ocr_message} You can still read and edit the document. Install Tesseract OCR to fill bill fields automatically.
            </p>
          ) : result.suggestion && (result.suggestion.total_amount || result.suggestion.bill_number || result.suggestion.bill_date || result.suggestion.party_name) ? (
            <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <p className="mb-3 flex items-center gap-2 text-sm font-bold text-brand-navy"><Wand2 size={16} className="text-brand-orange" /> Fields found by OCR</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div><p className="text-[11px] font-semibold uppercase text-slate-400">Bill number</p><p className="text-sm font-semibold text-brand-navy">{result.suggestion.bill_number || '-'}</p></div>
                <div><p className="text-[11px] font-semibold uppercase text-slate-400">Bill date</p><p className="text-sm font-semibold text-brand-navy">{result.suggestion.bill_date || '-'}</p></div>
                <div><p className="text-[11px] font-semibold uppercase text-slate-400">Total</p><p className="text-sm font-semibold text-brand-navy">{result.suggestion.total_amount ?? '-'}</p></div>
                <div><p className="text-[11px] font-semibold uppercase text-slate-400">Tax</p><p className="text-sm font-semibold text-brand-navy">{result.suggestion.tax_amount ?? '-'}</p></div>
                <div><p className="text-[11px] font-semibold uppercase text-slate-400">GSTIN</p><p className="text-sm font-semibold text-brand-navy">{result.suggestion.gstin || '-'}</p></div>
                <div><p className="text-[11px] font-semibold uppercase text-slate-400">Party guess</p><p className="text-sm font-semibold text-brand-navy">{result.suggestion.party_name || '-'}</p></div>
              </div>
            </div>
          ) : (
            <p className="mt-4 text-sm text-slate-500">No bill fields were detected in the text. You can edit details in Documents or create a bill manually.</p>
          )}

          <div className="mt-5 flex flex-wrap gap-2">
            <Button onClick={() => convertToBill('purchase')} disabled={!!converting}><ReceiptText size={16} /> {converting === 'purchase' ? 'Creating...' : 'Create purchase bill'}</Button>
            <Button variant="green" onClick={() => convertToBill('sale')} disabled={!!converting}><ReceiptText size={16} /> {converting === 'sale' ? 'Creating...' : 'Create sale bill'}</Button>
            <Button variant="secondary" onClick={() => navigate(`/documents?open=${result.document.id}`)}><FolderOpen size={16} /> Open document</Button>
            <Button variant="ghost" onClick={() => { setResult(null); setError('') }}><RotateCcw size={16} /> Scan another</Button>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          {/* Camera / capture area */}
          <div className="space-y-5 xl:col-span-2">
            <Card className="overflow-hidden">
              <div className="relative flex min-h-[260px] items-center justify-center bg-brand-navy">
                {/* Pending capture review */}
                {pending ? (
                  <div className="w-full p-3 sm:p-5">
                    <div className="flex justify-center">
                    <div className="relative inline-block overflow-hidden rounded-xl bg-black">
                      <img src={pending.url} alt="Captured document" className="block max-h-[60vh] w-auto max-w-full" />
                      {usedCorners && (
                        <svg viewBox={`0 0 ${pending.width} ${pending.height}`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
                          <polygon points={usedCorners.map(([x, y]) => `${x},${y}`).join(' ')} fill="rgba(255,138,50,0.10)" stroke="#FF8A32" strokeWidth={Math.max(4, pending.width / 180)} strokeLinejoin="round" />
                          {usedCorners.map(([x, y], i) => (
                            <circle key={i} cx={x} cy={y} r={Math.max(8, pending.width / 80)} fill="#FF8A32" stroke="#fff" strokeWidth={Math.max(2, pending.width / 400)} />
                          ))}
                        </svg>
                      )}
                    </div>
                    </div>
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                      <label className="flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-2 text-xs font-semibold text-white">
                        <input type="checkbox" checked={keepFull} onChange={(e) => setKeepFull(e.target.checked)} className="h-4 w-4 accent-brand-orange" />
                        Keep full image (no crop)
                      </label>
                      <Button onClick={confirmPending} disabled={processing}>
                        {processing ? <Spinner className="h-4 w-4" /> : <Wand2 size={16} />} {processing ? 'Cropping...' : 'Crop & add page'}
                      </Button>
                      <Button variant="secondary" onClick={retake} disabled={processing}><RotateCcw size={15} /> Retake</Button>
                    </div>
                    {!pending.found && (
                      <p className="mt-3 text-center text-xs text-orange-200">Document edge not detected clearly. You can keep the full image or retake with the bill on a dark surface.</p>
                    )}
                  </div>
                ) : (
                  <>
                    <video ref={videoRef} playsInline muted className={`max-h-[62vh] w-full object-contain ${cameraOn ? 'block' : 'hidden'}`} />
                    {cameraOn && (
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                        <div className="relative h-[70%] w-[82%] max-w-2xl">
                          <span className="absolute left-0 top-0 h-10 w-10 rounded-tl-xl border-l-4 border-t-4 border-brand-orange" />
                          <span className="absolute right-0 top-0 h-10 w-10 rounded-tr-xl border-r-4 border-t-4 border-brand-orange" />
                          <span className="absolute bottom-0 left-0 h-10 w-10 rounded-bl-xl border-b-4 border-l-4 border-brand-orange" />
                          <span className="absolute bottom-0 right-0 h-10 w-10 rounded-br-xl border-b-4 border-r-4 border-brand-orange" />
                          <span className="scan-line absolute left-3 right-3 h-0.5 rounded bg-brand-orange shadow-[0_0_12px_#FF8A32]" />
                        </div>
                        <p className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-black/55 px-3 py-1 text-[11px] font-medium text-white">Place the bill inside the orange frame, then tap Capture</p>
                      </div>
                    )}
                    {!cameraOn && (
                      <div className="flex flex-col items-center gap-3 px-5 py-12 text-center">
                        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-orange/15 text-brand-orange"><ScanLine size={28} /></div>
                        <div>
                          <p className="text-base font-bold text-white">Scan with your camera</p>
                          <p className="mt-1 max-w-md text-sm text-slate-400">The scanner finds the bill boundary, marks it in orange, crops it and fixes the perspective.</p>
                        </div>
                        <div className="mt-1 flex flex-wrap justify-center gap-2">
                          <Button onClick={() => startCamera('environment')}><Camera size={16} /> Start camera</Button>
                          <Button variant="secondary" onClick={() => fileRef.current?.click()}><ImagePlus size={16} /> Upload photo</Button>
                        </div>
                        <p className="max-w-md text-[11px] text-slate-500">On a phone, camera access needs HTTPS or localhost. If your browser blocks the camera, use Upload photo. It opens the camera or gallery on mobile.</p>
                      </div>
                    )}
                  </>
                )}
              </div>

              {cameraOn && !pending && (
                <div className="flex flex-wrap items-center justify-center gap-2 border-t border-white/10 bg-brand-navy px-4 py-4">
                  <Button onClick={capture} disabled={processing}><Camera size={17} /> {processing ? 'Detecting...' : 'Capture'}</Button>
                  <Button variant="secondary" onClick={() => startCamera(facing === 'environment' ? 'user' : 'environment')}><SwitchCamera size={16} /> Flip</Button>
                  <Button variant="ghost" className="!text-slate-300 hover:!bg-white/10" onClick={() => fileRef.current?.click()}><Upload size={16} /> Upload photo</Button>
                  <Button variant="ghost" className="!text-slate-300 hover:!bg-white/10" onClick={stopCamera}><CameraOff size={16} /> Stop</Button>
                </div>
              )}
            </Card>

            {/* Scanned pages */}
            <Card className="p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-bold text-brand-navy"><FileImage size={17} className="text-brand-orange" /> Scanned pages ({pages.length})</h2>
                  <p className="text-xs text-slate-500">All pages are saved together as one multi-page PDF. Use the arrows to change page order.</p>
                </div>
                {pages.length > 0 && (
                  <Button variant="ghost" size="sm" onClick={clearPages} className="!text-brand-red hover:!bg-red-50"><Trash2 size={14} /> Clear all</Button>
                )}
              </div>
              {pages.length === 0 ? (
                <div className="flex flex-col items-center gap-1 rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center">
                  <p className="text-sm font-semibold text-slate-600">No pages yet</p>
                  <p className="text-xs text-slate-500">Capture a page or upload a photo. Repeat for a multi-page bill.</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {pages.map((page, index) => (
                    <div key={page.id} className="group relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                      <img src={page.url} alt={`Page ${index + 1}`} className="h-36 w-full object-contain" />
                      <span className="absolute left-2 top-2 rounded-full bg-brand-navy px-2 py-0.5 text-[10px] font-bold text-white">Page {index + 1}</span>
                      <div className="absolute right-1.5 top-1.5 flex gap-1">
                        <button onClick={() => removePage(page.id)} className="rounded-full bg-white/95 p-1.5 text-brand-red shadow-sm transition hover:bg-red-50" aria-label="Remove page"><X size={13} /></button>
                      </div>
                      <div className="flex items-center justify-between border-t border-slate-200 bg-white px-2 py-1.5">
                        <button onClick={() => movePage(index, -1)} disabled={index === 0} className="rounded-md p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30" aria-label="Move page left"><ArrowUp size={13} className="-rotate-90" /></button>
                        <span className="text-[10px] font-medium text-slate-400">Move</span>
                        <button onClick={() => movePage(index, 1)} disabled={index === pages.length - 1} className="rounded-md p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30" aria-label="Move page right"><ArrowDown size={13} className="-rotate-90" /></button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          {/* Scan settings */}
          <div className="space-y-5">
            <Card className="p-5">
              <h2 className="mb-4 text-sm font-bold text-brand-navy">Document settings</h2>
              <div className="space-y-4">
                <Field label="Document name" hint="Leave empty to use the scan date and time.">
                  <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sharma Traders bill - Dec" />
                </Field>
                <Field label="Category">
                  <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
                    {DOC_CATEGORIES.map((c) => <option key={c} value={c}>{docCategoryLabel(c)}</option>)}
                  </select>
                </Field>
                <Field label="Folder">
                  <select className="input" value={folderId} onChange={(e) => setFolderId(e.target.value)}>
                    <option value="">No folder</option>
                    {folderOptions}
                  </select>
                </Field>
                <Field label="Tags" hint="Separate tags with commas, e.g. urgent, december">
                  <input className="input" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="bill, supplier" />
                </Field>
                <Field label="Image filter for new scans">
                  <select className="input" value={mode} onChange={(e) => setMode(e.target.value)}>
                    {MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                  </select>
                </Field>
                <label className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
                  <input type="checkbox" checked={runOcr} onChange={(e) => setRunOcr(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand-orange" />
                  <span><span className="font-semibold text-brand-navy">Read text with OCR</span><br /><span className="text-xs">Fills bill number, date and amount automatically when Tesseract is installed.</span></span>
                </label>
              </div>
              <Button className="mt-5 w-full" size="lg" onClick={saveDocument} disabled={saving || processing || pages.length === 0}>
                {saving ? <Spinner className="h-4 w-4" /> : <Save size={17} />} {saving ? 'Creating PDF...' : `Save ${pages.length || ''} page${pages.length === 1 ? '' : 's'} as PDF`}
              </Button>
              <input ref={fileRef} type="file" accept="image/*" capture="environment" multiple className="hidden" onChange={onPickFiles} />
            </Card>

            <Card className="p-5">
              <h2 className="mb-2 text-sm font-bold text-brand-navy">Scanner tips</h2>
              <ul className="list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-slate-600">
                <li>Put the bill on a dark, flat surface for a clean edge.</li>
                <li>Keep the whole bill inside the orange frame and avoid shadows.</li>
                <li>The outlined area is cropped and straightened automatically.</li>
                <li>Add more pages for long bills or attached receipts.</li>
                <li>Black &amp; white gives the smallest PDF for printing. Colour keeps stamps and signatures.</li>
              </ul>
            </Card>
          </div>
        </div>
      )}
    </div>
  )
}
