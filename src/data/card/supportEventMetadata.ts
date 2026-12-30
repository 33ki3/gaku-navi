/** サポートカードとイベントの共通属性を補完する規則 */
import { EventEffectType, RarityType, ReleaseConditionType, SourceType } from '../../types/enums'
import { EVENT_PARAM_VALUE } from './eventPattern'

/** レアリティとイベント位置から復元する解放条件 */
export const SUPPORT_EVENT_RELEASES_BY_RARITY: Readonly<Record<RarityType, readonly ReleaseConditionType[]>> = {
  [RarityType.R]: [ReleaseConditionType.Initial, ReleaseConditionType.Lv20],
  [RarityType.SR]: [ReleaseConditionType.Initial, ReleaseConditionType.Lv20],
  [RarityType.SSR]: [ReleaseConditionType.Initial, ReleaseConditionType.Lv20, ReleaseConditionType.Lv40],
}

/** レアリティとイベント位置から復元する既定の効果タイプ */
const SUPPORT_EVENT_EFFECT_TYPES_BY_RARITY: Partial<Record<RarityType, readonly (EventEffectType | undefined)[]>> = {
  [RarityType.R]: [EventEffectType.ParamBoost, EventEffectType.PpGain],
  [RarityType.SR]: [undefined, EventEffectType.ParamBoost],
  [RarityType.SSR]: [undefined, EventEffectType.ParamBoost],
}

/** イベント枠と獲得アイテムから復元できる既定の効果タイプ */
export function deriveSupportEventEffectType(
  rarity: RarityType,
  eventIndex: number,
  hasPItem: boolean,
  hasSkillCard: boolean,
): EventEffectType | undefined {
  const configured = SUPPORT_EVENT_EFFECT_TYPES_BY_RARITY[rarity]?.[eventIndex]
  if (configured !== undefined) return configured

  if ((rarity !== RarityType.SR && rarity !== RarityType.SSR) || eventIndex !== 0 || hasPItem === hasSkillCard) {
    return undefined
  }

  return hasPItem ? EventEffectType.PItem : EventEffectType.SkillCard
}

/** イベントSSRの凸別能力値に使う、入手元から復元できるフラグ */
const EVENT_SUPPORT_SOURCES: ReadonlySet<SourceType> = new Set([
  SourceType.CoinGacha,
  SourceType.Event,
  SourceType.Shop,
])

export function deriveIsEventSource(rarity: RarityType, source: SourceType): boolean {
  return rarity === RarityType.SSR && EVENT_SUPPORT_SOURCES.has(source)
}

/** カード追加フォームと同じ上昇量を使うのは、各レアリティの基本の上昇イベントだけ */
export function getSupportEventParamValue(rarity: RarityType, eventIndex: number): number | undefined {
  return eventIndex === (rarity === RarityType.R ? 0 : 1) ? EVENT_PARAM_VALUE[rarity] : undefined
}
