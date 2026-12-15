import React, { useState, useMemo, useEffect, useCallback } from 'react';

type Cat = 'Fruits' | 'Legumes';
interface Item { id: number; name: string; price: number; qty: number; cat: Cat; url?: string }

const INITIAL: Item[] = [
  { id: 1, name: 'Pomme', price: 2, qty: 3, cat: 'Fruits' },
  { id: 2, name: 'Carotte', price: 1.5, qty: 0, cat: 'Legumes' },
];
const money = (n: number): string => `${n.toFixed(2)} $`;

const Shop: React.FC = () => {
  const [items, setItems] = useState<Item[]>(() => {
    const saved = localStorage.getItem('shop');
    return saved ? JSON.parse(saved) : INITIAL;
  });
  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [price, setPrice] = useState(0);
  const [open, setOpen] = useState(false);
  const [cat, setCat] = useState<string>('all');
  const [count, setCount] = useState(0);

  useEffect(() => { localStorage.setItem('shop', JSON.stringify(items)); }, [items]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return items.filter((i) => i.name.toLowerCase().includes(q) || i.cat.toLowerCase().includes(q));
  }, [items, search]);
  const total = items.reduce((acc, i) => acc + i.price * i.qty, 0);
  const inStock = items.filter((i) => i.qty > 0).length;

  const add = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!name) return;
    setItems((prev) => [...prev, { id: Date.now(), name, price, qty: 1, cat: 'Fruits' }]);
    setName('');
    setOpen(false);
  };
  const bump = useCallback((id: number, d: number) => {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, qty: Math.max(0, i.qty + d) } : i)));
    setCount((c) => c + 1);
  }, []);
  const label = `Panier (${count})`;

  return (
    <div className="app">
      <header className="top">
        <h1>{label}</h1>
        <button className="btn primary" onClick={() => setOpen(!open)}>{open ? 'Fermer' : 'Ajouter'}</button>
      </header>
      <main>
        {open && (
          <form onSubmit={add} className="form">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nom" />
            <input type="number" value={price} onChange={(e) => setPrice(Number(e.target.value))} placeholder="Prix" />
            <button type="submit" disabled={!name}>Enregistrer</button>
          </form>
        )}
        <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Chercher" onKeyDown={(e) => e.key === 'Escape' && setSearch('')} />
        <select value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="all">Tout</option>
          <option value="Fruits">Fruits</option>
        </select>
        <p className="stats">
          <strong>{inStock}</strong> en stock, total&nbsp;: <em>{money(total)}</em>
        </p>
        {filtered.length === 0 ? (
          <p className="empty">Rien pour « {search} »</p>
        ) : (
          <ul className="list">
            {filtered.map((item, idx) => (
              <li key={item.id} className={`row ${item.qty === 0 ? 'out' : ''}`}>
                <a href={item.url} title={item.name}>{idx + 1}. {item.name}</a>
                {item.qty === 0 && <span className="tag">Épuisé</span>}
                <div className="bar" style={{ width: `${item.qty * 10}%`, marginTop: 4 }} />
                <div className="ctl">
                  <button aria-label="Moins" onClick={() => bump(item.id, -1)}>-</button>
                  <span>{item.qty} × {money(item.price)}</span>
                  <button aria-label="Plus" onClick={() => bump(item.id, 1)}>+</button>
                </div>
                <button className="del" onClick={() => setItems(items.filter((x) => x.id !== item.id))}>Retirer</button>
              </li>
            ))}
          </ul>
        )}
        <table>
          <thead><tr><th>Nom</th><th>Prix</th></tr></thead>
          <tbody>{items.map((i) => <tr key={i.id}><td>{i.name}</td><td className="num">{money(i.price)}</td></tr>)}</tbody>
        </table>
      </main>
    </div>
  );
};
export default Shop;
