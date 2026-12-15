# Système de Types TypeScript dans MTRX

MTRX v2.0 offre l'intégralité du système de types TypeScript tout en supprimant le bruit syntaxique coûteux en tokens pour les modèles d'IA.

## 1. Alias primitifs compacts (et compatibilité TS complète)

| MTRX court | TypeScript standard | Équivalent |
| :--- | :--- | :--- |
| `str` | `string` | Chaîne de caractères |
| `num` | `number` | Nombre |
| `bool` | `boolean` | Booléen |
| `undef` | `undefined` | Indéfini |

Les types complets (`string`, `number`, `boolean`, `readonly`, `unknown`, `never`, `Record<K,V>`, `Partial<T>`, `Pick<T,K>`, `Omit<T,K>`, tuples `[str, num]`, unions discriminées, types conditionnels) sont tous supportés nativement.

## 2. Déclarations de types et d'interfaces (`T`)

```mtrx
// Union littérale
T Cat = "Food" | "Tech" | "Travel" | "Home" | "Revenu"

// Interface objet avec champ optionnel
T Tx { id: num, title: str, cat: Cat, amt: num, note?: str }

// Générique
T ApiResult<A> { items: A[], total: num, nextCursor?: str }

// Intersection & Utility Type
T TxPreview = Pick<Tx, "id" | "title"> & { highlight: bool }
```

## 3. Vérification statique de bout en bout

Le compilateur synthétise une unité TypeScript virtuelle en mémoire et vérifie :

1. **Initialisateurs de signaux** : `$0: num = "oops"` → erreur `MTRX_TS_2322`.
2. **Signaux calculés (`=$n`)** : vérifie le type retourné par l'expression dérivée.
3. **Endpoints typés (`0<Offer[]>:"/api/..."`) & Micro-templates (`§2:{...}`)** : vérifie que chaque propriété `:.prop` et expression `:.(expr)` existe bien sur le type `Offer` !
4. **Pipelines locaux (`$4|ƒ(it.amt < 0)|*§1`)** : type automatiquement la variable `it` à partir du type élément de `$4`.
5. **Fonctions `fn` et blocs `ts{ ... }`** : permet d'écrire n'importe quelle logique TypeScript avancée (classes, enums, décorateurs, `async/await`, type guards) avec compilation ES2022 via `ts.transpileModule`.

## 4. Coercition booléenne intelligente (`~n`)

Pour économiser les tokens IA, MTRX autorise `~2 = 1` et `~2 = 0` sur les signaux booléens : le compilateur réécrit automatiquement ces assignations en `true` / `false` stricts, garantissant la conformité TypeScript `boolean`.

## 5. Interopérabilité `.d.ts` et Vite

Chaque compilation produit un fichier `.d.ts` exportant les types définis dans le fichier `.mtrx` ainsi que la fonction `mount(target)`. Avec `vite-plugin-mtrx`, un fichier `.mtrx` s'importe directement depuis n'importe quel fichier `.ts`/`.tsx`.
