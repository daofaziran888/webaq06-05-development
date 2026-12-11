<template>
  <section class="page dossier">
    <header class="page-head">
      <div>
        <h2>报告证据包</h2>
        <p class="page-desc">从报告相关记录摘录证据，复核后签发公开副本。措施材料须通过复核用途核验才可确认。</p>
      </div>
      <RouterLink to="/dossier/intake">报告来件登记</RouterLink>
    </header>
    <label class="filter-item">报告编号
      <select v-model="report">
        <option v-for="row in reports" :key="row.id" :value="String(row['报告编号'])">{{ row['报告编号'] }} · {{ row['报告标题'] }}</option>
      </select>
    </label>
    <form v-if="report" class="evidence-form" @submit.prevent="addSection">
      <h3>选取业务记录</h3>
      <label>证据类型 <select v-model="kind"><option v-for="(item, name) in evidenceKinds" :key="name" :value="name">{{ item.label }}</option></select></label>
      <label>来源条目 <select v-model="source" required>
        <option value="">选择同报告条目</option>
        <option v-for="row in availableRows" :key="row.id" :value="String(row.id)">{{ row[evidenceKinds[kind].title] }} · {{ row[evidenceKinds[kind].detail] }}</option>
      </select></label>
      <label>使用范围 <select v-model="audience"><option value="review">内部复核</option><option value="public">公开副本</option><option value="note">普通附注</option></select></label>
      <label>凭据基础 <select v-model="basis"><option value="transcript">转述 / 背景引文</option><option value="field">现场证明</option></select></label>
      <label v-if="basis === 'field'">现场签认 <input v-model="signature" placeholder="现场签认编号" /></label>
      <label>适用段落 <select v-model="segment">
        <option value="">未载明</option>
        <option value="east">东段</option>
        <option value="west">西段</option>
        <option value="all">整条通道</option>
      </select></label>
      <label>证据说明 <textarea v-model="body" placeholder="支持段落和重点标记" required></textarea></label>
      <button class="btn primary" type="submit">加入复核材料</button>
    </form>
    <p role="status">{{ message }}</p>
    <section aria-label="复核材料">
      <h3>复核材料</h3>
      <p v-if="!dossier.sectionList.length">本报告还没有复核材料。</p>
      <article v-for="item in dossier.sectionList" :key="item.id" class="evidence-card">
        <h4>{{ evidenceKinds[item.kind].label }} · {{ item.title }}</h4>
        <p>
          {{ audienceLabels[item.audience] }} · {{ decisions[item.decision] }}
          <template v-if="item.kind === 'measure'"> · {{ basisLabels[item.basis] }} · {{ item.segment ? segmentLabels[item.segment] : '未载明段落' }}</template>
          <template v-if="item.signature"> · 签认 {{ item.signature }}</template>
        </p>
        <DossierContent :body="item.body" :audience="item.audience" />
        <div class="verify-box" :class="{ failed: !verifications[item.id]?.ok }">
          <p>{{ verifications[item.id]?.reasons.join(' ') }}</p>
          <ul v-if="verifications[item.id]?.conditions.length">
            <li v-for="(condition, index) in verifications[item.id].conditions" :key="index">{{ condition }}</li>
          </ul>
          <label v-if="item.kind === 'measure' && verifications[item.id]?.ok && item.decision !== 'accepted'">本次采用
            <select v-model="uses[item.id]">
              <option value="">选择补实原落实或独立复测</option>
              <option value="original">补实原落实</option>
              <option value="retest">独立复测</option>
            </select>
          </label>
        </div>
        <button class="btn" type="button" @click="decide(item.id)">确认材料</button>
        <button class="btn" type="button" @click="reject(item.id)">退回材料</button>
        <p v-if="item.decision === 'accepted' && receiptFor(item.id)" class="receipt-line">
          回执：{{ receiptFor(item.id)?.quote }} · {{ useLabels[receiptFor(item.id)!.use] }} · {{ receiptFor(item.id)?.scope }}
        </p>
      </article>
    </section>
    <section aria-label="处置措施待办">
      <h3>处置措施待办</h3>
      <p>{{ pending.note }}</p>
      <table class="data-table">
        <thead><tr><th>待办</th><th>状态</th><th>受理回执</th><th>说明</th></tr></thead>
        <tbody>
          <tr v-for="task in pending.tasks" :key="task.key" :data-testid="`pending-${task.key}`" :data-state="task.state">
            <td>{{ task.label }}</td>
            <td>{{ task.state }}</td>
            <td>{{ task.receipt ? `${task.receipt.quote} · ${useLabels[task.receipt.use]} · ${task.receipt.scope}` : '—' }}</td>
            <td>{{ task.note }}</td>
          </tr>
        </tbody>
      </table>
    </section>
    <section aria-label="受理回执">
      <h3>受理回执</h3>
      <p v-if="!dossier.receipts.length">尚无受理回执。</p>
      <article v-for="receipt in dossier.receipts" :key="receipt.id" class="evidence-card receipt" :data-testid="`receipt-${receipt.id}`">
        <h4>{{ useLabels[receipt.use] }} · {{ receipt.scope }} · {{ basisLabels[receipt.basis] }}</h4>
        <p>本次采用原话：{{ receipt.quote }}</p>
        <p>签认 {{ receipt.signature }} · 报告 {{ receipt.report }}</p>
        <ul><li v-for="(condition, index) in receipt.conditions" :key="index">{{ condition }}</li></ul>
      </article>
    </section>
    <section aria-label="公开预览">
      <h3>公开预览</h3>
      <p v-if="!publicSections.length">暂无可签发的公开证据。</p>
      <article v-for="item in publicSections" :key="item.id" class="evidence-card">
        <h4>{{ item.title }}</h4>
        <DossierContent :body="item.body" audience="public" />
      </article>
      <button class="btn primary" type="button" :disabled="!publicSections.length" @click="issue">签发公开副本</button>
    </section>
    <section aria-label="签发记录">
      <h3>签发记录</h3>
      <p v-if="!dossier.editions.length">本报告尚未签发。</p>
      <article v-for="edition in dossier.editions" :key="edition.number" class="evidence-card">
        <h4>第 {{ edition.number }} 版 · {{ edition.state === 'issued' ? '已签发' : '已归档' }}</h4>
        <p>含 {{ edition.sections.length }} 条证据</p>
        <button class="btn" type="button" @click="download(edition)">下载公开副本</button>
        <button v-if="edition.state === 'issued'" class="btn" type="button" @click="archive(edition.number)">归档此版本</button>
      </article>
    </section>
  </section>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { listRows } from '@/data/local-store'
import DossierContent from './DossierContent.vue'
import { publicEditionDocument } from '@/dossier/edition'
import {
  acceptSection,
  addEvidence,
  archiveEdition,
  basisLabels,
  eligibleSections,
  evidenceKinds,
  issueEdition,
  measurePending,
  readDossier,
  returnSection,
  saveDossier,
  segmentLabels,
  useLabels,
  verifySection,
} from '@/dossier/records'
import type { Edition, EvidenceBasis, EvidenceKind, EvidenceSegment, Section, SectionUse } from '@/dossier/records'

const reports = listRows('report')
const report = ref(String(reports[0]?.['报告编号'] ?? ''))
const kind = ref<EvidenceKind>('indicator')
const source = ref('')
const body = ref('')
const audience = ref<Section['audience']>('review')
const basis = ref<EvidenceBasis>('transcript')
const signature = ref('')
const segment = ref<EvidenceSegment | ''>('')
const dossier = ref(readDossier(report.value))
const message = ref('')
const uses = reactive<Record<string, SectionUse | ''>>({})
const decisions = { pending: '待复核', accepted: '已确认', returned: '已退回' }
const audienceLabels = { public: '公开副本', review: '内部复核', note: '普通附注' }
const availableRows = computed(() => listRows(kind.value).filter(row => String(row['报告编号'] ?? '') === report.value))
const publicSections = computed(() => eligibleSections(dossier.value))
const pending = computed(() => measurePending(dossier.value, report.value))
const verifications = computed(() =>
  Object.fromEntries(dossier.value.sectionList.map(item => [item.id, verifySection(item, dossier.value.sectionList)])),
)

function receiptFor(id: string) {
  return dossier.value.receipts.find(receipt => receipt.sectionId === id)
}

watch(kind, () => { source.value = '' })
watch(basis, value => { if (value !== 'field') signature.value = '' })
watch(report, value => {
  dossier.value = readDossier(value)
  source.value = ''
  body.value = ''
  message.value = ''
})

function persist(next: typeof dossier.value, status: string) {
  saveDossier(report.value, next)
  dossier.value = next
  message.value = status
}

function addSection() {
  const row = availableRows.value.find(item => String(item.id) === source.value)
  if (!row) return
  try {
    const before = dossier.value.sectionList.length
    const next = addEvidence(dossier.value, kind.value, row, body.value, audience.value, {
      basis: basis.value,
      signature: signature.value,
      segment: segment.value || null,
    })
    if (next.sectionList.length === before) {
      message.value = '该现场签认已登记，重复回证只记一次。'
      return
    }
    persist(next, '材料已加入复核。')
    body.value = ''
    signature.value = ''
  } catch (error) {
    message.value = error instanceof Error ? error.message : '材料未保存。'
  }
}

function decide(id: string) {
  const use = uses[id] || undefined
  const { dossier: next, verification, receipt } = acceptSection(dossier.value, report.value, id, use)
  if (!verification.ok) {
    message.value = `未受理：${verification.reasons.join(' ')}`
    return
  }
  persist(next, receipt ? `已受理为${useLabels[receipt.use]}（${receipt.scope}），回执可回查。` : decisions.accepted)
}

function reject(id: string) {
  persist(returnSection(dossier.value, id), decisions.returned)
}

function issue() {
  const next = issueEdition(dossier.value)
  persist(next, `第 ${next.sequence} 版已签发。`)
}

function archive(number: number) {
  persist(archiveEdition(dossier.value, number), `第 ${number} 版已归档。`)
}

function download(edition: Edition) {
  const blob = new Blob([publicEditionDocument(report.value, edition)], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `公开证据包-第${edition.number}版.html`
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}
</script>

<style scoped>
.dossier { display: grid; gap: 1rem; }
.evidence-form { display: grid; gap: .6rem; justify-items: start; }
.evidence-form label { display: flex; gap: .6rem; align-items: start; }
.evidence-form textarea { width: min(38rem, 65vw); min-height: 5rem; }
.evidence-card { border: 1px solid #c3c8d2; padding: .8rem; margin: .5rem 0; }
.evidence-card .btn { margin-right: .4rem; }
.verify-box { border-left: 3px solid #3a7d44; padding: .3rem .6rem; margin: .4rem 0; font-size: .9rem; }
.verify-box.failed { border-left-color: #b3362c; }
.verify-box ul { margin: .2rem 0 0 1rem; }
.receipt-line { font-size: .88rem; color: #444; }
</style>
