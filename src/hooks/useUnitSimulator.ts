/**
 * 最適編成の設定・実行・結果を統合する公開フック
 *
 * 永続化、手動評価、総当たり実行、設定同期は責務別フックと
 * 計算処理は別ファイルにまとめ、このファイルでは画面向けの状態と操作を組み立てる
 */
import { useCallback, useMemo, useState } from 'react'

import type { CardCountCustom, ScoreSettings, SupportCard } from '../types/card'
import type { UncapType } from '../types/enums'
import type { EvaluateUnitCards, ExhaustiveProgress, UnitResult, UnitSimulatorSettings } from '../types/unit'
import type { OptimizeInput } from '../types/unitOptimizer'
import { getUnitSlotCards } from '../utils/unitCardSelection'
import { loadUnitResult, saveUnitResult } from '../utils/unitResultStorage'
import { useUnitExhaustiveOptimizer } from './useUnitExhaustiveOptimizer'
import { useUnitManualEvaluation } from './useUnitManualEvaluation'
import type { UnitSimulatorSettingsState } from './useUnitSimulatorSettingsState'

/** useUnitSimulator の戻り値 */
interface UseUnitSimulatorReturn {
  settings: UnitSimulatorSettings
  setSettings: (next: UnitSimulatorSettings) => void
  optimizeRemaining: () => void
  cancelOptimize: () => void
  input: OptimizeInput
  evaluateCards: EvaluateUnitCards
  isCalculating: boolean
  result: UnitResult | null
  hasCalculated: boolean
  noCandidates: boolean
  exhaustiveProgress: ExhaustiveProgress | null
}

/**
 * 最適編成の状態と操作を管理する
 *
 * @param allCards - ユーザー追加分を含む全サポート
 * @param cardByName - サポート名とカードの対応表
 * @param scoreSettings - 現在の点数設定
 * @param unitSettingsState - アプリで共有する最適編成設定を保持・更新する状態と操作
 * @param cardUncaps - 現在のサポート凸数
 * @param cardCountCustom - 現在のサポート別回数調整
 * @returns 設定、計算結果、手動計算と総当たり最適化の操作
 */
export function useUnitSimulator(
  allCards: SupportCard[],
  cardByName: Map<string, SupportCard>,
  scoreSettings: ScoreSettings,
  unitSettingsState: UnitSimulatorSettingsState,
  cardUncaps: Record<string, UncapType>,
  cardCountCustom: CardCountCustom,
): UseUnitSimulatorReturn {
  const { settings, setSettings, settingsRef } = unitSettingsState
  const [cachedResult] = useState(() => loadUnitResult(cardByName))
  const [result, setResult] = useState<UnitResult | null>(cachedResult.result)
  const [hasCalculated, setHasCalculated] = useState(cachedResult.hasCalculated)
  const [isCalculating, setIsCalculating] = useState(false)

  // 事前計算、実行ボタン、手動編成で同じ入力を参照する
  const input = useMemo<OptimizeInput>(
    () => ({
      settings,
      scoreSettings,
      cardUncaps,
      cardCountCustom,
      allCards,
      cardByName,
      excludedCardNames: settings.ignoreCardExclusions ? [] : settings.excludedCardNames,
    }),
    [settings, allCards, cardByName, scoreSettings, cardUncaps, cardCountCustom],
  )

  const applyOptimizedResult = useCallback(
    (optimized: UnitResult) => {
      saveUnitResult(optimized)
      // 最適化結果を通常5枠・レンタル1枠へ配置し、固定一覧はそのまま保持する
      const current = settingsRef.current
      const nextSettings = {
        ...current,
        selectedCards: optimized.members.map((member) => member.card.name),
        rentalCardName: optimized.members.find((member) => member.isRental)?.card.name ?? null,
      }
      const selectedCards = getUnitSlotCards(nextSettings)
      // 結果は再保存しても、6枠の並びとレンタルが同じなら設定の更新は不要
      if (
        current.rentalCardName !== nextSettings.rentalCardName ||
        current.selectedCards.length !== selectedCards.length ||
        selectedCards.some((name, i) => current.selectedCards[i] !== name)
      ) {
        setSettings({ ...nextSettings, selectedCards })
      }
    },
    [setSettings, settingsRef],
  )

  const evaluateCards = useUnitManualEvaluation(input, setResult, setHasCalculated)
  const exhaustiveState = useUnitExhaustiveOptimizer({
    input,
    applyOptimizedResult,
    setResult,
    setHasCalculated,
    setIsCalculating,
  })

  return { settings, setSettings, input, evaluateCards, ...exhaustiveState, isCalculating, result, hasCalculated }
}
