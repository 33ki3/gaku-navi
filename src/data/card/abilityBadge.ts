/**
 * アビリティバッジ構築ユーティリティ。
 *
 * サポートごとに、スコアに寄与するアビリティキーワードのバッジ一覧を構築する。
 * カード一覧のバッジ表示に使用する。
 */
import type { TranslationKey } from '../../i18n'
import type { SupportCard } from '../../types/card'
import type { AbilityKeywordType } from '../../types/enums'
import { AbilityKeywordMap, AbilityKeywordsByTrigger } from './abilityKeyword'

/** 採点対象のアビリティだけを一覧バッジに変換する。同じ分類は1つにまとめてマスタ順に表示する */
export function buildAbilityBadgeMap(cards: SupportCard[]): Map<string, TranslationKey[]> {
  const map = new Map<string, TranslationKey[]>()
  const selected = new Set<AbilityKeywordType>()
  for (const card of cards) {
    selected.clear()
    for (const ability of card.abilities) {
      if (ability.skip_calculation) continue
      const categories = AbilityKeywordsByTrigger.get(ability.trigger_key)
      if (!categories) continue
      for (const { id } of categories) selected.add(id)
    }
    if (!selected.size) continue
    const badges: TranslationKey[] = []
    for (const { id, badge } of AbilityKeywordMap.values()) {
      if (selected.has(id)) badges.push(badge)
    }
    map.set(card.name, badges)
  }
  return map
}
