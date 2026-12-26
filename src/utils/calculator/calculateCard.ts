/**
 * メインのサポート計算ロジック
 *
 * サポートカード1枚の「パラメータ上昇の合計値」を計算する
 * アビリティ・イベント・Pアイテム・パラメータボーナスの各要素を
 * 個別に積み上げて合計する
 */

import * as constant from '../../constant'
import { TriggerActionMap } from '../../data/score'
import type {
  CardAbilityBoost,
  CardAbilityDetail,
  CardCalculationResult,
  ParameterValues,
  SupportCard,
} from '../../types/card'
import type { ActionIdType, TriggerKeyType, UncapType } from '../../types/enums'
import * as enums from '../../types/enums'
import { getPItemActionLimits, getProvidedActions, resolvePItemTriggerActionId } from '../supportSynergy'
import { getSelfAcquisitionBonus, parseEventParameterBoost, parsePItemParameterBoost } from './events'
import { parseAbility } from './helpers'
import { calculateParameterBonus } from './parameterBonus'

/**
 * 未所持サポート用の空の計算結果を生成する
 *
 * すべての値が0のCardCalculationResultを返す
 * サポート詳細やスコア内訳モーダルを0点として表示するために使う
 */
export function createEmptyResult(card: SupportCard): CardCalculationResult {
  return {
    cardName: card.name,
    parameterType: card.parameter_type,
    eventBoost: 0,
    abilityBoosts: [],
    allAbilityDetails: [],
    parameterBonus: 0,
    paramBonusPercent: 0,
    paramBonusBase: 0,
    eventBoostBase: 0,
    eventBoostPercent: 0,
    totalIncrease: 0,
    autoCounts: {},
  }
}

/**
 * アビリティの発動条件をアクション回数の参照先へ変換する
 *
 * 例えば、ボーカルレッスン終了時の発動条件を、
 * ボーカルレッスンの回数へ対応づける
 */
function resolveActionId(triggerKey: TriggerKeyType): ActionIdType {
  return TriggerActionMap[triggerKey]
}

/**
 * サポートカードの総パラメータ上昇量を計算する
 *
 * 計算の流れ:
 * 1. サポートのイベントによるパラメータ上昇を読み取る
 * 2. イベントブースト倍率（「イベント効果+50%」等）を適用する
 * 3. 各アビリティの上昇量を「トリガー回数 × 1回あたりの値」で計算する
 * 4. Pアイテムの効果による上昇量を計算する
 * 5. パラメータボーナス（「Voパラメータ+8.5%」等）を計算する
 * 6. すべてを合計して返す
 *
 * @param card - 計算対象のサポートカード
 * @param uncap - 凸数（0〜4、凸数でアビリティの値が変わる）
 * @param actionCounts - 各アクションの実行回数（スケジュール or 手動入力）
 * @param extraEventCounts - 他サポートのイベントによる追加回数（スキルカード獲得等）
 * @param parameterBonusRows - 上昇機会ごとのVo/Da/Vi値
 * @param includeSelfTrigger - 自サポートのイベントによる自己発火を含めるか
 * @param includePItem - Pアイテムの効果を含めるか
 * @param selfBonusCustom - 自動発動アビリティの回数調整 自身のイベント効果による加算値を置き換える
 * @param pItemCountCustom - Pアイテム発動回数の回数調整 Pアイテムの発動条件に使う回数を置き換える
 * @returns 各アビリティの寄与度を含む計算結果
 */
export function calculateCardParameter(
  card: SupportCard,
  uncap: UncapType,
  actionCounts: Partial<Record<ActionIdType, number>>,
  extraEventCounts: Partial<Record<ActionIdType, number>>,
  parameterBonusRows: ParameterValues[],
  includeSelfTrigger = true,
  includePItem = true,
  selfBonusCustom?: Partial<Record<ActionIdType, number>>,
  pItemCountCustom?: Partial<Record<ActionIdType, number>>,
): CardCalculationResult {
  // サポートのタイプからパラメータ属性（Vo/Da/Vi）を特定する
  const paramType = card.parameter_type

  // パラメータボーナスの対象値を取得する
  // Vo/Da/Vi別の場合はサポートのタイプに応じた値を選ぶ
  const bonusBase = parameterBonusRows.reduce((sum, row) => sum + row[paramType], 0)

  // サポートがイベントでスキルカードやPアイテムを提供する場合、
  // 対応する獲得系トリガーに +1 される（自分自身のイベントも発動回数に含む）
  const selfBonus = includeSelfTrigger ? getSelfAcquisitionBonus(card, actionCounts, pItemCountCustom) : {}

  const pItemBoosts = includePItem ? parsePItemParameterBoost(card) : []
  const selfProvidedActions =
    pItemBoosts.length > 0 || selfBonusCustom
      ? getProvidedActions(card, { includeSelfTrigger, includePItem, actionCounts, pItemCount: pItemCountCustom })
      : {}
  const limits = selfBonusCustom ? getPItemActionLimits(card, selfProvidedActions) : {}

  const parsedAbilities = card.abilities.map((a) => parseAbility(a, uncap))

  // 「イベントによるパラメータ上昇を+50%増加」のようなアビリティ
  const eventBoostAbility = parsedAbilities.find((a) => a.isEventBoost)
  const eventBoostPercent = eventBoostAbility ? eventBoostAbility.numericValue : 0
  const eventBoostMultiplier = 1 + eventBoostPercent / constant.PERCENT_DIVISOR

  // 「ボーカルパラメータボーナス+8.5%」のようなアビリティ
  const paramBonusAbility = parsedAbilities.find((a) => a.isParameterBonus)
  const paramBonusPercent = paramBonusAbility ? paramBonusAbility.numericValue : 0

  // サポートのイベントから直接のパラメータ上昇値を読み取り、ブースト倍率をかける
  const eventParamBase = parseEventParameterBoost(card)
  const eventBoost = Math.floor(eventParamBase * eventBoostMultiplier)

  const abilityBoosts: CardAbilityBoost[] = []
  const allAbilityDetails: CardAbilityDetail[] = []
  const autoCounts: Partial<Record<ActionIdType, number>> = {}

  for (const parsed of parsedAbilities) {
    // イベント倍率・パラメータボーナス%・スキップ対象はここでは計算しない
    if (parsed.isEventBoost || parsed.isParameterBonus || parsed.skipCalculation) {
      continue
    }

    // 初期値上昇: 固定で1回だけ加算される（トリガー不要）
    if (parsed.isInitialStat) {
      const value = parsed.numericValue
      abilityBoosts.push({
        nameKey: parsed.nameKey,
        parameterType: parsed.parameterType ?? undefined,
        maxCount: parsed.maxCount ?? undefined,
        trigger: parsed.triggerKey,
        count: 1,
        valuePerTrigger: value,
        total: Math.floor(value),
      })
      allAbilityDetails.push({
        nameKey: parsed.nameKey,
        parameterType: parsed.parameterType ?? undefined,
        maxCount: parsed.maxCount ?? undefined,
        trigger: parsed.triggerKey,
        count: 1,
        valuePerTrigger: value,
        total: Math.floor(value),
      })
      continue
    }

    // ベース回数 + 他サポート由来の追加回数 + 自己保有ボーナス
    // 自動発動回数の調整があれば、自動計算した自己発動分を置き換える
    const actionId = resolveActionId(parsed.triggerKey)
    const baseCount = actionCounts[actionId] ?? 0
    const extraCount = extraEventCounts[actionId] ?? 0
    const baseSelfBonus = selfBonus[actionId] ?? 0
    const effectiveSelfBonus =
      selfBonusCustom?.[actionId] !== undefined
        ? Math.min(selfBonusCustom[actionId], limits[actionId] ?? Infinity)
        : baseSelfBonus
    let totalCount = baseCount + extraCount + effectiveSelfBonus

    // 自動カウント回数を記録する（回数調整なしの値）
    if (!(actionId in autoCounts)) {
      autoCounts[actionId] = baseCount + extraCount + baseSelfBonus
    }

    // 「プロデュース中N回」の上限があれば、回数を制限する
    if (parsed.maxCount !== null && totalCount > parsed.maxCount) {
      totalCount = parsed.maxCount
    }

    // 発生率などの割合はパラメータ上昇量ではないため、合計へ加えない
    if (!parsed.isPercentage) {
      // 上昇量 = 1回あたりの値 × 回数（小数切り捨て）
      const total = totalCount > 0 ? Math.floor(parsed.numericValue * totalCount) : 0

      // 全アビリティ詳細: 0点のものも含めて記録（内訳表示用）
      allAbilityDetails.push({
        nameKey: parsed.nameKey,
        parameterType: parsed.parameterType ?? undefined,
        maxCount: parsed.maxCount ?? undefined,
        trigger: parsed.triggerKey,
        count: totalCount,
        valuePerTrigger: parsed.numericValue,
        total,
      })

      // 寄与ありのアビリティだけスコア内訳に追加
      if (totalCount > 0) {
        abilityBoosts.push({
          nameKey: parsed.nameKey,
          parameterType: parsed.parameterType ?? undefined,
          maxCount: parsed.maxCount ?? undefined,
          trigger: parsed.triggerKey,
          count: totalCount,
          valuePerTrigger: parsed.numericValue,
          total: Math.floor(parsed.numericValue * totalCount),
        })
      }
    }
  }

  // Pアイテムによるパラメータ上昇を処理する
  for (const boost of pItemBoosts) {
    // Pアイテム発動回数の回数調整があれば回数を置換する
    const boostActionId = resolveActionId(boost.triggerKey)
    const baseCount = actionCounts[boostActionId] ?? 0
    const extraCount = extraEventCounts[boostActionId] ?? 0
    const selfBonusCount =
      selfBonusCustom && boostActionId in selfBonusCustom
        ? selfBonusCustom[boostActionId]!
        : (selfProvidedActions[boostActionId] ?? 0)
    const rawCount = baseCount + extraCount + selfBonusCount

    // 自動カウント回数を記録する（回数調整なしの値）
    if (!(boostActionId in autoCounts)) {
      autoCounts[boostActionId] = rawCount
    }

    const count = pItemCountCustom?.[boostActionId] ?? rawCount
    const totalCount = boost.maxCount === null ? count : Math.min(count, boost.maxCount)

    // Pアイテムの上昇量 = 1回あたりの値 × トリガー回数（小数切り捨て）
    const total = totalCount > 0 ? Math.floor(boost.value * totalCount) : 0
    allAbilityDetails.push({
      displayName: boost.description,
      trigger: boost.triggerKey,
      effectData: boost.effectData ?? undefined,
      parameterType: boost.parameterType,
      maxCount: boost.maxCount ?? undefined,
      count: totalCount,
      valuePerTrigger: boost.value,
      total,
    })
    // 寄与があるPアイテム効果だけスコア内訳に追加
    if (total > 0) {
      abilityBoosts.push({
        displayName: boost.description,
        trigger: boost.triggerKey,
        count: totalCount,
        valuePerTrigger: boost.value,
        total,
      })
    }
  }

  // パラメータ上昇を持たないPアイテムでも、調整欄で発動条件の回数を参照できるようにする
  const effect = card.p_item?.effect
  if (effect && (!effect.limit || effect.limit.key === enums.EffectTemplateKeyType.PerProduce)) {
    const trigger = resolvePItemTriggerActionId(effect)
    if (trigger) autoCounts[trigger] ??= actionCounts[trigger] ?? 0
  }

  // 入力モードを問わず、各上昇機会のボーナスを切り捨てて合算する
  const parameterBonus = calculateParameterBonus(parameterBonusRows, {
    vocal: 0,
    dance: 0,
    visual: 0,
    [paramType]: paramBonusPercent,
  })[paramType]

  const totalIncrease = eventBoost + abilityBoosts.reduce((sum, b) => sum + b.total, 0) + parameterBonus

  return {
    cardName: card.name,
    parameterType: paramType,
    eventBoost,
    abilityBoosts,
    allAbilityDetails,
    parameterBonus,
    paramBonusPercent,
    paramBonusBase: bonusBase,
    eventBoostBase: eventParamBase,
    eventBoostPercent,
    totalIncrease,
    autoCounts,
  }
}
