import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import './MobileApp.css';

type Cat = 'Tous' | 'Food' | 'Tech' | 'Travel' | 'Home' | 'Revenu';
type Route = '/home' | '/explore' | '/budget' | '/settings';

interface Tx {
  id: number;
  title: string;
  cat: Cat;
  amt: number;
  date: string;
  ico: string;
}

interface Offer {
  id: number;
  title: string;
  cat: string;
  price: string;
  desc: string;
  badge: string;
}

const INITIAL_TX: Tx[] = [
  { id: 1, title: 'Salaire Mensuel', cat: 'Revenu', amt: 3850, date: "Aujourd'hui", ico: '💼' },
  { id: 2, title: 'Café Torréfié', cat: 'Food', amt: -6.5, date: "Aujourd'hui", ico: '☕' },
  { id: 3, title: 'Cloud API IA', cat: 'Tech', amt: -24, date: 'Hier', ico: '⚡' },
  { id: 4, title: 'Billet Train Express', cat: 'Travel', amt: -68, date: '12 déc.', ico: '🚆' },
  { id: 5, title: 'Épicerie Bio', cat: 'Food', amt: -94.2, date: '11 déc.', ico: '🥗' },
  { id: 6, title: 'Fibre Optique 1G', cat: 'Home', amt: -55, date: '10 déc.', ico: '🏠' },
];

const CATEGORIES: Cat[] = ['Tous', 'Food', 'Tech', 'Travel', 'Home', 'Revenu'];
const EXPENSE_CATS: Cat[] = ['Food', 'Tech', 'Travel', 'Home'];

function fmt(n: number): string {
  return `${n > 0 ? '+' : ''}${n.toFixed(2)} $`;
}

function icoOf(c: Cat): string {
  if (c === 'Food') return '☕';
  if (c === 'Tech') return '⚡';
  if (c === 'Travel') return '✈';
  if (c === 'Home') return '🏠';
  return '💼';
}

export function MobileApp(): React.JSX.Element {
  const [route, setRoute] = useState<Route>('/home');
  const [search, setSearch] = useState<string>('');
  const [exploreQuery, setExploreQuery] = useState<string>('');
  const [isDark, setIsDark] = useState<boolean>(true);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [addSheetOpen, setAddSheetOpen] = useState<boolean>(false);
  const [filterSheetOpen, setFilterSheetOpen] = useState<boolean>(false);
  const [detailSheetOpen, setDetailSheetOpen] = useState<boolean>(false);
  const [resetModalOpen, setResetModalOpen] = useState<boolean>(false);

  const [notifEnabled, setNotifEnabled] = useState<boolean>(true);
  const [offlineEnabled, setOfflineEnabled] = useState<boolean>(true);
  const [bioEnabled, setBioEnabled] = useState<boolean>(false);

  const [transactions, setTransactions] = useState<Tx[]>(INITIAL_TX);
  const [selectedCat, setSelectedCat] = useState<string>('Tous');
  const [newTxCat, setNewTxCat] = useState<Cat>('Food');
  const [monthlyLimit, setMonthlyLimit] = useState<number>(1200);
  const [newTxTitle, setNewTxTitle] = useState<string>('');
  const [newTxAmt, setNewTxAmt] = useState<number>(0);
  const [toastMsg, setToastMsg] = useState<string>('');
  const [activeTx, setActiveTx] = useState<Tx | null>(null);
  const [typeFilter, setTypeFilter] = useState<'Tous' | 'Dépenses' | 'Revenus'>('Tous');

  const [offers, setOffers] = useState<Offer[]>([]);
  const [offersState, setOffersState] = useState<'loading' | 'error' | 'success'>('loading');

  const drawerRef = useRef<HTMLDialogElement>(null);
  const addSheetRef = useRef<HTMLDialogElement>(null);
  const filterSheetRef = useRef<HTMLDialogElement>(null);
  const detailSheetRef = useRef<HTMLDialogElement>(null);
  const resetModalRef = useRef<HTMLDialogElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(''), 3000);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = isDark ? '1' : '0';
  }, [isDark]);

  useEffect(() => {
    const syncDialog = (ref: React.RefObject<HTMLDialogElement | null>, open: boolean) => {
      const el = ref.current;
      if (!el) return;
      if (open && !el.open) el.showModal();
      else if (!open && el.open) el.close();
    };
    syncDialog(drawerRef, drawerOpen);
    syncDialog(addSheetRef, addSheetOpen);
    syncDialog(filterSheetRef, filterSheetOpen);
    syncDialog(detailSheetRef, detailSheetOpen);
    syncDialog(resetModalRef, resetModalOpen);
  }, [drawerOpen, addSheetOpen, filterSheetOpen, detailSheetOpen, resetModalOpen]);

  const loadOffers = useCallback(async (q: string) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setOffersState('loading');
    try {
      const res = await fetch(`/api/discover?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: Offer[] = await res.json();
      setOffers(data);
      setOffersState('success');
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setOffersState('error');
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void loadOffers(exploreQuery), 300);
    return () => {
      window.clearTimeout(t);
      abortRef.current?.abort();
    };
  }, [exploreQuery, loadOffers]);

  const balance = useMemo(() => transactions.reduce((s, t) => s + t.amt, 0), [transactions]);
  const expenses = useMemo(
    () => transactions.filter((t) => t.amt < 0).reduce((s, t) => s + Math.abs(t.amt), 0),
    [transactions]
  );
  const income = useMemo(
    () => transactions.filter((t) => t.amt > 0).reduce((s, t) => s + t.amt, 0),
    [transactions]
  );

  const filteredTx = useMemo(() => {
    return transactions.filter((it) => {
      const catOk = selectedCat === 'Tous' || it.cat === selectedCat;
      const typeOk =
        typeFilter === 'Tous' ||
        (typeFilter === 'Dépenses' && it.amt < 0) ||
        (typeFilter === 'Revenus' && it.amt > 0);
      const queryOk = !search.trim() || it.title.toLowerCase().includes(search.toLowerCase());
      return catOk && typeOk && queryOk;
    });
  }, [transactions, selectedCat, typeFilter, search]);

  const catSum = useCallback(
    (c: Cat) => transactions.filter((t) => t.cat === c && t.amt < 0).reduce((s, t) => s + Math.abs(t.amt), 0),
    [transactions]
  );

  const addTx = (sign: number) => {
    const title = newTxTitle.trim() || 'Nouvelle dépense';
    const val = Math.abs(Number(newTxAmt) || 0);
    if (!val) {
      showToast('Entrez un montant valide');
      return;
    }
    const cat: Cat = sign > 0 ? 'Revenu' : newTxCat;
    const next: Tx = { id: Date.now(), title, cat, amt: sign * val, date: "À l'instant", ico: icoOf(cat) };
    setTransactions((prev) => [next, ...prev]);
    setNewTxTitle('');
    setNewTxAmt(0);
    setAddSheetOpen(false);
    showToast(`${sign > 0 ? 'Revenu ajouté: ' : 'Dépense ajoutée: '}${title}`);
  };

  const deleteActiveTx = () => {
    if (!activeTx) return;
    setTransactions((prev) => prev.filter((t) => t.id !== activeTx.id));
    setDetailSheetOpen(false);
    showToast('Opération supprimée');
  };

  const addOffer = (o: Offer) => {
    const price = parseFloat(o.price) || 15;
    const cat: Cat = o.cat === 'Food' || o.cat === 'Tech' || o.cat === 'Travel' || o.cat === 'Home' ? o.cat : 'Tech';
    setTransactions((prev) => [
      { id: Date.now(), title: o.title, cat, amt: -price, date: 'Explorer', ico: icoOf(cat) },
      ...prev,
    ]);
    showToast(`Ajouté au budget: ${o.title}`);
  };

  const resetDemo = () => {
    setTransactions([{ id: 1, title: 'Salaire Mensuel', cat: 'Revenu', amt: 3850, date: "Aujourd'hui", ico: '💼' }]);
    setResetModalOpen(false);
    showToast('Données réinitialisées');
  };

  const navigate = (nextRoute: Route) => {
    setRoute(nextRoute);
    setDrawerOpen(false);
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <button type="button" className="btn icon ghost" onClick={() => setDrawerOpen(true)} aria-label="Menu">☰</button>
        <strong className="logo">MTRX Flow</strong>
        <button type="button" className="btn icon ghost" onClick={() => setFilterSheetOpen(true)} aria-label="Filtres">⫶</button>
        <button type="button" className="btn icon ghost" onClick={() => setIsDark((d) => !d)} aria-label="Thème">◑</button>
      </header>

      <main className="app-main">
        {route === '/home' && (
          <section className="view">
            <div className="hero-card">
              <span className="muted">Solde disponible</span>
              <span className="hero-val">{fmt(balance)}</span>
              <div className="between">
                <span className="muted">React + TS Reference</span>
                <span className="badge">{transactions.length} ops</span>
              </div>
            </div>

            <div className="grid2">
              <div className="kpi">
                <span className="muted">Revenus</span>
                <span className="kpi-val pos">{fmt(income)}</span>
              </div>
              <div className="kpi">
                <span className="muted">Dépenses</span>
                <span className="kpi-val">-{expenses.toFixed(2)} $</span>
              </div>
            </div>

            <div className="row">
              <button type="button" className="btn primary pill" onClick={() => setAddSheetOpen(true)}>+ Opération</button>
              <button type="button" className="btn pill" onClick={() => setFilterSheetOpen(true)}>Filtres</button>
              <button type="button" className="btn pill" onClick={() => navigate('/explore')}>Explorer ↗</button>
            </div>

            <input
              type="search"
              className="input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher une opération..."
            />

            <div className="chips" role="group">
              {CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  className="chip"
                  aria-pressed={selectedCat === c}
                  onClick={() => setSelectedCat(c)}
                >
                  {c}
                </button>
              ))}
            </div>

            <span className="section-title">Activité récente</span>
            <div className="list">
              {filteredTx.map((it) => (
                <article
                  key={it.id}
                  className="tx"
                  onClick={() => {
                    setActiveTx(it);
                    setDetailSheetOpen(true);
                  }}
                >
                  <div className="tx-left">
                    <div className="tx-ico">{it.ico}</div>
                    <div>
                      <h4>{it.title}</h4>
                      <small>{it.cat} • {it.date}</small>
                    </div>
                  </div>
                  <span className={`tx-amt ${it.amt > 0 ? 'pos' : 'neg'}`}>{fmt(it.amt)}</span>
                </article>
              ))}
            </div>
          </section>
        )}

        {route === '/explore' && (
          <section className="view">
            <span className="title">Explorer les offres</span>
            <span className="muted">Tapez &apos;error&apos; pour tester la reprise réseau ↻</span>
            <input
              type="search"
              className="input"
              value={exploreQuery}
              onChange={(e) => setExploreQuery(e.target.value)}
              placeholder="Rechercher (café, IA, vol, error)..."
            />
            <div className="list">
              {offersState === 'loading' &&
                Array.from({ length: 3 }).map((_, i) => <div key={i} className="skel" />)}
              {offersState === 'error' && (
                <div className="err">
                  <span>Erreur de chargement réseau</span>
                  <button type="button" className="btn pill" onClick={() => void loadOffers(exploreQuery)}>
                    ↻ Réessayer
                  </button>
                </div>
              )}
              {offersState === 'success' &&
                offers.map((o) => (
                  <article key={o.id} className="item-card" onClick={() => addOffer(o)}>
                    <div>
                      <h3>{o.title}</h3>
                      <p>{o.desc}</p>
                    </div>
                    <div className="badge">{o.price}</div>
                  </article>
                ))}
            </div>
          </section>
        )}

        {route === '/budget' && (
          <section className="view">
            <span className="title">Contrôle du budget</span>
            <div className="slider">
              <div className="slider-head">
                <span>Plafond mensuel ($)</span>
                <strong>{monthlyLimit}</strong>
              </div>
              <input
                type="range"
                min={300}
                max={3000}
                step={50}
                value={monthlyLimit}
                onChange={(e) => setMonthlyLimit(Number(e.target.value))}
              />
            </div>

            {[
              { label: 'Budget global utilisé', val: expenses, max: monthlyLimit },
              { label: '☕ Food (400 $)', val: catSum('Food'), max: 400 },
              { label: '⚡ Tech (300 $)', val: catSum('Tech'), max: 300 },
              { label: '✈ Travel (500 $)', val: catSum('Travel'), max: 500 },
              { label: '🏠 Home (400 $)', val: catSum('Home'), max: 400 },
            ].map((bar) => {
              const pct = Math.round((bar.val / Math.max(1, bar.max)) * 100);
              return (
                <div key={bar.label} className="progress">
                  <div className="progress-head">
                    <span>{bar.label}</span>
                    <span>{pct}%</span>
                  </div>
                  <div className="progress-track">
                    <div
                      className={`progress-fill ${pct > 100 ? 'over' : ''}`}
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}

            <button type="button" className="btn danger block" onClick={() => setResetModalOpen(true)}>
              Réinitialiser les données
            </button>
          </section>
        )}

        {route === '/settings' && (
          <section className="view">
            <span className="title">Paramètres & PWA</span>
            <div className="card">
              <span className="title">Profil</span>
              <span className="muted">Mode hors-ligne actif • Service Worker prêt</span>
            </div>
            <label className="switch">
              <span>Notifications instantanées</span>
              <input type="checkbox" role="switch" checked={notifEnabled} onChange={(e) => setNotifEnabled(e.target.checked)} />
            </label>
            <label className="switch">
              <span>Cache hors-ligne PWA</span>
              <input type="checkbox" role="switch" checked={offlineEnabled} onChange={(e) => setOfflineEnabled(e.target.checked)} />
            </label>
            <label className="switch">
              <span>Protection biométrique</span>
              <input type="checkbox" role="switch" checked={bioEnabled} onChange={(e) => setBioEnabled(e.target.checked)} />
            </label>
            <button type="button" className="btn block" onClick={() => setIsDark((d) => !d)}>
              Changer le thème clair / sombre
            </button>
            <button type="button" className="btn block" onClick={() => setDrawerOpen(true)}>
              Ouvrir le Drawer de navigation
            </button>
          </section>
        )}
      </main>

      <nav className="bottom-nav" aria-label="Navigation principale">
        {(
          [
            ['/home', '⌂ Accueil'],
            ['/explore', '⌕ Explorer'],
            ['/budget', '◈ Budget'],
            ['/settings', '⚙ Réglages'],
          ] as const
        ).map(([r, label]) => (
          <button
            key={r}
            type="button"
            className="nav-btn"
            aria-current={route === r ? 'page' : undefined}
            onClick={() => navigate(r)}
          >
            {label}
          </button>
        ))}
      </nav>

      <button type="button" className="btn fab" onClick={() => setAddSheetOpen(true)} aria-label="Ajouter">+</button>

      {/* Navigation Drawer */}
      <dialog ref={drawerRef} className="drawer" onClose={() => setDrawerOpen(false)}>
        <div className="drawer-sheet">
          <div className="overlay-head">
            <h2>MTRX Flow</h2>
            <button type="button" className="btn ghost icon" onClick={() => setDrawerOpen(false)}>✕</button>
          </div>
          <div className="card">
            <span className="title">Patrick Perron</span>
            <span className="muted">Plan Pro • PWA Installable</span>
          </div>
          <button type="button" className="nav-btn" onClick={() => navigate('/home')}>⌂ Accueil</button>
          <button type="button" className="nav-btn" onClick={() => navigate('/explore')}>⌕ Explorer (API Live)</button>
          <button type="button" className="nav-btn" onClick={() => navigate('/budget')}>◈ Budget & Plafonds</button>
          <button type="button" className="nav-btn" onClick={() => navigate('/settings')}>⚙ Paramètres</button>
          <button
            type="button"
            className="btn primary block"
            onClick={() => {
              setDrawerOpen(false);
              setAddSheetOpen(true);
            }}
          >
            + Nouvelle opération
          </button>
          <button
            type="button"
            className="btn block"
            onClick={() => {
              setIsDark((d) => !d);
              showToast('Thème mis à jour');
            }}
          >
            ◑ Basculer clair / sombre
          </button>
        </div>
      </dialog>

      {/* Add Bottom Sheet */}
      <dialog ref={addSheetRef} className="sheet" onClose={() => setAddSheetOpen(false)}>
        <div className="sheet-panel">
          <div className="sheet-handle" />
          <div className="overlay-head">
            <h2>Nouvelle opération</h2>
            <button type="button" className="btn ghost icon" onClick={() => setAddSheetOpen(false)}>✕</button>
          </div>
          <input
            type="text"
            className="input"
            value={newTxTitle}
            onChange={(e) => setNewTxTitle(e.target.value)}
            placeholder="Description (ex: Sushi, Abonnement)"
          />
          <input
            type="number"
            className="input"
            value={newTxAmt}
            onChange={(e) => setNewTxAmt(Number(e.target.value))}
            placeholder="Montant ($)"
          />
          <span className="muted">Catégorie</span>
          <div className="chips">
            {EXPENSE_CATS.map((c) => (
              <button
                key={c}
                type="button"
                className="chip"
                aria-pressed={newTxCat === c}
                onClick={() => setNewTxCat(c)}
              >
                {c}
              </button>
            ))}
          </div>
          <div className="grid2">
            <button type="button" className="btn primary" onClick={() => addTx(-1)}>Ajouter dépense</button>
            <button type="button" className="btn" onClick={() => addTx(1)}>+ Revenu</button>
          </div>
        </div>
      </dialog>

      {/* Filter Bottom Sheet */}
      <dialog ref={filterSheetRef} className="sheet" onClose={() => setFilterSheetOpen(false)}>
        <div className="sheet-panel">
          <div className="sheet-handle" />
          <div className="overlay-head">
            <h2>Filtres avancés</h2>
            <button type="button" className="btn ghost icon" onClick={() => setFilterSheetOpen(false)}>✕</button>
          </div>
          <span className="muted">Type d&apos;opération</span>
          <div className="chips">
            {(['Tous', 'Dépenses', 'Revenus'] as const).map((t) => (
              <button
                key={t}
                type="button"
                className="chip"
                aria-pressed={typeFilter === t}
                onClick={() => setTypeFilter(t)}
              >
                {t}
              </button>
            ))}
          </div>
          <span className="muted">Catégorie</span>
          <div className="chips">
            {CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                className="chip"
                aria-pressed={selectedCat === c}
                onClick={() => setSelectedCat(c)}
              >
                {c}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn block"
            onClick={() => {
              setSelectedCat('Tous');
              setTypeFilter('Tous');
              setSearch('');
              setFilterSheetOpen(false);
              showToast('Filtres réinitialisés');
            }}
          >
            Tout réinitialiser
          </button>
        </div>
      </dialog>

      {/* Detail Bottom Sheet */}
      <dialog ref={detailSheetRef} className="sheet" onClose={() => setDetailSheetOpen(false)}>
        <div className="sheet-panel">
          <div className="sheet-handle" />
          <div className="overlay-head">
            <h2>Détail de l&apos;opération</h2>
            <button type="button" className="btn ghost icon" onClick={() => setDetailSheetOpen(false)}>✕</button>
          </div>
          {activeTx && (
            <div className="card">
              <span className="title">{activeTx.ico} {activeTx.title}</span>
              <span className="hero-val">{fmt(activeTx.amt)}</span>
              <span className="muted">{activeTx.cat} • {activeTx.date}</span>
            </div>
          )}
          <button type="button" className="btn danger block" onClick={deleteActiveTx}>
            Supprimer cette opération
          </button>
        </div>
      </dialog>

      {/* Reset Modal */}
      <dialog ref={resetModalRef} className="modal" onClose={() => setResetModalOpen(false)}>
        <div className="overlay-head">
          <h2>Réinitialiser les données ?</h2>
          <button type="button" className="btn ghost icon" onClick={() => setResetModalOpen(false)}>✕</button>
        </div>
        <span className="muted">
          Toutes vos dépenses ajoutées seront effacées et remplacées par l&apos;état initial.
        </span>
        <div className="grid2">
          <button type="button" className="btn" onClick={() => setResetModalOpen(false)}>Annuler</button>
          <button type="button" className="btn danger" onClick={resetDemo}>Confirmer</button>
        </div>
      </dialog>

      <div className="toast" role="status" data-show={String(Boolean(toastMsg))}>
        {toastMsg}
      </div>
    </div>
  );
}

export default MobileApp;
