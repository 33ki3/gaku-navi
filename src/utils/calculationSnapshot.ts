/**
 * 計算開始時点の条件のコピーと、比較用の一時条件の適用
 *
 * 計算開始時点の条件をコピーして保持し、比較用の変更は元の条件へ戻さずに
 * 新しい条件として返す。複数条件を比べても、前の条件が次へ混ざらない
 */
import * as data from '../data'
import type {
  CalculationSnapshot,
  CalculationSnapshotInput,
  CalculationVariantPatch,
  ScoreSettingsVariantPatch,
  UnitSettingsVariantPatch,
} from '../types/calculation'
import type {
  ActionCounts,
  CardCountCustom,
  CardCustomData,
  ParameterValues,
  ScoreSettings,
  SupportCard,
} from '../types/card'
import * as enums from '../types/enums'
import type { UnitSimulatorSettings } from '../types/unit'
import type { OptimizeInput } from '../types/unitOptimizer'
import { getProvidedActionsWasm } from './calculator/cardScoringWasm'
import { isActionId, isExactParameterValues } from './domainValueValidation'
import { updateHifLessonMain } from './hifScheduleHelpers'
import { getPItemBoostAction } from './pItemResolver'
import {
  isValidScheduleSelections,
  normalizeScoreSettingsDerived,
  resolveScoreSettingsDifficulty,
  setScoreSettingsScheduleLimits,
} from './scoreSettings'
import { isScoreSettings } from './scoreSettingsValidation'
import { isUnitSimulatorSettings } from './settingsValidation'
import { isCardCountCustom, isUncapRecord } from './storageCollectionValidation'
import { cloneUnitSettings } from './unitSimulatorSettings'
import { isEnumValue, isNonNegativeSafeInteger, isRecord } from './valueValidation'

/**
 * 計算に使う値をコピーして、開始時点の条件として固定する
 *
 * @param input - 現在の計算入力
 * @returns 呼び出し元と値を共有しない計算条件
 */
export function createCalculationSnapshot(input: CalculationSnapshotInput): CalculationSnapshot {
  return copySnapshotWithCardSettings(
    input,
    { ...input.cardUncaps },
    prepareCardCounts(input.cardCountCustom, input.cardByName) ?? {},
  )
}

/**
 * 初期条件と比較条件で同じ項目を複製し、検証済みのカード別設定をそのまま使う
 *
 * @param input - 元の計算条件
 * @param cardUncaps - この条件用に複製した凸数
 * @param cardCountCustom - この条件用に検証・複製した回数調整
 * @returns 元の設定から独立した計算条件
 */
function copySnapshotWithCardSettings(
  input: CalculationSnapshotInput,
  cardUncaps: Record<string, enums.UncapType>,
  cardCountCustom: CardCountCustom,
): CalculationSnapshot {
  return {
    scoreSettings: cloneScoreSettings(input.scoreSettings),
    unitSettings: cloneUnitSettings(input.unitSettings),
    cardUncaps,
    cardCountCustom,
    allCards: [...input.allCards],
    cardByName: new Map(input.cardByName),
  }
}

/**
 * 固定した計算条件を編成評価処理の入力へ変換する
 *
 * @param snapshot - 固定済みの計算条件
 * @returns 手動評価・最適化で共通利用する入力
 */
export function createOptimizeInput(snapshot: CalculationSnapshot): OptimizeInput {
  // 最適編成計算にはこの時点で固定した条件だけを渡し、
  // 比較中に画面の設定を読み直さない
  return {
    settings: snapshot.unitSettings,
    scoreSettings: snapshot.scoreSettings,
    cardUncaps: snapshot.cardUncaps,
    cardCountCustom: snapshot.cardCountCustom,
    allCards: snapshot.allCards,
    cardByName: snapshot.cardByName,
    excludedCardNames: snapshot.unitSettings.ignoreCardExclusions ? [] : snapshot.unitSettings.excludedCardNames,
  }
}

/**
 * 保存済みプリセットを計算へ渡す前に検証し、派生値を正規化する
 *
 * @param settings - 検証する保存値
 * @returns 計算へ渡せるスコア設定。不正ならnull
 */
export function validateScoreSettingsForCalculation(settings: unknown): ScoreSettings | null {
  // プリセットやインポート値は、計算へ渡す直前に
  // 保存形式とフォームの制約をもう一度確認する
  if (!isScoreSettings(settings) || !isValidScoreSettings(settings, {})) return null

  // 保存値に含まれる画面非表示の合算値は使わず、フォームにあるアクションだけを取り出す
  const actionCounts: ActionCounts = {}
  for (const { id } of data.ActionCategoryList) {
    // 画面に存在するアクションだけを採用し、
    // 保存値に残った画面外の項目を計算へ渡さない
    const count = settings.actionCounts[id] ?? 0
    if (!isNonNegativeSafeInteger(count)) return null
    actionCounts[id] = count
  }

  // 表示対象だけで派生値を計算し、手動入力の退避値も含めて一度だけ複製する
  const normalized = normalizeScoreSettingsDerived({ ...settings, actionCounts })
  return cloneScoreSettings(normalized, actionCounts)
}

/**
 * 点数・編成・凸数・回数調整の一時変更を、元の計算条件へ適用する
 *
 * 不正な選択肢、値の範囲外、存在しないカード名は計算を開始せずnullを返す
 * 各呼び出しは元の計算条件から始まるため、比較する順番で結果が変わらない
 *
 * @param snapshot - 基準となる計算条件
 * @param patch - 一時的に上書きする項目
 * @returns 一時変更後の新しい計算条件。入力が不正な場合は null
 */
export function applyCalculationVariant(
  snapshot: CalculationSnapshot,
  patch: CalculationVariantPatch,
): CalculationSnapshot | null {
  // 基準条件から一時条件を作り、設定を検証して不正な比較条件を除外する
  const nextScoreSettings = patch.scoreSettings
    ? mergeScoreSettingsVariant(snapshot.scoreSettings, patch.scoreSettings)
    : snapshot.scoreSettings
  if (nextScoreSettings === null) return null

  // 編成条件は指定されたカード名も検証し、最後にほかの条件とまとめて複製する
  const nextUnitSettings = patch.unitSettings
    ? mergeUnitSettingsVariant(snapshot.unitSettings, patch.unitSettings, snapshot.cardByName)
    : snapshot.unitSettings
  if (nextUnitSettings === null) return null

  // 凸数は既存値をコピーし、指定されたカードだけを差し替える
  const nextCardUncaps = { ...snapshot.cardUncaps }
  if (patch.cardUncapAll !== undefined) {
    // 全カード指定は、現在のカード一覧に同じ凸数を適用する
    if (!isEnumValue(patch.cardUncapAll, enums.UncapType)) return null
    for (const card of snapshot.allCards) nextCardUncaps[card.name] = patch.cardUncapAll
  }
  if (patch.cardUncaps !== undefined) {
    // 個別指定は現在の設定へ重ね、指定されていないカードの値を残す
    if (!isUncapRecord(patch.cardUncaps) || !hasKnownCardNames(patch.cardUncaps, snapshot.cardByName)) return null
    Object.assign(nextCardUncaps, patch.cardUncaps)
  }

  // 一時入力は不正な項目が1つでもあれば拒否し、保存値は有効な部分だけを使う
  const nextCardCountCustom = prepareCardCounts(snapshot.cardCountCustom, snapshot.cardByName, patch.cardCountCustom)
  if (nextCardCountCustom === null) return null

  return copySnapshotWithCardSettings(
    { ...snapshot, scoreSettings: nextScoreSettings, unitSettings: nextUnitSettings },
    nextCardUncaps,
    nextCardCountCustom,
  )
}

/**
 * 点数設定へ一時変更を適用し、検証済みの設定を作る
 *
 * この処理で変更する回数と週選択を先にコピーし、読み取り専用の値は最終出力時に複製する
 * 自動計算で使う派生値は、最後に現在の設定から再計算する
 *
 * @param base - 一時変更を適用する前の点数設定
 * @param patch - 一時的に変更する項目
 * @returns 検証・正規化済みの点数設定。不正な場合はnull
 */
function mergeScoreSettingsVariant(base: ScoreSettings, patch: ScoreSettingsVariantPatch): ScoreSettings | null {
  // 自動・手動の切り替えで復元した値を基準にし、明示された入力はその後で優先する
  const transitionedBase =
    patch.useScheduleLimits === undefined ? base : setScoreSettingsScheduleLimits(base, patch.useScheduleLimits)
  // 回数と週選択は差分だけを上書きし、その他の項目は指定された値を使う
  const candidate: ScoreSettings = {
    ...transitionedBase,
    ...patch,
    parameterBonusBase: patch.parameterBonusBase ?? transitionedBase.parameterBonusBase,
    actionCounts: { ...transitionedBase.actionCounts, ...patch.actionCounts },
    scheduleSelections: { ...transitionedBase.scheduleSelections, ...patch.scheduleSelections },
    customParamBonusRows: patch.customParamBonusRows ?? transitionedBase.customParamBonusRows,
    customClassBonus: patch.customClassBonus ?? transitionedBase.customClassBonus,
    customNonBonusGain: patch.customNonBonusGain ?? transitionedBase.customNonBonusGain,
    hifExamRatios: patch.hifExamRatios ?? transitionedBase.hifExamRatios,
  }

  // シナリオ切替時は難易度なしをNoneへ寄せ、設定画面にない組み合わせを拒否する
  if (patch.scenario !== undefined) {
    // シナリオを変えたときの難易度・カスタムモードを画面の切替規則へ合わせる
    if (patch.difficulty === undefined) {
      candidate.difficulty = resolveScoreSettingsDifficulty(candidate.scenario, base.difficulty)
    }
    candidate.useCustomMode = patch.useCustomMode ?? candidate.scenario === enums.ScenarioType.Custom
  }

  const scheduleConfigurationChanged =
    patch.scenario !== undefined || patch.difficulty !== undefined || patch.scheduleSelections !== undefined
  if (scheduleConfigurationChanged && patch.scheduleSelections === undefined) {
    // シナリオ変更で前のシナリオの週を持ち越さず、切替後も使える選択だけを残す
    candidate.scheduleSelections = Object.fromEntries(
      Object.entries(candidate.scheduleSelections).filter(([weekRaw, activityId]) => {
        // 週番号と活動の組み合わせを、切替後のシナリオで使えるか確認する
        const week = data
          .getScheduleData(candidate.scenario, candidate.difficulty)
          .find((scheduleWeek) => scheduleWeek.week === Number(weekRaw))
        return (
          week !== undefined &&
          data.isScheduleActivityAllowed(
            week,
            data.getScheduleActivityForMode(activityId, candidate.scenario, candidate.hifLessonSplitSub),
            candidate.scenario,
            candidate.hifLessonSplitSub,
          )
        )
      }),
    )
  }

  // 選択肢・形・負数を確認してから、合計回数とパラメータを作り直す
  if (!isScoreSettings(candidate) || !isValidScoreSettings(candidate, patch)) return null
  // 主属性のみの入力は、表示していない副属性を元の週選択から引き継ぐ
  if (candidate.scenario === enums.ScenarioType.Hif && candidate.hifLessonSplitSub && patch.scheduleSelections) {
    for (const [week, activityId] of Object.entries(patch.scheduleSelections)) {
      candidate.scheduleSelections[Number(week)] = updateHifLessonMain(
        base.scenario === candidate.scenario ? base.scheduleSelections[Number(week)] : undefined,
        activityId,
      )
    }
  }
  // 画面の入力から自動計算される合計回数・パラメータも作り直す
  return normalizeScoreSettingsDerived(candidate)
}

/**
 * 最適編成設定へ一時変更を適用し、検証済みの設定を作る
 *
 * カード名を含む一時変更は現在のカード一覧と照合し、
 * 存在しないカードを編成計算へ渡さない
 *
 * @param base - 一時変更前の最適編成設定
 * @param patch - 一時的に変更する項目
 * @param cardByName - 利用可能なカードを名前で探す一覧
 * @returns 検証済みの最適編成設定。不正な場合はnull
 */
function mergeUnitSettingsVariant(
  base: UnitSimulatorSettings,
  patch: UnitSettingsVariantPatch,
  cardByName: ReadonlyMap<string, SupportCard>,
): UnitSimulatorSettings | null {
  // ここでは検証だけを行い、配列と3軸の値はスナップショット作成時にまとめて複製する
  const candidate = {
    ...base,
    ...patch,
    allowedTypes: patch.allowedTypes ?? base.allowedTypes,
    spConstraint: patch.spConstraint ?? base.spConstraint,
    typeCountMin: patch.typeCountMin ?? base.typeCountMin,
    typeCountMax: patch.typeCountMax ?? base.typeCountMax,
    paramBonusPercent: patch.paramBonusPercent ?? base.paramBonusPercent,
    lockedCards: patch.lockedCards ?? base.lockedCards,
    selectedCards: patch.selectedCards ?? base.selectedCards,
    excludedCardNames: patch.excludedCardNames ?? base.excludedCardNames,
    initialParams: patch.initialParams ?? base.initialParams,
  }

  // SP枚数を含む入力範囲・重複は保存値と同じ規則で検証し、一時指定のカード名をマスタと照合する
  if (!isUnitSimulatorSettings(candidate) || !hasKnownUnitPatchCardNames(patch, cardByName)) return null
  return candidate
}

/**
 * 点数設定の数値項目と入れ子の配列が一時変更として有効か確認する
 *
 * @param settings - 検証対象の点数設定
 * @param patch - 検証対象の一時変更
 * @returns 計算へ渡せる値だけで構成されていればtrue
 */
function isValidScoreSettings(settings: ScoreSettings, patch: ScoreSettingsVariantPatch): boolean {
  // シナリオと難易度の組み合わせは、画面に存在する組み合わせだけを許可する
  const scoreConfigurationIsValid =
    data.SupportedScoreDifficulties[settings.scenario]?.includes(settings.difficulty) === true &&
    (settings.scenario === enums.ScenarioType.Custom) === settings.useCustomMode

  // 保持された副属性は表示用に投影して検証し、新規入力には現在の選択肢だけを許可する
  const scheduleSelectionsAreValid =
    isValidScheduleSelections(
      settings.scenario,
      settings.difficulty,
      Object.fromEntries(
        Object.entries(settings.scheduleSelections).map(([week, activityId]) => [
          week,
          data.getScheduleActivityForMode(activityId, settings.scenario, settings.hifLessonSplitSub),
        ]),
      ),
      settings.hifLessonSplitSub,
    ) &&
    (patch.scheduleSelections === undefined ||
      isValidScheduleSelections(
        settings.scenario,
        settings.difficulty,
        patch.scheduleSelections,
        settings.hifLessonSplitSub,
      ))
  const scheduleControlledPatchIsValid =
    // スケジュール連動中は、画面で直接編集できない回数を一時変更から入れさせない
    patch.actionCounts === undefined ||
    !settings.useScheduleLimits ||
    settings.useCustomMode ||
    Object.keys(patch.actionCounts).every(
      (actionId) => !isActionId(actionId) || !data.ScheduleControlledIds.has(actionId),
    )
  const parameterBonusPatchIsVisible =
    // 通常のスケジュール連動中に隠れている基礎ボーナスは直接変更させない
    patch.parameterBonusBase === undefined || (!settings.useScheduleLimits && !settings.useCustomMode)
  const customPatchIsVisible =
    // カスタム用の入力はカスタムモード以外では計算条件に入れない
    (patch.customParamBonusRows === undefined &&
      patch.customClassBonus === undefined &&
      patch.customNonBonusGain === undefined) ||
    settings.useCustomMode
  const hifPatchIsVisible =
    // HIF専用の試験比率・レッスン分割はHIF以外では無効な入力として拒否する
    (patch.hifExamRatios === undefined && patch.hifLessonSplitSub === undefined) ||
    settings.scenario === enums.ScenarioType.Hif
  const actionCountPatchIsVisible =
    // 点数設定の回数変更はフォーム表示中のアクションだけを受け付ける
    patch.actionCounts === undefined || Object.keys(patch.actionCounts).every(data.isVisibleScoreActionId)

  return (
    scoreConfigurationIsValid &&
    scheduleSelectionsAreValid &&
    scheduleControlledPatchIsValid &&
    actionCountPatchIsVisible &&
    parameterBonusPatchIsVisible &&
    customPatchIsVisible &&
    hifPatchIsVisible &&
    isNonNegativeParameterValues(settings.parameterBonusBase) &&
    settings.customParamBonusRows.length > 0 &&
    settings.customParamBonusRows.every(isNonNegativeParameterValues) &&
    isNonNegativeParameterValues(settings.customClassBonus) &&
    isNonNegativeParameterValues(settings.customNonBonusGain) &&
    settings.hifExamRatios.length === 3 &&
    settings.hifExamRatios.every(isNonNegativeParameterValues)
  )
}

/**
 * 最適編成の一時変更で指定されたカード名が、現在のカード一覧に存在するか確認する
 *
 * @param patch - カード名を含む可能性がある最適編成の一時変更
 * @param cardByName - 利用可能なカードを名前で探す一覧
 * @returns 指定されたカード名がすべて存在すればtrue
 */
function hasKnownUnitPatchCardNames(
  patch: UnitSettingsVariantPatch,
  cardByName: ReadonlyMap<string, SupportCard>,
): boolean {
  // 固定・手動・除外・レンタルのカード名を、同じ一覧で確認する
  return (
    (patch.lockedCards === undefined || hasKnownCardNames(patch.lockedCards, cardByName)) &&
    (patch.selectedCards === undefined ||
      hasKnownCardNames(
        patch.selectedCards.filter((name): name is string => name !== null),
        cardByName,
      )) &&
    (patch.excludedCardNames === undefined || hasKnownCardNames(patch.excludedCardNames, cardByName)) &&
    (patch.rentalCardName === undefined || patch.rentalCardName === null || cardByName.has(patch.rentalCardName))
  )
}

/**
 * Vo/Da/Viの数値が有限で0以上か確認する
 *
 * @param values - 検証対象のパラメータ値
 * @returns 3項目すべてが有効ならtrue
 */
function isNonNegativeParameterValues(values: ParameterValues): boolean {
  // 3軸が揃った安全な非負整数だけを、フォームの数値として扱う
  return isExactParameterValues(values) && Object.values(values).every(isNonNegativeSafeInteger)
}

/**
 * カード名のオブジェクトまたは配列が、現在のカード一覧に存在するか確認する
 *
 * @param value - 検証対象のカード名オブジェクトまたは配列
 * @param cardByName - 利用可能なカードを名前で探す一覧
 * @returns カード名がすべて存在すればtrue
 */
function hasKnownCardNames<T>(
  value: Record<string, T> | readonly string[],
  cardByName: ReadonlyMap<string, unknown>,
): boolean {
  const names = Array.isArray(value) ? value : Object.keys(value)
  // オブジェクトはキー、配列は要素をカード名として確認する
  return names.every((name) => typeof name === 'string' && cardByName.has(name))
}

/**
 * 点数設定の入れ子の値をコピーする
 *
 * @param settings - コピー元の点数設定
 * @param actionCounts - 表示対象の回数をすでに作成した場合にそのまま利用する値
 * @returns 入れ子の参照を共有しない点数設定
 */
function cloneScoreSettings(
  settings: ScoreSettings,
  actionCounts: ActionCounts = { ...settings.actionCounts },
): ScoreSettings {
  // 一時変更後に元の計算条件を変更しないよう、入れ子の値を複製する
  const copy = {
    ...settings,
    parameterBonusBase: { ...settings.parameterBonusBase },
    actionCounts,
    scheduleSelections: { ...settings.scheduleSelections },
    customParamBonusRows: settings.customParamBonusRows.map((row) => ({ ...row })),
    customClassBonus: { ...settings.customClassBonus },
    customNonBonusGain: { ...settings.customNonBonusGain },
    hifExamRatios: settings.hifExamRatios.map((row) => ({ ...row })),
  }
  if (settings.manualParameterBonusBase) copy.manualParameterBonusBase = { ...settings.manualParameterBonusBase }
  if (settings.manualScheduleActionCounts) copy.manualScheduleActionCounts = { ...settings.manualScheduleActionCounts }
  return copy
}

/**
 * 自動発動とPアイテムの回数をカードごとに一度だけ照合し、呼び出し元と共有しない値を作る
 *
 * @param saved - 保存済みの回数調整。現行カードで使えない項目は取り除く
 * @param cardByName - 現在使えるサポートの一覧
 * @param patch - 比較用のカード単位の置き換え。不正な指定は取り除かず比較を中止する
 * @returns 検証済みの回数調整、入力が不正ならnull
 */
export function prepareCardCounts(
  saved: CardCountCustom,
  cardByName: ReadonlyMap<string, SupportCard>,
  patch?: CardCountCustom,
): CardCountCustom | null {
  if (patch !== undefined && !isRecord(patch)) return null
  const entries = patch === undefined ? saved : { ...saved, ...patch }
  if (!isCardCountCustom(entries)) return null

  const result: CardCountCustom = {}
  for (const [name, counts] of Object.entries(entries)) {
    const strict = patch !== undefined && Object.hasOwn(patch, name)
    const card = cardByName.get(name)
    if (!card) {
      if (strict) return null
      continue
    }

    const entry: CardCustomData = {}
    if (counts.selfTrigger) {
      // 自動発動を指定したカードだけWASMに問い合わせ、点数設定にある対象を残す
      const provided = getProvidedActionsWasm(card)
      for (const [id, count] of Object.entries(counts.selfTrigger)) {
        if (data.isVisibleScoreActionId(id) && Object.hasOwn(provided, id)) {
          entry.selfTrigger ??= {}
          entry.selfTrigger[id] = count
        } else if (strict) return null
      }
    }

    if (counts.pItemCount) {
      // Pアイテムはカード固有のトリガーと回数上限を使う。0回の指定もそのまま残す
      const boost = card.p_item?.boost
      // 新しい入力は画面で調整できる上昇効果に限定し、既存の記録は読み込みだけで変更しない
      const trigger = strict ? getPItemBoostAction(boost) : boost && data.TriggerActionMap[boost.trigger_key]
      if (strict && trigger === undefined) return null
      for (const [id, count] of Object.entries(counts.pItemCount)) {
        if (id === trigger && (boost?.max_count === undefined || count <= boost.max_count)) {
          entry.pItemCount = { [trigger]: count }
        } else if (strict) return null
      }
    }
    if (entry.selfTrigger || entry.pItemCount) result[name] = entry
  }
  return result
}
