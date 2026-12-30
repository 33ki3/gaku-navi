/**
 * サポートフィルタリング・ソートの純粋ロジック
 *
 * ユーザーが選んだ検索条件（名前、レアリティ、タイプ、プラン等）でサポートを絞り込み、
 * 指定されたソート方法で並び替える。
 * UIの状態に依存しない「純粋関数」として設計されている。
 */
import * as constant from '../constant'
import * as data from '../data'
import type { SupportCard } from '../types/card'
import type {
  AbilityKeywordType,
  CardExclusionFilterType,
  CardType,
  CountCustomFilter,
  EventFilterType,
  PlanType,
  RarityType,
  SortModeType,
  SourceType,
  UncapType,
} from '../types/enums'
import * as enums from '../types/enums'
import { hasSPAbility } from './cardQuery'

/**
 * ソートのみに必要なパラメータ
 *
 * useFilteredCards でソート結果をキャッシュするために
 * フィルター条件と分離して定義している。
 */
interface SortParams {
  /** 現在のソートモード（レアリティ順、スコア順、日付順、凸数順） */
  sortMode: SortModeType
  /** ソートを逆順にするかどうか */
  sortReverse: boolean
  /** サポート名 → ソート用凸数のマッピング（ソート条件変更時のみ更新） */
  sortCardUncaps: Record<string, UncapType>
  /** サポート名 → 計算スコアのマッピング（スコアソート用） */
  cardScores: Map<string, number>
}

/**
 * フィルタリングのみに必要なパラメータ
 *
 * ソート済みサポートに対してフィルター条件だけを適用する際に使う。
 */
interface FilterOnlyParams {
  /** ユーザーが入力したテキスト検索語（サポート名等で部分一致検索） */
  searchTerm: string
  /** 選択されているレアリティ（SSR、SR、R）のセット */
  selectedRarities: Set<RarityType>
  /** 選択されているタイプ（ボーカル、ダンス、ビジュアル、アシスト）のセット */
  selectedTypes: Set<CardType>
  /** 選択されているプラン（センス、ロジック）のセット */
  selectedPlans: Set<PlanType>
  /** SPアビリティ持ちのみ表示するフラグ */
  spOnly: boolean
  /** 選択されているアビリティキーワードのセット */
  selectedAbilityKeywords: Set<AbilityKeywordType>
  /** 選択されているイベント種別フィルターのセット */
  selectedEventFilters: Set<EventFilterType>
  /** 選択されている入手種別フィルターのセット */
  selectedSources: Set<SourceType>
  /** 選択されている凸数のセット */
  selectedUncaps: Set<UncapType>
  /** 選択されている回数調整フィルターのセット */
  selectedCountCustom: Set<CountCustomFilter>
  /** 回数調整済みサポート名のセット */
  countCustomCardNames: Set<string>
  /** サポート名 → 現在の凸数のマッピング（フィルタリング用） */
  cardUncaps: Record<string, UncapType>
  /** 選択中の最適編成除外状態フィルター */
  selectedCardExclusionFilters: ReadonlySet<CardExclusionFilterType>
  /** 最適編成から除外するサポート名の集合 */
  excludedCardNames: ReadonlySet<string>
}

/**
 * 選択した条件だけをあらかじめ2つのカテゴリに振り分ける。
 * 同じカテゴリ内はどれか1つ、異なるカテゴリは両方に一致したカードを表示する。
 * @param selected 選択中の絞り込み条件
 * @param first 一方のカテゴリに含まれる条件
 * @returns 1つ以上選択されているカテゴリごとの条件
 */
function selectedGroups<T>(selected: Set<T>, first: ReadonlySet<T>): T[][] {
  if (!selected.size) return []
  const left: T[] = []
  const right: T[] = []
  for (const item of selected) {
    const group = first.has(item) ? left : right
    group.push(item)
  }
  return [left, right].filter((group) => group.length > 0)
}

/**
 * 全サポートをソート条件に従って並び替える
 *
 * フィルタリングは行わない。ソート条件が変わらない間は
 * useMemo でキャッシュして再利用できる。
 *
 * @param cards - 全サポートの配列（マスターデータ）
 * @param params - ソート条件パラメータ
 * @returns ソート済みのサポート配列
 */
export function sortCards(cards: readonly SupportCard[], params: SortParams): SupportCard[] {
  const { sortMode, sortReverse, sortCardUncaps, cardScores } = params

  if (sortMode === enums.SortModeType.Date) {
    // 日付順では点数も凸数も使わない。同日のカードだけレアリティで比較する
    const sorted = [...cards].sort(
      (a, b) =>
        b.release_date.localeCompare(a.release_date) ||
        data.getRarityEntry(b.rarity).order - data.getRarityEntry(a.rarity).order,
    )
    return sortReverse ? sorted.reverse() : sorted
  }

  // 比較のたびにマスタ、点数、所持状況を引き直さず、各カードの並べ替えに必要な値を一度だけ求める
  const byScore = sortMode === enums.SortModeType.Score && cardScores.size > 0
  const ranked = cards.map((card) => ({
    card,
    rarity: data.getRarityEntry(card.rarity).order,
    uncap: sortCardUncaps[card.name] ?? constant.DEFAULT_UNCAP,
    score: byScore ? cardScores.get(card.name)! : 0,
  }))
  if (sortMode === enums.SortModeType.Uncap) {
    ranked.sort(
      (a, b) => b.uncap - a.uncap || b.rarity - a.rarity || b.card.release_date.localeCompare(a.card.release_date),
    )
  } else {
    ranked.sort((a, b) => {
      const score = b.score - a.score
      if (score !== 0) return score
      return b.rarity - a.rarity || b.uncap - a.uncap || b.card.release_date.localeCompare(a.card.release_date)
    })
  }

  if (sortReverse) ranked.reverse()
  return ranked.map((row) => row.card)
}

/**
 * ソート済みサポートをフィルター条件で絞り込む
 *
 * 入力のソート順がそのまま維持される。
 * ソート結果がキャッシュされている場合、フィルター条件だけ変わったときに
 * ソートを再実行せず O(n) のフィルタリングだけで済む。
 *
 * @param sortedCards - ソート済みの全サポート配列
 * @param params - フィルター条件パラメータ
 * @returns フィルター適用後のサポート配列（ソート順維持）
 */
export function filterSortedCards(sortedCards: readonly SupportCard[], params: FilterOnlyParams): SupportCard[] {
  const {
    searchTerm,
    selectedRarities,
    selectedTypes,
    selectedPlans,
    spOnly,
    selectedAbilityKeywords,
    selectedEventFilters,
    selectedSources,
    selectedUncaps,
    selectedCountCustom,
    countCustomCardNames,
    cardUncaps,
    selectedCardExclusionFilters,
    excludedCardNames,
  } = params

  const term = searchTerm.toLowerCase()
  const abilities = selectedGroups(selectedAbilityKeywords, data.AbilityCategoryParam).map(
    (group) => new Set(group.flatMap((keyword) => data.AbilityKeywordMap.get(keyword)?.triggers ?? [])),
  )
  const events = selectedGroups(selectedEventFilters, data.EventCategoryAcquire).map(
    (group) => new Set(group.flatMap(data.getEventFilterEffects)),
  )
  return sortedCards.filter((card) => {
    if (selectedCardExclusionFilters.size) {
      const exclusion = excludedCardNames.has(card.name)
        ? enums.CardExclusionFilterType.Excluded
        : enums.CardExclusionFilterType.NotExcluded
      if (!selectedCardExclusionFilters.has(exclusion)) return false
    }

    // 各絞り込み条件をチェック（セットが空＝未選択 → フィルターしない）
    if (selectedRarities.size > 0 && !selectedRarities.has(card.rarity)) return false
    if (selectedTypes.size > 0 && !selectedTypes.has(card.type)) return false
    if (selectedPlans.size > 0 && !selectedPlans.has(card.plan)) return false
    if (spOnly && !hasSPAbility(card)) return false
    if (selectedSources.size > 0 && !selectedSources.has(card.source)) return false
    if (selectedUncaps.size && !selectedUncaps.has(cardUncaps[card.name] ?? constant.DEFAULT_UNCAP)) return false

    // 回数調整フィルター: 片方のみ選択時に絞り込む（両方 or 未選択は全件表示）
    if (selectedCountCustom.size === 1) {
      const isCustom = countCustomCardNames.has(card.name)
      if (selectedCountCustom.has(enums.CountCustomFilter.Adjusted) && !isCustom) return false
      if (selectedCountCustom.has(enums.CountCustomFilter.Unadjusted) && isCustom) return false
    }

    for (const group of abilities) {
      if (!card.abilities.some((ability) => group.has(ability.trigger_key))) return false
    }
    for (const group of events) {
      if (!card.events.some((event) => group.has(event.effect_type))) return false
    }

    // 文字列の比較は他の条件に一致したカードに限る
    if (
      term &&
      !card.name.toLowerCase().includes(term) &&
      !(card.p_item?.name && card.p_item.name.toLowerCase().includes(term)) &&
      !(card.skill_card?.name && card.skill_card.name.toLowerCase().includes(term)) &&
      !card.events.some((e) => e.title.toLowerCase().includes(term))
    ) {
      return false
    }

    return true
  })
}
