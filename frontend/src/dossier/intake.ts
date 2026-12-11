import { hasReportContent } from './content'
import { evidenceKinds, plainText, type EvidenceBasis, type EvidenceKind, type EvidenceSegment, type Section, type SectionUse } from './records'

export type IntakeItem = {
  kind: EvidenceKind
  source: number
  audience: Section['audience']
  body: string
  basis?: EvidenceBasis
  signature?: string
  segment?: EvidenceSegment
  use?: SectionUse
}
export type Intake = { report: string; carrier: string; items: IntakeItem[] }

const segments: EvidenceSegment[] = ['east', 'west', 'all']
const uses: SectionUse[] = ['original', 'retest']

export function readIntake(raw: string): Intake {
  const value = JSON.parse(raw)
  if (!value || typeof value !== 'object' || typeof value.report !== 'string' || typeof value.carrier !== 'string' || !Array.isArray(value.items)) {
    throw new Error('来件应提供报告编号、来件编号和证据条目。')
  }
  const report = value.report.trim()
  const carrier = value.carrier.trim()
  if (!report || !carrier || value.items.length === 0 || value.items.length > 100) throw new Error('来件缺少编号，或条目数超出 1 至 100 条。')
  const items = value.items.map((entry: Partial<IntakeItem> | null): IntakeItem => {
    if (!entry || !entry.kind || !Object.prototype.hasOwnProperty.call(evidenceKinds, entry.kind) ||
        typeof entry.source !== 'number' || !Number.isSafeInteger(entry.source) || entry.source < 1 ||
        typeof entry.body !== 'string' || entry.body.length > 24000 ||
        (entry.audience !== 'review' && entry.audience !== 'public' && entry.audience !== 'note')) {
      throw new Error('存在无法识别的条目，核对证据类型、来源及使用范围。')
    }
    if (!hasReportContent(entry.body, 'review')) throw new Error('来件含空白证据。')
    if (entry.basis !== undefined && entry.basis !== 'field' && entry.basis !== 'transcript') {
      throw new Error('凭据基础只能是现场证明或转述。')
    }
    if (entry.signature !== undefined && (typeof entry.signature !== 'string' || entry.signature.length > 80)) {
      throw new Error('现场签认编号无法识别。')
    }
    if (entry.segment !== undefined && !segments.includes(entry.segment)) throw new Error('适用段落只能是东段、西段或整条通道。')
    if (entry.use !== undefined && !uses.includes(entry.use)) throw new Error('采用方式只能是补实原落实或独立复测。')
    return {
      kind: entry.kind,
      source: entry.source,
      body: entry.body,
      audience: entry.audience,
      basis: entry.basis ?? (entry.signature ? 'field' : 'transcript'),
      signature: entry.signature?.trim() ?? '',
      segment: entry.segment,
      use: entry.use,
    }
  })
  return { report, carrier, items }
}

/** 登记前预览：标明原话、转述/现场证明与适用段落。 */
export function intakeSummary(item: IntakeItem): string {
  const basis = item.basis ?? (item.signature ? '现场证明' : '转述')
  const segment = item.segment === 'east' ? '东段' : item.segment === 'west' ? '西段' : item.segment === 'all' ? '整条通道' : '未载明段落'
  return `${basis} · ${segment} · ${plainText(item.body).trim()}`
}
