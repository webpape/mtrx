<script setup lang="ts">
import { ref, computed, watch } from 'vue';

interface Task {
  id: number;
  title: string;
  done: boolean;
}

const query = ref<string>('');
const newTitle = ref<string>('');
const filter = ref<'all' | 'active' | 'done'>('all');
const isDark = ref<boolean>(true);
const tasks = ref<Task[]>([
  { id: 1, title: 'Créer le compilateur MTRX', done: true },
  { id: 2, title: 'Convertir Vue 3 en MTRX', done: false },
  { id: 3, title: 'Tester le build PWA', done: false },
]);

const remaining = computed(() => tasks.value.filter((t) => !t.done).length);

const visibleTasks = computed(() =>
  tasks.value.filter((t) => {
    const statusOk =
      filter.value === 'all' ||
      (filter.value === 'active' && !t.done) ||
      (filter.value === 'done' && t.done);
    const searchOk =
      !query.value.trim() ||
      t.title.toLowerCase().includes(query.value.toLowerCase());
    return statusOk && searchOk;
  })
);

watch(isDark, (dark) => {
  document.documentElement.dataset.theme = dark ? '1' : '0';
});

function addTask(): void {
  const title = newTitle.value.trim();
  if (!title) return;
  tasks.value = [{ id: Date.now(), title, done: false }, ...tasks.value];
  newTitle.value = '';
}

function toggleTask(id: number): void {
  tasks.value = tasks.value.map((t) =>
    t.id === id ? { ...t, done: !t.done } : t
  );
}

function removeTask(id: number): void {
  tasks.value = tasks.value.filter((t) => t.id !== id);
}

function toggleTheme(): void {
  isDark.value = !isDark.value;
}
</script>

<template>
  <div class="task-shell">
    <header>
      <strong class="mtrx-logo">Vue3 → MTRX Tasks</strong>
      <span class="badge">{{ remaining }} restantes</span>
      <button type="button" class="mtrx-btn icon ghost" @click="toggleTheme">◑</button>
    </header>

    <main>
      <div class="mtrx-g row">
        <input v-model="newTitle" type="text" placeholder="Nouvelle tâche..." />
        <button type="button" class="mtrx-btn primary" @click="addTask">Ajouter</button>
      </div>

      <input v-model="query" type="search" placeholder="Filtrer..." />

      <div class="mtrx-g row">
        <button type="button" class="mtrx-chip" :aria-pressed="filter === 'all'" @click="filter = 'all'">Toutes</button>
        <button type="button" class="mtrx-chip" :aria-pressed="filter === 'active'" @click="filter = 'active'">Actives</button>
        <button type="button" class="mtrx-chip" :aria-pressed="filter === 'done'" @click="filter = 'done'">Faites</button>
      </div>

      <p v-if="visibleTasks.length === 0" class="muted">Aucune tâche correspondante.</p>

      <article
        v-for="task in visibleTasks"
        :key="task.id"
        class="tx"
        :class="{ done: task.done }"
        @click="toggleTask(task.id)"
      >
        <h4>{{ task.title }}</h4>
        <button type="button" class="mtrx-btn danger" @click="removeTask(task.id)">✕</button>
      </article>
    </main>

    <footer>
      <span>Converti depuis Vue 3 + TypeScript</span>
    </footer>
  </div>
</template>

<style>
:root[data-theme="1"] {
  --bg: #1a1d24;
  --fg: #f3f7f5;
  --c: #252a34;
  --acc: #42d392;
  --acc-fg: #0a2a1b;
}
:root[data-theme="0"] {
  --bg: #f2f6f3;
  --fg: #213547;
  --c: #ffffff;
  --acc: #1c7a52;
  --acc-fg: #ffffff;
}
.tx {
  justify-content: flex-start;
}
.tx h4 {
  flex: 1;
}
.tx::before {
  content: "";
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  border-radius: 50%;
  border: 2px solid var(--border);
  transition: background-color 0.2s, border-color 0.2s, box-shadow 0.2s;
}
.tx:hover::before {
  border-color: var(--acc);
}
.tx.done::before {
  border-color: var(--acc);
  background-color: var(--acc);
  box-shadow: inset 0 0 0 5px var(--c);
}
.tx.done h4 {
  color: var(--muted);
  font-weight: 500;
  text-decoration: line-through;
}
@media (min-width: 768px) {
  .mtrx-list {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }
}
@media (max-height: 580px) {
  header.mtrx-h {
    padding: 6px 12px;
  }
}
</style>
