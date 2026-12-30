/** 編成の入力設定からプランに合うカードとサポート外のパラメータ・上限を求める */
import * as scoreData from '../../data/score'
import * as paramCapData from '../../data/score/paramCap'
import type { ParameterValues, SupportCard } from '../../types/card'
import * as enums from '../../types/enums'
import type { OptimizeInput } from '../../types/unitOptimizer'

/**
 * 自動編成で使えるプランの全カードを返し、WorkerやWASMに他プラン専用のカードを送らずに済むようにする
 *
 * @param input - 編成のプランとユーザー追加分を含むカードマスタ
 * @returns もとの順序を保った対象プランとフリーのカード
 */
export function getOptimizerPlanCards(input: OptimizeInput): SupportCard[] {
  return input.allCards.filter((card) => card.plan === input.settings.plan || card.plan === enums.PlanType.Free)
}

/** Rustへ渡すユニット評価用の導出値 */
interface UnitScoringContext {
  /** 各カードの加点とパラメータボーナスを加える前の値 */
  nonSupportParams: ParameterValues
  /** 各属性の最終値に適用する上限。nullなら制限しない */
  paramCap: number | null
}

/**
 * 手動編成と自動探索で共通の初期値・授業・試験などの上昇分を集計する
 *
 * @param input - シナリオ、難易度、スケジュールと編成の初期設定
 * @returns サポート以外で得る3属性の値とシナリオに応じた上限
 */
export function createUnitScoringContext(input: OptimizeInput): UnitScoringContext {
  const { settings, scoreSettings } = input
  const { scenario, difficulty, scheduleSelections, useCustomMode } = scoreSettings
  const spLesson = scoreData.getSpLessonTotal(scenario, difficulty, scheduleSelections, scoreSettings.hifLessonSplitSub)
  // 手動入力では上昇量を指定済みのため、スケジュールの授業・試験を重ねて加算しない
  const classes = useCustomMode ? undefined : scoreData.getClassParameterTotal(scenario, difficulty, scheduleSelections)
  const exams = useCustomMode
    ? undefined
    : scenario === enums.ScenarioType.Hif
      ? scoreData.getHifExamTotalData(scoreSettings.hifExamRatios)
      : scoreData.getExamTotalData(scenario, difficulty)
  const nonSupportParams: ParameterValues = { vocal: 0, dance: 0, visual: 0 }
  for (const key of Object.values(enums.ParameterType)) {
    const initial = settings.initialParams[key] + spLesson[key]
    nonSupportParams[key] =
      classes && exams
        ? initial + classes[key] + exams[key]
        : initial +
          scoreSettings.parameterBonusBase[key] +
          (scoreSettings.customClassBonus[key] + scoreSettings.customNonBonusGain[key])
  }
  return {
    nonSupportParams,
    paramCap: paramCapData.resolveParamCap(scenario, difficulty, settings.paramCapOverride),
  }
}
