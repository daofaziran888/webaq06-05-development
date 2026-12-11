<template>
  <section class="page intake">
    <header class="page-head">
      <div><h2>报告来件登记</h2><p class="page-desc">查验来件后，将证据补入原报告的复核队列。</p></div>
      <RouterLink to="/dossier">打开报告证据包</RouterLink>
    </header>
    <form @submit.prevent="validate">
      <label>来件 JSON <textarea v-model="input" rows="8" cols="60" @input="staged = null" /></label>
      <button type="button" class="btn" @click="example">填入来件示例</button>
      <button type="submit" class="btn primary">检查来件</button>
    </form>
    <p role="status">{{ status }}</p>
    <section v-if="staged" aria-label="来件预览">
      <h3>{{ staged.carrier }} · {{ staged.report }}</h3>
      <article v-for="(item, index) in staged.items" :key="index">
        <h4>{{ evidenceKinds[item.kind].label }} · 来源 {{ item.source }} · {{ item.audience === 'public' ? '拟公开' : item.audience === 'note' ? '普通附注' : '内部复核' }}</h4>
        <p class="intake-summary">{{ intakeSummary(item) }}</p>
        <DossierContent :body="item.body" audience="review" />
      </article>
      <button type="button" class="btn primary" @click="register">登记本批来件</button>
    </section>
  </section>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { listRows } from '@/data/local-store'
import DossierContent from './DossierContent.vue'
import { intakeSummary, readIntake, type Intake } from '@/dossier/intake'
import { addEvidence, evidenceKinds, readDossier, saveDossier } from '@/dossier/records'

const input = ref('')
const staged = ref<Intake | null>(null)
const status = ref('')

function example() {
  input.value = JSON.stringify({ report: 'REPO-0001', carrier: 'IN-0912', items: [
    { kind: 'indicator', source: 901, audience: 'public', body: '<p>复测备用率 <strong>76%</strong>。</p>' },
    { kind: 'review', source: 901, audience: 'review', body: '<p>复核员补记 <em>需复测</em>。</p>' },
  ] }, null, 2)
  staged.value = null
  status.value = ''
}

function validate() {
  staged.value = null
  try {
    const intake = readIntake(input.value)
    if (!listRows('report').some(row => row['报告编号'] === intake.report)) throw new Error('没有这份报告。')
    staged.value = intake
    status.value = `已检查 ${intake.items.length} 条来件。`
  } catch (error) {
    status.value = error instanceof Error ? error.message : '来件无法检查。'
  }
}

function register() {
  const intake = staged.value
  if (!intake) return
  try {
    let dossier = readDossier(intake.report)
    let fresh = 0
    for (const item of intake.items) {
      const source = listRows(item.kind).find(row => Number(row.id) === item.source && row['报告编号'] === intake.report)
      if (!source) throw new Error(`报告 ${intake.report} 缺少来源 ${item.source}。`)
      const before = dossier.sectionList.length
      dossier = addEvidence(dossier, item.kind, source, item.body, item.audience, {
        basis: item.basis,
        signature: item.signature,
        segment: item.segment,
        use: item.use,
      })
      if (dossier.sectionList.length > before) fresh += 1
    }
    saveDossier(intake.report, dossier)
    staged.value = null
    status.value = fresh === intake.items.length
      ? `${intake.carrier} 的 ${intake.items.length} 条证据已进入复核。`
      : `${intake.carrier} 的 ${intake.items.length} 条证据中 ${fresh} 条新登记，其余重复回证只记一次。`
  } catch (error) {
    status.value = error instanceof Error ? error.message : '来件登记失败。'
  }
}
</script>

<style scoped>
.intake { display: grid; gap: .8rem; }
.intake label { display: flex; gap: .5rem; align-items: start; margin: .5rem 0; }
.intake textarea { width: min(42rem, 70vw); }
.intake .btn { margin-right: .5rem; }
.intake-summary { font-size: .9rem; color: #444; }
</style>
