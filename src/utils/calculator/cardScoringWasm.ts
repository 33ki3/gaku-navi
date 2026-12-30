/** カード単体の採点と提供アクションの計算に使うWASMを初期化し、アプリのマスタをRustの入力形式に変換する */
import * as constant from '../../constant'
import * as cardData from '../../data/card/filterTrigger'
import * as scoreData from '../../data/score'
import type {
  ActionCounts,
  CardCalculationResult,
  CardCustomData,
  PItemEffect,
  ParameterValues,
  SupportCard,
} from '../../types/card'
import * as enums from '../../types/enums'
import { isActionId } from '../domainValueValidation'
import { isEnumValue, isFiniteNumber, isRecord } from '../valueValidation'
import { invokeWasm } from '../wasm/invokeWasm'
import { getCardScoringWasmExports } from '../wasm/scoringInstance'

export { getCardScoringWasmExports, initializeCardScoringWasm } from '../wasm/scoringInstance'

/** 一覧と一括採点で共通のカードごとの指定 */
export interface CardScoringEntry {
  /** 採点対象のカード */
  card: SupportCard
  /** 採点に使う凸数 */
  uncap: enums.UncapType
  /** 自動発動回数やPアイテム回数の個別調整 */
  custom?: CardCustomData
}

/** 一覧の共通設定を使わずに採点する場合の行動回数 */
interface CardScoringBatchItem extends CardScoringEntry {
  /** バッチ内で共有するアクション回数 */
  actionCounts: ActionCounts
  /** カード固有の追加イベント回数 */
  extraEventCounts?: ActionCounts
}

/** RustのCardInputの宣言順で渡す。カードマスターと保存用JSONでは項目名を保つ */
type WasmCardInput = [
  /** 採点結果と元のカードを照合する名前 */
  name: string,
  /** 加点先の属性。アシストの場合もVo・Da・Viのいずれかになる */
  parameterType: enums.ParameterType,
  /** SSR獲得を判定するためのレアリティ */
  rarity: enums.RarityType,
  /** 編成の属性制約に使う種類 */
  cardType: enums.CardType,
  /** メンタル・アクティブの獲得判定に使うスキルカード種別 */
  skillCardType: enums.SkillCardType | null,
  /** 単体点と連携を計算する能力 */
  abilities: WasmAbilityInput[],
  /** イベントで得るアクションやパラメータ */
  events: WasmEventInput[],
  /** Pアイテムがない場合はnull */
  pItem: WasmPItemInput | null,
]

/** Pアイテムもマスタ登録時だけ項目名を省き、効果本文は内訳表示のためにそのまま残す */
type WasmPItemInput = [
  /** 採点の内訳でPアイテムの効果を識別する表示名 */
  name: string,
  /** コンテスト用Pアイテムの除外判定に使うメモリ種別 */
  memory: enums.PItemMemoryType,
  /** 発動回数と提供アクションの判定に使う条件と効果本文 */
  effect: PItemEffect | undefined,
  /** 発動ごとの属性別上昇量と上限回数 */
  boost:
    | [trigger: enums.TriggerKeyType, parameter: enums.ParameterType, value: number, maxCount: number | undefined]
    | null,
  /** 提供回数の指定がないときに参照する効果の種類 */
  actions: enums.PItemActionType[],
  /** 1回の発動で提供するアクションごとの回数 */
  providedActionIds: ActionCounts | undefined,
]

/** 項目名の繰り返しを省くため、アビリティはRustのAbilityInputの宣言順に配列で渡す */
type WasmAbilityInput = [
  /** 内訳に表示するアビリティ名の識別子 */
  nameKey: enums.AbilityNameKeyType,
  /** 未所持、0〜4凸の効果値。欠けている凸数はnullを渡し、Rustで0凸を参照する */
  values: (number | null)[],
  /** 発動回数を参照する条件 */
  triggerKey: enums.TriggerKeyType,
  /** 効果の対象属性。属性を問わない場合は未指定 */
  parameterType: enums.ParameterType | undefined,
  /** 1プロデュース中の最大発動回数。上限がなければ未指定 */
  maxCount: number | undefined,
  /** 加点の対象や処理を選ぶフラグの組み合わせ */
  flags: number,
]

// RustのAbilityInputと同じビット位置に、個別に併用できる5項目をまとめる
const AbilityFlag = {
  Percentage: 1 << 0,
  EventBoost: 1 << 1,
  ParameterBonus: 1 << 2,
  InitialStat: 1 << 3,
  Skip: 1 << 4,
} as const

/** イベントはRustのEventInputの宣言順に効果種別と上昇量を渡す */
type WasmEventInput = [
  /** イベントが提供するアクションの判定に使う効果種別 */
  effectType: enums.EventEffectType,
  /** パラメータ上昇イベントの基礎上昇量 */
  paramValue: number | undefined,
]

interface CardScoringRequest {
  /** 単体の効果と提供アクションを評価するカード */
  card: WasmCardInput
  /** 効果値の参照に使う凸数 */
  uncap: enums.UncapType
  /** 共通の行動回数に加算するカード固有のイベント回数 */
  extraEventCounts: ActionCounts
  /** 自分のイベントによる発動回数の指定。未指定の項目は自動計算する */
  selfBonusCustom: ActionCounts
  /** Pアイテムの発動条件ごとに自動計算を置き換える回数 */
  pItemCountCustom: ActionCounts
}

interface CardScoringBatchRequest {
  /** 各カードの採点条件。応答もこの順序で返る */
  cards: CardScoringRequest[]
  /** バッチ内の全カードで共有する設定と対応表 */
  context: WasmScoreContext
}

interface WasmScoreContext {
  /** カード固有の効果を加える前のアクション回数 */
  actionCounts: ActionCounts
  /** 上昇機会ごとに切り捨てを行うための基礎値 */
  parameterBonusRows: readonly ParameterValues[]
  /** カード自身のイベントを発動回数に含めるか */
  includeSelfTrigger: boolean
  /** Pアイテムによる上昇量と提供アクションを含めるか */
  includePItem: boolean
  /** 固定の対応表は初回の計算にだけ添付する */
  rules: typeof scoreRules | null
  /** パーセント値を倍率に換算する際の除数 */
  percentDivisor: number
}

/** 一括採点で入力1件に対応する結果 */
export interface CardScoringOutput {
  /** 一覧や詳細表示で参照する単体点と内訳 */
  result: CardCalculationResult
  /** 他のメンバーのシナジー計算に使うアクションごとの提供回数 */
  providedActions: ActionCounts
}

const scoreRules = {
  // 同じ提供元の連携内訳は点数設定の順で返し、計算専用のアクションも末尾に残す
  actionIds: [...new Set([...scoreData.ActionCategoryList.map(({ id }) => id), ...Object.values(enums.ActionIdType)])],
  triggerActionMap: scoreData.TriggerActionMap,
  pItemTriggerActionMap: scoreData.PItemTriggerActionMap,
  pItemBodyActionMap: scoreData.PItemBodyActionMap,
  linkedActionGroups: scoreData.LinkedActionGroups,
}
let rulesRegistered = false

// 個別のカードで欠けている凸数があっても、Rustで参照する添字がずれないようにする
const abilityLevels = Object.values(enums.UncapType).sort((a, b) => a - b)
const cardScoringInputCache = new WeakMap<SupportCard, WasmCardInput>()
// スケジュールや回数調整の指定がないときだけ、カード固有の提供回数を再利用する
const defaultProvidedActions = new WeakMap<SupportCard, ActionCounts>()

/** 一覧と最適編成で共通のWASM採点結果について、点数と内訳の形式を確かめる */
export function isWasmCardResult(value: unknown): value is CardCalculationResult {
  return (
    isRecord(value) &&
    typeof value.cardName === 'string' &&
    isEnumValue(value.parameterType, enums.ParameterType) &&
    isFiniteNumber(value.eventBoost) &&
    Array.isArray(value.abilityBoosts) &&
    Array.isArray(value.allAbilityDetails) &&
    isFiniteNumber(value.parameterBonus) &&
    isFiniteNumber(value.paramBonusPercent) &&
    isFiniteNumber(value.paramBonusBase) &&
    isFiniteNumber(value.eventBoostBase) &&
    isFiniteNumber(value.eventBoostPercent) &&
    isFiniteNumber(value.totalIncrease) &&
    isRecord(value.autoCounts)
  )
}

/**
 * 一覧・編成・個別計算で固定の対応表を共有する。初回に失敗した場合は次の計算で再送する
 *
 * @param request - 採点条件と処理ごとの入力
 * @param operation - 呼び出すWASM関数
 * @returns 呼び出し元で検証するJSON応答
 */
export function invokeScoringWasm(request: unknown, operation: enums.WasmOperation): unknown {
  const wasm = getCardScoringWasmExports()
  const output = invokeWasm(wasm, request, operation, wasm[operation])
  rulesRegistered = true
  return output
}

/** 表示用の符号や単位を除き、先頭の数値を読む。空欄と明示的な0を区別する */
function abilityValue(value: string | undefined): number | null {
  if (!value) return null
  const prefix = value
    .replace(/[%+]/g, '')
    .trimStart()
    .match(/^-?[\d.]+(?:[Ee]-?[\d.]*)*/)?.[0]
  const amount = Number(prefix)
  return Number.isFinite(amount) ? amount : 0
}

/**
 * Rustへ渡す採点用のデータを作る。同じカードの変換結果はWeakMapから再利用する
 *
 * @param card - 変換するカードマスタ
 * @returns Rustの採点要求に合わせたカードデータ
 */
export function toCardScoringInput(card: SupportCard): WasmCardInput {
  const cached = cardScoringInputCache.get(card)
  if (cached) return cached

  const abilities: WasmAbilityInput[] = []
  for (const ability of card.abilities) {
    // 直接加点しない能力でも、イベント補正・パラメータボーナスと編成条件のSP発生率は残す
    const useValues = !ability.skip_calculation || ability.is_event_boost || ability.is_parameter_bonus
    if (!useValues && !cardData.SpRateTriggers.has(ability.trigger_key)) continue
    abilities.push([
      ability.name_key,
      useValues ? abilityLevels.map((level) => abilityValue(ability.values[level])) : [],
      ability.trigger_key,
      ability.parameter_type,
      ability.max_count,
      (ability.is_percentage ? AbilityFlag.Percentage : 0) |
        (ability.is_event_boost ? AbilityFlag.EventBoost : 0) |
        (ability.is_parameter_bonus ? AbilityFlag.ParameterBonus : 0) |
        (ability.is_initial_stat ? AbilityFlag.InitialStat : 0) |
        (ability.skip_calculation ? AbilityFlag.Skip : 0),
    ])
  }

  const item = card.p_item
  const boost = item?.boost
  const input: WasmCardInput = [
    card.name,
    card.parameter_type,
    card.rarity,
    card.type,
    card.skill_card?.type ?? null,
    abilities,
    card.events.map(({ effect_type, param_value }) => [effect_type, param_value]),
    item
      ? [
          item.name,
          item.memory,
          item.effect,
          boost ? [boost.trigger_key, boost.parameter_type, boost.value, boost.max_count] : null,
          item.actions ?? [],
          item.provided_action_ids,
        ]
      : null,
  ]
  cardScoringInputCache.set(card, input)
  return input
}

function toCardScoringRequest(
  card: SupportCard,
  uncap: enums.UncapType,
  extraEventCounts: ActionCounts,
  custom?: CardCustomData,
): CardScoringRequest {
  return {
    card: toCardScoringInput(card),
    uncap,
    extraEventCounts,
    selfBonusCustom: custom?.selfTrigger ?? {},
    pItemCountCustom: custom?.pItemCount ?? {},
  }
}

/** 採点で得られる期待回数は小数を含むため、保存用の整数制限を適用しない */
function isScoredActionCounts(value: unknown): value is ActionCounts {
  return isRecord(value) && Object.entries(value).every(([key, n]) => isActionId(key) && isFiniteNumber(n))
}

/**
 * 採点結果を入力順に対応付けられるよう、応答の件数と各カードの内訳・提供回数を検証する
 *
 * @param request - カードごとの採点条件と全カードで共有する設定
 * @returns 入力順の単体点、内訳と他カードへの提供回数
 * @throws 応答の件数や形式が採点要求と一致しない場合
 */
function scoreBatch(request: CardScoringBatchRequest): CardScoringOutput[] {
  const output = invokeScoringWasm(request, enums.WasmOperation.CardScoring)
  if (
    !Array.isArray(output) ||
    output.length !== request.cards.length ||
    !output.every(
      (entry: unknown): entry is CardScoringOutput =>
        isRecord(entry) && isWasmCardResult(entry.result) && isScoredActionCounts(entry.providedActions),
    )
  )
    throw new Error('Invalid Rust/WASM card scores')
  return output
}

/**
 * アクション回数を全カードで共有し、採点条件を一度だけWASMに渡す
 *
 * @param cards - 同じactionCountsオブジェクトを参照するカードと個別の採点条件
 * @param parameterBonusRows - 共通のパラメータボーナス
 * @param includeSelfTrigger - 自動発動ボーナスを含める場合はtrue
 * @param includePItem - Pアイテムの効果を含める場合はtrue
 * @returns 入力順に並んだカードごとの採点結果
 */
export function calculateCardParametersWasm(
  cards: readonly CardScoringBatchItem[],
  parameterBonusRows: readonly ParameterValues[],
  includeSelfTrigger = true,
  includePItem = true,
): CardCalculationResult[] {
  return calculateCardParametersWithProvidedActionsWasm(
    cards,
    parameterBonusRows,
    includeSelfTrigger,
    includePItem,
  ).map(({ result }) => result)
}

/**
 * シナジーの検証に使えるよう、単体の点数と一緒に各カードの提供回数を取得する
 *
 * @param cards - 同じactionCountsオブジェクトを共有するカードと個別の採点条件
 * @param parameterBonusRows - パラメータボーナスの端数処理を行う上昇機会ごとの基礎値
 * @param includeSelfTrigger - 自分のイベントによる発動を数えるか
 * @param includePItem - Pアイテムの効果を含めるか
 * @returns カードの入力順に並べた採点結果と提供アクション
 * @throws カードごとに異なるアクション回数のオブジェクトが指定された場合
 */
export function calculateCardParametersWithProvidedActionsWasm(
  cards: readonly CardScoringBatchItem[],
  parameterBonusRows: readonly ParameterValues[],
  includeSelfTrigger = true,
  includePItem = true,
): CardScoringOutput[] {
  if (cards.length === 0) return []
  // 先頭カードの回数を全件に適用するため、異なる設定が混ざったバッチは送らない
  const actionCounts = cards[0]?.actionCounts ?? {}
  const cardRequests = cards.map(({ card, uncap, actionCounts: cardActionCounts, extraEventCounts = {}, custom }) => {
    if (cardActionCounts !== actionCounts) {
      throw new Error('A Rust card scoring batch must use one shared action-count map')
    }
    return toCardScoringRequest(card, uncap, extraEventCounts, custom)
  })
  return scoreBatch({
    context: createWasmScoreContext(actionCounts, parameterBonusRows, includeSelfTrigger, includePItem),
    cards: cardRequests,
  })
}

/**
 * カードの一括採点と一覧採点に共通の発動条件と回数の対応表を組み立てる
 *
 * @param actionCounts - スケジュールや手動入力から確定したアクション回数
 * @param parameterBonusRows - 上昇機会ごとのパラメータ基礎値
 * @param includeSelfTrigger - カード自身のイベントで発動する効果を含めるか
 * @param includePItem - Pアイテムの効果を含めるか
 * @param sendRules - 初めて計算するWASMインスタンスに固定の対応表を添付するか
 * @returns 全カードに一律で適用する採点条件
 */
export function createWasmScoreContext(
  actionCounts: ActionCounts,
  parameterBonusRows: readonly ParameterValues[],
  includeSelfTrigger = true,
  includePItem = true,
  sendRules = !rulesRegistered,
): WasmScoreContext {
  return {
    actionCounts,
    parameterBonusRows,
    includeSelfTrigger,
    includePItem,
    rules: sendRules ? scoreRules : null,
    percentDivisor: constant.PERCENT_DIVISOR,
  }
}

interface ProvidedActionOptions {
  includeSelfTrigger?: boolean
  includePItem?: boolean
  actionCounts?: ActionCounts
  pItemCount?: ActionCounts
}

/** 編成内連携と同じ規則で、調整前の提供回数と現在の入力上限を取得する */
export function getProvidedActionDetailsWasm(
  card: SupportCard,
  options: ProvidedActionOptions = {},
): { provided: ActionCounts; limits: ActionCounts } {
  const request = {
    card: toCardScoringInput(card),
    pItemCountCustom: options.pItemCount ?? {},
    context: createWasmScoreContext(options.actionCounts ?? {}, [], options.includeSelfTrigger, options.includePItem),
  }
  const result = invokeScoringWasm(request, enums.WasmOperation.ProvidedActions)
  if (!isRecord(result) || !isScoredActionCounts(result.provided) || !isScoredActionCounts(result.limits))
    throw new Error('Invalid Rust/WASM provided actions')
  return { provided: result.provided, limits: result.limits }
}

/**
 * 画面とWebMCPで共通の自動カウントと、現在入力できる上限を点数設定の順に返す
 *
 * @param card - 調整対象のサポート
 * @param actionCounts - スケジュールと手入力を反映した行動回数
 * @param pItemCount - カードごとに指定したPアイテムの発動回数
 * @returns 提供するアクションの自動値と上限。回数が一時的に減っても保存値は変えない
 */
export function getSelfTriggerEntries(card: SupportCard, actionCounts: ActionCounts, pItemCount?: ActionCounts) {
  const { provided, limits } = getProvidedActionDetailsWasm(card, { actionCounts, pItemCount })
  const maxCounts: ActionCounts = {}
  // 同じ行動を使うアビリティが複数ある場合は、最後まで効果がある回数を採用する
  for (const ability of card.abilities) {
    if (!ability.trigger_key || ability.max_count === undefined) continue
    const id = scoreData.TriggerActionMap[ability.trigger_key]
    if (id) maxCounts[id] = Math.max(maxCounts[id] ?? 0, ability.max_count)
  }

  const linked: ActionCounts = {}
  for (const [parent, ...children] of scoreData.LinkedActionGroups) {
    for (const child of children) linked[child] = provided[parent]
  }

  return scoreData.ActionCategoryList.flatMap(({ id, label }) => {
    const autoCount = provided[id]
    if (autoCount === undefined) return []
    const itemLimit = limits[id]
    const limit = itemLimit ?? linked[id]
    const abilityMax = maxCounts[id]
    // 既にスケジュールで発動する分を除き、種類別の提供回数も超えないようにする
    const maxCount =
      abilityMax === undefined ? limit : Math.min(Math.max(0, abilityMax - (actionCounts[id] ?? 0)), limit ?? Infinity)
    return [{ actionId: id, label, autoCount, itemLimit, maxCount }]
  })
}

/** 自動カウントの対象と回数だけを取得する */
export function getProvidedActionsWasm(card: SupportCard, options?: ProvidedActionOptions): ActionCounts {
  if (options) return getProvidedActionDetailsWasm(card, options).provided
  let provided = defaultProvidedActions.get(card)
  if (!provided) {
    provided = getProvidedActionDetailsWasm(card).provided
    defaultProvidedActions.set(card, provided)
  }
  return { ...provided }
}

/**
 * 共通のRust規則でPアイテムの発動回数と本文の提供回数を求める
 *
 * @param effect - 発動条件と本文を含むPアイテム効果。未設定なら発動1回、提供なしとして扱う
 * @param actionCounts - 発動条件を数えるアクション回数
 * @param fallbackTriggerKey - 効果に発動条件がない場合に使うPアイテムの補助トリガー
 * @returns 発動回数と、1回の発動で本文が提供するアクション回数
 */
export function calculatePItemEffectWasm(
  effect: PItemEffect | undefined,
  actionCounts: ActionCounts = {},
  fallbackTriggerKey?: enums.TriggerKeyType,
): { fireCount: number; bodyActionCounts: ActionCounts } {
  if (!effect) return { fireCount: 1, bodyActionCounts: {} }
  const request = { effect, fallbackTriggerKey, context: createWasmScoreContext(actionCounts, []) }
  const output = invokeScoringWasm(request, enums.WasmOperation.PItemEffect)
  if (!isRecord(output) || !isFiniteNumber(output.fireCount) || !isScoredActionCounts(output.bodyActionCounts)) {
    throw new Error('Invalid Rust/WASM P-item effect')
  }
  return { fireCount: output.fireCount, bodyActionCounts: output.bodyActionCounts }
}

/**
 * 一覧や最適編成と同じRustの採点処理でカード1枚を計算する
 *
 * @param card - 採点するカード
 * @param uncap - 採点に使う凸数
 * @param actionCounts - スケジュール由来などのアクション回数
 * @param extraEventCounts - カード固有の追加イベント回数
 * @param parameterBonusRows - 共通のパラメータボーナス
 * @param includeSelfTrigger - 自動発動ボーナスを含める場合はtrue
 * @param includePItem - Pアイテムの効果を含める場合はtrue
 * @param selfBonusCustom - 自動発動回数の個別調整
 * @param pItemCountCustom - Pアイテム回数の個別調整
 * @returns カードの点数と計算内訳
 */
export function calculateCardParameterWasm(
  card: SupportCard,
  uncap: enums.UncapType,
  actionCounts: ActionCounts,
  extraEventCounts: ActionCounts,
  parameterBonusRows: readonly ParameterValues[],
  includeSelfTrigger = true,
  includePItem = true,
  selfBonusCustom?: ActionCounts,
  pItemCountCustom?: ActionCounts,
): CardCalculationResult {
  const [result] = calculateCardParametersWasm(
    [
      {
        card,
        uncap,
        actionCounts,
        extraEventCounts,
        custom: { selfTrigger: selfBonusCustom, pItemCount: pItemCountCustom },
      },
    ],
    parameterBonusRows,
    includeSelfTrigger,
    includePItem,
  )
  if (!result) throw new Error(`Rust/WASM ${enums.WasmOperation.CardScoring} did not return a result for ${card.name}`)
  return result
}
