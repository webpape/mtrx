# AI Prompt Speed Benchmark — MTRX vs React (TS) vs Vue 3 (TS)

This benchmark runs the **exact same functional prompt** across 3 stacks to measure:
1. **AI generation speed** (real wall-clock seconds to generate a complete, working app)
2. **Output token count** (real `o200k_base` & `cl100k_base` BPE tokens)
3. **Code compactness** (lines & characters)
4. **Build / check verification**

---

## Shared Functional Prompt

> Build a complete, responsive **Team Task & Sprint Tracker** web application with:
> 1. **Dark / Light theme toggle** persisted in `localStorage`.
> 2. **4 KPI cards** computed live: Total tasks, In progress, Done, and Completion %.
> 3. **Search bar** (case-insensitive substring search on title or assignee) + **Status filter chips** (`All`, `Todo`, `In Progress`, `Done`) + **Priority filter** (`All`, `High`, `Medium`, `Low`).
> 4. **Sortable task table** (columns: Title, Assignee with initials avatar, Priority pill, Status pill, Story Points, Delete action) with an empty state message when no tasks match.
> 5. **Add Task form** (Title required min 3 chars, Assignee, Priority, Story Points) with inline validation and toast notification on create/delete.
> 6. **6 realistic initial tasks** persisted in `localStorage`.
> 7. **Clean, modern, responsive CSS** (dark + light variables, mobile + desktop layout).

---

## Stack Variants

- **MTRX (`outputs/mtrx/app.mtrx`)**: Use MTRX (`.mtrx`), single file, strict TypeScript types (`T`), `@local` persistence, `str[req,min=3]` validation, `|*T` sortable table, built-in helpers (`cnt`, `pct`, `has`, `rm`, `up`, `ini`, `hue`, `toast`).
- **React + TypeScript + CSS (`outputs/react/App.tsx` + `outputs/react/App.css`)**: Use idiomatic React 18 + TypeScript + CSS with zero external UI libraries.
- **Vue 3 + TypeScript (`outputs/vue/App.vue`)**: Use idiomatic Vue 3 `<script setup lang="ts">` + `<template>` + `<style>` with zero external UI libraries.

---

## Prompt 2 — Feature Modification (Edit Existing App)

> Modify the existing **Team Task & Sprint Tracker** app to add 4 new features:
> 1. **Inline status cycling**: clicking a task's status pill cycles its status `Todo` → `In Progress` → `Done` → `Todo` (persisted in `localStorage` with a toast notification).
> 2. **Export CSV button** next to the search bar that downloads the currently filtered tasks as `sprint-tasks.csv`.
> 3. **Assignee filter** (`All` + unique assignees) combined with the existing search, status, and priority filters.
> 4. **Clear completed button** that deletes all `Done` tasks in one click and shows a toast with the number of cleared tasks.
