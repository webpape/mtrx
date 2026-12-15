# MTRX Language Support for VS Code & Cursor

Syntax highlighting, snippets, live diagnostics, autocompletion (all 37 Google Material 3 Expressive `<m3-*>` components, persistence `@local`/`@idb`/`@url`, stdlib helpers), and hover docs for `.mtrx` files.

## Features

- Full TextMate grammar for MTRX v1.0, v2.0 & v3.0 (Unicode & ASCII-floor operators, signals `$0`/`~1`/`$vw`/`$vh`, responsive `@w`/`@h`/`@c`, embedded `css{}`, `html{}`, `js{}`, `ts{}`, `api GET/POST`, `C` components).
- Live LSP diagnostics, completions & hover documentation.
- Ready-to-use snippets (`mtrx-m3e`, `mtrx-comp`, `mtrx-api`, `mtrx-sig`).

## Formatting

Run the "Format Document" command (`⇧⌥F` on Mac, `Shift+Alt+F` on Windows), with a 3-space indentation. Only spaces change: line breaks are preserved and a file with an unclosed block is left untouched.

To format on save, or change the indent width:

```json
"[mtrx]": {
  "editor.formatOnSave": true,
  "editor.tabSize": 3
}
```

From the command line: `yarn fmt <file or directory> [--check] [--indent 3]`.
