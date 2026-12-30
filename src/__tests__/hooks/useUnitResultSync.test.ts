/** パネルを閉じた間の選択変更と、表示中の編成だけに影響する変更の同期を検証する */
import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import * as data from '../../data'
import { useUnitResultSync } from '../../hooks/useUnitResultSync'
import * as enums from '../../types/enums'
import type { OptimizeInput } from '../../types/unitOptimizer'
import { createDefaultSettings } from '../../utils/scoreSettings'
import { runManualUnitWasm } from '../../utils/unitOptimizer/unitOptimizerWasm'
import { cloneUnitSettings } from '../../utils/unitSimulatorSettings'

function makeProps(index = 0, rental = false) {
  const cards = data.AllCards.slice(0, 2)
  const name = cards[index].name
  const input: OptimizeInput = {
    settings: { ...cloneUnitSettings(), selectedCards: [name], rentalCardName: rental ? name : null },
    allCards: cards,
    cardByName: new Map(cards.map((card) => [card.name, card])),
    scoreSettings: { ...createDefaultSettings(), useFixedUncap: false },
    cardUncaps: {},
    cardCountCustom: {},
    excludedCardNames: [],
  }
  const result = runManualUnitWasm(input)
  if (!result) throw new Error('テスト用の編成がありません')
  return { input, result, evaluateCards: vi.fn() }
}

describe('useUnitResultSync', () => {
  it('点数・凸数・回数調整の一括更新では現在の編成を1回だけ採点する', () => {
    const initialProps = makeProps()
    const { input, result, evaluateCards } = initialProps
    const name = result.members[0].card.name
    const { rerender } = renderHook(useUnitResultSync, { initialProps })
    expect(evaluateCards).toHaveBeenCalledExactlyOnceWith(result.members)
    evaluateCards.mockClear()
    rerender({
      ...initialProps,
      input: {
        ...input,
        scoreSettings: { ...input.scoreSettings, includePItem: !input.scoreSettings.includePItem },
        cardUncaps: { [name]: enums.UncapType.One },
        cardCountCustom: { [name]: { selfTrigger: { [enums.ActionIdType.PDrinkAcquire]: 0 } } },
      },
    })
    expect(evaluateCards).toHaveBeenCalledExactlyOnceWith(result.members)
  })

  it('再マウント時は保存設定に追加されたカードを含む編成を一度だけ採点する', () => {
    const initialProps = makeProps()
    const { input, evaluateCards } = initialProps
    input.settings.selectedCards = input.allCards.map((card) => card.name)
    renderHook(useUnitResultSync, { initialProps })
    expect(evaluateCards).toHaveBeenCalledExactlyOnceWith()
  })

  it('最適化結果と選択が同時に変わったときは再採点せず、手動で戻したときにだけ評価する', () => {
    const initialProps = makeProps()
    const { input, evaluateCards } = initialProps
    const { rerender } = renderHook(useUnitResultSync, { initialProps })
    evaluateCards.mockClear()
    const { result } = makeProps(1)
    const settings = { ...input.settings, selectedCards: [result.members[0].card.name] }
    rerender({ ...initialProps, result, input: { ...input, settings } })
    expect(evaluateCards).not.toHaveBeenCalled()
    rerender({ ...initialProps, result })
    expect(evaluateCards).toHaveBeenCalledExactlyOnceWith()
  })

  it('同じカードでもレンタル指定が変わったら選択を再評価する', () => {
    const initialProps = makeProps()
    const { input, evaluateCards } = initialProps
    const { rerender } = renderHook(useUnitResultSync, { initialProps })
    evaluateCards.mockClear()
    const settings = { ...input.settings, rentalCardName: input.allCards[0].name }
    rerender({ ...initialProps, input: { ...input, settings } })
    expect(evaluateCards).toHaveBeenCalledExactlyOnceWith()
  })

  it.each([false, true])('編成外の変更とレンタルの凸数を無視し、対象の回数調整を反映する（レンタル %s）', (rental) => {
    const initialProps = makeProps(0, rental)
    const { input, result, evaluateCards } = initialProps
    const [card, other] = input.allCards
    const { rerender } = renderHook(useUnitResultSync, { initialProps })
    evaluateCards.mockClear()
    const next = {
      ...input,
      cardUncaps: { [rental ? card.name : other.name]: enums.UncapType.One },
      cardCountCustom: { [other.name]: { selfTrigger: { [enums.ActionIdType.PDrinkAcquire]: 0 } } },
    }
    rerender({ ...initialProps, input: next })
    expect(evaluateCards).not.toHaveBeenCalled()
    rerender({
      ...initialProps,
      input: { ...next, cardCountCustom: { [card.name]: next.cardCountCustom[other.name] } },
    })
    expect(evaluateCards).toHaveBeenCalledExactlyOnceWith(result.members)
  })

  it('固定4凸の所持変更を無視し、外部パラボと上限や初期値の変更は反映する', () => {
    const initialProps = makeProps()
    const { input, result, evaluateCards } = initialProps
    input.scoreSettings.useFixedUncap = true
    const { rerender } = renderHook(useUnitResultSync, { initialProps })
    evaluateCards.mockClear()
    const next = { ...input, cardUncaps: { [input.allCards[0].name]: enums.UncapType.Zero } }
    rerender({ ...initialProps, input: next })
    expect(evaluateCards).not.toHaveBeenCalled()
    let settings = input.settings
    for (const change of [
      { paramCapOverride: 1000 },
      { paramBonusPercent: { ...settings.paramBonusPercent, vocal: 5 } },
      { initialParams: { ...settings.initialParams, visual: 88 } },
    ]) {
      settings = { ...settings, ...change }
      rerender({ ...initialProps, input: { ...next, settings } })
      expect(evaluateCards).toHaveBeenCalledExactlyOnceWith(result.members)
      evaluateCards.mockClear()
    }
  })
})
