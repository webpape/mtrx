<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';

type TaskStatus = 'Todo' | 'In Progress' | 'Done';
type TaskPriority = 'High' | 'Medium' | 'Low';
type SortKey = 'title' | 'assignee' | 'priority' | 'status' | 'points';
type SortDir = 'asc' | 'desc';
type Theme = 'dark' | 'light';

interface Task {
  id: string;
  title: string;
  assignee: string;
  priority: TaskPriority;
  status: TaskStatus;
  points: number;
}

interface Toast {
  id: number;
  message: string;
  type: 'success' | 'danger' | 'info';
}

const TASKS_STORAGE_KEY = 'sprint_tracker_tasks_v1';
const THEME_STORAGE_KEY = 'sprint_tracker_theme_v1';

const INITIAL_TASKS: Task[] = [
  {
    id: 't-101',
    title: 'Implement OAuth2 PKCE refresh token flow',
    assignee: 'Elena Rostova',
    priority: 'High',
    status: 'In Progress',
    points: 8,
  },
  {
    id: 't-102',
    title: 'Design responsive sprint velocity chart',
    assignee: 'Marcus Chen',
    priority: 'Medium',
    status: 'Done',
    points: 5,
  },
  {
    id: 't-103',
    title: 'Fix race condition in WebSocket reconnect queue',
    assignee: 'Priya Nair',
    priority: 'High',
    status: 'Todo',
    points: 5,
  },
  {
    id: 't-104',
    title: 'Migrate billing webhooks to idempotent handlers',
    assignee: 'Lucas Moreau',
    priority: 'High',
    status: 'Done',
    points: 8,
  },
  {
    id: 't-105',
    title: 'Audit keyboard navigation & ARIA labels on modals',
    assignee: 'Sofia Lindqvist',
    priority: 'Medium',
    status: 'In Progress',
    points: 3,
  },
  {
    id: 't-106',
    title: 'Prune stale feature flags from checkout module',
    assignee: 'David Kim',
    priority: 'Low',
    status: 'Todo',
    points: 2,
  },
];

const STATUS_FILTERS: Array<'All' | TaskStatus> = ['All', 'Todo', 'In Progress', 'Done'];
const PRIORITY_FILTERS: Array<'All' | TaskPriority> = ['All', 'High', 'Medium', 'Low'];
const PRIORITY_ORDER: Record<TaskPriority, number> = { High: 3, Medium: 2, Low: 1 };
const STATUS_ORDER: Record<TaskStatus, number> = { Todo: 1, 'In Progress': 2, Done: 3 };
const NEXT_STATUS: Record<TaskStatus, TaskStatus> = {
  Todo: 'In Progress',
  'In Progress': 'Done',
  Done: 'Todo',
};

function loadInitialTasks(): Task[] {
  try {
    const raw = localStorage.getItem(TASKS_STORAGE_KEY);
    if (!raw) return [...INITIAL_TASKS];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed as Task[];
  } catch {
    // Fallback to defaults if storage is unavailable or corrupted
  }
  return [...INITIAL_TASKS];
}

function loadInitialTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'dark';
}

const tasks = ref<Task[]>(loadInitialTasks());
const theme = ref<Theme>(loadInitialTheme());

const searchQuery = ref('');
const statusFilter = ref<'All' | TaskStatus>('All');
const priorityFilter = ref<'All' | TaskPriority>('All');
const assigneeFilter = ref<string>('All');

const sortKey = ref<SortKey>('priority');
const sortDir = ref<SortDir>('desc');

const form = reactive({
  title: '',
  assignee: '',
  priority: 'Medium' as TaskPriority,
  points: 3,
});

const formErrors = reactive({
  title: '',
  assignee: '',
  points: '',
});

const toasts = ref<Toast[]>([]);
let toastCounter = 0;

function showToast(message: string, type: Toast['type'] = 'success') {
  const id = ++toastCounter;
  toasts.value.push({ id, message, type });
  window.setTimeout(() => {
    toasts.value = toasts.value.filter((t) => t.id !== id);
  }, 3200);
}

watch(
  tasks,
  (val) => {
    try {
      localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(val));
    } catch {
      // Ignore quota errors
    }
  },
  { deep: true }
);

watch(
  theme,
  (val) => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, val);
    } catch {
      // Ignore storage errors
    }
  },
  { immediate: true }
);

onMounted(() => {
  // Ensure initial seed is persisted on first visit
  try {
    if (!localStorage.getItem(TASKS_STORAGE_KEY)) {
      localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(tasks.value));
    }
  } catch {
    // Ignore storage errors
  }
});

// Live KPI computations
const totalTasks = computed(() => tasks.value.length);
const inProgressTasks = computed(
  () => tasks.value.filter((t) => t.status === 'In Progress').length
);
const doneTasks = computed(() => tasks.value.filter((t) => t.status === 'Done').length);
const completionRate = computed(() => {
  if (totalTasks.value === 0) return 0;
  return Math.round((doneTasks.value / totalTasks.value) * 100);
});
const totalPoints = computed(() => tasks.value.reduce((sum, t) => sum + t.points, 0));

const assigneeFilters = computed<string[]>(() => {
  const unique = Array.from(new Set(tasks.value.map((t) => t.assignee))).sort((a, b) =>
    a.localeCompare(b)
  );
  return ['All', ...unique];
});

watch(assigneeFilters, (list) => {
  if (assigneeFilter.value !== 'All' && !list.includes(assigneeFilter.value)) {
    assigneeFilter.value = 'All';
  }
});

// Filtered & sorted tasks
const filteredTasks = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();

  const matching = tasks.value.filter((task) => {
    const matchesSearch =
      !q ||
      task.title.toLowerCase().includes(q) ||
      task.assignee.toLowerCase().includes(q);
    const matchesStatus =
      statusFilter.value === 'All' || task.status === statusFilter.value;
    const matchesPriority =
      priorityFilter.value === 'All' || task.priority === priorityFilter.value;
    const matchesAssignee =
      assigneeFilter.value === 'All' || task.assignee === assigneeFilter.value;
    return matchesSearch && matchesStatus && matchesPriority && matchesAssignee;
  });

  const dir = sortDir.value === 'asc' ? 1 : -1;
  return [...matching].sort((a, b) => {
    let cmp = 0;
    switch (sortKey.value) {
      case 'title':
        cmp = a.title.localeCompare(b.title);
        break;
      case 'assignee':
        cmp = a.assignee.localeCompare(b.assignee);
        break;
      case 'priority':
        cmp = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
        break;
      case 'status':
        cmp = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
        break;
      case 'points':
        cmp = a.points - b.points;
        break;
    }
    return cmp * dir;
  });
});

function toggleTheme() {
  theme.value = theme.value === 'dark' ? 'light' : 'dark';
}

function toggleSort(key: SortKey) {
  if (sortKey.value === key) {
    sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc';
  } else {
    sortKey.value = key;
    sortDir.value = key === 'priority' || key === 'points' ? 'desc' : 'asc';
  }
}

function sortIndicator(key: SortKey): string {
  if (sortKey.value !== key) return '↕';
  return sortDir.value === 'asc' ? '↑' : '↓';
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getAvatarHue(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return Math.abs(hash) % 360;
}

function validateForm(): boolean {
  let valid = true;
  const trimmedTitle = form.title.trim();
  const trimmedAssignee = form.assignee.trim();

  if (trimmedTitle.length < 3) {
    formErrors.title = 'Title must be at least 3 characters.';
    valid = false;
  } else {
    formErrors.title = '';
  }

  if (!trimmedAssignee) {
    formErrors.assignee = 'Assignee is required.';
    valid = false;
  } else {
    formErrors.assignee = '';
  }

  if (!Number.isFinite(form.points) || form.points < 1 || form.points > 21) {
    formErrors.points = 'Points must be between 1 and 21.';
    valid = false;
  } else {
    formErrors.points = '';
  }

  return valid;
}

function handleAddTask() {
  if (!validateForm()) return;

  const newTask: Task = {
    id: `t-${Date.now()}`,
    title: form.title.trim(),
    assignee: form.assignee.trim(),
    priority: form.priority,
    status: 'Todo',
    points: Math.round(form.points),
  };

  tasks.value.unshift(newTask);
  showToast(`Created "${newTask.title}"`, 'success');

  form.title = '';
  form.assignee = '';
  form.priority = 'Medium';
  form.points = 3;
  formErrors.title = '';
  formErrors.assignee = '';
  formErrors.points = '';
}

function cycleTaskStatus(task: Task) {
  task.status = NEXT_STATUS[task.status];
  showToast(`Moved "${task.title}" to ${task.status}`, 'info');
}

function deleteTask(task: Task) {
  tasks.value = tasks.value.filter((t) => t.id !== task.id);
  showToast(`Deleted "${task.title}"`, 'danger');
}

function clearCompletedTasks() {
  const count = doneTasks.value;
  if (count === 0) return;
  tasks.value = tasks.value.filter((t) => t.status !== 'Done');
  showToast(
    `Cleared ${count} completed ${count === 1 ? 'task' : 'tasks'}`,
    'danger'
  );
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function exportCsv() {
  const rows = filteredTasks.value;
  if (rows.length === 0) {
    showToast('No tasks to export', 'info');
    return;
  }

  const headers = ['ID', 'Title', 'Assignee', 'Priority', 'Status', 'Points'];
  const lines = [
    headers.join(','),
    ...rows.map((t) =>
      [t.id, t.title, t.assignee, t.priority, t.status, t.points]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'sprint-tasks.csv';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  showToast(
    `Exported ${rows.length} ${rows.length === 1 ? 'task' : 'tasks'} to sprint-tasks.csv`,
    'success'
  );
}

function resetFilters() {
  searchQuery.value = '';
  statusFilter.value = 'All';
  priorityFilter.value = 'All';
  assigneeFilter.value = 'All';
}
</script>

<template>
  <div class="app-shell" :data-theme="theme">
    <div class="container">
      <!-- Header -->
      <header class="header">
        <div class="brand">
          <div class="brand-badge" aria-hidden="true">ST</div>
          <div>
            <h1 class="title">Team Task &amp; Sprint Tracker</h1>
            <p class="subtitle">
              Sprint 24 · {{ totalPoints }} total story points planned
            </p>
          </div>
        </div>

        <button
          type="button"
          class="theme-toggle"
          @click="toggleTheme"
          :aria-label="`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`"
        >
          <span class="theme-icon" aria-hidden="true">
            {{ theme === 'dark' ? '☀️' : '🌙' }}
          </span>
          <span>{{ theme === 'dark' ? 'Light Mode' : 'Dark Mode' }}</span>
        </button>
      </header>

      <!-- KPI Cards -->
      <section class="kpi-grid" aria-label="Sprint KPIs">
        <article class="kpi-card">
          <span class="kpi-label">Total Tasks</span>
          <strong class="kpi-value">{{ totalTasks }}</strong>
          <span class="kpi-meta">{{ totalPoints }} pts across sprint</span>
        </article>

        <article class="kpi-card kpi-progress">
          <span class="kpi-label">In Progress</span>
          <strong class="kpi-value">{{ inProgressTasks }}</strong>
          <span class="kpi-meta">Active work items</span>
        </article>

        <article class="kpi-card kpi-done">
          <span class="kpi-label">Done</span>
          <strong class="kpi-value">{{ doneTasks }}</strong>
          <span class="kpi-meta">Completed this sprint</span>
        </article>

        <article class="kpi-card kpi-rate">
          <div class="kpi-row">
            <span class="kpi-label">Completion</span>
            <strong class="kpi-value">{{ completionRate }}%</strong>
          </div>
          <div class="progress-track" role="progressbar" :aria-valuenow="completionRate" aria-valuemin="0" aria-valuemax="100">
            <div class="progress-fill" :style="{ width: `${completionRate}%` }" />
          </div>
          <span class="kpi-meta">{{ doneTasks }} of {{ totalTasks }} tasks shipped</span>
        </article>
      </section>

      <!-- Main Layout -->
      <main class="main-grid">
        <!-- Left / Primary: Filters & Task Table -->
        <section class="panel table-panel" aria-label="Sprint tasks">
          <div class="toolbar">
            <div class="search-row">
              <div class="search-box">
                <span class="search-icon" aria-hidden="true">🔍</span>
                <input
                  v-model="searchQuery"
                  type="search"
                  class="input search-input"
                  placeholder="Search by task title or assignee..."
                  aria-label="Search tasks by title or assignee"
                />
              </div>

              <div class="toolbar-actions">
                <button
                  type="button"
                  class="btn-secondary btn-toolbar"
                  :disabled="filteredTasks.length === 0"
                  @click="exportCsv"
                >
                  Export CSV
                </button>
                <button
                  type="button"
                  class="btn-clear-done btn-toolbar"
                  :disabled="doneTasks === 0"
                  @click="clearCompletedTasks"
                >
                  Clear Completed ({{ doneTasks }})
                </button>
              </div>
            </div>

            <div class="filter-group">
              <div class="chip-row" role="group" aria-label="Filter by status">
                <button
                  v-for="status in STATUS_FILTERS"
                  :key="status"
                  type="button"
                  class="chip"
                  :class="{ active: statusFilter === status }"
                  @click="statusFilter = status"
                >
                  {{ status }}
                </button>
              </div>

              <div class="filter-selects">
                <label class="select-wrap">
                  <span class="sr-only">Filter by assignee</span>
                  <select
                    v-model="assigneeFilter"
                    class="select"
                    aria-label="Filter by assignee"
                  >
                    <option
                      v-for="assignee in assigneeFilters"
                      :key="assignee"
                      :value="assignee"
                    >
                      Assignee: {{ assignee }}
                    </option>
                  </select>
                </label>

                <label class="select-wrap">
                  <span class="sr-only">Filter by priority</span>
                  <select
                    v-model="priorityFilter"
                    class="select"
                    aria-label="Filter by priority"
                  >
                    <option
                      v-for="p in PRIORITY_FILTERS"
                      :key="p"
                      :value="p"
                    >
                      Priority: {{ p }}
                    </option>
                  </select>
                </label>
              </div>
            </div>
          </div>

          <div class="table-wrapper">
            <table class="task-table" v-if="filteredTasks.length > 0">
              <thead>
                <tr>
                  <th>
                    <button type="button" class="sort-btn" @click="toggleSort('title')">
                      Title <span class="sort-icon">{{ sortIndicator('title') }}</span>
                    </button>
                  </th>
                  <th>
                    <button type="button" class="sort-btn" @click="toggleSort('assignee')">
                      Assignee <span class="sort-icon">{{ sortIndicator('assignee') }}</span>
                    </button>
                  </th>
                  <th>
                    <button type="button" class="sort-btn" @click="toggleSort('priority')">
                      Priority <span class="sort-icon">{{ sortIndicator('priority') }}</span>
                    </button>
                  </th>
                  <th>
                    <button type="button" class="sort-btn" @click="toggleSort('status')">
                      Status <span class="sort-icon">{{ sortIndicator('status') }}</span>
                    </button>
                  </th>
                  <th class="col-num">
                    <button type="button" class="sort-btn sort-btn-right" @click="toggleSort('points')">
                      Points <span class="sort-icon">{{ sortIndicator('points') }}</span>
                    </button>
                  </th>
                  <th class="col-actions">Action</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="task in filteredTasks" :key="task.id">
                  <td class="cell-title" data-label="Title">
                    <span class="task-title" :class="{ 'is-done': task.status === 'Done' }">
                      {{ task.title }}
                    </span>
                  </td>
                  <td data-label="Assignee">
                    <div class="assignee-cell">
                      <span
                        class="avatar"
                        :style="{ '--avatar-hue': getAvatarHue(task.assignee) }"
                        aria-hidden="true"
                      >
                        {{ getInitials(task.assignee) }}
                      </span>
                      <span class="assignee-name">{{ task.assignee }}</span>
                    </div>
                  </td>
                  <td data-label="Priority">
                    <span class="pill" :class="`priority-${task.priority.toLowerCase()}`">
                      {{ task.priority }}
                    </span>
                  </td>
                  <td data-label="Status">
                    <button
                      type="button"
                      class="pill status-pill"
                      :class="`status-${task.status.toLowerCase().replace(/\s+/g, '-')}`"
                      title="Click to cycle status"
                      @click="cycleTaskStatus(task)"
                    >
                      {{ task.status }}
                    </button>
                  </td>
                  <td class="col-num" data-label="Story Points">
                    <span class="points-badge">{{ task.points }}</span>
                  </td>
                  <td class="col-actions" data-label="Action">
                    <button
                      type="button"
                      class="btn-delete"
                      :aria-label="`Delete ${task.title}`"
                      @click="deleteTask(task)"
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>

            <div v-else class="empty-state">
              <div class="empty-icon" aria-hidden="true">📋</div>
              <h3>No matching tasks found</h3>
              <p>
                Try adjusting your search query or clearing the active status, assignee, and priority filters.
              </p>
              <button
                v-if="searchQuery || statusFilter !== 'All' || priorityFilter !== 'All' || assigneeFilter !== 'All'"
                type="button"
                class="btn-secondary"
                @click="resetFilters"
              >
                Reset filters
              </button>
            </div>
          </div>
        </section>

        <!-- Right / Sidebar: Add Task Form -->
        <aside class="panel form-panel" aria-label="Add a new task">
          <h2 class="panel-title">Add Task</h2>
          <p class="panel-subtitle">Create a new work item for the current sprint.</p>

          <form class="task-form" @submit.prevent="handleAddTask" novalidate>
            <div class="field">
              <label for="task-title" class="label">
                Title <span class="req">*</span>
              </label>
              <input
                id="task-title"
                v-model="form.title"
                type="text"
                class="input"
                :class="{ 'input-error': formErrors.title }"
                placeholder="e.g. Add Redis caching for reports"
                @input="formErrors.title && validateForm()"
              />
              <span v-if="formErrors.title" class="error-msg" role="alert">
                {{ formErrors.title }}
              </span>
            </div>

            <div class="field">
              <label for="task-assignee" class="label">
                Assignee <span class="req">*</span>
              </label>
              <input
                id="task-assignee"
                v-model="form.assignee"
                type="text"
                class="input"
                :class="{ 'input-error': formErrors.assignee }"
                placeholder="e.g. Jordan Taylor"
                @input="formErrors.assignee && validateForm()"
              />
              <span v-if="formErrors.assignee" class="error-msg" role="alert">
                {{ formErrors.assignee }}
              </span>
            </div>

            <div class="field-row">
              <div class="field">
                <label for="task-priority" class="label">Priority</label>
                <select id="task-priority" v-model="form.priority" class="select full-width">
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>

              <div class="field">
                <label for="task-points" class="label">Story Points</label>
                <input
                  id="task-points"
                  v-model.number="form.points"
                  type="number"
                  min="1"
                  max="21"
                  class="input"
                  :class="{ 'input-error': formErrors.points }"
                />
                <span v-if="formErrors.points" class="error-msg" role="alert">
                  {{ formErrors.points }}
                </span>
              </div>
            </div>

            <button type="submit" class="btn-primary">
              + Create Task
            </button>
          </form>
        </aside>
      </main>
    </div>

    <!-- Toast Notifications -->
    <div class="toast-stack" aria-live="polite" aria-atomic="true">
      <div
        v-for="toast in toasts"
        :key="toast.id"
        class="toast"
        :class="`toast-${toast.type}`"
      >
        {{ toast.message }}
      </div>
    </div>
  </div>
</template>

<style>
*,
*::before,
*::after {
  box-sizing: border-box;
}

body {
  margin: 0;
  font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  -webkit-font-smoothing: antialiased;
}

.app-shell {
  --bg: #0b1020;
  --surface: #131a2e;
  --surface-alt: #1a233b;
  --border: #26314f;
  --text: #eef2ff;
  --text-muted: #94a3b8;
  --accent: #6366f1;
  --accent-hover: #4f46e5;
  --accent-soft: rgba(99, 102, 241, 0.16);
  --danger: #ef4444;
  --danger-soft: rgba(239, 68, 68, 0.14);
  --success: #10b981;
  --success-soft: rgba(16, 185, 129, 0.15);
  --warning: #f59e0b;
  --warning-soft: rgba(245, 158, 11, 0.15);
  --info: #38bdf8;
  --info-soft: rgba(56, 189, 248, 0.15);
  --shadow: 0 12px 30px rgba(0, 0, 0, 0.32);

  min-height: 100vh;
  background: var(--bg);
  color: var(--text);
  transition: background-color 0.2s ease, color 0.2s ease;
}

.app-shell[data-theme='light'] {
  --bg: #f4f6fb;
  --surface: #ffffff;
  --surface-alt: #f8fafc;
  --border: #e2e8f0;
  --text: #0f172a;
  --text-muted: #64748b;
  --accent: #4f46e5;
  --accent-hover: #4338ca;
  --accent-soft: rgba(79, 70, 229, 0.1);
  --danger: #dc2626;
  --danger-soft: rgba(220, 38, 38, 0.1);
  --success: #059669;
  --success-soft: rgba(5, 150, 105, 0.12);
  --warning: #d97706;
  --warning-soft: rgba(217, 119, 6, 0.12);
  --info: #0284c7;
  --info-soft: rgba(2, 132, 199, 0.12);
  --shadow: 0 10px 25px rgba(15, 23, 42, 0.06);
}

.container {
  max-width: 1280px;
  margin: 0 auto;
  padding: 1.5rem 1.25rem 3rem;
}

/* Header */
.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1.5rem;
  flex-wrap: wrap;
}

.brand {
  display: flex;
  align-items: center;
  gap: 0.875rem;
}

.brand-badge {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: linear-gradient(135deg, var(--accent), #8b5cf6);
  color: #ffffff;
  font-weight: 800;
  font-size: 1rem;
  display: grid;
  place-items: center;
  letter-spacing: 0.04em;
  flex-shrink: 0;
}

.title {
  margin: 0;
  font-size: 1.45rem;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.subtitle {
  margin: 0.2rem 0 0;
  color: var(--text-muted);
  font-size: 0.875rem;
}

.theme-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.55rem 0.95rem;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.15s ease, transform 0.15s ease;
}

.theme-toggle:hover {
  border-color: var(--accent);
}

/* KPI Grid */
.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 1rem;
  margin-bottom: 1.5rem;
}

.kpi-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 14px;
  padding: 1.1rem 1.25rem;
  box-shadow: var(--shadow);
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.kpi-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
}

.kpi-label {
  font-size: 0.8rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--text-muted);
}

.kpi-value {
  font-size: 1.85rem;
  font-weight: 800;
  line-height: 1.15;
}

.kpi-progress .kpi-value {
  color: var(--info);
}

.kpi-done .kpi-value {
  color: var(--success);
}

.kpi-rate .kpi-value {
  color: var(--accent);
}

.kpi-meta {
  font-size: 0.8rem;
  color: var(--text-muted);
}

.progress-track {
  height: 7px;
  border-radius: 999px;
  background: var(--surface-alt);
  overflow: hidden;
  margin: 0.25rem 0;
}

.progress-fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--accent), var(--success));
  transition: width 0.25s ease;
}

/* Main Layout */
.main-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  gap: 1.25rem;
  align-items: start;
}

.panel {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 16px;
  box-shadow: var(--shadow);
}

.table-panel {
  overflow: hidden;
}

.form-panel {
  padding: 1.25rem;
}

.panel-title {
  margin: 0;
  font-size: 1.1rem;
  font-weight: 700;
}

.panel-subtitle {
  margin: 0.25rem 0 1.15rem;
  font-size: 0.85rem;
  color: var(--text-muted);
}

/* Toolbar */
.toolbar {
  padding: 1rem 1.25rem;
  border-bottom: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.search-row {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  flex-wrap: wrap;
}

.search-box {
  position: relative;
  flex: 1 1 240px;
}

.toolbar-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.btn-toolbar {
  white-space: nowrap;
  padding: 0.58rem 0.85rem;
  border-radius: 10px;
  font-size: 0.84rem;
  font-weight: 600;
  transition: border-color 0.15s ease, background-color 0.15s ease, color 0.15s ease, opacity 0.15s ease;
}

.btn-toolbar:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.btn-clear-done {
  border: 1px solid transparent;
  background: var(--danger-soft);
  color: var(--danger);
  cursor: pointer;
}

.btn-clear-done:hover:not(:disabled) {
  background: var(--danger);
  color: #ffffff;
}

.filter-selects {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.search-icon {
  position: absolute;
  left: 0.8rem;
  top: 50%;
  transform: translateY(-50%);
  font-size: 0.9rem;
  pointer-events: none;
  opacity: 0.7;
}

.input,
.select {
  background: var(--surface-alt);
  border: 1px solid var(--border);
  border-radius: 10px;
  color: var(--text);
  font-size: 0.9rem;
  padding: 0.6rem 0.8rem;
  outline: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.input:focus,
.select:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-soft);
}

.search-input {
  width: 100%;
  padding-left: 2.3rem;
}

.filter-group {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.chip {
  padding: 0.4rem 0.8rem;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface-alt);
  color: var(--text-muted);
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
}

.chip:hover {
  color: var(--text);
  border-color: var(--accent);
}

.chip.active {
  background: var(--accent);
  border-color: var(--accent);
  color: #ffffff;
}

/* Table */
.table-wrapper {
  width: 100%;
  overflow-x: auto;
}

.task-table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
  font-size: 0.9rem;
}

.task-table thead th {
  padding: 0.75rem 1rem;
  border-bottom: 1px solid var(--border);
  background: var(--surface-alt);
  color: var(--text-muted);
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  white-space: nowrap;
}

.task-table tbody td {
  padding: 0.85rem 1rem;
  border-bottom: 1px solid var(--border);
  vertical-align: middle;
}

.task-table tbody tr:last-child td {
  border-bottom: none;
}

.task-table tbody tr:hover {
  background: var(--surface-alt);
}

.sort-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  background: none;
  border: none;
  padding: 0;
  color: inherit;
  font: inherit;
  text-transform: inherit;
  letter-spacing: inherit;
  cursor: pointer;
}

.sort-btn:hover {
  color: var(--text);
}

.sort-btn-right {
  justify-content: flex-end;
  width: 100%;
}

.sort-icon {
  font-size: 0.8rem;
  opacity: 0.75;
}

.cell-title {
  min-width: 220px;
}

.task-title {
  font-weight: 600;
  line-height: 1.35;
}

.task-title.is-done {
  text-decoration: line-through;
  opacity: 0.65;
}

.assignee-cell {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  white-space: nowrap;
}

.avatar {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: inline-grid;
  place-items: center;
  font-size: 0.72rem;
  font-weight: 700;
  color: #ffffff;
  background: hsl(var(--avatar-hue, 220), 65%, 48%);
  flex-shrink: 0;
}

.assignee-name {
  font-size: 0.875rem;
}

.pill {
  display: inline-flex;
  align-items: center;
  padding: 0.25rem 0.65rem;
  border-radius: 999px;
  font-size: 0.76rem;
  font-weight: 700;
  white-space: nowrap;
}

.priority-high {
  background: var(--danger-soft);
  color: var(--danger);
}

.priority-medium {
  background: var(--warning-soft);
  color: var(--warning);
}

.priority-low {
  background: var(--success-soft);
  color: var(--success);
}

.status-pill {
  border: 1px solid transparent;
  cursor: pointer;
  transition: transform 0.12s ease, opacity 0.15s ease;
}

.status-pill:hover {
  transform: translateY(-1px);
  opacity: 0.9;
}

.status-todo {
  background: var(--surface-alt);
  border-color: var(--border);
  color: var(--text-muted);
}

.status-in-progress {
  background: var(--info-soft);
  color: var(--info);
}

.status-done {
  background: var(--success-soft);
  color: var(--success);
}

.col-num {
  text-align: right;
  white-space: nowrap;
}

.points-badge {
  display: inline-block;
  min-width: 28px;
  text-align: center;
  padding: 0.2rem 0.5rem;
  border-radius: 8px;
  background: var(--surface-alt);
  border: 1px solid var(--border);
  font-weight: 700;
  font-size: 0.82rem;
}

.col-actions {
  text-align: right;
  white-space: nowrap;
}

.btn-delete {
  padding: 0.35rem 0.65rem;
  border-radius: 8px;
  border: 1px solid transparent;
  background: var(--danger-soft);
  color: var(--danger);
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.btn-delete:hover {
  background: var(--danger);
  color: #ffffff;
}

/* Empty State */
.empty-state {
  padding: 3rem 1.5rem;
  text-align: center;
  color: var(--text-muted);
}

.empty-icon {
  font-size: 2rem;
  margin-bottom: 0.5rem;
}

.empty-state h3 {
  margin: 0 0 0.35rem;
  color: var(--text);
  font-size: 1.05rem;
}

.empty-state p {
  margin: 0 0 1rem;
  font-size: 0.88rem;
}

/* Form */
.task-form {
  display: flex;
  flex-direction: column;
  gap: 0.95rem;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.field-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.75rem;
}

.label {
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--text);
}

.req {
  color: var(--danger);
}

.full-width {
  width: 100%;
}

.input-error {
  border-color: var(--danger);
}

.error-msg {
  font-size: 0.76rem;
  color: var(--danger);
  font-weight: 500;
}

.btn-primary {
  margin-top: 0.25rem;
  padding: 0.7rem 1rem;
  border-radius: 10px;
  border: none;
  background: var(--accent);
  color: #ffffff;
  font-size: 0.92rem;
  font-weight: 700;
  cursor: pointer;
  transition: background-color 0.15s ease, transform 0.12s ease;
}

.btn-primary:hover {
  background: var(--accent-hover);
}

.btn-primary:active {
  transform: translateY(1px);
}

.btn-secondary {
  padding: 0.5rem 0.95rem;
  border-radius: 9px;
  border: 1px solid var(--border);
  background: var(--surface-alt);
  color: var(--text);
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
}

.btn-secondary:hover {
  border-color: var(--accent);
}

/* Toasts */
.toast-stack {
  position: fixed;
  right: 1.25rem;
  bottom: 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  z-index: 1000;
  max-width: min(360px, calc(100vw - 2.5rem));
}

.toast {
  padding: 0.75rem 1rem;
  border-radius: 10px;
  font-size: 0.85rem;
  font-weight: 600;
  color: #ffffff;
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.25);
  animation: toast-in 0.2s ease-out;
}

.toast-success {
  background: #059669;
}

.toast-danger {
  background: #dc2626;
}

.toast-info {
  background: #4f46e5;
}

@keyframes toast-in {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  border: 0;
}

/* Responsive */
@media (max-width: 1024px) {
  .kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .main-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .container {
    padding: 1rem 0.9rem 2.5rem;
  }

  .kpi-grid {
    grid-template-columns: 1fr;
  }

  .field-row {
    grid-template-columns: 1fr;
  }

  .task-table thead {
    display: none;
  }

  .task-table,
  .task-table tbody,
  .task-table tr,
  .task-table td {
    display: block;
    width: 100%;
  }

  .task-table tbody tr {
    padding: 0.85rem 1rem;
    border-bottom: 1px solid var(--border);
  }

  .task-table tbody td {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.35rem 0;
    border: none;
    text-align: right;
  }

  .task-table tbody td::before {
    content: attr(data-label);
    font-size: 0.74rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--text-muted);
    flex-shrink: 0;
  }

  .cell-title {
    min-width: 0;
  }

  .col-num,
  .col-actions {
    text-align: right;
  }
}
</style>
