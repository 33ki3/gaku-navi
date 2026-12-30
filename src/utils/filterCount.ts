import type { PersistedFilterState } from '../types/app'

/**
 * 検索文字列を含む、現在適用中の絞り込み条件数を数える
 *
 * @param filters - 現在のフィルター状態
 * @returns 適用中の条件数
 */
export function getActiveFilterCount(filters: PersistedFilterState): number {
  return (
    filters.rarities.length +
    filters.types.length +
    filters.plans.length +
    (filters.spOnly ? 1 : 0) +
    filters.abilityKeywords.length +
    filters.eventFilters.length +
    filters.sources.length +
    filters.uncaps.length +
    filters.countCustom.length +
    filters.cardExclusionFilters.length +
    (filters.searchTerm.trim() ? 1 : 0)
  )
}
