/** 計算観測をbase/headで比較し、seed付き条件をレポートへ残す */
import { describe, expect, it } from 'vitest'
import {
  type CalculationObservation,
  compareCalculationObservations,
  renderCalculationRegressionReport,
} from '../../../scripts/calculationRegression'

function observation(
  id: string,
  score: number,
  options: {
    description?: string
    scenarioHash?: string
    randomProfile?: Record<string, unknown>
    selectedCards?: string[]
    lineup?: CalculationObservation['lineup']
  } = {},
): CalculationObservation {
  return {
    id,
    description: options.description ?? `condition ${id}`,
    scenarioHash: options.scenarioHash ?? 'same-input',
    ...(options.randomProfile ? { semanticInput: { randomProfile: options.randomProfile } } : {}),
    calculation: {
      internal: { totalScore: score, selectedCards: options.selectedCards ?? ['card-a', 'card-b'] },
    },
    ...(options.lineup ? { lineup: options.lineup } : {}),
  }
}

describe('計算回帰レポート', () => {
  it('ランダム条件は入力差分を先に表示し、一致した編成も再現用の設定とともに確認できる', () => {
    const profile = {
      seed: 'run-seed',
      sample: 1,
      plan: 'sense',
      lessonCounts: { vocal: 7, dance: 1, visual: 0 },
      scheduleSelections: { 2: 'vo_lesson' },
      paramBonusPercent: { vocal: 30, dance: 25, visual: 40 },
    }
    const lineup = {
      totalScore: 100,
      members: [
        { name: 'ダンスカード', parameterType: 'dance', uncap: 4, isRental: false, cardScore: 240 },
        { name: 'ボーカルカード', parameterType: 'vocal', uncap: 4, isRental: false, cardScore: 210 },
      ],
    }
    const results = (changed: boolean) =>
      new Map([
        ['optimization-random-01', observation('optimization-random-01', 100, { randomProfile: profile, lineup })],
        [
          'optimization-random-02',
          observation('optimization-random-02', 100, {
            randomProfile: { ...profile, sample: 2 },
            lineup,
            scenarioHash: changed ? 'updated-input' : 'original-input',
          }),
        ],
      ])
    const meta = { seed: 'run-seed', baseStatus: 'success', headStatus: 'success' }
    const unchanged = renderCalculationRegressionReport(
      compareCalculationObservations(results(false), results(false), meta),
    )
    expect(unchanged).toContain('ランダム条件（比較 2件 / 差分 0件 / 計算エラー 0件 / 比較元なし 0件 / 削除 0件）')
    expect(unchanged).toContain('ボーカルカード')
    expect(unchanged).toContain('再現用プロフィール')

    const report = compareCalculationObservations(results(false), results(true), meta)
    const markdown = renderCalculationRegressionReport(report)
    expect(report.changes).toHaveLength(1)
    expect(markdown).toContain('run-seed')
    expect(markdown).toContain('ランダム条件（比較 2件 / 差分 1件 / 計算エラー 0件 / 比較元なし 0件 / 削除 0件）')
    expect(markdown).toContain('ランダム条件2')
    expect(markdown.indexOf('ランダム条件2')).toBeLessThan(markdown.indexOf('ランダム条件1'))
    expect(markdown).toContain('⚠️ 入力差分')
    expect(markdown).toContain('変更前後共通の最適編成')
    expect(markdown).toContain('| タイプ | カード | 凸数 | カード点（連携・パラボ込み） |')
    expect(markdown).not.toContain('うちパラボ')
    expect(markdown).toContain('| Vo | ボーカルカード | 4凸 | 210 |')
    expect(markdown).toContain('|  | カード点合計 |  | 450 |')
    expect(markdown).toContain('|  | 総合点 |  | 100 |')
    expect(markdown).toContain('条件設定:')
    expect(markdown).toContain('レッスン配分 Vo7・Da1')
    expect(markdown).toContain('パラメータボーナス Vo 30%・Da 25%・Vi 40%')
    expect(markdown).toContain('"scheduleSelections"')
    expect(markdown).toContain('<summary>再現用プロフィール（JSON）</summary>')
  })

  it.each([0, 1, 300])('300件中エラーが%d件でも、エラー、差分、一致の順で30件まで表示する', (errors) => {
    const base = new Map<string, CalculationObservation>()
    const head = new Map<string, CalculationObservation>()
    for (let i = 1; i <= 300; i++) {
      const id = `optimization-random-${String(i).padStart(3, '0')}`
      base.set(id, observation(id, 100))
      if (i > 300 - errors) head.set(id, { ...observation(id, 100), error: 'テスト用エラー' })
      else head.set(id, observation(id, i === 299 ? 200 : 100))
    }
    const report = compareCalculationObservations(base, head, {
      seed: 'run',
      baseStatus: 'success',
      headStatus: errors ? 'failure' : 'success',
    })
    const markdown = renderCalculationRegressionReport(report)
    expect(report.failures).toHaveLength(errors)
    expect(markdown).toContain('全300件中30件を表示。以降270件を省略しました。')
    expect(markdown.match(/<summary>condition optimization-random-/g)).toHaveLength(30)
    expect(markdown.match(/テスト用エラー/g) ?? []).toHaveLength(Math.min(errors, 30))
    if (errors === 1)
      expect(markdown.indexOf('optimization-random-300')).toBeLessThan(markdown.indexOf('optimization-random-299'))
    if (errors < 300) {
      expect(markdown).toContain('⚠️ 計算差分')
      expect(markdown.indexOf('optimization-random-299')).toBeLessThan(markdown.indexOf('optimization-random-001'))
    }
    expect(markdown).not.toContain('比較した計算結果に差分はありません')
  })

  it('計算値の差分と入力条件の変更を別々に記録する', () => {
    const base = new Map([['optimization-random-01', observation('optimization-random-01', 100)]])
    const head = new Map([
      ['optimization-random-01', observation('optimization-random-01', 125, { scenarioHash: 'changed-input' })],
    ])

    const report = compareCalculationObservations(base, head, {
      seed: 'run-seed',
      baseStatus: 'success',
      headStatus: 'success',
    })

    expect(report.changes[0]).toMatchObject({
      id: 'optimization-random-01',
      inputChanged: true,
      baseScore: 100,
      headScore: 125,
    })
    expect(report.changes[0]?.changes).toContainEqual({
      path: 'totalScore',
      before: 100,
      after: 125,
      delta: 25,
    })
  })

  it('base/headに追加・削除された条件数を報告する', () => {
    const report = compareCalculationObservations(
      new Map([
        ['removed', observation('removed', 10)],
        ['shared', observation('shared', 20)],
      ]),
      new Map([
        ['added', observation('added', 30)],
        ['shared', observation('shared', 20)],
      ]),
      { seed: 'run-seed', baseStatus: 'success', headStatus: 'success' },
    )

    expect(report.newScenarioIds).toEqual(['added'])
    expect(report.newScenarioResults).toMatchObject([{ id: 'added', headScore: 30 }])
    expect(report.removedScenarioIds).toEqual(['removed'])
    expect(report.comparedScenarioCount).toBe(1)
    expect(renderCalculationRegressionReport(report)).not.toContain('編成データがありません。')
  })

  it('計算差分とHIF条件のbase/head編成を表示する', () => {
    const id = 'optimization-hif-vo7-da1'
    const baseLineup = {
      totalScore: 100,
      members: [
        { name: 'Base Vo', parameterType: 'vocal', uncap: 2, isRental: false, cardScore: 240 },
        { name: 'Base Da', parameterType: 'dance', uncap: 2, isRental: false, cardScore: 210 },
      ],
    }
    const headLineup = {
      totalScore: 125,
      members: [
        { name: 'Voカード', parameterType: 'vocal', uncap: 4, isRental: false, cardScore: 320 },
        { name: 'Daカード', parameterType: 'dance', uncap: 3, isRental: true, cardScore: 280 },
      ],
    }
    const report = compareCalculationObservations(
      new Map([
        [
          id,
          observation(id, 100, {
            description: 'HIF / Vo7・Da1 / Sense',
            selectedCards: ['Base Vo', 'Base Da'],
            lineup: baseLineup,
          }),
        ],
      ]),
      new Map([
        [
          id,
          observation(id, 125, {
            description: 'HIF / Vo7・Da1 / Sense',
            selectedCards: ['Voカード', 'Daカード'],
            lineup: headLineup,
          }),
        ],
      ]),
      { seed: 'run-seed', baseStatus: 'success', headStatus: 'success' },
    )

    const markdown = renderCalculationRegressionReport(report)

    expect(markdown).toContain('# 計算回帰テスト')
    expect(markdown).toContain('| HIF / Vo7・Da1 | センス |')
    expect(markdown).toContain('最適編成（変更前 / アプリの結果）')
    expect(markdown.match(/カード点（連携・パラボ込み）/g)).toHaveLength(2)
    expect(markdown).toContain('| Vo | Base Vo | 2凸 | 240 |')
    expect(markdown).toContain('最適編成（変更後 / アプリの結果）')
    expect(markdown).toContain('| Vo | Voカード | 4凸 | 320 |')
    expect(markdown).toContain('| Da | Daカード | 3凸（レンタル） | 280 |')
  })

  it('baseにないランダム条件を比較済みとして表示しない', () => {
    const report = compareCalculationObservations(
      new Map(),
      new Map([
        ['optimization-random-01', observation('optimization-random-01', 30, { randomProfile: { seed: 'run-seed' } })],
      ]),
      { seed: 'run-seed', baseStatus: 'success', headStatus: 'success' },
    )

    const markdown = renderCalculationRegressionReport(report)

    expect(report.changes).toHaveLength(0)
    expect(markdown).toContain('ランダム条件（比較 0件 / 差分 0件 / 計算エラー 0件 / 比較元なし 1件 / 削除 0件）')
    expect(markdown).toContain('再現用プロフィール')
    expect(markdown).not.toContain('変更前後の計算結果は一致しました。')
  })
})
