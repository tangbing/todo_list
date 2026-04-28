import { useEffect, useMemo, useState } from 'react'
import './App.css'

const STORAGE_KEY = 'todo-reminder.tasks.v1'

const starterTasks = [
  {
    id: crypto.randomUUID(),
    title: '整理今天的优先事项',
    note: '把最重要的三件事排到上午。',
    dueAt: toInputDateTime(addMinutes(new Date(), 45)),
    priority: 'high',
    category: '工作',
    done: false,
    notified: false,
    createdAt: new Date().toISOString(),
  },
  {
    id: crypto.randomUUID(),
    title: '喝水和走动',
    note: '离开屏幕五分钟。',
    dueAt: toInputDateTime(addMinutes(new Date(), 120)),
    priority: 'medium',
    category: '生活',
    done: false,
    notified: false,
    createdAt: new Date().toISOString(),
  },
]

const priorityMap = {
  high: { label: '高', weight: 3 },
  medium: { label: '中', weight: 2 },
  low: { label: '低', weight: 1 },
}

function addMinutes(date, minutes) {
  return new Date(date.getTime() + minutes * 60 * 1000)
}

function toInputDateTime(date) {
  const offsetDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return offsetDate.toISOString().slice(0, 16)
}

function readStoredTasks() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    return stored ? JSON.parse(stored) : starterTasks
  } catch {
    return starterTasks
  }
}

function formatDueTime(value) {
  if (!value) return '未设置'
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

function getNotificationSupport() {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported'
  }

  return Notification.permission
}

function getNotificationButtonLabel(permission) {
  if (permission === 'granted') return '通知已开启'
  if (permission === 'denied') return '通知被拒绝'
  if (permission === 'unsupported') return '不支持系统通知'
  return '开启浏览器提醒'
}

function getNotificationMessage(permission) {
  if (permission === 'granted') {
    return '浏览器通知已开启，到点会同时推送系统通知和页面内提醒。'
  }

  if (permission === 'denied') {
    return '浏览器通知被拒绝。需要在浏览器/站点设置里重新允许通知；页面内提醒仍会正常显示。'
  }

  if (permission === 'unsupported') {
    return '当前浏览器不支持系统通知，页面内提醒会正常显示。'
  }

  return '浏览器通知未开启，页面内提醒仍会正常显示。'
}

function getTaskState(task, now) {
  if (task.done) return 'done'
  if (!task.dueAt) return 'open'
  const diff = new Date(task.dueAt).getTime() - now.getTime()
  if (diff < 0) return 'overdue'
  if (diff <= 30 * 60 * 1000) return 'soon'
  return 'open'
}

function getRelativeDue(task, now) {
  if (!task.dueAt) return '没有提醒时间'
  const diff = new Date(task.dueAt).getTime() - now.getTime()
  const absMinutes = Math.max(1, Math.round(Math.abs(diff) / 60000))
  if (task.done) return '已完成'
  if (diff < 0) return `已超时 ${absMinutes} 分钟`
  if (absMinutes < 60) return `${absMinutes} 分钟后提醒`
  const hours = Math.floor(absMinutes / 60)
  const minutes = absMinutes % 60
  return minutes ? `${hours} 小时 ${minutes} 分钟后` : `${hours} 小时后`
}

function App() {
  const [tasks, setTasks] = useState(readStoredTasks)
  const [now, setNow] = useState(new Date())
  const [filter, setFilter] = useState('active')
  const [query, setQuery] = useState('')
  const [activeReminders, setActiveReminders] = useState([])
  const [notificationPermission, setNotificationPermission] = useState(getNotificationSupport)
  const [notificationMessage, setNotificationMessage] = useState(() =>
    getNotificationMessage(getNotificationSupport()),
  )
  const [form, setForm] = useState({
    title: '',
    note: '',
    dueAt: toInputDateTime(addMinutes(new Date(), 30)),
    priority: 'medium',
    category: '工作',
  })

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks))
  }, [tasks])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 5000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    const dueTasks = tasks.filter((task) => {
      if (task.done || task.notified || !task.dueAt) return false
      return new Date(task.dueAt).getTime() <= Date.now()
    })

    if (dueTasks.length === 0) return

    if (notificationPermission === 'granted') {
      dueTasks.forEach((task) => {
        try {
          new Notification('待办提醒', {
            body: `${task.title} - ${formatDueTime(task.dueAt)}`,
            tag: task.id,
            renotify: true,
          })
        } catch {
          setNotificationMessage('系统通知发送失败，已改用页面内提醒。')
        }
      })
    }

    const dueIds = new Set(dueTasks.map((task) => task.id))
    const updateTimer = window.setTimeout(() => {
      setActiveReminders((current) => {
        const currentIds = new Set(current.map((task) => task.id))
        const newReminders = dueTasks.filter((task) => !currentIds.has(task.id))
        return [...newReminders, ...current]
      })
      setTasks((current) =>
        current.map((task) =>
          dueIds.has(task.id) ? { ...task, notified: true } : task,
        ),
      )
    }, 0)

    return () => window.clearTimeout(updateTimer)
  }, [notificationPermission, now, tasks])

  const stats = useMemo(() => {
    const active = tasks.filter((task) => !task.done)
    const overdue = active.filter((task) => getTaskState(task, now) === 'overdue')
    const soon = active.filter((task) => getTaskState(task, now) === 'soon')

    return {
      total: tasks.length,
      active: active.length,
      done: tasks.length - active.length,
      overdue: overdue.length,
      soon: soon.length,
    }
  }, [now, tasks])

  const visibleTasks = useMemo(() => {
    return tasks
      .filter((task) => {
        const state = getTaskState(task, now)
        const matchesFilter =
          filter === 'all' ||
          (filter === 'active' && !task.done) ||
          (filter === 'done' && task.done) ||
          (filter === 'overdue' && state === 'overdue')

        const normalizedQuery = query.trim().toLowerCase()
        const matchesQuery =
          !normalizedQuery ||
          [task.title, task.note, task.category].some((item) =>
            item.toLowerCase().includes(normalizedQuery),
          )

        return matchesFilter && matchesQuery
      })
      .sort((a, b) => {
        if (a.done !== b.done) return Number(a.done) - Number(b.done)
        const aDue = a.dueAt ? new Date(a.dueAt).getTime() : Number.MAX_SAFE_INTEGER
        const bDue = b.dueAt ? new Date(b.dueAt).getTime() : Number.MAX_SAFE_INTEGER
        if (aDue !== bDue) return aDue - bDue
        return priorityMap[b.priority].weight - priorityMap[a.priority].weight
      })
  }, [filter, now, query, tasks])

  function handleSubmit(event) {
    event.preventDefault()
    const title = form.title.trim()
    if (!title) return

    setTasks((current) => [
      {
        id: crypto.randomUUID(),
        title,
        note: form.note.trim(),
        dueAt: form.dueAt,
        priority: form.priority,
        category: form.category.trim() || '默认',
        done: false,
        notified: false,
        createdAt: new Date().toISOString(),
      },
      ...current,
    ])

    setForm((current) => ({
      ...current,
      title: '',
      note: '',
      dueAt: toInputDateTime(addMinutes(new Date(), 30)),
    }))
  }

  function requestNotifications() {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      setNotificationPermission('unsupported')
      setNotificationMessage('当前浏览器不支持系统通知，页面内提醒会正常显示。')
      return
    }

    setNotificationMessage('正在请求浏览器通知权限...')
    Notification.requestPermission()
      .then((permission) => {
        setNotificationPermission(permission)
        setNotificationMessage(getNotificationMessage(permission))
      })
      .catch(() => {
        setNotificationPermission(getNotificationSupport())
        setNotificationMessage('浏览器通知请求失败，页面内提醒仍会正常显示。')
      })
  }

  function triggerTestReminder() {
    const testTask = {
      id: crypto.randomUUID(),
      title: '测试提醒',
      note: '如果你能看到这条提示，页面内提醒通道正常。',
      dueAt: toInputDateTime(new Date()),
      priority: 'medium',
      category: '测试',
      done: false,
      notified: true,
      createdAt: new Date().toISOString(),
    }

    if (notificationPermission === 'granted') {
      try {
        new Notification('待办提醒', {
          body: `${testTask.title} - ${formatDueTime(testTask.dueAt)}`,
          tag: testTask.id,
          renotify: true,
        })
      } catch {
        setNotificationMessage('系统通知发送失败，已显示页面内测试提醒。')
      }
    }

    setActiveReminders((current) => [testTask, ...current])
  }

  function toggleTask(id) {
    setActiveReminders((current) => current.filter((task) => task.id !== id))
    setTasks((current) =>
      current.map((task) =>
        task.id === id ? { ...task, done: !task.done, notified: task.done } : task,
      ),
    )
  }

  function removeTask(id) {
    setActiveReminders((current) => current.filter((task) => task.id !== id))
    setTasks((current) => current.filter((task) => task.id !== id))
  }

  function postponeTask(id, minutes) {
    setActiveReminders((current) => current.filter((task) => task.id !== id))
    setTasks((current) =>
      current.map((task) =>
        task.id === id
          ? {
              ...task,
              dueAt: toInputDateTime(addMinutes(new Date(), minutes)),
              done: false,
              notified: false,
            }
          : task,
      ),
    )
  }

  function dismissReminder(id) {
    setActiveReminders((current) => current.filter((task) => task.id !== id))
  }

  return (
    <main className="app-shell">
      <section className="topbar">
        <div>
          <p className="eyebrow">Todo Reminder</p>
          <h1>待办事项提醒</h1>
        </div>
        <div className="topbar-actions">
          <button className="ghost-button" type="button" onClick={requestNotifications}>
            {getNotificationButtonLabel(notificationPermission)}
          </button>
          <button className="ghost-button" type="button" onClick={triggerTestReminder}>
            测试提醒
          </button>
        </div>
      </section>

      <p className={`notice ${notificationPermission}`}>{notificationMessage}</p>

      {activeReminders.length > 0 ? (
        <section className="reminder-stack" aria-live="assertive">
          {activeReminders.map((task) => (
            <article className="reminder-alert" key={task.id}>
              <div>
                <span>提醒时间：{formatDueTime(task.dueAt)}</span>
                <h2>{task.title}</h2>
                {task.note ? <p>{task.note}</p> : null}
              </div>
              <div className="reminder-actions">
                <button type="button" onClick={() => postponeTask(task.id, 10)}>
                  10 分钟后提醒
                </button>
                <button type="button" onClick={() => toggleTask(task.id)}>
                  完成
                </button>
                <button type="button" onClick={() => dismissReminder(task.id)}>
                  知道了
                </button>
              </div>
            </article>
          ))}
        </section>
      ) : null}

      <section className="stats-grid" aria-label="任务概览">
        <StatCard label="待处理" value={stats.active} tone="ink" />
        <StatCard label="30 分钟内" value={stats.soon} tone="amber" />
        <StatCard label="已超时" value={stats.overdue} tone="red" />
        <StatCard label="已完成" value={stats.done} tone="green" />
      </section>

      <section className="workspace">
        <form className="task-form" onSubmit={handleSubmit}>
          <div className="form-header">
            <h2>新建提醒</h2>
            <span>{stats.total} 项任务</span>
          </div>
          <label>
            <span>任务名称</span>
            <input
              value={form.title}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
              placeholder="例如：16:00 前提交周报"
            />
          </label>
          <label>
            <span>备注</span>
            <textarea
              value={form.note}
              onChange={(event) => setForm({ ...form, note: event.target.value })}
              placeholder="补充链接、上下文或完成标准"
              rows="4"
            />
          </label>
          <div className="form-row">
            <label>
              <span>提醒时间</span>
              <input
                type="datetime-local"
                value={form.dueAt}
                onChange={(event) => setForm({ ...form, dueAt: event.target.value })}
              />
            </label>
            <label>
              <span>优先级</span>
              <select
                value={form.priority}
                onChange={(event) => setForm({ ...form, priority: event.target.value })}
              >
                <option value="high">高</option>
                <option value="medium">中</option>
                <option value="low">低</option>
              </select>
            </label>
          </div>
          <label>
            <span>分类</span>
            <input
              value={form.category}
              onChange={(event) => setForm({ ...form, category: event.target.value })}
              placeholder="工作、生活、学习"
            />
          </label>
          <button className="primary-button" type="submit">
            添加任务
          </button>
        </form>

        <section className="task-panel">
          <div className="panel-tools">
            <div className="filter-tabs" role="tablist" aria-label="筛选任务">
              {[
                ['active', '进行中'],
                ['overdue', '已超时'],
                ['done', '已完成'],
                ['all', '全部'],
              ].map(([value, label]) => (
                <button
                  key={value}
                  className={filter === value ? 'active' : ''}
                  type="button"
                  onClick={() => setFilter(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              className="search-input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索任务"
            />
          </div>

          <div className="task-list">
            {visibleTasks.length === 0 ? (
              <div className="empty-state">
                <h2>没有匹配的任务</h2>
                <p>换个筛选条件，或者添加一个新的提醒。</p>
              </div>
            ) : (
              visibleTasks.map((task) => (
                <TaskItem
                  key={task.id}
                  now={now}
                  task={task}
                  onToggle={toggleTask}
                  onRemove={removeTask}
                  onPostpone={postponeTask}
                />
              ))
            )}
          </div>
        </section>
      </section>
    </main>
  )
}

function StatCard({ label, value, tone }) {
  return (
    <article className={`stat-card ${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  )
}

function TaskItem({ now, onPostpone, onRemove, onToggle, task }) {
  const state = getTaskState(task, now)

  return (
    <article className={`task-item ${state}`}>
      <button
        className="check-button"
        type="button"
        aria-label={task.done ? '标记为未完成' : '标记为完成'}
        onClick={() => onToggle(task.id)}
      >
        {task.done ? '✓' : ''}
      </button>
      <div className="task-content">
        <div className="task-title-row">
          <h2>{task.title}</h2>
          <span className={`priority ${task.priority}`}>
            {priorityMap[task.priority].label}
          </span>
        </div>
        {task.note ? <p>{task.note}</p> : null}
        <div className="task-meta">
          <span>{task.category}</span>
          <span>{formatDueTime(task.dueAt)}</span>
          <span>{getRelativeDue(task, now)}</span>
        </div>
      </div>
      <div className="task-actions">
        <button type="button" onClick={() => onPostpone(task.id, 10)}>
          +10 分钟
        </button>
        <button type="button" onClick={() => onRemove(task.id)}>
          删除
        </button>
      </div>
    </article>
  )
}

export default App
