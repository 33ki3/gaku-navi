/**
 * サポート一覧の操作と回数調整に使うコンテキスト
 *
 * CardList と CardListItem で共有するサポート操作を Context で提供する。
 * 安定したアクション関数（データ層）と変化する UI 状態（UI層）を分離し、
 * 不要な再レンダリングを抑制する。
 *
 * - CardDataContext: getCardUncap, onCardClick, onScoreClick, onUncapChange, isCardExcluded
 * - CardUIContext: cardListMode, uncapEditMode, onToggleUncapEdit, isCardEligible
 * - EffectiveActionCountsContext: 点数詳細と編成の回数調整欄で共有するアクション回数
 */
/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext } from 'react'
import type { ActionCounts, SupportCard } from '../types/card'
import type { CardListInteractionModeType, UncapType } from '../types/enums'

/** CardDataContext が提供する値の型（安定したアクション関数） */
export interface CardDataContextValue {
  /** サポート名から現在の凸数を取得する関数 */
  getCardUncap: (cardName: string) => UncapType
  /** サポートをクリックしたときの共通ハンドラ（通常時は詳細表示、選択時は選択処理、除外設定時は除外切り替え） */
  onCardClick: (card: SupportCard) => void
  /** スコアをクリックしたときのハンドラ（スコア内訳モーダルを開く） */
  onScoreClick: (card: SupportCard, e: React.MouseEvent) => void
  /** サポートの凸数を変更するハンドラ */
  onUncapChange: (cardName: string, uncap: UncapType) => void
  /** サポートが最適編成から除外されているか判定する */
  isCardExcluded: (cardName: string) => boolean
}

/** CardUIContext が提供する値の型（変化する UI 状態） */
export interface CardUIContextValue {
  /** サポート一覧で現在有効な選択系操作モード */
  cardListMode: CardListInteractionModeType
  /** 凸数セレクターを表示する編集モードか */
  uncapEditMode: boolean
  /** 凸数編集モードのON/OFFを切り替える関数 */
  onToggleUncapEdit: () => void
  /** サポート選択モード中にサポートが選択可能かどうか判定する関数 */
  isCardEligible?: (card: SupportCard) => boolean
  /** isCardEligible の更新バージョン（変化時に CardListItem を強制再レンダリングするため） */
  eligibilityVersion?: number
}

/** データ層 Context 本体（初期値 null） */
const CardDataContext = createContext<CardDataContextValue | null>(null)

/** UI層 Context 本体（初期値 null） */
const CardUIContext = createContext<CardUIContextValue | null>(null)

/** 点数詳細と編成の調整欄が使う採点前の回数。一覧の操作用Contextから分けて更新する */
export const EffectiveActionCountsContext = createContext<ActionCounts>({})

/** データ層 Context の Provider（App.tsx で使う） */
export const CardDataProvider = CardDataContext.Provider

/** UI層 Context の Provider（App.tsx で使う） */
export const CardUIProvider = CardUIContext.Provider

/**
 * サポートデータ操作コンテキストを取得するフック
 *
 * @returns サポートデータ操作の関数
 * @throws CardDataProvider の外で使うとエラー
 */
export function useCardDataContext(): CardDataContextValue {
  const ctx = useContext(CardDataContext)
  if (!ctx) throw new Error('useCardDataContext must be used within CardDataProvider')
  return ctx
}

/**
 * サポート UI 状態コンテキストを取得するフック
 *
 * @returns サポート UI の状態と操作関数
 * @throws CardUIProvider の外で使うとエラー
 */
export function useCardUIContext(): CardUIContextValue {
  const ctx = useContext(CardUIContext)
  if (!ctx) throw new Error('useCardUIContext must be used within CardUIProvider')
  return ctx
}
