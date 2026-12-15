import React, { useState, useEffect, useCallback, useRef } from 'react';
import './PulseApp.css';

interface PulseItem {
  id?: string | number;
  title: string;
}

type FetchStatus = 'loading' | 'error' | 'success';

export function PulseApp(): React.JSX.Element {
  const [query, setQuery] = useState<string>('');
  const [isDark, setIsDark] = useState<boolean>(false);
  const [items, setItems] = useState<PulseItem[]>([]);
  const [status, setStatus] = useState<FetchStatus>('loading');
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = isDark ? '1' : '0';
  }, [isDark]);

  const fetchItems = useCallback(async (searchTerm: string) => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setStatus('loading');

    try {
      const url = `https://api.example.com/items?q=${encodeURIComponent(searchTerm)}`;
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data: PulseItem[] = await response.json();
      setItems(Array.isArray(data) ? data : []);
      setStatus('success');
    } catch (error) {
      if ((error as Error).name === 'AbortError') return;
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchItems(query);
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controllerRef.current?.abort();
    };
  }, [query, fetchItems]);

  return (
    <div className="pulse-layout">
      <header className="pulse-header">
        <strong className="mtrx-logo">PULSE</strong>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Rechercher..."
          aria-label="Rechercher..."
        />
        <button
          type="button"
          onClick={() => setIsDark((prev) => !prev)}
          aria-label="Basculer le thème"
        >
          ◑
        </button>
      </header>

      <main className="pulse-main">
        {status === 'loading' && (
          <div className="pulse-list">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div key={idx} className="pulse-skeleton" />
            ))}
          </div>
        )}

        {status === 'error' && (
          <div className="pulse-error">
            <span>Erreur de chargement réseau</span>
            <button type="button" onClick={() => void fetchItems(query)}>
              ↻ Réessayer
            </button>
          </div>
        )}

        {status === 'success' && (
          <div className="pulse-list">
            {items.map((item, idx) => (
              <article key={item.id ?? idx} className="card">
                <h3>{item.title}</h3>
              </article>
            ))}
          </div>
        )}
      </main>

      <footer className="pulse-footer">
        <span>v2.0</span>
      </footer>
    </div>
  );
}

export default PulseApp;
