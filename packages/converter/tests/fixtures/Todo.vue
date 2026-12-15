<script setup lang="ts">
import { ref, reactive, computed, watch, onMounted } from 'vue'
interface Todo { id: number; text: string; done: boolean }
const todos = ref<Todo[]>([])
const draft = ref('')
const view = ref<'list' | 'stats' | 'about'>('list')
const form = reactive({ owner: 'Ana', size: 2 })
const urgent = ref(false)
const ready = ref(false)
const left = computed(() => todos.value.filter(t => !t.done).length)
watch(todos, (v) => { localStorage.setItem('todos', JSON.stringify(v)) }, { deep: true })
onMounted(() => { ready.value = true })
function add() {
  const text = draft.value.trim()
  if (!text) return
  todos.value.push({ id: todos.value.length + 1, text, done: false })
  draft.value = ''
}
const toggle = (id: number) => { todos.value = todos.value.map(t => t.id === id ? { ...t, done: !t.done } : t) }
function grow() { form.size++; form.owner = `${form.owner}!` }
async function later() { await new Promise(r => setTimeout(r, 50)); view.value = 'about' }
</script>
<template>
  <main class="page">
    <h2>Liste de {{ form.owner }} ({{ form.size }})</h2>
    <form @submit.prevent="add">
      <input v-model="draft" placeholder="À faire" @keyup.esc="draft = ''" />
      <label><input type="checkbox" v-model="urgent" /> Urgent</label>
      <button type="submit">Ajouter</button>
    </form>
    <p v-if="!todos.length" class="none">Rien à faire</p>
    <ul>
      <li v-for="(t, i) in todos" :key="t.id" :class="['item', { done: t.done, first: i === 0 }]">
        <input type="checkbox" :checked="t.done" @change="toggle(t.id)" />
        <span>{{ t.text }}</span> par <b>{{ form.owner }}</b>
        <em v-if="t.done">fait</em>
        <em v-else>à faire</em>
      </li>
    </ul>
    <section v-if="view === 'list'" class="a">Vue liste, reste {{ left }}</section>
    <section v-else-if="view === 'stats'" class="b">Stats</section>
    <section v-else class="c">À propos</section>
    <input v-model="form.owner" class="own" />
    <button :disabled="!urgent" class="go" @click="view = 'stats'">Stats</button>
    <button class="grow" @click="grow">Agrandir</button>
    <button class="later" @click="later">Plus tard</button>
    <p v-show="ready" class="ready">Prêt {a}</p>
  </main>
</template>
<style scoped>
.page { color: var(--fg); }
</style>
