/** 手動で選んだカードか、現在の結果のメンバーを最新の設定で採点する */
import { type Dispatch, type SetStateAction, useCallback } from 'react'

import type { EvaluateUnitCards, UnitResult } from '../types/unit'
import type { OptimizeInput } from '../types/unitOptimizer'
import { saveUnitResult } from '../utils/unitResultStorage'
import { runManualUnitWasm } from '../utils/unitOptimizer/unitOptimizerWasm'

/**
 * 選択変更と点数設定変更のどちらも、描画後の同期処理で一度だけ採点する
 *
 * @param input - 自動編成と共通の採点条件
 * @param setResult - 評価後の結果を画面に反映する処理
 * @param setHasCalculated - 初回の手動採点が済んだことを記録する処理
 * @returns 指定したメンバー、または現在選択しているカードを採点する関数
 */
export function useUnitManualEvaluation(
  input: OptimizeInput,
  setResult: Dispatch<SetStateAction<UnitResult | null>>,
  setHasCalculated: Dispatch<SetStateAction<boolean>>,
) {
  return useCallback<EvaluateUnitCards>(
    (members) => {
      // 再採点時は表示中の並びに依存せず、保存結果のメンバーとレンタルを維持する
      const settings = members
        ? {
            ...input.settings,
            selectedCards: members.map((member) => member.card.name),
            rentalCardName: members.find((member) => member.isRental)?.card.name ?? null,
          }
        : input.settings
      const updated = runManualUnitWasm({ ...input, settings })
      if (members && !updated) return
      setResult(updated)
      if (!members) setHasCalculated(true)
      if (updated) saveUnitResult(updated)
    },
    [input, setResult, setHasCalculated],
  )
}
