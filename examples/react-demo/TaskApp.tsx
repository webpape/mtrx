import React, { useState, useMemo, useEffect, useCallback } from 'react';
import './TaskApp.css';

interface Task {
  id: number;
  title: string;
  done: boolean;
}

type FilterMode = 'all' | 'active' | 'done';

export function TaskApp(): React.JSX.Element {
  const [query, setQuery] = useState<string>('');
  const [newTitle, setNewTitle] = useState<string>('');
  const [filter, setFilter] = useState<FilterMode>('all');
  const [isDark, setIsDark] = useState<boolean>(true);
  const [tasks, setTasks] = useState<Task[]>([
    { id: 1, title: 'Créer le compilateur MTRX', done: true },
    { id: 2, title: 'Convertir React TSX en MTRX', done: false },
    { id: 3, title: 'Tester le build PWA', done: false },
  ]);

  const remaining = useMemo(() => tasks.filter((t) => !t.done).length, [tasks]);

  const visibleTasks = useMemo(
    () =>
      tasks.filter((t) => {
        const statusOk =
          filter === 'all' ||
          (filter === 'active' && !t.done) ||
          (filter === 'done' && t.done);
        const searchOk =
          !query.trim() ||
          t.title.toLowerCase().includes(query.toLowerCase());
        return statusOk && searchOk;
      }),
    [tasks, filter, query]
  );

  useEffect(() => {
    document.documentElement.dataset.theme = isDark ? '1' : '0';
  }, [isDark]);

  const addTask = useCallback((): void => {
    const title = newTitle.trim();
    if (!title) return;
    setTasks((prev) => [{ id: Date.now(), title, done: false }, ...prev]);
    setNewTitle('');
  }, [newTitle]);

  const toggleTask = useCallback((id: number): void => {
    setTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, done: !t.done } : t))
    );
  }, []);

  const removeTask = useCallback((id: number): void => {
    setTasks((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return (
    <div className="task-shell">
      <header>
        <strong className="mtrx-logo">React → MTRX Tasks</strong>
        <span className="badge">{remaining} restantes</span>
        <button
          type="button"
          className="mtrx-btn icon ghost"
          onClick={() => setIsDark((d) => !d)}
        >
          ◑
        </button>
      </header>

      <main>
        <div className="mtrx-g row">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Nouvelle tâche..."
          />
          <button type="button" className="mtrx-btn primary" onClick={addTask}>
            Ajouter
          </button>
        </div>

        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filtrer..."
        />

        <div className="mtrx-g row">
          <button
            type="button"
            className="mtrx-chip"
            aria-pressed={filter === 'all'}
            onClick={() => setFilter('all')}
          >
            Toutes
          </button>
          <button
            type="button"
            className="mtrx-chip"
            aria-pressed={filter === 'active'}
            onClick={() => setFilter('active')}
          >
            Actives
          </button>
          <button
            type="button"
            className="mtrx-chip"
            aria-pressed={filter === 'done'}
            onClick={() => setFilter('done')}
          >
            Faites
          </button>
        </div>

        {visibleTasks.length === 0 && (
          <p className="muted">Aucune tâche correspondante.</p>
        )}

        {visibleTasks.map((task) => (
          <article
            key={task.id}
            className={task.done ? 'tx done' : 'tx'}
            onClick={() => toggleTask(task.id)}
          >
            <h4>{task.title}</h4>
            <button
              type="button"
              className="mtrx-btn danger"
              onClick={() => removeTask(task.id)}
            >
              ✕
            </button>
          </article>
        ))}
      </main>

      <footer>
        <span>Converti depuis React + TypeScript</span>
      </footer>
    </div>
  );
}

export default TaskApp;
