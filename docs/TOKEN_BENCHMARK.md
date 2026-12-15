# Rapport d'Optimisation des Tokens IA (Benchmark BPE Réel)

Les mesures ci-dessous sont exécutées localement et de manière reproductible via `yarn bench` en utilisant les tokenizers BPE réels **`o200k_base`** (modèles GPT-4o / récents) et **`cl100k_base`** via `gpt-tokenizer`.

---

## 1. Application de référence : Pulse (Recherche + Debounce 300ms + AbortController + 3 Squelettes + Retry + Thème)

| Implémentation | Lignes | Caractères | Tokens (`o200k`) | Tokens (`cl100k`) | Gain vs React+TS+CSS |
| :--- | ---: | ---: | ---: | ---: | :--- |
| React + TypeScript (TSX seul) | 109 | 3 116 | 756 | 724 | — |
| React + TypeScript + CSS (complet) | 168 | 4 095 | **1 108** | **1 076** | Référence (1.00×) |
| **MTRX v1.0 (Unicode)** | **5** | **212** | **126** | **129** | **-88.6% (8.79× plus compact)** |
| **MTRX v2.0 (Plancher ASCII)** | **5** | **211** | **111** | **110** | **-90.0% (9.98× plus compact)** |

---

## 2. Application Mobile PWA Complète : MTRX Flow (4 Vues SPA + Drawer + 3 Bottom Sheets + Modal + Budget + API Live + Toast)

| Implémentation | Lignes | Caractères | Tokens (`o200k`) | Tokens (`cl100k`) | Gain vs React+TS+CSS |
| :--- | ---: | ---: | ---: | ---: | :--- |
| React + TypeScript (TSX seul) | 602 | 23 169 | 5 853 | 5 718 | — |
| React + TypeScript + CSS (complet) | 785 | 26 423 | **6 997** | **6 861** | Référence (1.00×) |
| **MTRX v2.0 (commenté, lisible)** | **195** | **7 066** | **2 778** | **2 899** | **-60.3% (2.52× plus compact)** |
| **MTRX v2.0 (IA-compact)** | **161** | **5 931** | **2 402** | **2 521** | **-65.7% (2.91× plus compact)** |
| **MTRX v2.0 (Plancher ASCII)** | **161** | **5 931** | **2 334** | **2 422** | **-66.6% (3.00× plus compact)** |

> **Note méthodologique importante** : la référence React + TS + CSS ci-dessus est même **favorable à React**, car elle n'inclut pas le code de swipe-to-dismiss scroll-snap du Drawer, la gestion `pointercapture` de la poignée du Bottom Sheet, le polyfill `closedby`, le manifeste PWA ni le Service Worker — qui représenteraient environ +1 500 tokens supplémentaires en React+TS (portant le gain réel de bout en bout entre **-72% et -90%**).

---

## 3. Impact concret quand une IA code en MTRX

1. **Coût API & Budget de contexte divisés par 3× à 10×** : une application entière tient dans un seul prompt court sans jamais saturer la fenêtre de contexte.
2. **Latence de génération drastiquement réduite** : à ~80 tokens/s en sortie LLM, générer `MobileApp` prend ~87 secondes en React+TS+CSS contre **~29 secondes en MTRX** (~1.4 s pour `pulse.mtrx` contre ~14 s en React+TS+CSS).
3. **Moins d'erreurs d'attention** : suppression des balises fermantes déséquilibrées, des tableaux de dépendances `useEffect` oubliés, des fuites d'`AbortController` et des failles `dangerouslySetInnerHTML`.
4. **Vitesse de compilation mesurée (moyenne sur 100 itérations)** :
   - `pulse.mtrx` : **0.055 ms** / compilation
   - `examples/mobile-app/app.mtrx` : **2.877 ms** / compilation
   - Vérification TypeScript stricte complète (chaude) : **22.29 ms**
