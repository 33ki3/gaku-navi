/** ランダム検証を増やしても集計に漏れがなく、失敗したケースを先に確認できることを検証する */
import { describe, expect, it } from 'vitest'
import { renderReport } from '../../../scripts/cpSatSummary'

function cases() {
  return Array.from({ length: 150 }, (_, index) => ({
    kind: 'randomized',
    round: Math.floor((index % 30) / 3) + 1,
    scenario: 'HIF',
    variant: `テスト条件${index + 1}番`,
    plan: 'Logic',
    status: 'optimal',
    candidateScore: 100,
    optimalScore: 100,
    randomizedSettingsSeed: `test-${Math.floor((index % 30) / 3) + 1}`,
  }))
}

describe('CP-SATの表示件数', () => {
  it('全件が最適なら各シャードから最初の3プランを表示し、共通設定も1組だけ出す', () => {
    const profiles = Array.from({ length: 10 }, (_, index) => ({ round: index + 1, settingsSeed: `test-${index + 1}` }))
    const markdown = renderReport(5, cases(), profiles, true)
    expect(markdown).toContain('✅ 最適 150件')
    expect(markdown).toContain('全150件中15件を表示。以降135件を省略しました。')
    for (const index of [1, 31, 61, 91, 121]) expect(markdown).toContain(`テスト条件${index}番`)
    expect(markdown).not.toContain('テスト条件4番')
    expect(markdown.match(/共通設定（ランダム条件/g)).toHaveLength(1)
  })

  it('最終シャードでエラーや差分、判定不能が出た場合は正常ケースより優先する', () => {
    const results = cases()
    results[149].status = 'solver_error'
    results[148].status = 'non_optimal'
    results[147].status = 'unknown'
    const markdown = renderReport(5, results, [], false)
    expect(markdown).toContain('テスト条件150番')
    expect(markdown).toContain('テスト条件149番')
    expect(markdown).toContain('テスト条件148番')
    expect(markdown.indexOf('テスト条件150番')).toBeLessThan(markdown.indexOf('テスト条件149番'))
    expect(markdown.indexOf('テスト条件148番')).toBeLessThan(markdown.indexOf('テスト条件1番'))
    expect(markdown).not.toContain('テスト条件123番')
  })

  it('全件エラーでも詳細はランダム15件までにして、固定条件の結果は省略しない', () => {
    const results = cases().map((row) => ({ ...row, status: 'error', message: '検証失敗の詳細' }))
    const markdown = renderReport(5, [...results, { status: 'optimal', variant: '固定対照' }], [], true)
    expect(markdown).toContain('❌ 検証エラー 150件')
    expect(markdown.match(/検証失敗の詳細/g)).toHaveLength(15)
    expect(markdown).toContain('固定対照')
    expect(markdown).toContain('以降135件を省略')
  })
})
