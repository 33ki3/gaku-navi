/** サポートカードのマスタを読み込み、各画面で使う一覧を初期化する */
import type { Ability, SupportCard, SupportCardDefinition, SupportEvent } from '../../types/card'
import { CardType, EventEffectType } from '../../types/enums'
import { deriveAbilityConfig } from '../../utils/abilityDeriver'
import { resolveAbilityValues } from '../../utils/abilityValueResolver'
import { normalizeCardSearch } from '../../utils/cardSearch'
import { ABILITY_WITHOUT_PARAMETER_TYPE, MASTER_ABILITY_FLAGS } from './abilityConfig'
import { ABILITY_MAX_COUNT } from './abilitySlot'
import {
  SUPPORT_EVENT_RELEASES_BY_RARITY,
  deriveIsEventSource,
  deriveSupportEventEffectType,
  getSupportEventParamValue,
} from './supportEventMetadata'
import { type TypeDisplayEntry, getTypeEntry } from './typeDisplay'

/** 開発時も本番もカードごとの配列を受け取り、凸別値を含む計算用データにする */
export function inflateCards(rawCards: unknown): SupportCard[] {
  if (!Array.isArray(rawCards)) throw new Error('Card data must be an array')
  return rawCards.map(restoreCard)
}

/** カードの入手元と枠順から、アビリティとサポートイベントの省略項目を補う */
function restoreCard(card: SupportCardDefinition): SupportCard {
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
      values: resolveAbilityValues(source, ability, index),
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

/**
 * アプリ全体で参照するサポートカード一覧
 * 起動時に読み込み、以降は各画面から同じ一覧を参照する
 */
export let AllCards: SupportCard[] = []

let cardNames: Map<string, { type: TypeDisplayEntry; searchKey: string }> | undefined

/**
 * スクショの結果表示と候補検索で使うタイプ色と検索語を、最初の参照時にまとめて作る
 *
 * @param name マスターに登録された表示名
 * @returns タイプの表示情報と正規化した検索語。マスターにない名前ではundefined
 */
export function getCardNameEntry(name: string) {
  cardNames ??= new Map(
    AllCards.map((card) => [card.name, { type: getTypeEntry(card.type), searchKey: normalizeCardSearch(card.name) }]),
  )
  return cardNames.get(name)
}

/** 外部から読み込んだカードデータを、アプリ全体で使う形へ初期化する */
export function initializeCards(rawCards: unknown): void {
  AllCards = inflateCards(rawCards)
  cardNames = undefined
}
