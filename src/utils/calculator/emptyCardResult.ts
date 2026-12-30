/** 未所持などで採点結果がないカードにも詳細を表示できるようにする */
import type { CardCalculationResult, SupportCard } from '../../types/card'

/** カード名と属性を保持し、点数は0、能力の内訳と発動回数は空にする */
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
