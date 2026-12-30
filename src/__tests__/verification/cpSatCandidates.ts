/** アプリの探索とは独立してCP-SATの候補を列挙し、単体点と発動回数は共通のWASMで求める */
import * as constant from '../../constant'
import { TriggerActionMap } from '../../data/score'
import type { CardScoreCalculationContext } from '../../types/calculation'
import type { ParameterValues, SupportCard } from '../../types/card'
import * as enums from '../../types/enums'
import type { OptimizeInput } from '../../types/unitOptimizer'
import {
  type CardScoringOutput,
  calculateCardParametersWithProvidedActionsWasm,
} from '../../utils/calculator/cardScoringWasm'
import { getLockedRentalCardName } from '../../utils/unitCardSelection'

/** 同じ凸数で通常・レンタルの両方に使える場合は、まとめて1回だけ採点する */
interface ScoringEntry {
  card: SupportCard
  uncap: enums.UncapType
  normal: boolean
  rental: boolean
}

/** SP制約を満たせる属性をカードマスターから読み取る */
function readSpCategory(card: SupportCard): enums.SpCategoryType {
  for (const ability of card.abilities) {
    switch (ability.trigger_key) {
      case enums.TriggerKeyType.VoSpLessonRate:
        return enums.SpCategoryType.Vocal
      case enums.TriggerKeyType.DaSpLessonRate:
        return enums.SpCategoryType.Dance
      case enums.TriggerKeyType.ViSpLessonRate:
        return enums.SpCategoryType.Visual
      case enums.TriggerKeyType.SpLessonRateAll:
        return enums.SpCategoryType.All
    }
  }
  return enums.SpCategoryType.None
}

/** プラン、固定、除外、所持状況に沿って、順位を付けずに全カードの利用可能な枠を求める */
function listScoringEntries(input: OptimizeInput): ScoringEntry[] {
  const { settings, scoreSettings, cardUncaps } = input
  const locked = new Set(settings.lockedCards)
  const excluded = new Set(input.excludedCardNames)
  const fixedRental = getLockedRentalCardName(settings)
  const entries: ScoringEntry[] = []
  // プランは全カードに適用し、固定カードだけは個別の除外や属性の絞り込みより優先する
  for (const card of input.allCards) {
    if (card.plan !== settings.plan && card.plan !== enums.PlanType.Free) continue
    const fixed = locked.has(card.name)
    if (
      !fixed &&
      (excluded.has(card.name) ||
        (settings.allowedTypes.length > 0 && !settings.allowedTypes.includes(card.type)) ||
        (settings.excludeContestSkillCards && card.skill_card) ||
        (settings.excludeContestPItems && card.p_item?.memory === enums.PItemMemoryType.Memorizable))
    )
      continue

    // 未所持でも固定したカードは4凸で扱い、レンタルは所持状況によらず4凸で比較する
    const owned = cardUncaps[card.name] ?? constant.DEFAULT_UNCAP
    const uncap =
      scoreSettings.useFixedUncap || (fixed && owned === enums.UncapType.NotOwned) ? enums.UncapType.Four : owned
    const normal = card.name !== fixedRental && uncap !== enums.UncapType.NotOwned
    const rental = fixedRental ? card.name === fixedRental : !fixed
    const shared = normal && rental && uncap === enums.UncapType.Four
    if (normal) entries.push({ card, uncap, normal: true, rental: shared })
    if (rental && !shared) entries.push({ card, uncap: enums.UncapType.Four, normal: false, rental: true })
  }
  return entries
}

/** CP-SATが編成全体で加算するパラメータボーナスは、候補の単体点から差し引く */
function toCpSatCandidate(card: SupportCard, score: CardScoringOutput) {
  const { result, providedActions } = score
  const paramBonusPercent: ParameterValues = { vocal: 0, dance: 0, visual: 0 }
  paramBonusPercent[card.parameter_type] = result.paramBonusPercent
  // 同じトリガーが複数あっても、各能力の使用済み回数と上限を組にして渡す
  const synergyAbilities = result.allAbilityDetails.flatMap((detail) => {
    const actionId = TriggerActionMap[detail.trigger]
    if (!detail.nameKey || !actionId || actionId === enums.ActionIdType.Nothing) return []
    return [
      { actionId, parsedValue: detail.valuePerTrigger, maxCount: detail.maxCount ?? null, usedCount: detail.count },
    ]
  })
  return {
    name: card.name,
    type: card.type,
    parameterType: card.parameter_type,
    spCategory: readSpCategory(card),
    baseScoreWithoutParamBonus: result.totalIncrease - result.parameterBonus,
    parameterBonus: result.parameterBonus,
    paramBonusPercent,
    providedActions,
    synergyAbilities,
  }
}

/** 通常枠とレンタル枠で共通の候補1枚分の情報 */
export type CpSatCandidate = ReturnType<typeof toCpSatCandidate>

/**
 * 全候補を一括で採点し、CP-SATで利用できる枠ごとに振り分ける
 *
 * @param input 検証対象の全カードと編成条件
 * @param schedule 検証対象の行動回数とパラメータ上昇機会
 * @returns 通常枠とレンタル枠に使えるカードの採点情報
 */
export function prepareCpSatCandidates(input: OptimizeInput, schedule: CardScoreCalculationContext) {
  const entries = listScoringEntries(input)
  const scores = calculateCardParametersWithProvidedActionsWasm(
    entries.map(({ card, uncap }) => ({
      card,
      uncap,
      actionCounts: schedule.effectiveCounts,
      custom: input.cardCountCustom?.[card.name],
    })),
    schedule.parameterBonusRows,
    input.scoreSettings.includeSelfTrigger,
    input.scoreSettings.includePItem,
  )
  // 一括採点は入力順で返るため、凸数が異なる同名カードを取り違えないよう位置で対応付ける
  const candidates = entries.map(({ card }, index) => {
    const score = scores[index]
    if (!score || score.result.cardName !== card.name) throw new Error(`Missing score for ${card.name}`)
    return toCpSatCandidate(card, score)
  })
  return {
    normalCandidates: candidates.filter((_, index) => entries[index]?.normal),
    rentalCandidates: candidates.filter((_, index) => entries[index]?.rental),
  }
}
