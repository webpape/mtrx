# MTRX Language Support for VS Code & Cursor

Syntax highlighting, snippets, live diagnostics, autocompletion (all 37 Google Material 3 Expressive `<m3-*>` components, persistence `@local`/`@idb`/`@url`, stdlib helpers), and hover docs for `.mtrx` files.

## Features

- Full TextMate grammar for MTRX v1.0, v2.0 & v3.0 (Unicode & ASCII-floor operators, signals `$0`/`~1`/`$vw`/`$vh`, responsive `@w`/`@h`/`@c`, embedded `css{}`, `html{}`, `js{}`, `ts{}`, `api GET/POST`, `C` components).
- Live LSP diagnostics, completions & hover documentation.
- Ready-to-use snippets (`mtrx-m3e`, `mtrx-comp`, `mtrx-api`, `mtrx-sig`).

## Formatage

Commande « Format Document » (`⇧⌥F` sur Mac, `Shift+Alt+F` sur Windows), avec une indentation de 3 espaces. Seuls les espaces changent : les retours à la ligne sont conservés et un fichier dont un bloc reste ouvert n'est pas touché.

Pour formater à chaque enregistrement, ou changer la largeur :

```json
"[mtrx]": {
  "editor.formatOnSave": true,
  "editor.tabSize": 3
}
```

En ligne de commande : `yarn fmt <fichier ou dossier> [--check] [--indent 3]`.
