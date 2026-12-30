/**
 * 最適編成関連の型定義
 *
 * 最適編成の設定と結果を表す型を定義する
 */
import type { CardCalculationResult, ParameterValues, SupportCard } from './card'
import type { ActionIdType, CardType, ParameterType, PlanType, TriggerKeyType, UncapType } from './enums'

/** SP発生率の枚数設定（Vo/Da/Vi それぞれの必要枚数） */
export interface SpRateConstraint {
  /** ボーカルSP発生率の必要枚数 */
  vocal: number
  /** ダンスSP発生率の必要枚数 */
  dance: number
  /** ビジュアルSP発生率の必要枚数 */
  visual: number
}

/** タイプ別編成枚数（Vo/Da/Vi ごとの枚数） */
export type TypeCountValues = Record<ParameterType, number>

/** 最適編成の編成設定 */
export interface UnitSimulatorSettings {
  /** 育成プラン */
  plan: PlanType
  /** サポートタイプ制限（選択されたタイプのみ候補にする） */
  allowedTypes: CardType[]
  /** SP発生率の枚数制約 */
  spConstraint: SpRateConstraint
  /** タイプ別最小編成枚数 */
  typeCountMin: TypeCountValues
  /** タイプ別最大編成枚数 */
  typeCountMax: TypeCountValues
  /** パラメータボーナス%（プロデュース開始画面の値） */
  paramBonusPercent: ParameterValues
  /** 選択中のレンタルカード名。固定一覧に含まれる場合だけ最適化でもレンタルを固定する */
  rentalCardName: string | null
  /** 採用を固定するカード名。レンタル名と一致するカードはレンタル枠、それ以外は通常枠で固定する */
  lockedCards: string[]
  /** 画面のスロット順で保持する選択カード。nullはその位置の空き枠 */
  selectedCards: (string | null)[]
  /** 最適編成の自動候補から除外するサポート名リスト */
  excludedCardNames: string[]
  /** 初期パラメータ（プロデュース開始時のアイドルステータス） */
  initialParams: ParameterValues
  /** パラメータ上限値の上書き設定（null の場合はシナリオ既定値） */
  paramCapOverride?: number | null
  /** レンタル枠のロックとそれ以外の枠のロックを区別しないか */
  unifyRentalLock?: boolean
  /** コンテスト用にスキルカード獲得サポートを候補から除外するか */
  excludeContestSkillCards?: boolean
  /** コンテスト用にメモリ化Pアイテム獲得サポートを候補から除外するか */
  excludeContestPItems?: boolean
  /** 最適編成の自動候補から除外中のサポートを含めるか */
  ignoreCardExclusions?: boolean
}

/**
 * アビリティごとのサポート間連携追加回数（保存データに存在するキーだけを保持）
 */
export type SupportSynergyDetail = Partial<Record<TriggerKeyType, number>>

/** サポート間連携の提供元詳細（どのサポートが何を何回提供しているか） */
export interface SynergyProviderDetail {
  /** 提供元サポート名 */
  providerName: string
  /** アクションID */
  actionId: ActionIdType
  /** 追加回数 */
  count: number
}

/** ユニット内の1枚のサポート情報 */
export interface UnitMember {
  /** サポート */
  card: SupportCard
  /** 凸数 */
  uncap: UncapType
  /** このサポートがレンタル枠かどうか */
  isRental: boolean
  /** 計算結果 */
  result: CardCalculationResult
  /** サポート間連携による追加スコア */
  supportSynergy: number
  /** アビリティの発動条件ごとのサポート間連携追加回数 */
  supportSynergyDetail: SupportSynergyDetail
  /** サポート間連携の提供元詳細 */
  synergyProviders: SynergyProviderDetail[]
  /** このサポートのパラメータボーナス%（Vo/Da/Vi 別） */
  paramBonusPercent: ParameterValues
}

/** 引数を省いたときは画面の選択を、指定したときは保存済みの編成を再採点する */
export type EvaluateUnitCards = (members?: readonly UnitMember[]) => void

/** 総当たり最適化の進捗 */
export interface ExhaustiveProgress {
  /** 評価済み組み合わせ数 */
  done: number
  /** 総組み合わせ数 */
  total: number
}

/** ユニット計算結果 */
export interface UnitResult {
  /** ユニットメンバー6枚 */
  members: UnitMember[]
  /** 合計スコア */
  totalScore: number
  /** パラメータボーナスの合計%（サポート + サポート外） */
  totalParamBonusPercent: ParameterValues
  /** パラメータボーナスの計算結果 */
  parameterBonus: ParameterValues
  /** パラメータボーナスの基礎値（VoDaVi） */
  parameterBonusBase: ParameterValues
  /** サポート外パラメータボーナス%（ユーザー入力値） */
  outsideParamBonusPercent: ParameterValues
}
