/**
 * WebMCPの検索結果・計算結果・現在状態を公開形式へ変換する
 *
 * アプリのカード・計算モデルから必要な項目だけを取り出し、
 * ページ情報を付ける
 */
import { getSnapshotUncap } from '../application/query/calculationQuery'
import * as data from '../data'
import { type TranslationKey, getLabelTemplate } from '../i18n'
import type { CalculationSnapshot, CalculationSnapshotInput } from '../types/calculation'
import type {
  CardAbilityBoost,
  CardCalculationResult,
  CardCountCustom,
  ScoreSettings,
  SupportCard,
} from '../types/card'
import * as enums from '../types/enums'
import type { UnitResult, UnitSimulatorSettings } from '../types/unit'
import { normalizeCardSearch } from '../utils/cardSearch'
import { getAbilityNameLabelKey } from '../utils/display/effectLabels'
import { getActiveFilterCount } from '../utils/filterCount'
import { isRecord } from '../utils/valueValidation'
import * as webMcpConstant from './constants'
import type {
  WebMcpCalculationState,
  WebMcpCardCountCustom,
  WebMcpCardDetail,
  WebMcpCardSummary,
  WebMcpCurrentAppState,
  WebMcpCurrentAppStateOptions,
  WebMcpCurrentAppStateSections,
  WebMcpFilterState,
  WebMcpJsonObject,
  WebMcpJsonValue,
  WebMcpPageInfo,
  WebMcpPageOptions,
  WebMcpRuntime,
  WebMcpScoreBreakdown,
  WebMcpScoreBreakdownItem,
  WebMcpScoreResult,
  WebMcpScoreSettings,
  WebMcpUnitResultSummary,
  WebMcpUnitSettings,
} from './types'
import * as webMcp from './types'

/**
 * 一覧・比較結果へ返すカード概要を作る
 *
 * @param card - 変換対象のサポートカード
 * @returns 詳細を省いたカード概要
 */
export function createCardSummary(card: SupportCard): WebMcpCardSummary {
  // 一覧・比較結果では計算に不要な巨大な詳細を省き、識別と絞り込みに必要な項目だけ返す
  return {
    name: card.name,
    rarity: card.rarity,
    plan: card.plan,
    type: card.type,
    parameter_type: card.parameter_type,
    source: card.source,
    source_detail: card.source_detail ?? null,
    release_date: card.release_date,
  }
}

/**
 * JSONへ変換できる値を新しいオブジェクトへコピーする
 *
 * @param value - コピー対象の値
 * @returns WebMCPへ公開できるJSON値
 */
function cloneJsonValue(value: unknown): WebMcpJsonValue {
  if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value
  }
  if (Array.isArray(value)) return value.map(cloneJsonValue)
  if (isRecord(value)) {
    const result: WebMcpJsonObject = {}
    for (const [key, child] of Object.entries(value)) {
      if (child !== undefined) result[key] = cloneJsonValue(child)
    }
    return result
  }
  // WebMCPのwire結果へ渡す外部データはJSON互換値だけを残し、関数やclassなどは公開しない
  return null
}

/**
 * JSONオブジェクトとして公開できる値か判定する
 *
 * @param value - 判定対象のJSON値
 * @returns JSONオブジェクトの場合はtrue
 */
function isJsonObject(value: WebMcpJsonValue): value is WebMcpJsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * 詳細項目をJSONオブジェクトへ変換する
 *
 * @param value - 変換対象の値
 * @returns JSONオブジェクト、不正な値の場合は空オブジェクト
 */
function cloneJsonObject(value: unknown): WebMcpJsonObject {
  const cloned = cloneJsonValue(value)
  return isJsonObject(cloned) ? cloned : {}
}

/**
 * サポートカードの詳細をWebMCPへ返す公開形式へ変換する
 *
 * @param card - 変換対象のサポートカード
 * @returns WebMCPへ公開するカード詳細
 */
export function createCardDetail(
  card: SupportCard,
  sections: readonly webMcp.WebMcpCardDetailSectionType[] = [],
): WebMcpCardDetail {
  const detail: WebMcpCardDetail = {
    ...createCardSummary(card),
  }
  if (sections.includes(webMcp.WebMcpCardDetailSection.Abilities)) {
    detail.is_event_source = card.is_event_source ?? null
    detail.abilities = card.abilities.map((ability) => ({
      name_key: ability.name_key,
      values: { ...ability.values },
      trigger_key: ability.trigger_key,
      ...(ability.parameter_type === undefined ? {} : { parameter_type: ability.parameter_type }),
      ...(ability.max_count === undefined ? {} : { max_count: ability.max_count }),
      ...(ability.is_percentage === undefined ? {} : { is_percentage: ability.is_percentage }),
      ...(ability.is_event_boost === undefined ? {} : { is_event_boost: ability.is_event_boost }),
      ...(ability.is_parameter_bonus === undefined ? {} : { is_parameter_bonus: ability.is_parameter_bonus }),
      ...(ability.is_initial_stat === undefined ? {} : { is_initial_stat: ability.is_initial_stat }),
      ...(ability.skip_calculation === undefined ? {} : { skip_calculation: ability.skip_calculation }),
    }))
  }
  if (sections.includes(webMcp.WebMcpCardDetailSection.Events)) {
    detail.is_event_source = card.is_event_source ?? null
    detail.events = card.events.map((event) => ({
      release: event.release,
      effect_type: event.effect_type,
      ...(event.param_type === undefined ? {} : { param_type: event.param_type }),
      ...(event.param_value === undefined ? {} : { param_value: event.param_value }),
      title: event.title,
    }))
  }
  if (sections.includes(webMcp.WebMcpCardDetailSection.PItem)) {
    detail.p_item = card.p_item === null ? null : cloneJsonObject(card.p_item)
  }
  if (sections.includes(webMcp.WebMcpCardDetailSection.SkillCard)) {
    detail.skill_card = card.skill_card === null ? null : cloneJsonObject(card.skill_card)
  }
  return detail
}

// 組み込みカードの検索語は初回だけ作る。ユーザー定義カードは同名の編集も反映する
const searchTextByCard = new WeakMap<SupportCard, string>()

const searchLabels = new Map<TranslationKey, string>()

/** 検索では凸数によって変わる数値を除き、各属性・アビリティ名を一度だけ翻訳する */
function getSearchLabel(key: TranslationKey): string {
  let text = searchLabels.get(key)
  if (text === undefined) {
    text = getLabelTemplate(key).replaceAll(/{{(?:count|value)}}/g, ' ')
    searchLabels.set(key, text)
  }
  return text
}

/** 一覧・詳細の日本語表記と、従来の検索で使える内部IDの両方を含める */
export function createCardSearchText(card: SupportCard): string {
  const cached = searchTextByCard.get(card)
  if (cached !== undefined) return cached
  const fields = [card.name, card.rarity, card.plan, card.type, card.parameter_type, card.source, card.source_detail]
  const labels = [
    getSearchLabel(data.getTypeEntry(card.type).displayLabel),
    getSearchLabel(data.getPlanBadge(card.plan).label),
    getSearchLabel(data.getSourceEntry(card.source).label),
  ]
  for (const ability of card.abilities) {
    fields.push(ability.name_key, ability.trigger_key)
    if (!ability.name_key) continue
    const param = ability.parameter_type ? getSearchLabel(data.getParamLabel(ability.parameter_type)) : ''
    const name = getSearchLabel(getAbilityNameLabelKey(ability.name_key)).replaceAll('{{param}}', param)
    labels.push(name)
    for (const { label } of data.AbilityKeywordsByTrigger.get(ability.trigger_key) ?? [])
      labels.push(getSearchLabel(label))
  }
  for (const event of card.events) fields.push(event.title, event.effect_type)
  fields.push(card.p_item?.name, card.skill_card?.name, ...labels)
  const text = normalizeCardSearch(fields.join(' '))
  if (card.source !== enums.SourceType.User) searchTextByCard.set(card, text)
  return text
}

/**
 * 計算結果内訳の公開項目へ変換する
 *
 * @param result - 変換対象のカード計算結果
 * @returns WebMCP公開用の計算内訳
 */
function createScoreBreakdown(result: CardCalculationResult): WebMcpScoreBreakdown {
  const mapItem = (item: CardAbilityBoost): WebMcpScoreBreakdownItem => ({
    ...(item.nameKey === undefined ? {} : { nameKey: item.nameKey }),
    ...(item.parameterType === undefined ? {} : { parameterType: item.parameterType }),
    ...(item.maxCount === undefined ? {} : { maxCount: item.maxCount }),
    ...(item.displayName === undefined ? {} : { displayName: item.displayName }),
    trigger: item.trigger,
    count: item.count,
    valuePerTrigger: item.valuePerTrigger,
    total: item.total,
  })

  return {
    cardName: result.cardName,
    parameterType: result.parameterType,
    eventBoost: result.eventBoost,
    // カードが保持する詳細はそのまま公開せず、実際に点数へ寄与した行だけを返す
    abilityBoosts: result.abilityBoosts.map(mapItem),
    parameterBonus: result.parameterBonus,
    paramBonusPercent: result.paramBonusPercent,
    paramBonusBase: result.paramBonusBase,
    eventBoostBase: result.eventBoostBase,
    eventBoostPercent: result.eventBoostPercent,
    totalIncrease: result.totalIncrease,
    autoCounts: { ...result.autoCounts },
  }
}

/**
 * 点数設定をWebMCPへ返す公開形式へ変換する
 *
 * @param settings - 変換対象の点数設定
 * @returns WebMCP公開用の点数設定
 */
export function createScoreSettings(settings: ScoreSettings): WebMcpScoreSettings {
  return {
    name: settings.name,
    scenario: settings.scenario,
    difficulty: settings.difficulty,
    parameterBonusBase: { ...settings.parameterBonusBase },
    actionCounts: { ...settings.actionCounts },
    scheduleSelections: Object.fromEntries(
      Object.entries(settings.scheduleSelections).map(([week, activityId]) => [
        week,
        data.getScheduleActivityForMode(activityId, settings.scenario, settings.hifLessonSplitSub),
      ]),
    ),
    useScheduleLimits: settings.useScheduleLimits,
    includeSelfTrigger: settings.includeSelfTrigger,
    includePItem: settings.includePItem,
    useFixedUncap: settings.useFixedUncap,
    useCustomMode: settings.useCustomMode,
    customParamBonusRows: settings.customParamBonusRows.map((row) => ({ ...row })),
    customClassBonus: { ...settings.customClassBonus },
    customNonBonusGain: { ...settings.customNonBonusGain },
    hifExamRatios: settings.hifExamRatios.map((row) => ({ ...row })),
    hifLessonSplitSub: settings.hifLessonSplitSub,
  }
}

/**
 * 最適編成設定をWebMCPへ返す公開形式へ変換する
 *
 * @param settings - 変換対象の最適編成設定
 * @returns WebMCP公開用の最適編成設定
 */
function createUnitSettings(settings: UnitSimulatorSettings): WebMcpUnitSettings {
  return {
    plan: settings.plan,
    allowedTypes: [...settings.allowedTypes],
    spConstraint: { ...settings.spConstraint },
    typeCountMin: { ...settings.typeCountMin },
    typeCountMax: { ...settings.typeCountMax },
    paramBonusPercent: { ...settings.paramBonusPercent },
    rentalCardName: settings.rentalCardName,
    lockedCards: [...settings.lockedCards],
    selectedCards: [...settings.selectedCards],
    excludedCardNames: [...settings.excludedCardNames],
    initialParams: { ...settings.initialParams },
    ...(settings.paramCapOverride === undefined ? {} : { paramCapOverride: settings.paramCapOverride }),
    ...(settings.unifyRentalLock === undefined ? {} : { unifyRentalLock: settings.unifyRentalLock }),
    ...(settings.excludeContestSkillCards === undefined
      ? {}
      : { excludeContestSkillCards: settings.excludeContestSkillCards }),
    ...(settings.excludeContestPItems === undefined ? {} : { excludeContestPItems: settings.excludeContestPItems }),
    ...(settings.ignoreCardExclusions === undefined ? {} : { ignoreCardExclusions: settings.ignoreCardExclusions }),
  }
}

/**
 * カード別回数調整をWebMCPへ返す公開形式へ変換する
 *
 * @param custom - 変換対象のカード別回数調整
 * @returns WebMCP公開用のカード別回数調整
 */
function createCardCountCustom(custom: CardCountCustom): Record<string, WebMcpCardCountCustom> {
  return Object.fromEntries(
    Object.entries(custom).map(([cardName, values]) => [
      cardName,
      {
        ...(values.selfTrigger === undefined ? {} : { selfTrigger: { ...values.selfTrigger } }),
        ...(values.pItemCount === undefined ? {} : { pItemCount: { ...values.pItemCount } }),
      },
    ]),
  )
}

/**
 * ページ指定したキー・値を公開ページへ変換する
 *
 * @param entries - ページング対象のキー・値一覧
 * @param options - 開始位置と取得件数
 * @returns ページング済みの公開値とページ情報
 */
function createPage<T>(entries: ReadonlyArray<readonly [string, T]>, options: WebMcpPageOptions) {
  const values: Record<string, T> = {}
  for (const [key, value] of entries.slice(options.offset, options.offset + options.limit)) values[key] = value
  return {
    values,
    pagination: createPageInfo(options.offset, options.limit, entries.length),
  }
}

/**
 * 計算条件をWebMCPへ返す公開形式へ変換する
 *
 * @param snapshot - 変換対象の計算条件
 * @param options - カード別データのページ指定
 * @returns WebMCPへ公開する計算状態
 */
export function createCalculationState(
  snapshot: CalculationSnapshot,
  options: WebMcpPageOptions = { offset: 0, limit: webMcpConstant.WEB_MCP_DEFAULT_PAGE_LIMIT },
): WebMcpCalculationState {
  return {
    scoreSettings: createScoreSettings(snapshot.scoreSettings),
    unitSettings: createUnitSettings(snapshot.unitSettings),
    cardUncaps: createPage(Object.entries(snapshot.cardUncaps), options),
    cardCountCustom: createPage(Object.entries(createCardCountCustom(snapshot.cardCountCustom)), options),
  }
}

/** 未所持などの未計算と、採点して0点になったカードを区別する */
export function createScoreSummary(
  snapshot: CalculationSnapshotInput,
  card: SupportCard,
  total?: number,
): WebMcpScoreResult {
  return { uncap: getSnapshotUncap(snapshot, card), score: total ?? 0, calculated: total !== undefined }
}

/**
 * 現在または一時変更後の点数結果を公開形式へ変換する
 *
 * @param snapshot - 点数計算に使う計算条件
 * @param card - 計算対象のサポートカード
 * @returns WebMCPへ公開する点数結果
 * @param result - 一覧または比較で採点済みの結果。対象外も再計算しない
 * @param includeDetails - 内訳を付けるか
 */
export function createScoreResult(
  snapshot: CalculationSnapshotInput,
  card: SupportCard,
  result: CardCalculationResult | null | undefined,
  includeDetails: boolean,
): WebMcpScoreResult {
  return {
    ...createScoreSummary(snapshot, card, result?.totalIncrease),
    ...(includeDetails && { breakdown: result ? createScoreBreakdown(result) : null }),
  }
}

/**
 * 最適編成結果からカード名と点数を取り出す
 *
 * @param result - 変換対象の最適編成結果
 * @param includeDetails - ボーナスと各カードの点数内訳を付けるか
 * @returns WebMCPへ公開する最適編成概要。結果がない場合はnull
 */
export function createUnitResultSummary(
  result: UnitResult | null,
  includeDetails: boolean,
): WebMcpUnitResultSummary | null {
  // 複雑なカード情報を、比較結果に必要なメンバー情報だけへ絞る
  if (result === null) return null
  return {
    totalScore: result.totalScore,
    ...(includeDetails && {
      totalParamBonusPercent: { ...result.totalParamBonusPercent },
      parameterBonus: { ...result.parameterBonus },
      parameterBonusBase: { ...result.parameterBonusBase },
      outsideParamBonusPercent: { ...result.outsideParamBonusPercent },
    }),
    members: result.members.map((member) => ({
      name: member.card.name,
      uncap: member.uncap,
      isRental: member.isRental,
      effectiveScore: member.result.totalIncrease + member.supportSynergy,
      ...(includeDetails && {
        score: member.result.totalIncrease,
        supportSynergy: member.supportSynergy,
        paramBonusPercent: { ...member.paramBonusPercent },
      }),
    })),
  }
}

/**
 * 現在のフィルター状態をJSONで扱える形へ変換する
 *
 * @param runtime - 現在のフィルター状態を取得する処理
 * @returns WebMCPへ公開するフィルター状態
 */
export function createFilterState(runtime: WebMcpRuntime): WebMcpFilterState {
  // 画面側の集合を配列へコピーし、比較や取り消しでも同じ形式を使う
  const state = runtime.getFilterState()
  return {
    searchTerm: state.searchTerm,
    rarities: [...state.rarities],
    types: [...state.types],
    plans: [...state.plans],
    spOnly: state.spOnly,
    abilityKeywords: [...state.abilityKeywords],
    eventFilters: [...state.eventFilters],
    sources: [...state.sources],
    uncaps: [...state.uncaps],
    countCustom: [...state.countCustom],
    cardExclusionFilters: [...state.cardExclusionFilters],
    sortMode: state.sortMode,
    sortReverse: state.sortReverse,
  }
}

/**
 * 現在の主要状態を一度に確認できる読み取り結果を作る
 *
 * @param runtime - 現在のアプリ状態を取得する処理
 * @param options - 追加取得する状態セクションとページ指定
 * @returns WebMCPへ公開する現在状態
 */
export function createCurrentAppState(
  runtime: WebMcpRuntime,
  options: WebMcpCurrentAppStateOptions = {
    sections: [],
    cardMap: { offset: 0, limit: webMcpConstant.WEB_MCP_DEFAULT_PAGE_LIMIT },
    userSupports: { offset: 0, limit: webMcpConstant.WEB_MCP_DEFAULT_PAGE_LIMIT },
  },
): WebMcpCurrentAppState {
  // 既定応答は概要だけに絞り、詳細は明示的に指定されたときだけ返す
  const snapshot = runtime.getCalculationSnapshot()
  const filters = createFilterState(runtime)
  const preferences = { ...runtime.getPreferences() }
  const ui = { ...runtime.getUiState() }
  const userSupports = runtime.getUserSupports()
  const calculation = runtime.applicationCommands?.calculation?.getSnapshot()
  const sections: WebMcpCurrentAppStateSections = {}
  // 要求されたセクションだけを追加し、不要なカード情報を返さない
  for (const section of options.sections) {
    switch (section) {
      case webMcp.WebMcpCurrentAppStateSection.CardImport: {
        const query = runtime.getCardImport?.()
        const tab = options.importTab ?? query?.summary.tab ?? enums.CardImportTab.Changed
        const { offset, limit } = options.cardMap
        sections.card_import = query
          ? {
              tab,
              items: query.list(tab, offset, limit),
              pagination: createPageInfo(offset, limit, query.summary.counts[tab]),
            }
          : null
        break
      }
      case webMcp.WebMcpCurrentAppStateSection.Calculation:
        sections.calculation = createCalculationState(snapshot, options.cardMap)
        break
      case webMcp.WebMcpCurrentAppStateSection.Filters:
        sections.filters = filters
        break
      case webMcp.WebMcpCurrentAppStateSection.Preferences:
        sections.preferences = preferences
        break
      case webMcp.WebMcpCurrentAppStateSection.Ui:
        sections.ui = ui
        break
      case webMcp.WebMcpCurrentAppStateSection.UserSupports:
        sections.user_supports = {
          count: userSupports.length,
          names: userSupports
            .slice(options.userSupports.offset, options.userSupports.offset + options.userSupports.limit)
            .map((card) => card.name),
          pagination: createPageInfo(options.userSupports.offset, options.userSupports.limit, userSupports.length),
        }
        break
    }
  }
  return {
    summary: {
      cardCount: runtime.getCards().length,
      userSupportCount: userSupports.length,
      ...(calculation && { calculationRevision: calculation.revision, calculationDigest: calculation.digest }),
      calculation: {
        scenario: snapshot.scoreSettings.scenario,
        difficulty: snapshot.scoreSettings.difficulty,
        plan: snapshot.unitSettings.plan,
        useFixedUncap: snapshot.scoreSettings.useFixedUncap,
        cardUncapOverrideCount: Object.keys(snapshot.cardUncaps).length,
        cardCountCustomCount: Object.keys(snapshot.cardCountCustom).length,
      },
      filters: {
        searchTerm: filters.searchTerm,
        activeFilterCount: getActiveFilterCount(filters),
        sortMode: filters.sortMode,
        sortReverse: filters.sortReverse,
      },
      preferences,
      ui: {
        ...(ui.cardImport && { cardImport: ui.cardImport }),
        selectedCardName: ui.selectedCardName,
        scoreSettingsOpen: ui.scoreSettingsOpen,
        simulatorOpen: ui.simulatorOpen,
        filterSortOpen: ui.filterSortOpen,
        scoreBreakdownCardName: ui.scoreBreakdownCardName,
        userSupportFormOpen: ui.userSupportFormOpen,
      },
    },
    sections,
  }
}

/**
 * ページ情報を作る
 *
 * @param offset - ページの開始位置
 * @param limit - 1ページの件数
 * @param total - 全件数
 * @returns 次ページの有無を含むページ情報
 */
export function createPageInfo(offset: number, limit: number, total: number): WebMcpPageInfo {
  const hasMore = offset + limit < total
  return {
    offset,
    limit,
    total,
    hasMore,
    nextOffset: hasMore ? offset + limit : null,
  }
}
