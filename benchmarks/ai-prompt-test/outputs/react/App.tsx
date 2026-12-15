import React, { useState, useEffect, useMemo, useRef } from 'react';
import './App.css';

type Status = 'Todo' | 'In Progress' | 'Done';
type Priority = 'High' | 'Medium' | 'Low';
type Theme = 'dark' | 'light';
type SortKey = 'title' | 'assignee' | 'priority' | 'status' | 'points';
type SortDir = 'asc' | 'desc';

interface Task {
  id: string;
  title: string;
  assignee: string;
  priority: Priority;
  status: Status;
  points: number;
}

interface Toast {
  id: number;
  message: string;
  type: 'success' | 'danger';
}

const STORAGE_TASKS_KEY = 'sprint_tracker_tasks_v1';
const STORAGE_THEME_KEY = 'sprint_tracker_theme_v1';

const INITIAL_TASKS: Task[] = [
  {
    id: 't-1',
    title: 'Implement OAuth2 PKCE login flow',
    assignee: 'Elena Rostova',
    priority: 'High',
    status: 'In Progress',
    points: 8,
  },
  {
    id: 't-2',
    title: 'Design responsive sprint burndown chart',
    assignee: 'Marcus Chen',
    priority: 'Medium',
    status: 'Done',
    points: 5,
  },
  {
    id: 't-3',
    title: 'Audit API rate limiting and retry headers',
    assignee: 'Priya Patel',
    priority: 'High',
    status: 'Todo',
    points: 5,
  },
  {
    id: 't-4',
    title: 'Migrate legacy date picker to native inputs',
    assignee: 'Liam O’Connor',
    priority: 'Low',
    status: 'Done',
    points: 3,
  },
  {
    id: 't-5',
    title: 'Add keyboard navigation to command palette',
    assignee: 'Sofia Alvarez',
    priority: 'Medium',
    status: 'In Progress',
    points: 3,
  },
  {
    id: 't-6',
    title: 'Write E2E tests for billing webhook retries',
    assignee: 'Noah Kim',
    priority: 'High',
    status: 'Todo',
    points: 8,
  },
];

const STATUS_OPTIONS: Array<'All' | Status> = ['All', 'Todo', 'In Progress', 'Done'];
const PRIORITY_OPTIONS: Array<'All' | Priority> = ['All', 'High', 'Medium', 'Low'];

const PRIORITY_WEIGHT: Record<Priority, number> = {
  High: 3,
  Medium: 2,
  Low: 1,
};

const STATUS_WEIGHT: Record<Status, number> = {
  Todo: 1,
  'In Progress': 2,
  Done: 3,
};

const NEXT_STATUS: Record<Status, Status> = {
  Todo: 'In Progress',
  'In Progress': 'Done',
  Done: 'Todo',
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getAvatarHue(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) % 360;
  }
  return hash;
}

function loadTasks(): Task[] {
  try {
    const raw = localStorage.getItem(STORAGE_TASKS_KEY);
    if (!raw) return INITIAL_TASKS;
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed as Task[];
    }
  } catch {
    // Ignore storage errors and fall back to defaults
  }
  return INITIAL_TASKS;
}

function loadTheme(): Theme {
  try {
    const saved = localStorage.getItem(STORAGE_THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'dark';
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function App(): React.ReactElement {
  const [theme, setTheme] = useState<Theme>(loadTheme);
  const [tasks, setTasks] = useState<Task[]>(loadTasks);

  // Filters & search
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | Status>('All');
  const [priorityFilter, setPriorityFilter] = useState<'All' | Priority>('All');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('All');

  // Sorting
  const [sortKey, setSortKey] = useState<SortKey>('priority');
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  // Add Task Form
  const [title, setTitle] = useState('');
  const [assignee, setAssignee] = useState('');
  const [priority, setPriority] = useState<Priority>('Medium');
  const [points, setPoints] = useState<string>('3');
  const [formErrors, setFormErrors] = useState<{ title?: string; assignee?: string; points?: string }>({});

  // Toast notifications
  const [toast, setToast] = useState<Toast | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_TASKS_KEY, JSON.stringify(tasks));
    } catch {
      // Ignore quota errors
    }
  }, [tasks]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch {
      // Ignore quota errors
    }
  }, [theme]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = (message: string, type: 'success' | 'danger') => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), message, type });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3200);
  };

  // Live KPIs
  const kpis = useMemo(() => {
    const total = tasks.length;
    const inProgress = tasks.filter((t) => t.status === 'In Progress').length;
    const done = tasks.filter((t) => t.status === 'Done').length;
    const completion = total === 0 ? 0 : Math.round((done / total) * 100);
    return { total, inProgress, done, completion };
  }, [tasks]);

  // Unique assignees for filter
  const assigneeOptions = useMemo(() => {
    const unique = Array.from(new Set(tasks.map((t) => t.assignee))).sort((a, b) =>
      a.localeCompare(b)
    );
    return ['All', ...unique];
  }, [tasks]);

  useEffect(() => {
    if (assigneeFilter !== 'All' && !assigneeOptions.includes(assigneeFilter)) {
      setAssigneeFilter('All');
    }
  }, [assigneeFilter, assigneeOptions]);

  // Filtered and sorted tasks
  const visibleTasks = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = tasks.filter((task) => {
      if (statusFilter !== 'All' && task.status !== statusFilter) return false;
      if (priorityFilter !== 'All' && task.priority !== priorityFilter) return false;
      if (assigneeFilter !== 'All' && task.assignee !== assigneeFilter) return false;
      if (query) {
        const matchesTitle = task.title.toLowerCase().includes(query);
        const matchesAssignee = task.assignee.toLowerCase().includes(query);
        if (!matchesTitle && !matchesAssignee) return false;
      }
      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'title':
          cmp = a.title.localeCompare(b.title);
          break;
        case 'assignee':
          cmp = a.assignee.localeCompare(b.assignee);
          break;
        case 'priority':
          cmp = PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
          break;
        case 'status':
          cmp = STATUS_WEIGHT[a.status] - STATUS_WEIGHT[b.status];
          break;
        case 'points':
          cmp = a.points - b.points;
          break;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return sorted;
  }, [tasks, search, statusFilter, priorityFilter, assigneeFilter, sortKey, sortDir]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'priority' || key === 'points' ? 'desc' : 'asc');
    }
  };

  const handleCycleStatus = (task: Task) => {
    const nextStatus = NEXT_STATUS[task.status];
    setTasks((prev) =>
      prev.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t))
    );
    showToast(`"${task.title}" moved to ${nextStatus}`, 'success');
  };

  const handleExportCsv = () => {
    const headers = ['ID', 'Title', 'Assignee', 'Priority', 'Status', 'Points'];
    const rows = visibleTasks.map((t) =>
      [t.id, t.title, t.assignee, t.priority, t.status, t.points]
        .map(escapeCsvCell)
        .join(',')
    );
    const csvContent = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'sprint-tasks.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast(
      `Exported ${visibleTasks.length} ${visibleTasks.length === 1 ? 'task' : 'tasks'} to sprint-tasks.csv`,
      'success'
    );
  };

  const handleClearCompleted = () => {
    const doneCount = tasks.filter((t) => t.status === 'Done').length;
    if (doneCount === 0) return;
    setTasks((prev) => prev.filter((t) => t.status !== 'Done'));
    showToast(
      `Cleared ${doneCount} completed ${doneCount === 1 ? 'task' : 'tasks'}`,
      'danger'
    );
  };

  const handleDeleteTask = (task: Task) => {
    setTasks((prev) => prev.filter((t) => t.id !== task.id));
    showToast(`Deleted "${task.title}"`, 'danger');
  };

  const handleAddTask = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const errors: { title?: string; assignee?: string; points?: string } = {};
    const trimmedTitle = title.trim();
    const trimmedAssignee = assignee.trim();
    const parsedPoints = Number(points);

    if (trimmedTitle.length < 3) {
      errors.title = 'Title must be at least 3 characters.';
    }
    if (!trimmedAssignee) {
      errors.assignee = 'Assignee is required.';
    }
    if (!Number.isFinite(parsedPoints) || parsedPoints < 1 || parsedPoints > 21) {
      errors.points = 'Story points must be between 1 and 21.';
    }

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    const newTask: Task = {
      id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: trimmedTitle,
      assignee: trimmedAssignee,
      priority,
      status: 'Todo',
      points: Math.round(parsedPoints),
    };

    setTasks((prev) => [newTask, ...prev]);
    setTitle('');
    setAssignee('');
    setPriority('Medium');
    setPoints('3');
    setFormErrors({});
    showToast(`Created "${newTask.title}"`, 'success');
  };

  const renderSortIndicator = (key: SortKey) => {
    if (sortKey !== key) return <span className="sort-icon inactive">⇅</span>;
    return <span className="sort-icon">{sortDir === 'asc' ? '↑' : '↓'}</span>;
  };

  return (
    <div className="app-shell" data-theme={theme}>
      <header className="app-header">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">ST</div>
          <div>
            <h1>Sprint Tracker</h1>
            <p className="subtitle">Team Task &amp; Sprint Board · Sprint 24</p>
          </div>
        </div>
        <button
          type="button"
          className="theme-toggle"
          onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
        >
          <span aria-hidden="true">{theme === 'dark' ? '☀️' : '🌙'}</span>
          <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
        </button>
      </header>

      <main className="app-main">
        {/* KPI Cards */}
        <section className="kpi-grid" aria-label="Sprint metrics">
          <article className="kpi-card">
            <span className="kpi-label">Total Tasks</span>
            <strong className="kpi-value">{kpis.total}</strong>
            <span className="kpi-meta">Across all statuses</span>
          </article>
          <article className="kpi-card kpi-progress">
            <span className="kpi-label">In Progress</span>
            <strong className="kpi-value">{kpis.inProgress}</strong>
            <span className="kpi-meta">Active sprint items</span>
          </article>
          <article className="kpi-card kpi-done">
            <span className="kpi-label">Done</span>
            <strong className="kpi-value">{kpis.done}</strong>
            <span className="kpi-meta">Completed tasks</span>
          </article>
          <article className="kpi-card kpi-completion">
            <span className="kpi-label">Completion</span>
            <strong className="kpi-value">{kpis.completion}%</strong>
            <div className="progress-track" role="progressbar" aria-valuenow={kpis.completion} aria-valuemin={0} aria-valuemax={100}>
              <div className="progress-fill" style={{ width: `${kpis.completion}%` }} />
            </div>
          </article>
        </section>

        {/* Add Task Form */}
        <section className="panel" aria-labelledby="add-task-heading">
          <div className="panel-header">
            <h2 id="add-task-heading">Add Task</h2>
          </div>
          <form className="task-form" onSubmit={handleAddTask} noValidate>
            <div className="form-field field-title">
              <label htmlFor="task-title">Title *</label>
              <input
                id="task-title"
                type="text"
                placeholder="e.g. Implement SSO callback handler"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (formErrors.title) setFormErrors((prev) => ({ ...prev, title: undefined }));
                }}
                aria-invalid={Boolean(formErrors.title)}
              />
              {formErrors.title && <span className="field-error">{formErrors.title}</span>}
            </div>

            <div className="form-field field-assignee">
              <label htmlFor="task-assignee">Assignee *</label>
              <input
                id="task-assignee"
                type="text"
                placeholder="e.g. Elena Rostova"
                value={assignee}
                onChange={(e) => {
                  setAssignee(e.target.value);
                  if (formErrors.assignee) setFormErrors((prev) => ({ ...prev, assignee: undefined }));
                }}
                aria-invalid={Boolean(formErrors.assignee)}
              />
              {formErrors.assignee && <span className="field-error">{formErrors.assignee}</span>}
            </div>

            <div className="form-field field-priority">
              <label htmlFor="task-priority">Priority</label>
              <select
                id="task-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
              >
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>

            <div className="form-field field-points">
              <label htmlFor="task-points">Story Points</label>
              <input
                id="task-points"
                type="number"
                min={1}
                max={21}
                value={points}
                onChange={(e) => {
                  setPoints(e.target.value);
                  if (formErrors.points) setFormErrors((prev) => ({ ...prev, points: undefined }));
                }}
                aria-invalid={Boolean(formErrors.points)}
              />
              {formErrors.points && <span className="field-error">{formErrors.points}</span>}
            </div>

            <div className="form-actions">
              <button type="submit" className="btn-primary">
                + Add Task
              </button>
            </div>
          </form>
        </section>

        {/* Controls & Task Table */}
        <section className="panel" aria-labelledby="tasks-heading">
          <div className="toolbar">
            <div className="search-actions-row">
              <div className="search-wrap">
                <label htmlFor="task-search" className="sr-only">Search tasks</label>
                <input
                  id="task-search"
                  type="search"
                  className="search-input"
                  placeholder="Search by title or assignee..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              <button
                type="button"
                className="btn-secondary btn-export"
                onClick={handleExportCsv}
                disabled={visibleTasks.length === 0}
              >
                Export CSV
              </button>
            </div>

            <div className="filter-group" role="group" aria-label="Filter by status">
              {STATUS_OPTIONS.map((status) => (
                <button
                  key={status}
                  type="button"
                  className={`chip ${statusFilter === status ? 'active' : ''}`}
                  onClick={() => setStatusFilter(status)}
                >
                  {status}
                </button>
              ))}
            </div>

            <div className="priority-select-wrap">
              <label htmlFor="priority-filter" className="filter-label">Priority:</label>
              <select
                id="priority-filter"
                className="filter-select"
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value as 'All' | Priority)}
              >
                {PRIORITY_OPTIONS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div className="priority-select-wrap">
              <label htmlFor="assignee-filter" className="filter-label">Assignee:</label>
              <select
                id="assignee-filter"
                className="filter-select"
                value={assigneeFilter}
                onChange={(e) => setAssigneeFilter(e.target.value)}
              >
                {assigneeOptions.map((person) => (
                  <option key={person} value={person}>
                    {person}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              className="btn-clear-completed"
              onClick={handleClearCompleted}
              disabled={kpis.done === 0}
            >
              Clear Completed ({kpis.done})
            </button>
          </div>

          <div className="table-wrap">
            <h2 id="tasks-heading" className="sr-only">Sprint Tasks</h2>
            {visibleTasks.length === 0 ? (
              <div className="empty-state">
                <p className="empty-title">No matching tasks found</p>
                <p className="empty-subtitle">
                  Try adjusting your search query or clearing the active status, priority, and assignee filters.
                </p>
                {(search || statusFilter !== 'All' || priorityFilter !== 'All' || assigneeFilter !== 'All') && (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      setSearch('');
                      setStatusFilter('All');
                      setPriorityFilter('All');
                      setAssigneeFilter('All');
                    }}
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            ) : (
              <table className="task-table">
                <thead>
                  <tr>
                    <th>
                      <button type="button" className="th-sort" onClick={() => handleSort('title')}>
                        Title {renderSortIndicator('title')}
                      </button>
                    </th>
                    <th>
                      <button type="button" className="th-sort" onClick={() => handleSort('assignee')}>
                        Assignee {renderSortIndicator('assignee')}
                      </button>
                    </th>
                    <th>
                      <button type="button" className="th-sort" onClick={() => handleSort('priority')}>
                        Priority {renderSortIndicator('priority')}
                      </button>
                    </th>
                    <th>
                      <button type="button" className="th-sort" onClick={() => handleSort('status')}>
                        Status {renderSortIndicator('status')}
                      </button>
                    </th>
                    <th className="col-points">
                      <button type="button" className="th-sort" onClick={() => handleSort('points')}>
                        Points {renderSortIndicator('points')}
                      </button>
                    </th>
                    <th className="col-actions">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleTasks.map((task) => {
                    const hue = getAvatarHue(task.assignee);
                    return (
                      <tr key={task.id}>
                        <td className="cell-title" data-label="Title">
                          {task.title}
                        </td>
                        <td data-label="Assignee">
                          <div className="assignee-cell">
                            <span
                              className="avatar"
                              style={{ backgroundColor: `hsl(${hue}, 62%, 44%)` }}
                              aria-hidden="true"
                            >
                              {getInitials(task.assignee)}
                            </span>
                            <span>{task.assignee}</span>
                          </div>
                        </td>
                        <td data-label="Priority">
                          <span className={`pill priority-${task.priority.toLowerCase()}`}>
                            {task.priority}
                          </span>
                        </td>
                        <td data-label="Status">
                          <button
                            type="button"
                            className={`pill status-${task.status.toLowerCase().replace(/\s+/g, '-')}`}
                            onClick={() => handleCycleStatus(task)}
                            title="Click to cycle status"
                          >
                            {task.status}
                          </button>
                        </td>
                        <td className="col-points" data-label="Story Points">
                          <span className="points-badge">{task.points}</span>
                        </td>
                        <td className="col-actions" data-label="Action">
                          <button
                            type="button"
                            className="btn-delete"
                            onClick={() => handleDeleteTask(task)}
                            aria-label={`Delete task ${task.title}`}
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </main>

      {toast && (
        <div
          key={toast.id}
          className={`toast toast-${toast.type}`}
          role="status"
          aria-live="polite"
        >
          <span>{toast.message}</span>
          <button
            type="button"
            className="toast-close"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}
