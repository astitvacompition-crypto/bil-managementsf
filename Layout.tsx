import { FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Calculator, CheckSquare, DatabaseBackup, FileSpreadsheet, FolderOpen, LayoutDashboard, Menu, Package,
  ReceiptText, ScanLine, Search, Users, Wallet, WifiOff, X,
} from 'lucide-react'
import { api, errorMessage, Task } from '../lib/api'

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/scanner', label: 'Smart Scanner', icon: ScanLine },
  { to: '/documents', label: 'Documents', icon: FolderOpen },
  { to: '/bills', label: 'Bills', icon: ReceiptText },
  { to: '/calculator', label: 'Calculators', icon: Calculator },
  { to: '/finance', label: 'Finance', icon: Wallet },
  { to: '/inventory', label: 'Inventory', icon: Package },
  { to: '/contacts', label: 'Contacts', icon: Users },
  { to: '/tasks', label: 'Tasks', icon: CheckSquare },
  { to: '/reports', label: 'Reports & Export', icon: FileSpreadsheet },
  { to: '/backup', label: 'Backup & Settings', icon: DatabaseBackup },
]

function Brand() {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-orange shadow-lg shadow-orange-500/20">
        <ReceiptText size={22} className="text-white" />
      </div>
      <div className="leading-tight">
        <p className="text-base font-extrabold tracking-tight text-white">Bills <span className="text-brand-orange">Manage</span></p>
        <p className="text-[11px] font-medium uppercase tracking-widest text-slate-400">Shop manager</p>
      </div>
    </div>
  )
}

export function Layout() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [online, setOnline] = useState(navigator.onLine)
  const location = useLocation()
  const navigate = useNavigate()
  const notifiedRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname])

  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  // Local task reminders through the browser Notification API.
  const checkDueTasks = useCallback(async () => {
    try {
      const res = await api.get<{ items: Task[] }>('/tasks/due')
      if (!('Notification' in window) || Notification.permission !== 'granted') return
      for (const task of res.items) {
        const key = `${task.id}_${task.due_date}`
        if (notifiedRef.current.has(key)) continue
        const shownKey = `lp_notified_${key}`
        if (localStorage.getItem(shownKey)) {
          notifiedRef.current.add(key)
          continue
        }
        new Notification(`Bills Manage reminder: ${task.title}`, {
          body: task.due_date ? `Due ${task.due_date}${task.due_time ? ` at ${task.due_time}` : ''}${task.overdue ? ' (overdue)' : ''}` : 'Task is due',
          icon: '/pwa-192x192.png',
          tag: shownKey,
        })
        localStorage.setItem(shownKey, '1')
        notifiedRef.current.add(key)
      }
    } catch {
      // Backend offline: try again on the next interval.
    }
  }, [])

  useEffect(() => {
    checkDueTasks()
    const timer = window.setInterval(checkDueTasks, 60_000)
    return () => window.clearInterval(timer)
  }, [checkDueTasks])

  const onSearch = (e: FormEvent) => {
    e.preventDefault()
    const q = query.trim()
    navigate(q ? `/documents?search=${encodeURIComponent(q)}` : '/documents')
  }

  return (
    <div className="min-h-screen bg-brand-bg">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col bg-brand-navy lg:flex">
        <div className="px-5 pb-5 pt-6">
          <Brand />
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-4">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                  isActive ? 'bg-brand-orange text-white shadow-lg shadow-orange-500/20' : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`
              }
            >
              <Icon size={18} />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-white/10 px-5 py-4">
          <div className="flex items-center gap-2 text-[11px] text-slate-400">
            {online ? (
              <>
                <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-green opacity-70" /><span className="relative inline-flex h-2 w-2 rounded-full bg-brand-green" /></span>
                Local server connected
              </>
            ) : (
              <>
                <WifiOff size={13} className="text-brand-orange" /> Browser offline. App shell is cached.
              </>
            )}
          </div>
          <p className="mt-2 text-[11px] text-slate-500">v1.0.0 · Data stays on this device</p>
          <p className="mt-1 text-[11px] text-slate-500">Made by Sahil Sonwani</p>
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-brand-navy/60 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-brand-navy shadow-pop">
            <div className="flex items-center justify-between px-5 pb-5 pt-6">
              <Brand />
              <button onClick={() => setMobileOpen(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white" aria-label="Close menu">
                <X size={20} />
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-6">
              {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold transition ${
                      isActive ? 'bg-brand-orange text-white' : 'text-slate-300 hover:bg-white/5 hover:text-white'
                    }`
                  }
                >
                  <Icon size={18} />
                  {label}
                </NavLink>
              ))}
            </nav>
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200/80 bg-white/85 px-4 py-3 backdrop-blur-md sm:px-6 lg:px-8">
          <button onClick={() => setMobileOpen(true)} className="rounded-xl border border-slate-200 bg-white p-2 text-brand-navy lg:hidden" aria-label="Open menu">
            <Menu size={20} />
          </button>
          <div className="flex items-center gap-2 lg:hidden">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-orange"><ReceiptText size={17} className="text-white" /></div>
            <span className="text-sm font-extrabold text-brand-navy">Bills Manage</span>
          </div>
          <form onSubmit={onSearch} className="relative ml-auto hidden w-full max-w-md sm:block">
            <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search bills, documents, OCR text..."
              className="input !rounded-full !bg-slate-100 !py-2 !pl-10 !pr-4 !border-transparent focus:!bg-white"
            />
          </form>
          <NavLink to="/scanner" className="ml-auto inline-flex items-center gap-2 rounded-full bg-brand-orange px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-brand-orangeDark sm:ml-0">
            <ScanLine size={16} /> <span className="hidden sm:inline">Scan</span>
          </NavLink>
        </header>
        <main className="mx-auto flex min-h-[calc(100vh-57px)] w-full max-w-[1400px] flex-col px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div className="flex-1">
            <Outlet />
          </div>
          <footer className="mt-10 border-t border-slate-200 pt-4 pb-2 text-center text-xs font-medium text-slate-500">
            Made by Sahil Sonwani
          </footer>
        </main>
      </div>
    </div>
  )
}

export function showError(err: unknown) {
  window.alert(errorMessage(err))
}
