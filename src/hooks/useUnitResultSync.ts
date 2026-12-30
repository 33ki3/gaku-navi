/** 編成や採点条件の変更を検出し、表示中のメンバーだけを再計算する */
import { useEffect, useMemo, useRef } from 'react'
import * as constant from '../constant'
import type { EvaluateUnitCards, UnitResult } from '../types/unit'
import type { OptimizeInput } from '../types/unitOptimizer'
import { isSameDomainValue } from '../utils/domainRevision'
import { isUnitResultSynchronized } from '../utils/unitSelectedCards'

interface UnitResultSyncParams {
  /** 自動編成・手動採点で共有する最新の計算条件 */
  input: OptimizeInput
  /** 表示中または保存済みの計算結果 */
  result: UnitResult | null
  /** メンバーを省略した場合は現在の選択を採点する */
  evaluateCards: EvaluateUnitCards
}

// 編成外のカードや固定4凸・レンタルの所持凸数は、表示中の点数には影響しない
function needsRescore(before: OptimizeInput, next: OptimizeInput, result: UnitResult): boolean {
  const { initialParams, paramBonusPercent, paramCapOverride } = next.settings
  return (
    before.scoreSettings !== next.scoreSettings ||
    before.settings.paramCapOverride !== paramCapOverride ||
    !isSameDomainValue(before.settings.initialParams, initialParams) ||
    !isSameDomainValue(before.settings.paramBonusPercent, paramBonusPercent) ||
    result.members.some(
      ({ card: { name }, isRental }) =>
        before.cardByName.get(name) !== next.cardByName.get(name) ||
        (!isRental && !next.scoreSettings.useFixedUncap && before.cardUncaps[name] !== next.cardUncaps[name]) ||
        !isSameDomainValue(before.cardCountCustom?.[name], next.cardCountCustom?.[name]),
    )
  )
}

/**
 * 手動で選択が変わったときは古い結果の再採点よりも新しいメンバーを優先する
 *
 * @param params - 編成パネルの入力・表示結果・手動採点処理
 * @returns 回数調整されているサポート名の集合
 */
export function useUnitResultSync({ input, result, evaluateCards }: UnitResultSyncParams): Set<string> {
  const previous = useRef<OptimizeInput | null>(null)
  useEffect(() => {
    const before = previous.current
    if (before === input) return
    previous.current = input
    const { selectedCards, rentalCardName } = input.settings
    if (before?.settings.selectedCards !== selectedCards || before.settings.rentalCardName !== rentalCardName) {
      const count = selectedCards.filter((name) => name !== null).length
      if (
        count > 0 &&
        count <= constant.UNIT_SIZE &&
        !isUnitResultSynchronized(result, selectedCards, rentalCardName)
      ) {
        evaluateCards()
        return
      }
    }

    // 再表示したときには、保存済みの結果も最新の設定で一度だけ採点する
    if (result && (!before || needsRescore(before, input, result))) evaluateCards(result.members)
  }, [input, result, evaluateCards])

  return useMemo(() => new Set(Object.keys(input.cardCountCustom ?? {})), [input.cardCountCustom])
}
