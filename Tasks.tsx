import { FormEvent, useCallback, useEffect, useState } from 'react'
import { Bell, BellRing, Check, CheckSquare, Pencil, Plus, Trash2 } from 'lucide-react'
import { api, errorMessage, Task } from '../lib/api'
import { todayISO } from '../lib/format'
import {
  Badge, Button, Card, EmptyState, ErrorBlock, Field, LoadingBlock, Modal, PageHeader, ToggleChip,
} from '../components/ui'

const KINDS = [
  { value: 'payment', label: 'Payment reminder' },
  { value: 'deadline', label: 'Deadline' },
  { value: 'reminder', label: 'General reminder' },
  { value: 'other', label: 'Other' },
]

const emptyForm = {
  title: '',
  kind: 'payment',
  priority: 'medium',
  due_date: todayISO(),
  due_time: '',
  notes: '',
}

export default function Tasks() {
  const [tasks, setTasks] = useState<Task[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'done'>('all')
  const [kindFilter, setKindFilter] = useState('')
  const [search, setSearch] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Task | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const [permission, setPermission] = useState<string>(typeof Notification !== 'undefined' ? Notification.permission : 'unsupported')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await api.get<{ items: Task[] }>('/tasks', {
        status: statusFilter === 'all' ? undefined : statusFilter,
        kind: kindFilter || undefined,
        search: search.trim() || undefined,
      })
      setTasks(res.items)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [statusFilter, kindFilter, search])

  useEffect(() => {
    const timer = window.setTimeout(load, search ? 250 : 0)
    return () => window.clearTimeout(timer)
  }, [load, search])

  const openNew = () => {
    setEditing(null)
    setForm({ ...emptyForm, due_date: todayISO() })
    setModalOpen(true)
  }

  const openEdit = (task: Task) => {
    setEditing(task)
    setForm({
      title: task.title,
      kind: task.kind,
      priority: task.priority,
      due_date: task.due_date || '',
      due_time: task.due_time || '',
      notes: task.notes || '',
    })
    setModalOpen(true)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!form.title.trim()) {
      window.alert('Please enter a task title.')
      return
    }
    setSaving(true)
    try {
      const payload = {
        title: form.title.trim(),
        kind: form.kind,
        priority: form.priority,
        due_date: form.due_date || null,
        due_time: form.due_time || null,
        notes: form.notes.trim() || null,
      }
      if (editing) {
        await api.put(`/tasks/${editing.id}`, payload)
      } else {
        await api.post('/tasks', payload)
      }
      setModalOpen(false)
      await load()
    } catch (err) {
      window.alert(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const toggleDone = async (task: Task) => {
    try {
      await api.put(`/tasks/${task.id}`, { status: task.status === 'done' ? 'pending' : 'done' })
      await load()
    } catch (err) {
      window.alert(errorMessage(err))
    }
  }

  const remove = async (task: Task) => {
    if (!window.confirm(`Delete task "${task.title}"?`)) return
    try {
      await api.del(`/tasks/${task.id}`)
      await load()
    } catch (err) {
      window.alert(errorMessage(err))
    }
  }

  const enableReminders = async () => {
    if (typeof Notification === 'undefined') {
      window.alert('This browser does not support notifications.')
      return
    }
    const result = await Notification.requestPermission()
    setPermission(result)
    if (result === 'granted') {
      new Notification('Bills Manage reminders are on', { body: 'You will get a local notification when a task is due.', icon: '/pwa-192x192.png' })
    }
  }

  return (
    <div>
      <PageHeader
        title="Tasks & Reminders"
        subtitle="Payment reminders, deadlines and follow-up work"
        actions={
          <>
            {permission === 'granted' ? (
              <Badge tone="green"><BellRing size={12} /> Reminders on</Badge>
            ) : permission === 'denied' ? (
              <Badge tone="orange"><Bell size={12} /> Notifications blocked in browser</Badge>
            ) : (
              <Button variant="secondary" onClick={enableReminders}><Bell size={15} /> Enable reminders</Button>
            )}
            <Button onClick={openNew}><Plus size={16} /> Add task</Button>
          </>
        }
      />

      <Card className="mb-5 flex flex-wrap items-center gap-3 p-4">
        <div className="flex flex-wrap gap-1.5">
          {(['all', 'pending', 'done'] as const).map((s) => (
            <ToggleChip key={s} active={statusFilter === s} onClick={() => setStatusFilter(s)}>
              {s === 'all' ? 'All' : s === 'pending' ? 'Pending' : 'Completed'}
            </ToggleChip>
          ))}
        </div>
        <select className="input !w-auto !py-2" value={kindFilter} onChange={(e) => setKindFilter(e.target.value)}>
          <option value="">All types</option>
          {KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
        </select>
        <input className="input !w-auto min-w-[180px] flex-1 !py-2 sm:max-w-xs" placeholder="Search tasks..." value={search} onChange={(e) => setSearch(e.target.value)} />
      </Card>

      {loading ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorBlock message={error} onRetry={load} />
      ) : tasks.length === 0 ? (
        <Card>
          <EmptyState
            icon={<CheckSquare size={22} />}
            title="No tasks found"
            text="Create payment reminders and deadlines. Due tasks show a local notification when reminders are enabled."
            action={<Button onClick={openNew}><Plus size={16} /> Add your first task</Button>}
          />
        </Card>
      ) : (
        <div className="space-y-2.5">
          {tasks.map((task) => (
            <Card key={task.id} className={`flex items-start gap-3 p-4 transition ${task.status === 'done' ? 'opacity-60' : ''}`}>
              <button
                onClick={() => toggleDone(task)}
                className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border-2 transition ${
                  task.status === 'done' ? 'border-brand-green bg-brand-green text-white' : 'border-slate-300 hover:border-brand-orange'
                }`}
                aria-label="Toggle task"
              >
                {task.status === 'done' && <Check size={14} strokeWidth={3} />}
              </button>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className={`text-sm font-semibold ${task.status === 'done' ? 'text-slate-500 line-through' : 'text-brand-navy'}`}>{task.title}</p>
                  <Badge tone={task.priority === 'high' ? 'red' : task.priority === 'medium' ? 'orange' : 'gray'}>{task.priority}</Badge>
                  <Badge tone="navy">{KINDS.find((k) => k.value === task.kind)?.label || task.kind}</Badge>
                </div>
                <p className={`mt-1 text-xs ${task.overdue ? 'font-semibold text-brand-red' : 'text-slate-500'}`}>
                  {task.due_date ? `${task.overdue ? 'Overdue · ' : 'Due '}${task.due_date}${task.due_time ? ` at ${task.due_time}` : ''}` : 'No due date'}
                </p>
                {task.notes && <p className="mt-1.5 whitespace-pre-line text-sm text-slate-600">{task.notes}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button onClick={() => openEdit(task)} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-brand-navy" aria-label="Edit task"><Pencil size={16} /></button>
                <button onClick={() => remove(task)} className="rounded-lg p-2 text-slate-400 transition hover:bg-red-50 hover:text-brand-red" aria-label="Delete task"><Trash2 size={16} /></button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit task' : 'New task'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" form="task-form" disabled={saving}>{saving ? 'Saving...' : editing ? 'Save changes' : 'Create task'}</Button>
          </>
        }
      >
        <form id="task-form" onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Title" className="sm:col-span-2">
            <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Pay Sharma Traders bill" autoFocus />
          </Field>
          <Field label="Type">
            <select className="input" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
              {KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
            </select>
          </Field>
          <Field label="Priority">
            <select className="input" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </Field>
          <Field label="Due date">
            <input type="date" className="input" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} />
          </Field>
          <Field label="Due time (optional)">
            <input type="time" className="input" value={form.due_time} onChange={(e) => setForm({ ...form, due_time: e.target.value })} />
          </Field>
          <Field label="Notes" className="sm:col-span-2">
            <textarea className="input min-h-[90px]" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Details, phone number, amount..." />
          </Field>
        </form>
      </Modal>
    </div>
  )
}
