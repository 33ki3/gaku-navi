/** カードマスタの省略項目を、アプリと回帰テストで同じ規則に従って補う */
import type { Ability, SupportCard, SupportCardDefinition, SupportEvent } from '../../types/card'
import { CardType, EventEffectType } from '../../types/enums'
import { deriveAbilityConfig } from '../../utils/abilityDeriver'
import type { resolveAbilityValues } from '../../utils/abilityValueResolver'
import { ABILITY_WITHOUT_PARAMETER_TYPE, MASTER_ABILITY_FLAGS } from './abilityConfig'
import { ABILITY_MAX_COUNT } from './abilitySlot'
import {
  SUPPORT_EVENT_RELEASES_BY_RARITY,
  deriveIsEventSource,
  deriveSupportEventEffectType,
  getSupportEventParamValue,
} from './supportEventMetadata'

/**
 * 入手先と枠順から省略項目を復元する。回帰比較はマスタに明記された凸別値だけを比較するため、
 * 表示・計算用の段階表を適用するのはアプリから読み込むときだけ。
 */
export function restoreCardDefinitions(rawCards: unknown, getValues?: typeof resolveAbilityValues): SupportCard[] {
  if (!Array.isArray(rawCards)) throw new Error('Card data must be an array')
  return rawCards.map((card: SupportCardDefinition) => restoreCard(card, getValues))
}

function restoreCard(card: SupportCardDefinition, getValues?: typeof resolveAbilityValues): SupportCard {
  const { rarity, type, name, p_item = null, skill_card = null } = card
  const parameterType = card.parameter_type ?? (type === CardType.Assist ? undefined : type)
  if (parameterType === undefined) throw new Error('Missing parameter_type on ' + name)

  // 配布SSRの段階表を選ぶ前に入手元を解決する。個別に指定されたfalseも尊重する
  const source =
    card.is_event_source === undefined && deriveIsEventSource(rarity, card.source)
      ? { ...card, is_event_source: true }
      : card
  const abilities = card.abilities.map((ability, index): Ability => {
    const key = ability.name_key
    const target = ability.parameter_type ?? (ABILITY_WITHOUT_PARAMETER_TYPE.has(key) ? undefined : parameterType)
    const max = ability.max_count ?? ABILITY_MAX_COUNT[key]
    const resolved: Ability = {
      ...deriveAbilityConfig(key, target),
      ...MASTER_ABILITY_FLAGS[key],
      ...ability,
      values: getValues?.(source, ability, index) ?? ability.values ?? {},
    }
    if (target !== undefined) resolved.parameter_type = target
    if (max !== undefined) resolved.max_count = max
    return resolved
  })

  // 獲得物から効果を一意に決められない枠は、マスタの明示指定を必須にする
  const events = card.events.map((event, index): SupportEvent => {
    const release = event.release ?? SUPPORT_EVENT_RELEASES_BY_RARITY[rarity][index]
    const effect =
      event.effect_type ?? deriveSupportEventEffectType(rarity, index, p_item !== null, skill_card !== null)
    if (!release || !effect) throw new Error('Missing event data on ' + name + ' at ' + index)
    const result: SupportEvent = { ...event, release, effect_type: effect, title: event.title ?? '' }
    if (effect === EventEffectType.ParamBoost) {
      if (type !== CardType.Assist) result.param_type ??= parameterType
      const amount = getSupportEventParamValue(rarity, index)
      if (amount !== undefined) result.param_value ??= amount
    }
    return result
  })
  return { ...source, parameter_type: parameterType, abilities, events, p_item, skill_card }
}
