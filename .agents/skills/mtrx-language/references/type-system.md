# MTRX TypeScript Type System (v2.0)

MTRX embeds a static type checker backed directly by the TypeScript compiler API (`typescript`).

## 1. Type Declarations (`T`)

Short aliases (`str`, `num`, `bool`, `undef`) are automatically expanded to `string`, `number`, `boolean`, `undefined`. Full TypeScript names are also accepted.

```mtrx
T Status = "idle" | "ok" | "err"
T Box<A> { value: A, updatedAt: num }
T Tx { id: num, title: str, amt: num, note?: str }
T Summary = Pick<Tx, "id" | "amt"> & { badge: str }
```

## 2. Typed & Computed Signals

```mtrx
$0: str = ""
$4: Tx[] = []
~2: bool = 0
=$10: num = ($4.reduce((acc, it) => acc + it.amt, 0))
```

A mismatch (e.g. `$0: num = "abc"`) triggers a `MTRX_TS_2322` diagnostic.

## 3. End-to-End Verified Endpoints and Templates

```mtrx
0<Tx[]>:"/api/tx?q=$0"
§1:{article.tx>h4:.title+span:.amt}
```

If the template accesses `:.nonexistent`, the compiler fails with `MTRX_TS_2339` indicating the missing property on `Tx`.

## 4. `fn` Functions and `ts{ ... }` Blocks

```mtrx
fn fmt(n: num): str => n.toFixed(2) + " $"

ts{
  enum Role { User = "user", Admin = "admin" }
  function clamp(v: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, v));
  }
}
```

## 5. `.d.ts` Generation

Every build automatically emits an `app.d.ts` file exporting the interfaces, types, and `mount(target)` signature.
