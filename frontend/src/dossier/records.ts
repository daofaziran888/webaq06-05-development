import type { EntryRow } from '@/data/types'
import { hasReportContent, reportContent } from './content'

export const evidenceKinds = {
  indicator: { label: '指标采集', title: '指标名称', detail: '当前数值' },
  alert: { label: '预警信号', title: '指标名称', detail: '当前状态' },
  measure: { label: '处置措施', title: '措施内容', detail: '执行期限' },
  review: { label: '复核结论', title: '复核意见', detail: '复核日期' },
  stress: { label: '压力测试', title: '测试场景', detail: '模拟结果' },
  history: { label: '历史追溯', title: '追溯期间', detail: '数据快照' },
  track: { label: '跟踪整改', title: '整改事项', detail: '当前进展' },
  handover: { label: '任务交接', title: '接手分析师', detail: '交接编号' },
} as const

export type EvidenceKind = keyof typeof evidenceKinds
export type SectionAudience = 'public' | 'review' | 'note'
export type EvidenceBasis = 'field' | 'transcript'
export type EvidenceSegment = 'east' | 'west' | 'all'
export type SectionUse = 'original' | 'retest'

export type Section = {
  id: string
  kind: EvidenceKind
  source: number
  title: string
  body: string
  audience: SectionAudience
  decision: 'pending' | 'accepted' | 'returned'
  basis: EvidenceBasis
  signature: string
  segment: EvidenceSegment | null
  use: SectionUse | null
  quote: string
}

/** 受理回执：记下本次采用的原话、用途、范围与适用条件，可随时回查。 */
export type Receipt = {
  id: string
  sectionId: string
  report: string
  quote: string
  basis: EvidenceBasis
  signature: string
  segment: EvidenceSegment
  use: SectionUse
  scope: string
  conditions: string[]
}

export type Edition = { number: number; sections: Section[]; state: 'issued' | 'archived' }
export type Dossier = {
  sectionList: Section[]
  editions: Edition[]
  sequence: number
  receipts: Receipt[]
}

export type ReviewVerification = {
  ok: boolean
  basis: EvidenceBasis
  purposes: SectionUse[]
  scope: string
  reasons: string[]
  conditions: string[]
  quote: string
  signature: string
  segment: EvidenceSegment | null
}

export type PendingTask = {
  key: 'original-east' | 'original-west' | 'retest'
  label: string
  segment: EvidenceSegment
  use: SectionUse
  state: '已结案' | '待现场证明' | '待核'
  receipt?: Receipt
  note: string
}

export type MeasurePending = {
  report: string
  tasks: PendingTask[]
  receipts: Receipt[]
  westPending: boolean
  originalSettled: boolean
  allSettled: boolean
  note: string
}

export const segmentLabels: Record<EvidenceSegment, string> = { east: '东段', west: '西段', all: '整条通道' }
export const basisLabels: Record<EvidenceBasis, string> = { field: '现场证明', transcript: '转述' }
export const useLabels: Record<SectionUse, string> = { original: '补实原落实', retest: '独立复测' }

const key = 'risk-report-desk:dossiers'

export function plainText(markup: string): string {
  return reportContent(markup, 'note').textContent ?? ''
}

function normalized(markup: string): string {
  return plainText(markup).replace(/\s+/gu, '')
}

/** 回执回查时展示的原话：取材料可见字句，不带标签。 */
export function sectionQuote(section: Section): string {
  return section.quote || plainText(section.body)
}

function baseReasons(section: Section): string[] {
  const reasons: string[] = []
  if (section.basis === 'transcript') {
    reasons.push('材料只是背景引文或转述，不能作为措施落实的现场证明。')
  }
  if (section.segment === 'all') {
    reasons.push('整条通道不能凭一笔签认结案，东段和西段须分别核验，西段仍待现场证明。')
  }
  if (!section.segment) {
    reasons.push('现场凭据须载明适用段落（东段或西段）。')
  }
  return reasons
}

/**
 * 复核用途核验：证据包原先缺的一步。
 *
 * - 措施材料只有背景引文（转述）时不能确认，也不能靠“已确认”按钮绕过。
 * - 现场证明必须带现场签认并载明适用段落，整条通道不能一笔签认。
 * - 转述材料只独立证明所载段落，且不能替代现场证明；西段始终要独立现场证明。
 * - 同文材料不能统一标成现场核验，只能按本次明确选定的用途采用，避免错结其他原任务。
 * - 同一现场签认只能承担一次结案，不能既补实原落实又当独立复测回证。
 */
export function verifySection(section: Section, siblings: Section[] = []): ReviewVerification {
  const quote = sectionQuote(section)
  const basis = section.basis ?? (section.signature ? 'field' : 'transcript')
  const scope = segmentLabels[section.segment ?? 'all'] ?? '未载明'
  const common = { basis, quote, signature: section.signature ?? '', segment: section.segment ?? null }

  if (section.kind !== 'measure') {
    return {
      ...common,
      ok: true,
      purposes: [],
      scope: '不适用',
      reasons: ['非措施落实材料，不参与现场凭据采信。'],
      conditions: [],
    }
  }

  const reasons = baseReasons({ ...section, basis })
  if (reasons.length) {
    return {
      ...common,
      ok: false,
      purposes: [],
      scope,
      reasons,
      conditions: ['补录现场签认', '载明适用段落（东段或西段）', '西段须另行现场核验'],
    }
  }

  if (!section.signature) {
    return {
      ...common,
      ok: false,
      purposes: [],
      scope,
      reasons: ['现场证明须附现场签认编号。'],
      conditions: ['补录现场签认编号', '载明适用段落（东段或西段）'],
    }
  }

  const signatureUsed = siblings.some(other =>
    other.id !== section.id &&
    other.decision === 'accepted' &&
    other.signature &&
    other.signature === section.signature,
  )
  if (signatureUsed) {
    return {
      ...common,
      ok: false,
      purposes: [],
      scope,
      reasons: ['同一次现场签认只能承担一次结案，该签认已用于另一笔办理。'],
      conditions: ['另取现场签认', '已结案办理不再重复采用'],
    }
  }

  const sameText = siblings.some(other => other.id !== section.id && normalized(other.body) === normalized(section.body))
  const conditions = [
    '补实原落实与独立复测二选一，选定后只结对应待办',
    '同一次现场签认只能承担一次结案',
  ]
  if (section.segment === 'east') conditions.push('西段仍要独立现场证明，不能视为已落实')
  if (sameText) conditions.push('与已有材料同文，只按本次选定用途采用，不能统一标为现场核验')
  if (basis === 'transcript') conditions.push('转述只证明所载段落，不能替代现场证明')

  return {
    ...common,
    ok: true,
    purposes: ['original', 'retest'],
    scope,
    reasons: [
      sameText
        ? '现场签认齐备，但材料与已有条目同文，须指定本次用途后采用。'
        : '现场签认齐备，可受理为补实原落实或独立复测之一。',
    ],
    conditions,
  }
}

function readRecords(): Record<string, Dossier> {
  try {
    const records: unknown = JSON.parse(localStorage.getItem(key) ?? '{}')
    if (records && typeof records === 'object' && !Array.isArray(records)) return records as Record<string, Dossier>
  } catch {
    // Unreadable storage is handled as an empty collection.
  }
  return {}
}

function normalizeDossier(dossier: Dossier | undefined): Dossier {
  if (!dossier || !Array.isArray(dossier.sectionList) || !Array.isArray(dossier.editions) || !Number.isSafeInteger(dossier.sequence)) {
    return { sectionList: [], editions: [], sequence: 0, receipts: [] }
  }
  return {
    ...dossier,
    receipts: Array.isArray(dossier.receipts) ? dossier.receipts : [],
    sectionList: dossier.sectionList.map(section => ({
      ...section,
      basis: section.basis ?? (section.signature ? 'field' : 'transcript'),
      signature: section.signature ?? '',
      segment: section.segment ?? null,
      use: section.use ?? null,
      quote: section.quote ?? plainText(section.body),
    })),
  }
}

export function readDossier(report: string): Dossier {
  const records = readRecords()
  const dossier = Object.prototype.hasOwnProperty.call(records, report) ? records[report] : undefined
  return normalizeDossier(dossier)
}

export function allDossiers(): Record<string, Dossier> {
  const records = readRecords()
  const result: Record<string, Dossier> = {}
  for (const report of Object.keys(records)) result[report] = normalizeDossier(records[report])
  return result
}

export function saveDossier(report: string, dossier: Dossier): void {
  const records = readRecords()
  Object.defineProperty(records, report, { value: dossier, enumerable: true, configurable: true })
  localStorage.setItem(key, JSON.stringify(records))
}

export type EvidenceMeta = Partial<Pick<Section, 'basis' | 'signature' | 'segment' | 'use' | 'quote'>>

export function hasSignature(dossier: Dossier, signature: string): boolean {
  return Boolean(signature) && dossier.sectionList.some(section => section.signature === signature)
}

/**
 * 加入复核材料。重复提交同一现场回证只记一次：签认号已在材料里时原样返回。
 */
export function addEvidence(
  dossier: Dossier,
  kind: EvidenceKind,
  row: EntryRow,
  body: string,
  audience: SectionAudience,
  meta: EvidenceMeta = {},
): Dossier {
  if (!hasReportContent(body, 'review')) throw new Error('证据说明需要可见正文。')
  const signature = meta.signature?.trim() ?? ''
  if (hasSignature(dossier, signature)) return dossier
  const fields = evidenceKinds[kind]
  const source = Number(row.id)
  const title = String(row[fields.title] || `记录 ${row.id}`)
  const duplicated = dossier.sectionList.some(section =>
    !section.signature &&
    section.kind === kind &&
    section.source === source &&
    normalized(section.body) === normalized(body),
  )
  if (duplicated) return dossier
  const section: Section = {
    id: crypto.randomUUID(),
    kind,
    source,
    title,
    body,
    audience,
    decision: 'pending',
    basis: meta.basis ?? 'transcript',
    signature,
    segment: meta.segment ?? null,
    use: meta.use ?? null,
    quote: meta.quote ?? plainText(body),
  }
  return { ...dossier, sectionList: [...dossier.sectionList, section] }
}

function failVerification(section: Section | undefined, message: string): ReviewVerification {
  return {
    ok: false,
    basis: section?.basis ?? 'transcript',
    purposes: [],
    scope: section?.segment ? segmentLabels[section.segment] : '未载明',
    reasons: [message],
    conditions: [],
    quote: section ? sectionQuote(section) : '',
    signature: section?.signature ?? '',
    segment: section?.segment ?? null,
  }
}

/**
 * 受理一条材料。措施材料必须现场签认齐备，并明确选定本次用途：
 * 补实原落实或独立复测。选定后只结对应待办，西段仍需现场证明。
 */
export function acceptSection(
  dossier: Dossier,
  report: string,
  id: string,
  use?: SectionUse,
): { dossier: Dossier; verification: ReviewVerification; receipt?: Receipt } {
  const section = dossier.sectionList.find(item => item.id === id)
  if (!section) {
    return { dossier, verification: failVerification(undefined, '没有这条材料。') }
  }
  if (section.decision === 'accepted') {
    const receipt = dossier.receipts.find(item => item.sectionId === id)
    return { dossier, verification: verifySection(section, dossier.sectionList), receipt }
  }
  const verification = verifySection(section, dossier.sectionList)
  if (!verification.ok) return { dossier, verification }
  if (section.kind === 'measure') {
    if (!use || !verification.purposes.includes(use)) {
      return {
        dossier,
        verification: {
          ...verification,
          ok: false,
          reasons: ['须先选定本次采用方式：补实原落实或独立复测。'],
          conditions: ['补实原落实 → 核掉东段待办', '独立复测 → 复测另用自己的有效回执，原落实东段仍要追现场证明', ...verification.conditions],
        },
      }
    }
    const receiptInUse = dossier.receipts.find(item => item.signature && item.signature === section.signature)
    if (receiptInUse) {
      return { dossier, verification: failVerification(section, '同一次现场签认只能承担一次结案。') }
    }
    const receipt: Receipt = {
      id: crypto.randomUUID(),
      sectionId: section.id,
      report,
      quote: sectionQuote(section),
      basis: section.basis,
      signature: section.signature,
      segment: section.segment as EvidenceSegment,
      use,
      scope: segmentLabels[section.segment as EvidenceSegment],
      conditions: verification.conditions,
    }
    return {
      dossier: {
        ...dossier,
        sectionList: dossier.sectionList.map(item => item.id === id ? { ...item, decision: 'accepted', use } : item),
        receipts: [...dossier.receipts, receipt],
      },
      verification,
      receipt,
    }
  }
  return {
    dossier: {
      ...dossier,
      sectionList: dossier.sectionList.map(item => item.id === id ? { ...item, decision: 'accepted' } : item),
    },
    verification,
  }
}

export function returnSection(dossier: Dossier, id: string): Dossier {
  return {
    ...dossier,
    sectionList: dossier.sectionList.map(item => item.id === id ? { ...item, decision: 'returned' } : item),
    receipts: dossier.receipts.filter(receipt => receipt.sectionId !== id),
  }
}

/**
 * 受理结果回写到处置措施待办：东段原落实、西段原落实和独立复测各自列示。
 * 西段没有独立现场证明时，原落实整体不能算作已落实。
 */
export function measurePending(dossier: Dossier, report = ''): MeasurePending {
  const receipts = dossier.receipts
  const originalEast = receipts.find(receipt => receipt.use === 'original' && receipt.segment === 'east')
  const originalWest = receipts.find(receipt => receipt.use === 'original' && receipt.segment === 'west')
  const retest = receipts.find(receipt => receipt.use === 'retest')
  const tasks: PendingTask[] = [
    {
      key: 'original-east',
      label: '原落实 · 东段',
      segment: 'east',
      use: 'original',
      state: originalEast ? '已结案' : '待现场证明',
      receipt: originalEast,
      note: originalEast
        ? '已凭现场回执结案。'
        : '值班记录、内阅引文只作转述，不能替代现场证明。',
    },
    {
      key: 'original-west',
      label: '原落实 · 西段',
      segment: 'west',
      use: 'original',
      state: originalWest ? '已结案' : '待现场证明',
      receipt: originalWest,
      note: originalWest ? '已凭西段现场回执结案。' : '西段仍未核验，整条通道不能算已落实。',
    },
    {
      key: 'retest',
      label: '独立复测',
      segment: 'east',
      use: 'retest',
      state: retest ? '已结案' : '待核',
      receipt: retest,
      note: retest
        ? '复测已用自己的有效回执结案，原落实东段仍需现场证明。'
        : '复测待核，回证只能承担一次结案。',
    },
  ]
  const westPending = !originalWest
  const originalSettled = Boolean(originalEast && originalWest)
  const allSettled = originalSettled && Boolean(retest)
  return {
    report,
    tasks,
    receipts,
    westPending,
    originalSettled,
    allSettled,
    note: originalSettled
      ? '原落实东西两段均已现场核验。'
      : '原落实尚未整体结案：西段仍待独立现场证明，不能按整条通道已恢复处理。',
  }
}

export function eligibleSections(dossier: Dossier): Section[] {  return dossier.sectionList.filter(section => section.decision === 'accepted' && section.audience === 'public' && hasReportContent(section.body, 'public'))
}

export function issueEdition(dossier: Dossier): Dossier {
  const sections = eligibleSections(dossier)
  if (!sections.length) throw new Error('没有可签发的公开证据。')
  const number = dossier.sequence + 1
  const edition: Edition = { number, sections: sections.map(section => ({ ...section })), state: 'issued' }
  return { ...dossier, sequence: number, editions: [...dossier.editions, edition] }
}

export function archiveEdition(dossier: Dossier, number: number): Dossier {
  return {
    ...dossier,
    editions: dossier.editions.map(edition => edition.number === number ? { ...edition, state: 'archived' } : edition),
  }
}
