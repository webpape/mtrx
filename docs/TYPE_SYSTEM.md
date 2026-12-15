# TypeScript Type System in MTRX

MTRX v2.0 provides the full TypeScript type system while eliminating token-heavy syntactic noise for AI models.

## 1. Compact Primitive Aliases (and full TS compatibility)

| Short MTRX | Standard TypeScript | Meaning |
| :--- | :--- | :--- |
| `str` | `string` | String |
| `num` | `number` | Number |
| `bool` | `boolean` | Boolean |
| `undef` | `undefined` | Undefined |

Full types (`string`, `number`, `boolean`, `readonly`, `unknown`, `never`, `Record<K,V>`, `Partial<T>`, `Pick<T,K>`, `Omit<T,K>`, tuples `[str, num]`, discriminated unions, conditional types) are all natively supported.

## 2. Type & Interface Declarations (`T`)

```mtrx
// Literal union
T Cat = "Food" | "Tech" | "Travel" | "Home" | "Income"

// Object interface with optional field
T Tx { id: num, title: str, cat: Cat, amt: num, note?: str }

// Generic
T ApiResult<A> { items: A[], total: num, nextCursor?: str }

// Intersection & Utility Type
T TxPreview = Pick<Tx, "id" | "title"> & { highlight: bool }
```

## 3. End-to-End Static Verification

The compiler synthesizes a virtual TypeScript unit in memory and verifies:

1. **Signal initializers**: `$0: num = "oops"` → error `MTRX_TS_2322`.
2. **Computed signals (`=$n`)**: checks the return type of the derived expression.
3. **Typed endpoints (`0<Offer[]>:"/api/..."`) & Micro-templates (`§2:{...}`)**: verifies that every `:.prop` property and `:.(expr)` expression actually exists on type `Offer`!
4. **Local pipelines (`$4|ƒ(it.amt < 0)|*§1`)**: automatically types `it` from the element type of `$4`.
5. **`fn` functions and `ts{ ... }` blocks**: lets you write any advanced TypeScript logic (classes, enums, decorators, `async/await`, type guards) compiled to ES2022 via `ts.transpileModule`.

## 4. Smart Boolean Coercion (`~n`)

To save AI tokens, MTRX allows `~2 = 1` and `~2 = 0` on boolean signals: the compiler automatically rewrites those assignments to strict `true` / `false`, guaranteeing TypeScript `boolean` conformance.

## 5. `.d.ts` and Vite Interoperability

Every compilation produces a `.d.ts` file exporting the types defined in the `.mtrx` file as well as the `mount(target)` function. With `vite-plugin-mtrx`, a `.mtrx` file can be imported directly from any `.ts`/`.tsx` file.
