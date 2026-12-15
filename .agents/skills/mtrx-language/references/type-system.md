# Système de Types TypeScript MTRX (v2.0)

MTRX intègre un vérificateur statique appuyé directement sur l'API du compilateur TypeScript (`typescript`).

## 1. Déclarations de types (`T`)

Les alias courts (`str`, `num`, `bool`, `undef`) sont expansés automatiquement vers `string`, `number`, `boolean`, `undefined`. Les noms TypeScript complets sont également acceptés.

```mtrx
T Status = "idle" | "ok" | "err"
T Box<A> { value: A, updatedAt: num }
T Tx { id: num, title: str, amt: num, note?: str }
T Summary = Pick<Tx, "id" | "amt"> & { badge: str }
```

## 2. Signaux typés & calculés

```mtrx
$0: str = ""
$4: Tx[] = []
~2: bool = 0
=$10: num = ($4.reduce((acc, it) => acc + it.amt, 0))
```

Une incompatibilité (ex. `$0: num = "abc"`) déclenche un diagnostic `MTRX_TS_2322`.

## 3. Endpoints et templates vérifiés de bout en bout

```mtrx
0<Tx[]>:"/api/tx?q=$0"
§1:{article.tx>h4:.title+span:.amt}
```

Si le template accède à `:.inexistant`, le compilateur échoue avec `MTRX_TS_2339` en indiquant la propriété manquante sur `Tx`.

## 4. Fonctions `fn` et blocs `ts{ ... }`

```mtrx
fn fmt(n: num): str => n.toFixed(2) + " $"

ts{
  enum Role { User = "user", Admin = "admin" }
  function clamp(v: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, v));
  }
}
```

## 5. Génération `.d.ts`

Chaque build émet automatiquement un fichier `app.d.ts` exportant les interfaces, types et la signature `mount(target)`.
