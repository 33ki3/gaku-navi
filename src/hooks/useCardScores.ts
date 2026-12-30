/**
 * サポートの点数を計算して一覧表示へ渡す
 *
 * 画面の設定変更に合わせた再計算と、個別カードの計算だけを担当し、
 * 計算入力の生成と全カード計算を分け、
 * このファイルでは一覧表示に必要な状態を組み立てる
 */
import { useCallback, useMemo } from 'react'
import type {
  ActionCounts,
  CardCalculationResult,
  CardCountCustom,
  CardCustomData,
  ScoreSettings,
  SupportCard,
} from '../types/card'
import type { UncapType } from '../types/enums'
import { prepareCardCounts } from '../utils/calculationSnapshot'
import {
  calculateCardWithSettings,
  createCardListScorer,
  createCardScoreCalculationContext,
} from '../utils/calculator/calculateCardScores'
import { type CardListScores, calculateUncapScores } from '../utils/calculator/cardListWasm'

// 回数調整を省略した場合も、所持凸数の変更だけでは比較用の採点をやり直さない
const emptyCounts: CardCountCustom = {}
const emptyUncaps: Record<string, UncapType> = {}

/** useCardScores の戻り値 */
interface ScoreCalculationResult extends CardListScores {
  /** Pアイテムの発動回数を採点と回数調整で共有するためのスケジュール反映済みの回数 */
  effectiveCounts: ActionCounts
  /** リストの点数列とその並び替えで共有する0〜4凸の点数 */
  getUncapScores: () => ReadonlyMap<string, readonly number[]>
  /** 任意のサポート・凸数でスコアを個別計算する関数 */
  calculateForCard: (card: SupportCard, uncap: UncapType, custom?: CardCustomData) => CardCalculationResult | undefined
}

/**
 * 全サポートのスコアを計算するフック
 *
 * @param allCards - 全サポートの配列（マスターデータ + ユーザー定義）
 * @param allCardByName - サポート名からカードを探す表
 * @param scoreSettings - ユーザーの点数設定
 * @param cardUncaps - サポート名から凸数を探す表
 * @param cardCountCustom - サポート名からアクションごとの回数調整を探す表
 * @returns 全サポートの計算結果と合計スコア
 */
export function useCardScores(
  allCards: SupportCard[],
  allCardByName: Map<string, SupportCard>,
  scoreSettings: ScoreSettings,
  cardUncaps: Record<string, UncapType>,
  cardCountCustom: CardCountCustom = emptyCounts,
): ScoreCalculationResult {
  // 点数設定が変わるたびに計算条件を作り直し、現在の条件を固定する
  const calculationContext = useMemo(() => createCardScoreCalculationContext(scoreSettings), [scoreSettings])
  const safeCardCountCustom = useMemo(
    // 保存データや外部入力由来の回数調整を、カードごとの表示可能項目へ絞る
    () => prepareCardCounts(cardCountCustom, allCardByName) ?? emptyCounts,
    [allCardByName, cardCountCustom],
  )
  const scoreCards = useMemo(
    () => createCardListScorer(allCards, scoreSettings, calculationContext),
    [allCards, calculationContext, scoreSettings],
  )
  const uncaps = scoreSettings.useFixedUncap ? emptyUncaps : cardUncaps
  const scores = useMemo(() => scoreCards(uncaps, safeCardCountCustom), [scoreCards, uncaps, safeCardCountCustom])

  // リストで初めて比較するときにまとめて採点し、表示形式・所持凸数・並び順が変わっても同じ結果を使う
  const getUncapScores = useMemo(() => {
    let cached: ReadonlyMap<string, readonly number[]> | undefined
    return () => (cached ??= calculateUncapScores(allCards, scoreSettings, calculationContext, safeCardCountCustom))
  }, [allCards, calculationContext, scoreSettings, safeCardCountCustom])

  /** サポート詳細モーダルで凸数を切り替えたときの再計算 */
  const calculateForCard = useCallback(
    (card: SupportCard, uncap: UncapType, custom?: CardCustomData) =>
      calculateCardWithSettings(
        card,
        uncap,
        scoreSettings,
        custom ?? safeCardCountCustom[card.name],
        calculationContext,
      ),
    [calculationContext, safeCardCountCustom, scoreSettings],
  )

  return {
    effectiveCounts: calculationContext.effectiveCounts,
    ...scores,
    calculateForCard,
    getUncapScores,
  }
}
