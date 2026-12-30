/**
 * サポート全体のスコア計算
 *
 * 画面や保存領域を参照せず、受け取った設定とカードデータだけで
 * カード単体・全カードの計算入力を組み立てる
 */
import * as constant from '../../constant'
import * as data from '../../data/score'
import type { CardScoreCalculationContext } from '../../types/calculation'
import type {
  CardCalculationResult,
  CardCountCustom,
  CardCustomData,
  ScoreSettings,
  SupportCard,
} from '../../types/card'
import type { UncapType } from '../../types/enums'
import * as enums from '../../types/enums'
import { isSameDomainValue } from '../domainRevision'
import { mergeScheduleCounts, resolveScoreSettingsDifficulty } from '../scoreSettings'
import { type CardListEntry, type CardListScores, prepareCardListWasm } from './cardListWasm'
import { resolveParameterBonusRows } from './parameterBonus'

/** 採点時に参照するサポート名ごとの凸数 */
type CardUncaps = Readonly<Record<string, UncapType>>

/** 全カードのスコア計算へ渡す入力 */
interface CardScoreCalculationInput {
  /** ユーザー追加分を含む全サポート */
  allCards: readonly SupportCard[]
  /** 既存の計算入力との互換用。採点順はallCardsから決める */
  cardByName?: ReadonlyMap<string, SupportCard>
  /** 現在の点数設定 */
  scoreSettings: ScoreSettings
  /** サポート名 → 凸数 */
  cardUncaps: CardUncaps
  /** サポート名 → 回数調整 */
  cardCountCustom?: CardCountCustom
  /** 点数設定から導出済みの共有入力。省略時は点数設定から作る */
  calculationContext?: CardScoreCalculationContext
  /** 点数設定が同じ間は再利用する既定凸の計算結果 */
  baseResults?: ReadonlyMap<string, CardCalculationResult>
}

/** 全カードのスコア計算結果 */
interface CardScoreCalculationOutput {
  /** サポート名 → 計算の内訳 */
  cardResults: Map<string, CardCalculationResult>
  /** サポート名 → 合計スコア */
  cardScores: Map<string, number>
}

/**
 * 点数設定から、カード計算で共有する入力を導出する
 *
 * スケジュールの解決や試験後Pアイテムの合算をここへ集め、
 * 画面の計算と単体・全カード計算で同じ入力を使えるようにする
 *
 * @param scoreSettings - 現在の点数設定
 * @returns カード計算で共有する導出値
 */
export function createCardScoreCalculationContext(scoreSettings: ScoreSettings): CardScoreCalculationContext {
  // 固定難易度シナリオ（HIF/Custom）では difficulty=None を使う
  const resolvedDifficulty = resolveScoreSettingsDifficulty(scoreSettings.scenario, scoreSettings.difficulty)
  const schedule = data.getScheduleData(scoreSettings.scenario, resolvedDifficulty)
  // カスタムモード時はスケジュール自動計算を無効にして手動入力値だけを使う
  const settingsForCount = scoreSettings.useCustomMode ? { ...scoreSettings, useScheduleLimits: false } : scoreSettings
  const mergedCounts = mergeScheduleCounts(settingsForCount, schedule)

  // 試験後Pアイテム獲得の回数を通常のPアイテム獲得へ合算する
  const examPItemCount = mergedCounts[enums.ActionIdType.ExamPItemAcquire] ?? 0
  const effectiveCounts =
    examPItemCount > 0
      ? {
          ...mergedCounts,
          [enums.ActionIdType.PItemAcquire]: (mergedCounts[enums.ActionIdType.PItemAcquire] ?? 0) + examPItemCount,
        }
      : { ...mergedCounts }

  const parameterBonusRows = resolveParameterBonusRows({ ...scoreSettings, difficulty: resolvedDifficulty })
  const hasAnyAction = Object.values(effectiveCounts).some((value) => value > 0)
  // 計算対象の有無は、実際に使用する上昇値の行配列から判定する
  const hasAnyBonus = parameterBonusRows.some((row) => row.vocal > 0 || row.dance > 0 || row.visual > 0)

  return { effectiveCounts, hasAnyAction, hasAnyBonus, parameterBonusRows }
}

/**
 * 明示された設定でサポート1枚のスコアを計算する
 *
 * @param card - 計算対象のサポート
 * @param uncap - 凸数
 * @param scoreSettings - 点数設定
 * @param custom - サポート別の回数調整
 * @param context - 共有計算入力。省略時は点数設定から導出する
 * @returns 計算結果。計算対象がない場合は undefined
 */
export function calculateCardWithSettings(
  card: SupportCard,
  uncap: UncapType,
  scoreSettings: ScoreSettings,
  custom?: CardCustomData,
  context: CardScoreCalculationContext = createCardScoreCalculationContext(scoreSettings),
): CardCalculationResult | undefined {
  if (!context.hasAnyAction && !context.hasAnyBonus) return undefined

  return prepareCardListWasm([card], [{ card, uncap, custom }], scoreSettings, context).getCardResult(card.name)
}

/**
 * 点数設定が同じ間はカードごとに直近の点数だけを保持する
 *
 * @param allCards - ユーザー定義分を含む全カード
 * @param scoreSettings - 自己発動・Pアイテム・凸数固定の設定
 * @param context - 共通の行動回数と上昇機会
 * @returns 一覧作成時と凸数・回数調整の変更時に使う採点処理
 */
export function createCardListScorer(
  allCards: readonly SupportCard[],
  scoreSettings: ScoreSettings,
  context: CardScoreCalculationContext,
) {
  const cache: CardListEntry[] = []
  return (cardUncaps: CardUncaps, custom?: CardCountCustom) =>
    prepareCardScores({ allCards, scoreSettings, cardUncaps, cardCountCustom: custom }, context, cache)
}

/** 未所持は一覧に0点で残し、採点と内訳の対象から外す */
function prepareCardScores(
  input: CardScoreCalculationInput,
  context: CardScoreCalculationContext,
  cache?: CardListEntry[],
): CardListScores {
  const { allCards, scoreSettings, cardUncaps, cardCountCustom, baseResults } = input
  const entries: CardListEntry[] = []
  if (context.hasAnyAction || context.hasAnyBonus) {
    for (let i = 0; i < allCards.length; i++) {
      const card = allCards[i]
      const uncap =
        scoreSettings.useFixedUncap || !Object.hasOwn(cardUncaps, card.name)
          ? constant.DEFAULT_UNCAP
          : cardUncaps[card.name]
      if (uncap === enums.UncapType.NotOwned) continue
      const custom =
        cardCountCustom && Object.hasOwn(cardCountCustom, card.name) ? cardCountCustom[card.name] : undefined
      // カードや条件を変更したら行を差し替える。以前の一覧で遅れて開いた内訳にも元の条件を残す
      const last = cache?.[i]
      if (last?.card === card && last.uncap === uncap && isSameDomainValue(last.custom, custom)) entries.push(last)
      else {
        const entry = { card, uncap, custom, total: undefined }
        if (cache) cache[i] = entry
        entries.push(entry)
      }
    }
  }
  return prepareCardListWasm(allCards, entries, scoreSettings, context, cache !== undefined, baseResults)
}

/** 比較計算で合計点と内訳が必要な場合は、実際の凸数・回数調整を反映して一度に取得する */
export function calculateCardScores(input: CardScoreCalculationInput): CardScoreCalculationOutput {
  const scores = prepareCardScores(
    input,
    input.calculationContext ?? createCardScoreCalculationContext(input.scoreSettings),
  )
  return { cardScores: scores.cardScores, cardResults: scores.getCardResults() }
}
