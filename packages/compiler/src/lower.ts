import { NodeExpr, Program } from './tokens.js';

/** Replaces options naming a string union (`T Cat="A"|"B"` → `C$cat[Cat]`) by its members. */
export function expandOptionTypes(program: Program): void {
  const unions = new Map<string, string[]>();
  for (const t of program.types) {
    if (t.isInterface) continue;
    const parts = t.definition.trim().replace(/;$/, '').match(/"(?:[^"\\]|\\.)*"|[^\s|]+/g) ?? [];
    if (parts.length && parts.every((p) => p.startsWith('"'))) unions.set(t.name, parts.map((p) => JSON.parse(p)));
  }
  const walk = (nodes: NodeExpr[]) => {
    for (const n of nodes) {
      if ((n.type === 'ChipsNode' || n.type === 'M3Node') && n.options && n.optionRefs) {
        const refs = n.optionRefs;
        n.options = n.options.flatMap((o, i) => (refs.includes(i) && unions.get(o)) || [o]);
        n.optionRefs = undefined;
      }
      if ('children' in n) walk(n.children);
      if (n.type === 'ConditionalNode' && n.otherwise) walk(n.otherwise);
    }
  };
  walk(program.zones);
  for (const c of program.components.values()) walk(c.body);
}
