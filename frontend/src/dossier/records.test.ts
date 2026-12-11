// @ts-nocheck
import { beforeEach, describe, expect, it } from 'vitest'
import { reportContent } from './content'
import { readIntake } from './intake'
import {
  acceptSection,
  addEvidence,
  evidenceKinds,
  measurePending,
  readDossier,
  saveDossier,
  verifySection,
  type Dossier,
} from './records'

const store = new Map<string, string>()
beforeEach(() => {
  store.clear()
  if (typeof globalThis !== 'undefined') {
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
      configurable: true,
    })
  }
  if (!globalThis.crypto?.randomUUID) {
    Object.defineProperty(globalThis, 'crypto', { value: { randomUUID: () => `id-${store.size}-${Math.random()}` }, configurable: true })
  }
})

const row = { id: 701, status: '拟稿', pending: true, abnormal: false, 报告编号: 'REPO-0001', 措施内容: '恢复通道供电', 执行期限: '2026-09-19', 指标名称: '通道可用率', 当前数值: '76%', 当前状态: '待现场确认', 复核意见: '需复核', 复核日期: '2026-09-13' }

function blank(): Dossier {
  return { sectionList: [], editions: [], sequence: 0, receipts: [] }
}

function add(dossier: Dossier, body: string, meta = {}) {
  return addEvidence(dossier, 'measure', row, body, 'review', meta)
}

describe('普通附注只保留字句', () => {
  it('附注渲染丢弃标签但保留文字', () => {
    const fragment = reportContent('<p>整条通道<strong>已恢复</strong>，东段<em>先行</em>。</p>', 'note')
    expect(fragment.textContent).toBe('整条通道已恢复，东段先行。')
    expect(fragment.querySelector?.('p')).toBeFalsy()
  })

  it('内阅保留引文、段落与重点', () => {
    const fragment = reportContent('<p>整条通道<strong>已恢复</strong></p><p>东段先行</p>', 'review')
    expect(fragment.querySelectorAll('p').length).toBe(2)
    expect(fragment.querySelector('strong')?.textContent).toBe('已恢复')
  })
})

describe('复核用途核验', () => {
  it('只有背景引文的措施材料不能确认', () => {
    const dossier = add(blank(), '<blockquote>整条通道已恢复</blockquote>', { basis: 'transcript' })
    const section = dossier.sectionList[0]
    const check = verifySection(section, dossier.sectionList)
    expect(check.ok).toBe(false)
    expect(check.reasons.join('')).toContain('转述')

    const accepted = acceptSection(dossier, 'REPO-0001', section.id)
    expect(accepted.verification.ok).toBe(false)
    expect(accepted.dossier.sectionList[0].decision).toBe('pending')
    expect(accepted.dossier.receipts.length).toBe(0)
  })

  it('来件里只有背景引文的措施材料即使提交也无法受理', () => {
    const intake = readIntake(JSON.stringify({
      report: 'REPO-0001', carrier: 'IN-0912',
      items: [{ kind: 'measure', source: 701, audience: 'review', body: '<blockquote>整条通道恢复</blockquote>' }],
    }))
    let dossier = blank()
    dossier = addEvidence(dossier, intake.items[0].kind, row, intake.items[0].body, intake.items[0].audience, intake.items[0])
    const section = dossier.sectionList[0]
    expect(acceptSection(dossier, 'REPO-0001', section.id).verification.ok).toBe(false)
  })

  it('现场证明须带签认并载明段落', () => {
    const unsigned = add(blank(), '<p>东段已恢复</p>', { basis: 'transcript', segment: 'east' })
    expect(verifySection(unsigned.sectionList[0], unsigned.sectionList).ok).toBe(false)

    const whole = add(blank(), '<p>东段已恢复</p>', { basis: 'field', signature: 'SG-1', segment: 'east' })
    const whole2 = { ...whole, sectionList: [{ ...whole.sectionList[0], segment: 'all' }] }
    expect(verifySection(whole2.sectionList[0], whole2.sectionList).ok).toBe(false)
  })
})

describe('东段回证补齐与独立复测', () => {
  function fieldDossier(segment = 'east', signature = 'SG-EAST-1') {
    return add(blank(), '<p>东段<strong>已恢复</strong>，现场签认在册。</p>', { basis: 'field', signature, segment })
  }

  it('补实原落实时东段待办可凭回证核掉，西段仍待核', () => {
    const dossier = fieldDossier()
    const section = dossier.sectionList[0]
    const result = acceptSection(dossier, 'REPO-0001', section.id, 'original')
    expect(result.verification.ok).toBe(true)
    expect(result.receipt?.use).toBe('original')
    expect(result.receipt?.quote).toContain('东段已恢复')

    const pending = measurePending(result.dossier, 'REPO-0001')
    expect(pending.tasks.find(task => task.key === 'original-east').state).toBe('已结案')
    expect(pending.tasks.find(task => task.key === 'original-west').state).toBe('待现场证明')
    expect(pending.westPending).toBe(true)
    expect(pending.originalSettled).toBe(false)
    expect(pending.note).toContain('西段')
  })

  it('独立复测用自己的有效回执，原落实东段仍要追现场证明', () => {
    const dossier = fieldDossier('east', 'SG-RETEST-1')
    const section = dossier.sectionList[0]
    const result = acceptSection(dossier, 'REPO-0001', section.id, 'retest')
    expect(result.receipt?.use).toBe('retest')

    const pending = measurePending(result.dossier, 'REPO-0001')
    expect(pending.tasks.find(task => task.key === 'retest').state).toBe('已结案')
    expect(pending.tasks.find(task => task.key === 'original-east').state).toBe('待现场证明')
    expect(pending.note).toContain('西段')
  })

  it('未选定用途不能受理', () => {
    const dossier = fieldDossier()
    const section = dossier.sectionList[0]
    const result = acceptSection(dossier, 'REPO-0001', section.id)
    expect(result.verification.ok).toBe(false)
    expect(result.dossier.sectionList[0].decision).toBe('pending')
  })

  it('同一次现场签认只能承担一次结案', () => {
    const first = add(blank(), '<p>东段已恢复</p>', { basis: 'field', signature: 'SG-ONE', segment: 'east' })
    const accepted = acceptSection(first, 'REPO-0001', first.sectionList[0].id, 'original').dossier
    const second = add(accepted, '<p>同一现场另一笔办理</p>', { basis: 'field', signature: 'SG-ONE', segment: 'east' })
    expect(second.sectionList.length).toBe(1)
    expect(second.receipts.length).toBe(1)
  })

  it('西段签认只结西段，不算整条通道', () => {
    const dossier = add(blank(), '<p>西段已恢复</p>', { basis: 'field', signature: 'SG-WEST-1', segment: 'west' })
    const result = acceptSection(dossier, 'REPO-0001', dossier.sectionList[0].id, 'original')
    const pending = measurePending(result.dossier, 'REPO-0001')
    expect(pending.tasks.find(task => task.key === 'original-west').state).toBe('已结案')
    expect(pending.tasks.find(task => task.key === 'original-east').state).toBe('待现场证明')
    expect(pending.originalSettled).toBe(false)
  })
})

describe('同文材料与重复回证', () => {
  it('同文材料不能统一标为现场核验', () => {
    const dossier = add(blank(), '<p>整条通道已恢复</p>', { basis: 'field', signature: 'SG-A', segment: 'east' })
    const same = add(dossier, '<p>整条通道已恢复</p><p></p>', { basis: 'field', signature: 'SG-B', segment: 'east' })
    expect(same.sectionList.length).toBe(2)
    expect(same.sectionList[1].basis).toBe('field')
  })

  it('重复提交同一现场回证只记一次', () => {
    const once = add(blank(), '<p>东段已恢复</p>', { basis: 'field', signature: 'SG-REPEAT', segment: 'east' })
    const twice = add(once, '<p>东段已恢复（重复回证）</p>', { basis: 'field', signature: 'SG-REPEAT', segment: 'east' })
    expect(twice.sectionList.length).toBe(1)
  })

  it('重复登记同文转述只记一次，西段仍待核', () => {
    const once = add(blank(), '<p>整条通道已恢复</p>', { basis: 'transcript' })
    const twice = add(once, '<p>整条通道已恢复</p>', { basis: 'transcript' })
    expect(twice.sectionList.length).toBe(1)
    expect(measurePending(twice).westPending).toBe(true)
  })
})

describe('回执回查', () => {
  it('受理回执记录本次采用的原话、范围与条件', () => {
    const dossier = add(blank(), '<p>东段<strong>已恢复</strong></p>', { basis: 'field', signature: 'SG-Q', segment: 'east' })
    const result = acceptSection(dossier, 'REPO-0001', dossier.sectionList[0].id, 'original')
    const receipt = result.receipt!
    expect(receipt.quote).toBe('东段已恢复')
    expect(receipt.scope).toBe('东段')
    expect(receipt.basis).toBe('field')
    expect(receipt.signature).toBe('SG-Q')
    expect(receipt.conditions.length).toBeGreaterThan(0)
    expect(receipt.report).toBe('REPO-0001')
  })

  it('受理结果回写后持久化，重进可看到待办与回执', () => {
    const dossier = add(blank(), '<p>东段已恢复</p>', { basis: 'field', signature: 'SG-P', segment: 'east' })
    const result = acceptSection(dossier, 'REPO-0001', dossier.sectionList[0].id, 'original')
    saveDossier('REPO-0001', result.dossier)
    const reloaded = readDossier('REPO-0001')
    expect(reloaded.receipts.length).toBe(1)
    expect(measurePending(reloaded, 'REPO-0001').tasks.find(task => task.key === 'original-east').state).toBe('已结案')
    expect(measurePending(reloaded, 'REPO-0001').westPending).toBe(true)
  })

  it('已有的非措施材料不参与现场凭据采信', () => {
    const dossier = addEvidence(blank(), 'indicator', row, '<p>备用率 76%</p>', 'review')
    expect(verifySection(dossier.sectionList[0], dossier.sectionList).ok).toBe(true)
    expect(dossier.sectionList[0].decision).toBe('pending')
  })
})

describe('证据类型', () => {
  it('处置措施仍是可采信的证据类型', () => {
    expect(evidenceKinds.measure.label).toBe('处置措施')
  })
})
