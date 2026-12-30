import { beforeEach, describe, expect, it } from 'vitest'
import { createPresetCommand } from '../../application/command'
import { DomainStateStore } from '../../application/domainStateStore'
import * as constant from '../../constant'
import * as masterData from '../../data'
import { EXPORT_KEYS } from '../../data/ui'
import { ApplicationDomain } from '../../types/application'
import type { ScoreSettings } from '../../types/card'
import * as enums from '../../types/enums'
import {
  compactAchievementCalculatorProgress,
  createAchievementCalculatorProgress,
} from '../../utils/achievementCalculatorProgress'
import { loadAppPreferences } from '../../utils/appPreferences'
import {
  applyImportPreview,
  filterImportJsonText,
  getUserDataJson,
  mergeImportJsonText,
  prepareImportText,
} from '../../utils/exportImport'
import { loadFilterState } from '../../utils/filterStorage'
import { loadPresets } from '../../utils/presetHelpers'
import {
  createDefaultSettings,
  loadScoreSettings,
  mergeScheduleCounts,
  normalizeScoreSettings,
  saveScoreSettings,
} from '../../utils/scoreSettings'
import { loadUnitSimulatorSettings } from '../../utils/unitSimulatorSettings'
import { createTestCommandStatePort } from '../fixtures/application'
import { createCompleteExportValues } from '../fixtures/exportData'
import { importUserDataText } from './importHelpers'

async function savePresetThroughCommand(name: string, settings: ScoreSettings) {
  const store = new DomainStateStore({
    domain: ApplicationDomain.Presets,
    initialValue: loadPresets(),
  })
  const command = createPresetCommand({ state: createTestCommandStatePort(store) })
  return command.save(name, settings, { overwrite: true })
}

function addManualScoreSettingsDefaults(settings: Record<string, unknown>): Record<string, unknown> {
  const actionCounts = settings.actionCounts as Record<string, number>
  return {
    ...settings,
    manualParameterBonusBase: settings.parameterBonusBase,
    manualScheduleActionCounts: Object.fromEntries(
      Object.entries(actionCounts).filter(([actionId]) =>
        masterData.ScheduleControlledIds.has(actionId as enums.ActionIdType),
      ),
    ),
  }
}

/**
 * テスト用のエクスポートJSONを作る
 *
 * @param data - エクスポート対象キーとJSON値
 * @param version - エクスポート形式のバージョン
 * @returns インポートへ渡すJSON文字列
 */
function makeImportData(data: Record<string, unknown>, version = constant.EXPORT_VERSION): string {
  return JSON.stringify({
    version,
    exportedAt: '2026-07-30T00:00:00.000Z',
    data,
  })
}

// プレビュー、正常反映、部分的な欠損、構文エラーの各経路で
// 保存文字列と画面用の補完値を確認する
describe('importUserDataText', () => {
  it.each([
    { useScheduleLimits: true, useCustomMode: false },
    { useScheduleLimits: false, useCustomMode: false },
    { useScheduleLimits: true, useCustomMode: true },
  ])('旧合算値を含むJSONの入力値と計算結果を保存後も維持する: %o', async (mode) => {
    const settings = {
      ...createDefaultSettings(),
      ...mode,
      actionCounts: {
        [enums.ActionIdType.LessonVo]: 99,
        [enums.ActionIdType.Lesson]: 99,
        [enums.ActionIdType.NormalLessonVo]: 2,
        [enums.ActionIdType.SpLessonVo]: 3,
        [enums.ActionIdType.SpLesson20]: 1,
      },
    }
    delete settings.manualParameterBonusBase
    delete settings.manualScheduleActionCounts
    const imported = importUserDataText(
      makeImportData({
        [constant.SCORE_SETTINGS_STORAGE_KEY]: settings,
        [constant.SCORE_PRESETS_STORAGE_KEY]: [{ name: '旧形式', settings }],
      }),
    )
    expect(imported.success).toBe(true)
    const exported = JSON.parse(getUserDataJson())
    expect(exported.data[constant.SCORE_SETTINGS_STORAGE_KEY].actionCounts).toMatchObject(settings.actionCounts)
    const effectiveCounts = (value: ReturnType<typeof loadScoreSettings>) =>
      mergeScheduleCounts({ ...value, useScheduleLimits: value.useScheduleLimits && !value.useCustomMode }, [])
    const loaded = loadScoreSettings()
    const before = effectiveCounts(loaded)
    expect(before[enums.ActionIdType.LessonVo]).toBe(mode.useScheduleLimits && !mode.useCustomMode ? 2 : 5)
    saveScoreSettings(loaded)
    expect((await savePresetThroughCommand('旧形式', loadPresets()[0].settings)).ok).toBe(true)
    const saved = JSON.parse(getUserDataJson())
    for (const value of [
      saved.data[constant.SCORE_SETTINGS_STORAGE_KEY],
      saved.data[constant.SCORE_PRESETS_STORAGE_KEY][0].settings,
    ]) {
      expect(value.parameterBonusBase).toEqual(
        expect.objectContaining({ vocal: expect.any(Number), dance: expect.any(Number), visual: expect.any(Number) }),
      )
      expect(value.actionCounts[enums.ActionIdType.SpLessonVo]).toBe(3)
      expect(value.actionCounts).not.toHaveProperty(enums.ActionIdType.LessonVo)
      expect(value.actionCounts).not.toHaveProperty(enums.ActionIdType.Lesson)
      expect(value.actionCounts[enums.ActionIdType.NormalLessonVo]).toBe(2)
      expect(value.actionCounts[enums.ActionIdType.SpLesson20]).toBe(1)
    }
    expect(importUserDataText(JSON.stringify(saved)).success).toBe(true)
    expect(effectiveCounts(loadScoreSettings())).toEqual(before)
    expect(effectiveCounts(loadPresets()[0].settings)).toEqual(before)
  })

  beforeEach(() => {
    // 各ケースを空の保存領域から始め、前のインポート結果を持ち越さない
    localStorage.clear()
  })

  it('確認前のプレビューでは保存せず、確定時だけ反映する', () => {
    // 既存の凸数を保存し、新しい凸数を含むJSONをプレビューする
    localStorage.setItem(constant.UNCAP_STORAGE_KEY, JSON.stringify({ 既存カード: 2 }))
    const preview = prepareImportText(
      makeImportData({
        [constant.UNCAP_STORAGE_KEY]: JSON.stringify({ 新しいカード: 4 }),
      }),
    )

    // プレビューは読み込み可能と判定するが、この時点では保存領域を変更しない
    expect(preview.canImport).toBe(true)
    expect(localStorage.getItem(constant.UNCAP_STORAGE_KEY)).toBe(JSON.stringify({ 既存カード: 2 }))

    // 確定操作を呼んだ段階で初めて新しい凸数を保存する
    const result = applyImportPreview(preview)

    // 確定結果は成功となり、対象キーだけが新しい値へ置き換わる
    expect(result.success).toBe(true)
    expect(localStorage.getItem(constant.UNCAP_STORAGE_KEY)).toBe(JSON.stringify({ 新しいカード: 4 }))
  })

  it('一部エラーのプレビューでも保存せず、確定時に読み込み可能な項目だけ反映する', () => {
    // 凸数は正常、追加サポートは配列ではない不正値として混在させる
    localStorage.setItem(constant.UNCAP_STORAGE_KEY, JSON.stringify({ 既存カード: 2 }))
    const preview = prepareImportText(
      makeImportData({
        [constant.UNCAP_STORAGE_KEY]: JSON.stringify({ 新しいカード: 4 }),
        [constant.USER_SUPPORTS_STORAGE_KEY]: JSON.stringify({ name: '配列ではない' }),
      }),
    )

    // 正常な凸数が残るためインポート自体は可能だが、不正項目の警告を保持する
    expect(preview.canImport).toBe(true)
    expect(preview.warnings.length).toBeGreaterThan(0)
    expect(localStorage.getItem(constant.UNCAP_STORAGE_KEY)).toBe(JSON.stringify({ 既存カード: 2 }))

    // 確定時には正常な凸数だけを保存し、不正な追加サポートは書き込まない
    const result = applyImportPreview(preview)

    // 部分成功なのでsuccessはtrue、未検証の追加サポートキーは存在しない
    expect(result.success).toBe(true)
    expect(localStorage.getItem(constant.UNCAP_STORAGE_KEY)).toBe(JSON.stringify({ 新しいカード: 4 }))
    expect(localStorage.getItem(constant.USER_SUPPORTS_STORAGE_KEY)).toBeNull()
  })

  it('読み込み可能な項目がないプレビューは確定しても保存しない', () => {
    // 既存値を置いたうえで、保存対象が空のエクスポートをプレビューする
    localStorage.setItem(constant.UNCAP_STORAGE_KEY, JSON.stringify({ 既存カード: 2 }))
    const preview = prepareImportText('{"version":1,"data":{}}')

    // 保存可能なエントリがないため、確定操作自体も失敗扱いになる
    expect(preview.canImport).toBe(false)
    expect(applyImportPreview(preview).success).toBe(false)
    // 読み込み対象がない場合は既存値を変更しない
    expect(localStorage.getItem(constant.UNCAP_STORAGE_KEY)).toBe(JSON.stringify({ 既存カード: 2 }))
  })

  it('対応範囲内の過去バージョンを受け入れ、将来バージョンを拒否する', () => {
    const legacyPreview = prepareImportText(
      makeImportData(
        {
          [constant.UNCAP_STORAGE_KEY]: JSON.stringify({ 旧形式カード: enums.UncapType.Four }),
        },
        constant.MIN_SUPPORTED_EXPORT_VERSION,
      ),
    )
    const futurePreview = prepareImportText(
      makeImportData(
        {
          [constant.UNCAP_STORAGE_KEY]: { 将来形式カード: enums.UncapType.Four },
        },
        constant.EXPORT_VERSION + 1,
      ),
    )

    expect(legacyPreview.canImport).toBe(true)
    expect(futurePreview.canImport).toBe(false)
  })

  it('正しい項目はまとめて反映する', () => {
    // 凸数と空のプリセット配列という、検証を通る2キーをまとめて作る
    const result = importUserDataText(
      makeImportData({
        [constant.UNCAP_STORAGE_KEY]: JSON.stringify({ テストカード: 4 }),
        [constant.SCORE_PRESETS_STORAGE_KEY]: JSON.stringify([]),
      }),
    )

    // 2キーとも保存され、importedKeysも2になる
    expect(result.success).toBe(true)
    expect(result.importedKeys).toBe(2)
    expect(localStorage.getItem(constant.UNCAP_STORAGE_KEY)).toBe(JSON.stringify({ テストカード: 4 }))
    expect(localStorage.getItem(constant.SCORE_PRESETS_STORAGE_KEY)).toBe(JSON.stringify([]))
  })

  it('凸数が定義外なら読み込まない', () => {
    const preview = prepareImportText(
      makeImportData({
        [constant.UNCAP_STORAGE_KEY]: { テストカード: enums.UncapType.Four + 1 },
      }),
    )

    expect(preview.canImport).toBe(false)
    expect(preview.message).toContain('凸数設定')
    expect(preview.message).toContain('読み込めるデータがありませんでした')
  })

  it('新形式のJSON値を読み込み、localStorageへコンパクトに保存する', () => {
    const result = importUserDataText(
      makeImportData({
        [constant.UNCAP_STORAGE_KEY]: { テストカード: 4 },
        [constant.SETTINGS_PINNED_KEY]: true,
      }),
    )

    expect(result.success).toBe(true)
    expect(localStorage.getItem(constant.UNCAP_STORAGE_KEY)).toBe('{"テストカード":4}')
    expect(localStorage.getItem(constant.SETTINGS_PINNED_KEY)).toBe('true')
  })

  it('最適編成設定に除外サポートを含めてエクスポート・インポートできる', () => {
    const settings = {
      ...constant.DEFAULT_UNIT_SIMULATOR_SETTINGS,
      excludedCardNames: ['除外カード'],
    }
    localStorage.setItem(constant.UNIT_SIMULATOR_STORAGE_KEY, JSON.stringify(settings))

    const exported = JSON.parse(getUserDataJson(new Date('2026-07-30T00:00:00.000Z')))
    expect(exported.data[constant.UNIT_SIMULATOR_STORAGE_KEY]).toEqual(settings)

    localStorage.clear()
    const importedSettings = { ...settings, excludedCardNames: ['別の除外カード'] }
    const result = importUserDataText(makeImportData({ [constant.UNIT_SIMULATOR_STORAGE_KEY]: importedSettings }))

    expect(result.success).toBe(true)
    expect(JSON.parse(localStorage.getItem(constant.UNIT_SIMULATOR_STORAGE_KEY) ?? 'null')).toEqual(importedSettings)
  })

  it.each([
    { name: 'v1のJSON文字列形式', version: constant.MIN_SUPPORTED_EXPORT_VERSION, includeV2Settings: false },
    { name: 'v2のJSON値形式', version: constant.EXPORT_VERSION, includeV2Settings: true },
  ])('$nameの全保存項目を互換性を保って読み込む', ({ version, includeV2Settings }) => {
    const values = createCompleteExportValues(includeV2Settings)
    const data = Object.fromEntries(
      EXPORT_KEYS.map((key) => [
        key,
        version === constant.MIN_SUPPORTED_EXPORT_VERSION ? JSON.stringify(values[key]) : values[key],
      ]),
    )
    expect(Object.keys(values)).toEqual(EXPORT_KEYS)
    expect(Object.values(data).every((value) => typeof value === 'string')).toBe(
      version === constant.MIN_SUPPORTED_EXPORT_VERSION,
    )

    const preview = prepareImportText(makeImportData(data, version))
    const result = applyImportPreview(preview)

    expect(preview.canImport).toBe(true)
    expect(preview.validationWarnings).toEqual([])
    expect(preview.importedKeys).toBe(EXPORT_KEYS.length)
    expect(preview.message).not.toContain('読み込めないためスキップしました')
    expect(result.success).toBe(true)
    expect(result.importedKeys).toBe(EXPORT_KEYS.length)

    for (const key of EXPORT_KEYS) {
      let expected = JSON.parse(JSON.stringify(values[key]))
      if (!includeV2Settings && key === constant.SCORE_SETTINGS_STORAGE_KEY) {
        expected = addManualScoreSettingsDefaults(expected)
      }
      if (!includeV2Settings && key === constant.SCORE_PRESETS_STORAGE_KEY) {
        expected = expected.map((preset: Record<string, unknown>) => ({
          ...preset,
          settings: addManualScoreSettingsDefaults(preset.settings as Record<string, unknown>),
        }))
      }
      if (key === constant.UNIT_SIMULATOR_STORAGE_KEY && !includeV2Settings) {
        expected.excludedCardNames = []
        expected.ignoreCardExclusions = false
      }
      if (key === constant.APP_PREFERENCES_STORAGE_KEY && !includeV2Settings) {
        expected.keepMobileBottomNavFixed = false
      }
      if (key === constant.FILTER_STORAGE_KEY && !includeV2Settings) {
        expected.cardExclusionFilters = []
      }
      if (key === constant.ACHIEVEMENT_CALCULATOR_STORAGE_KEY) {
        expected = compactAchievementCalculatorProgress(createAchievementCalculatorProgress(expected))
      }
      expect(JSON.parse(localStorage.getItem(key) ?? 'null')).toEqual(expected)
    }

    const expectedScoreSettings = JSON.parse(JSON.stringify(values[constant.SCORE_SETTINGS_STORAGE_KEY]))
    if (!includeV2Settings) {
      Object.assign(expectedScoreSettings, addManualScoreSettingsDefaults(expectedScoreSettings))
    }
    expect(loadScoreSettings().hifLessonSplitSub).toBe(false)
    expect(loadScoreSettings()).toEqual({
      ...expectedScoreSettings,
      parameterBonusBase: { vocal: 10, dance: 20, visual: 30 },
      scheduleSelections: {
        ...JSON.parse(JSON.stringify(values[constant.SCHEDULE_SELECTIONS_STORAGE_KEY])).hif,
      },
    })
    expect(loadAppPreferences()).toEqual({
      showMobileBottomNav: false,
      keepMobileBottomNavFixed: includeV2Settings,
    })
    expect(loadFilterState()?.cardExclusionFilters).toEqual(
      includeV2Settings ? Object.values(enums.CardExclusionFilterType) : [],
    )
    expect(loadUnitSimulatorSettings().excludedCardNames).toEqual(includeV2Settings ? ['互換テスト除外'] : [])
  })

  it('1刻み設定を保存・エクスポートし、設定のないデータは既定値falseで補う', () => {
    const key = constant.ACHIEVEMENT_CALCULATOR_STORAGE_KEY
    const recorded = compactAchievementCalculatorProgress(
      createAchievementCalculatorProgress({ oneStepSpinner: true, otherExp: -123 }),
    )
    localStorage.setItem(key, JSON.stringify(recorded))

    const exported = JSON.parse(getUserDataJson()) as { data: Record<string, Record<string, unknown>> }
    expect(exported.data[key]).toMatchObject({ oneStepSpinner: true, otherExp: -123 })

    // 設定追加前のバックアップを模し、新しいフィールドだけを省いて再インポートする
    const legacy = { ...recorded }
    delete legacy.oneStepSpinner
    const preview = prepareImportText(makeImportData({ [key]: legacy }))
    localStorage.removeItem(key)
    const result = applyImportPreview(preview)

    expect(preview.canImport).toBe(true)
    expect(result.success).toBe(true)
    expect(JSON.parse(localStorage.getItem(key) ?? 'null')).toMatchObject({ oneStepSpinner: false, otherExp: -123 })
  })

  it('一部の保存値が壊れていても、正しい項目は反映して警告する', () => {
    // 既存値を用意し、凸数は正常・プリセットはJSON構文エラーの入力にする
    localStorage.setItem(constant.UNCAP_STORAGE_KEY, JSON.stringify({ 既存カード: 2 }))
    localStorage.setItem(constant.SCORE_PRESETS_STORAGE_KEY, JSON.stringify([{ name: '既存' }]))

    const result = importUserDataText(
      makeImportData({
        [constant.UNCAP_STORAGE_KEY]: JSON.stringify({ 新しいカード: 4 }),
        [constant.SCORE_PRESETS_STORAGE_KEY]: '[{"name":"壊れたプリセット"',
      }),
    )

    // 正常キーは反映できるため成功だが、壊れたプリセットの種類と原因を警告する
    expect(result.success).toBe(true)
    expect(result.message).toContain('点数設定プリセット')
    expect(result.message).toContain('JSONの構文が正しくありません')
    // 凸数は新しい値へ更新され、壊れたプリセットは既存値を保持する
    expect(localStorage.getItem(constant.UNCAP_STORAGE_KEY)).toBe(JSON.stringify({ 新しいカード: 4 }))
    expect(localStorage.getItem(constant.SCORE_PRESETS_STORAGE_KEY)).toBe(JSON.stringify([{ name: '既存' }]))
  })

  it('設定に合わないデータ形式をスキップし、正しい項目は反映する', () => {
    // 凸数は正常なJSON、追加サポートは配列ではないJSONとして入力する
    localStorage.setItem(constant.UNCAP_STORAGE_KEY, JSON.stringify({ 既存カード: 2 }))

    const result = importUserDataText(
      makeImportData({
        [constant.UNCAP_STORAGE_KEY]: JSON.stringify({ 新しいカード: 4 }),
        [constant.USER_SUPPORTS_STORAGE_KEY]: JSON.stringify({ name: '配列ではない' }),
      }),
    )

    // 正常キーだけで部分成功し、追加サポートの形式エラーがメッセージに含まれる
    expect(result.success).toBe(true)
    expect(result.message).toContain('追加サポート')
    expect(result.message).toContain('配列形式または配列内のデータが正しくありません')
    // 凸数は反映され、形式不正の追加サポートキーは保存されない
    expect(localStorage.getItem(constant.UNCAP_STORAGE_KEY)).toBe(JSON.stringify({ 新しいカード: 4 }))
    expect(localStorage.getItem(constant.USER_SUPPORTS_STORAGE_KEY)).toBeNull()
  })

  it('最適編成設定の入れ子をスキップし、正しい項目は反映する', () => {
    // 最適編成設定のspConstraintだけをnullにし、設定全体の検証を失敗させる
    localStorage.setItem(constant.UNCAP_STORAGE_KEY, JSON.stringify({ 既存カード: 2 }))
    const invalidSettings = {
      ...constant.DEFAULT_UNIT_SIMULATOR_SETTINGS,
      spConstraint: null,
    }

    const result = importUserDataText(
      makeImportData({
        [constant.UNCAP_STORAGE_KEY]: JSON.stringify({ 新しいカード: 4 }),
        [constant.UNIT_SIMULATOR_STORAGE_KEY]: JSON.stringify(invalidSettings),
      }),
    )

    // 凸数は反映できるため全体は部分成功だが、最適編成設定は保存しない
    expect(result.success).toBe(true)
    expect(result.message).toContain('最適編成設定')
    expect(localStorage.getItem(constant.UNCAP_STORAGE_KEY)).toBe(JSON.stringify({ 新しいカード: 4 }))
    expect(localStorage.getItem(constant.UNIT_SIMULATOR_STORAGE_KEY)).toBeNull()
  })

  it('最適編成設定の配列内の不正要素だけを除外する', () => {
    // 各配列へ正常値と異常値を混ぜ、配列全体ではなく
    // 要素単位で救済できることを確認する
    const invalidSettings = {
      ...constant.DEFAULT_UNIT_SIMULATOR_SETTINGS,
      allowedTypes: [...constant.DEFAULT_UNIT_SIMULATOR_SETTINGS.allowedTypes, 'invalid-type'],
      lockedCards: ['正常固定カード', null],
      selectedCards: [null, '正常手動カード', 42],
    }

    const result = importUserDataText(
      makeImportData({
        [constant.UNIT_SIMULATOR_STORAGE_KEY]: JSON.stringify(invalidSettings),
      }),
    )

    // 配列要素の警告を出しつつ、インポート自体は成功する
    expect(result.success).toBe(true)
    expect(result.message).toContain('最適編成設定')
    expect(result.message).toContain('許可タイプ')
    expect(result.message).toContain('固定サポート')
    expect(result.message).toContain('選択中の編成サポート')
    // 保存後は許可タイプ・固定カード・手動カードの不正要素だけが除外される
    expect(JSON.parse(localStorage.getItem(constant.UNIT_SIMULATOR_STORAGE_KEY) ?? 'null')).toEqual({
      ...constant.DEFAULT_UNIT_SIMULATOR_SETTINGS,
      allowedTypes: constant.DEFAULT_UNIT_SIMULATOR_SETTINGS.allowedTypes,
      lockedCards: ['正常固定カード'],
      selectedCards: [null, '正常手動カード'],
    })
  })

  it('点数設定の必須配列が壊れていれば一切上書きしない', () => {
    // 点数設定の必須配列をnullにし、設定全体を読み込めない状態にする
    const invalidSettings = {
      ...createDefaultSettings(),
      customParamBonusRows: null,
    }

    const result = importUserDataText(
      makeImportData({
        [constant.SCORE_SETTINGS_STORAGE_KEY]: JSON.stringify(invalidSettings),
      }),
    )

    // 有効な保存エントリがないため失敗し、壊れた点数設定は保存しない
    expect(result.success).toBe(false)
    expect(result.message).toContain('点数設定')
    expect(result.message).toContain('読み込めるデータがありませんでした')
    expect(localStorage.getItem(constant.SCORE_SETTINGS_STORAGE_KEY)).toBeNull()
  })

  it('点数設定の配列内の不正要素だけを除外する', () => {
    // カスタム行とHIF比率に正常値とnullを混ぜ、要素単位の除外を確認する
    const validRow = { vocal: 10, dance: 20, visual: 30 }
    const invalidSettings = {
      ...createDefaultSettings(),
      customParamBonusRows: [validRow, null],
      hifExamRatios: [null, validRow],
    }

    const result = importUserDataText(
      makeImportData({
        [constant.SCORE_SETTINGS_STORAGE_KEY]: JSON.stringify(invalidSettings),
      }),
    )

    // 両方の配列で警告を出しながら、有効な行だけを保存できる
    expect(result.success).toBe(true)
    expect(result.message).toContain('点数設定')
    expect(result.message).toContain('カスタムパラメータ行')
    expect(result.message).toContain('HIF配分比率')
    // 保存文字列ではnull要素が取り除かれ、正常な行の順序は保たれる
    const expectedSettings = {
      ...invalidSettings,
      customParamBonusRows: [validRow],
      hifExamRatios: [validRow],
    }
    expect(JSON.parse(localStorage.getItem(constant.SCORE_SETTINGS_STORAGE_KEY) ?? 'null')).toEqual(expectedSettings)
  })

  it('手動復元用フィールドがない点数設定でも、自動計算値を読み込み時に再計算する', () => {
    const settingsWithoutManualSnapshots = createDefaultSettings(enums.ScenarioType.Hajime)
    delete settingsWithoutManualSnapshots.manualParameterBonusBase
    delete settingsWithoutManualSnapshots.manualScheduleActionCounts
    const importedSettings = {
      ...settingsWithoutManualSnapshots,
      scheduleSelections: { 4: enums.ActivityIdType.VoLesson },
      parameterBonusBase: { vocal: 999, dance: 888, visual: 777 },
    }

    const result = importUserDataText(
      makeImportData({
        [constant.SCORE_SETTINGS_STORAGE_KEY]: importedSettings,
      }),
    )

    expect(result.success).toBe(true)
    const stored = JSON.parse(localStorage.getItem(constant.SCORE_SETTINGS_STORAGE_KEY) ?? 'null') as Record<
      string,
      unknown
    >
    expect(stored.parameterBonusBase).toEqual({ vocal: 999, dance: 888, visual: 777 })
    expect(loadScoreSettings().parameterBonusBase).toEqual({ vocal: 140, dance: 55, visual: 55 })

    saveScoreSettings(loadScoreSettings())
    const resaved = JSON.parse(localStorage.getItem(constant.SCORE_SETTINGS_STORAGE_KEY) ?? 'null')
    expect(resaved.parameterBonusBase).toEqual({ vocal: 140, dance: 55, visual: 55 })
    expect(resaved.manualParameterBonusBase).toEqual({ vocal: 999, dance: 888, visual: 777 })
  })

  it('一覧フィルターの配列内の不正要素だけを除外する', () => {
    // 各フィルター配列へenum値と不正な文字列を1つずつ入れる
    const invalidFilter = {
      searchTerm: 'テスト',
      rarities: [enums.RarityType.SSR, 'invalid-rarity'],
      types: [enums.CardType.Vocal, 'invalid-type'],
      plans: [enums.PlanType.Free, 'invalid-plan'],
      spOnly: false,
      abilityKeywords: [enums.AbilityKeywordType.ParameterBonus, 'invalid-ability'],
      eventFilters: [enums.EventFilterType.Enhance, 'invalid-event'],
      sources: [enums.SourceType.User, 'invalid-source'],
      uncaps: [enums.UncapType.Four, 'invalid-uncap'],
      countCustom: [enums.CountCustomFilter.Adjusted, 'invalid-count'],
      cardExclusionFilters: [enums.CardExclusionFilterType.Excluded, 'invalid-exclusion'],
      sortMode: enums.SortModeType.Rarity,
      sortReverse: false,
    }

    const result = importUserDataText(
      makeImportData({
        [constant.FILTER_STORAGE_KEY]: JSON.stringify(invalidFilter),
      }),
    )

    // フィルター全体は読み込み可能で、除外した項目名を警告する
    expect(result.success).toBe(true)
    expect(result.message).toContain('検索・絞り込み・並び順設定')
    expect(result.message).toContain('レアリティ')
    expect(result.message).toContain('回数調整')
    // 保存後は各配列の正しいenum値だけが残り、単純値やソート設定は変更されない
    expect(JSON.parse(localStorage.getItem(constant.FILTER_STORAGE_KEY) ?? 'null')).toEqual({
      ...invalidFilter,
      rarities: [enums.RarityType.SSR],
      types: [enums.CardType.Vocal],
      plans: [enums.PlanType.Free],
      abilityKeywords: [enums.AbilityKeywordType.ParameterBonus],
      eventFilters: [enums.EventFilterType.Enhance],
      sources: [enums.SourceType.User],
      uncaps: [enums.UncapType.Four],
      countCustom: [enums.CountCustomFilter.Adjusted],
      cardExclusionFilters: [enums.CardExclusionFilterType.Excluded],
    })
  })

  it('正しい追加サポートは復元できる', () => {
    // 追加サポートの必須フィールドをすべて正しい値で作る
    const support = {
      name: 'テストサポート',
      rarity: enums.RarityType.SSR,
      plan: enums.PlanType.Free,
      type: enums.CardType.Vocal,
      parameter_type: enums.ParameterType.Vocal,
      source: enums.SourceType.User,
      release_date: '2026/07/31',
      abilities: [],
      events: [],
      p_item: null,
      skill_card: null,
    }

    const result = importUserDataText(
      makeImportData({
        [constant.USER_SUPPORTS_STORAGE_KEY]: JSON.stringify([support]),
      }),
    )

    // 正常なサポート1件を成功として保存し、JSON文字列も入力値を維持する
    expect(result.success).toBe(true)
    expect(localStorage.getItem(constant.USER_SUPPORTS_STORAGE_KEY)).toBe(JSON.stringify([support]))
  })

  it('追加サポートの必須配列が欠けていれば一切上書きしない', () => {
    // abilitiesをnullにして、配列が必須という検証に失敗するデータを作る
    const invalidSupport = {
      name: '壊れたサポート',
      rarity: 'ssr',
      plan: 'free',
      type: 'vocal',
      parameter_type: 'vocal',
      source: 'user',
      release_date: '2026/07/31',
      abilities: null,
      events: [],
      p_item: null,
      skill_card: null,
    }

    const result = importUserDataText(
      makeImportData({
        [constant.USER_SUPPORTS_STORAGE_KEY]: JSON.stringify([invalidSupport]),
      }),
    )

    // 不正なサポートしかないため失敗し、保存キーを作らない
    expect(result.success).toBe(false)
    expect(result.message).toContain('追加サポート')
    expect(result.message).toContain('読み込めるデータがありませんでした')
    expect(localStorage.getItem(constant.USER_SUPPORTS_STORAGE_KEY)).toBeNull()
  })

  it('配列内の壊れた追加サポートだけを除外し、正常な要素を反映する', () => {
    // 正常なサポートと、abilitiesがnullの壊れたサポートを同じ配列へ入れる
    const validSupport = {
      name: '正常サポート',
      rarity: enums.RarityType.SSR,
      plan: enums.PlanType.Free,
      type: enums.CardType.Vocal,
      parameter_type: enums.ParameterType.Vocal,
      source: enums.SourceType.User,
      release_date: '2026/08/01',
      abilities: [],
      events: [],
      p_item: null,
      skill_card: null,
    }
    const invalidSupport = {
      name: '壊れたサポート',
      abilities: null,
    }

    const result = importUserDataText(
      makeImportData({
        [constant.USER_SUPPORTS_STORAGE_KEY]: JSON.stringify([validSupport, invalidSupport]),
      }),
    )

    // 配列自体は読み込めるため成功し、2件目の名前を含む除外警告を出す
    expect(result.success).toBe(true)
    expect(result.message).toContain('追加サポート')
    expect(result.message).toContain('2件目（壊れたサポート）')
    expect(result.message).toContain('読み込めるデータだけ反映します')
    // 保存されるのは正常な1件だけで、配列の順序も維持される
    expect(JSON.parse(localStorage.getItem(constant.USER_SUPPORTS_STORAGE_KEY) ?? 'null')).toEqual([validSupport])
  })

  it('配列内の壊れた点数設定プリセットだけを除外し、正常な要素を反映する', () => {
    // 正常なプリセットと、settingsがnullの壊れたプリセットを混在させる
    const validPreset = { name: '正常プリセット', settings: createDefaultSettings() }
    const invalidPreset = { name: '壊れたプリセット', settings: null }

    const result = importUserDataText(
      makeImportData({
        [constant.SCORE_PRESETS_STORAGE_KEY]: JSON.stringify([validPreset, invalidPreset]),
      }),
    )

    // 有効なプリセットだけを反映し、壊れた2件目を警告する
    expect(result.success).toBe(true)
    expect(result.message).toContain('点数設定プリセット')
    expect(result.message).toContain('2件目（壊れたプリセット）')
    // 保存結果は正常なプリセット1件だけになり、インポート元の値は保持する
    expect(JSON.parse(localStorage.getItem(constant.SCORE_PRESETS_STORAGE_KEY) ?? 'null')).toEqual([validPreset])
  })

  it('未対応のキーをスキップし、正しい項目は反映する', () => {
    // 対応済みの凸数キーと、アプリが扱わない未知キーを同時に入力する
    localStorage.setItem(constant.UNCAP_STORAGE_KEY, JSON.stringify({ 既存カード: 2 }))

    const result = importUserDataText(
      makeImportData({
        [constant.UNCAP_STORAGE_KEY]: JSON.stringify({ 新しいカード: 4 }),
        'gaku-navi-unknown-data': JSON.stringify({ value: true }),
      }),
    )

    // 未知キーの警告を出しつつ、対応済みキーの反映は成功する
    expect(result.success).toBe(true)
    expect(result.message).toContain('gaku-navi-unknown-data')
    expect(result.message).toContain('対応していない項目')
    // 対応済みキーだけが更新され、未知キーはインポート対象にならない
    expect(localStorage.getItem(constant.UNCAP_STORAGE_KEY)).toBe(JSON.stringify({ 新しいカード: 4 }))
  })

  it('不足項目がある点数設定プリセットを初期値補完して保存する', () => {
    // 後から追加されたキーがない保存データを作り、インポート時に既定値で補えることを確認する
    const partialSettings = {
      name: '一部項目欠落プリセット',
      scenario: enums.ScenarioType.Hajime,
      difficulty: enums.DifficultyType.Legend,
      parameterBonusBase: { vocal: 10, dance: 20, visual: 30 },
      actionCounts: { [enums.ActionIdType.ClassWork]: 2 },
      useScheduleLimits: true,
      includeSelfTrigger: true,
      includePItem: true,
    }
    const rawPresets = JSON.stringify([{ name: '一部項目欠落プリセット', settings: partialSettings }])

    const result = importUserDataText(
      makeImportData({
        [constant.SCORE_PRESETS_STORAGE_KEY]: rawPresets,
      }),
    )

    // 不足項目がある設定でも読み込みは成功し、完全な設定として保存する
    expect(result.success).toBe(true)
    expect(result.message).not.toContain('読み込みエラー')

    const stored = JSON.parse(localStorage.getItem(constant.SCORE_PRESETS_STORAGE_KEY) ?? 'null')
    expect(normalizeScoreSettings(partialSettings)).not.toBeNull()
    expect(stored[0].settings).toEqual(normalizeScoreSettings(partialSettings))

    // アプリからの読み込みでも補完済みの値をそのまま利用できる
    const loaded = loadPresets()
    // 現在のアクションIDは保持され、追加された既定値だけが読み込み時に補完される
    expect(loaded).toHaveLength(1)
    expect(loaded[0].settings.useFixedUncap).toBe(false)
    expect(loaded[0].settings.customParamBonusRows).toEqual([{ vocal: 0, dance: 0, visual: 0 }])
    expect(loaded[0].settings.actionCounts[enums.ActionIdType.ClassWork]).toBe(2)
  })

  it('自動計算中のプリセットを読み込むとパラボ対象値を再計算する', () => {
    const staleSettings = {
      ...createDefaultSettings(enums.ScenarioType.Hajime),
      scheduleSelections: { 4: enums.ActivityIdType.VoLesson },
      parameterBonusBase: { vocal: 999, dance: 888, visual: 777 },
    }
    localStorage.setItem(
      constant.SCORE_PRESETS_STORAGE_KEY,
      JSON.stringify([{ name: '未再計算の対象値', settings: staleSettings }]),
    )

    expect(loadPresets()[0]?.settings.parameterBonusBase).toEqual({ vocal: 140, dance: 55, visual: 55 })
  })

  it('手動復元用フィールドがない自動計算プリセットでも手動回数を保持する', async () => {
    const settingsWithoutManualSnapshots = createDefaultSettings(enums.ScenarioType.Hajime)
    delete settingsWithoutManualSnapshots.manualParameterBonusBase
    delete settingsWithoutManualSnapshots.manualScheduleActionCounts
    const staleSettings = {
      ...settingsWithoutManualSnapshots,
      scheduleSelections: { 4: enums.ActivityIdType.VoLesson },
      parameterBonusBase: { vocal: 999, dance: 888, visual: 777 },
      actionCounts: {
        ...createDefaultSettings(enums.ScenarioType.Hajime).actionCounts,
        [enums.ActionIdType.ActivitySupplyGift]: 88,
        [enums.ActionIdType.LessonVo]: 77,
        [enums.ActionIdType.NormalLessonVo]: 5,
      },
    }
    localStorage.setItem(
      constant.SCORE_PRESETS_STORAGE_KEY,
      JSON.stringify([{ name: '未再計算の対象値', settings: staleSettings }]),
    )

    const loaded = loadPresets()[0]
    expect(loaded?.settings.parameterBonusBase).toEqual({ vocal: 140, dance: 55, visual: 55 })

    expect((await savePresetThroughCommand('未再計算の対象値', loaded!.settings)).ok).toBe(true)

    const stored = JSON.parse(localStorage.getItem(constant.SCORE_PRESETS_STORAGE_KEY) ?? 'null')
    expect(stored[0].settings.parameterBonusBase).toEqual({ vocal: 140, dance: 55, visual: 55 })
    expect(stored[0].settings.actionCounts[enums.ActionIdType.ActivitySupplyGift]).toBe(88)
    expect(stored[0].settings.actionCounts).not.toHaveProperty(enums.ActionIdType.LessonVo)
    expect(stored[0].settings.actionCounts[enums.ActionIdType.NormalLessonVo]).toBe(5)
  })

  it('全項目が揃った点数設定プリセットには補完警告を出さない', () => {
    // 現行の既定値をすべて持つプリセットを作り、不足データとして扱われないことを確認する
    const settings = createDefaultSettings(enums.ScenarioType.Hif)
    const rawPresets = JSON.stringify([{ name: '完全なプリセット', settings }])

    const result = importUserDataText(
      makeImportData({
        [constant.SCORE_PRESETS_STORAGE_KEY]: rawPresets,
      }),
    )

    // 完全な設定は補完なしで読み込まれるため、初期値補完の警告を出さない
    expect(result.success).toBe(true)
    expect(result.message).not.toContain('初期値で補完')
    expect(localStorage.getItem(constant.SCORE_PRESETS_STORAGE_KEY)).toBe(rawPresets)
  })

  it('不足項目がある一般オプションを初期値補完して保存する', () => {
    // keepMobileBottomNavFixedがない保存データを読み込む
    const rawPreferences = JSON.stringify({ showMobileBottomNav: false })
    const result = importUserDataText(
      makeImportData({
        [constant.APP_PREFERENCES_STORAGE_KEY]: rawPreferences,
      }),
    )

    // インポートは成功し、欠けた設定は通常の互換処理として扱う
    expect(result.success).toBe(true)
    expect(result.message).not.toContain('読み込みエラー')
    expect(localStorage.getItem(constant.APP_PREFERENCES_STORAGE_KEY)).toBe(
      JSON.stringify({ showMobileBottomNav: false, keepMobileBottomNavFixed: false }),
    )
    // 保存時点で現在の完全な設定になり、アプリからも同じ値を読み込める
    expect(loadAppPreferences()).toEqual({ showMobileBottomNav: false, keepMobileBottomNavFixed: false })
  })

  it.each([
    {
      name: '点数設定',
      key: constant.SCORE_SETTINGS_STORAGE_KEY,
      value: { ...createDefaultSettings(), useFixedUncap: undefined },
      expectedKey: 'useFixedUncap',
      expectedValue: false,
    },
    {
      name: '検索・絞り込み・並び順設定',
      key: constant.FILTER_STORAGE_KEY,
      value: {
        searchTerm: '',
        rarities: [],
        types: [],
        plans: [],
        spOnly: false,
        abilityKeywords: [],
        eventFilters: [],
        sources: [],
        uncaps: [],
        countCustom: [],
        sortMode: enums.SortModeType.Rarity,
        sortReverse: false,
      },
      expectedKey: 'cardExclusionFilters',
      expectedValue: [],
    },
    {
      name: '最適編成設定',
      key: constant.UNIT_SIMULATOR_STORAGE_KEY,
      value: { ...constant.DEFAULT_UNIT_SIMULATOR_SETTINGS, excludedCardNames: undefined },
      expectedKey: 'excludedCardNames',
      expectedValue: [],
    },
    {
      name: '一般オプション',
      key: constant.APP_PREFERENCES_STORAGE_KEY,
      value: { showMobileBottomNav: false },
      expectedKey: 'keepMobileBottomNavFixed',
      expectedValue: false,
    },
  ])('$nameは保存値にない項目を現在の既定値で補完する', ({ key, value, expectedKey, expectedValue }) => {
    const result = importUserDataText(makeImportData({ [key]: value }))

    expect(result.success).toBe(true)
    expect(JSON.parse(localStorage.getItem(key) ?? 'null')[expectedKey]).toEqual(expectedValue)
  })

  it.each([
    {
      name: '点数設定',
      key: constant.SCORE_SETTINGS_STORAGE_KEY,
      expected: createDefaultSettings(),
    },
    {
      name: '検索・絞り込み・並び順設定',
      key: constant.FILTER_STORAGE_KEY,
      expected: constant.DEFAULT_FILTER_STATE,
    },
    {
      name: '最適編成設定',
      key: constant.UNIT_SIMULATOR_STORAGE_KEY,
      expected: constant.DEFAULT_UNIT_SIMULATOR_SETTINGS,
    },
    {
      name: '一般オプション',
      key: constant.APP_PREFERENCES_STORAGE_KEY,
      expected: constant.DEFAULT_APP_PREFERENCES,
    },
  ])('$nameが空オブジェクトなら現在の既定値一式を保存する', ({ key, expected }) => {
    const result = importUserDataText(makeImportData({ [key]: {} }))

    expect(result.success).toBe(true)
    expect(JSON.parse(localStorage.getItem(key) ?? 'null')).toEqual(expected)
  })

  it('点数設定は保存されたシナリオに対応する既定値で補完する', () => {
    const value = {
      ...createDefaultSettings(enums.ScenarioType.Custom),
      useCustomMode: undefined,
    }

    const result = importUserDataText(makeImportData({ [constant.SCORE_SETTINGS_STORAGE_KEY]: value }))

    expect(result.success).toBe(true)
    expect(JSON.parse(localStorage.getItem(constant.SCORE_SETTINGS_STORAGE_KEY) ?? 'null').useCustomMode).toBe(true)
  })

  it('最適編成のインポートでは未知の項目を除き、未指定の項目だけを補完する', () => {
    const settings = { lockedCards: ['固定'], paramCapOverride: 0, ignoreCardExclusions: true }
    const result = importUserDataText(
      makeImportData({ [constant.UNIT_SIMULATOR_STORAGE_KEY]: { ...settings, unknownOption: 'test' } }),
    )

    expect(result.success).toBe(true)
    expect(JSON.parse(localStorage.getItem(constant.UNIT_SIMULATOR_STORAGE_KEY) ?? 'null')).toEqual({
      ...constant.DEFAULT_UNIT_SIMULATOR_SETTINGS,
      ...settings,
    })
  })

  it('選択したカテゴリだけを既定値補完し、未選択カテゴリは変更しない', () => {
    const existingPreferences = { showMobileBottomNav: true, keepMobileBottomNavFixed: true }
    localStorage.setItem(constant.APP_PREFERENCES_STORAGE_KEY, JSON.stringify(existingPreferences))
    const preview = prepareImportText(
      makeImportData({
        [constant.UNIT_SIMULATOR_STORAGE_KEY]: {
          ...constant.DEFAULT_UNIT_SIMULATOR_SETTINGS,
          excludedCardNames: undefined,
        },
        [constant.APP_PREFERENCES_STORAGE_KEY]: { showMobileBottomNav: false },
      }),
      [constant.UNIT_SIMULATOR_STORAGE_KEY],
    )

    expect(applyImportPreview(preview).success).toBe(true)
    expect(loadUnitSimulatorSettings().excludedCardNames).toEqual([])
    expect(loadAppPreferences()).toEqual(existingPreferences)
  })

  it.each([
    {
      name: '点数設定',
      key: constant.SCORE_SETTINGS_STORAGE_KEY,
      value: { ...createDefaultSettings(), useFixedUncap: null },
    },
    {
      name: '検索・絞り込み・並び順設定',
      key: constant.FILTER_STORAGE_KEY,
      value: { ...constant.DEFAULT_FILTER_STATE, cardExclusionFilters: null },
    },
    {
      name: '最適編成設定',
      key: constant.UNIT_SIMULATOR_STORAGE_KEY,
      value: { ...constant.DEFAULT_UNIT_SIMULATOR_SETTINGS, excludedCardNames: null },
    },
    {
      name: '一般オプション',
      key: constant.APP_PREFERENCES_STORAGE_KEY,
      value: { ...constant.DEFAULT_APP_PREFERENCES, keepMobileBottomNavFixed: null },
    },
  ])('$nameの明示された不正値を既定値で隠さず、そのカテゴリだけをスキップする', ({ key, value }) => {
    const result = importUserDataText(
      makeImportData({
        [constant.UNCAP_STORAGE_KEY]: { 正常カード: enums.UncapType.Four },
        [key]: value,
      }),
    )

    expect(result.success).toBe(true)
    expect(result.importedKeys).toBe(1)
    expect(localStorage.getItem(constant.UNCAP_STORAGE_KEY)).toBe(JSON.stringify({ 正常カード: enums.UncapType.Four }))
    expect(localStorage.getItem(key)).toBeNull()
  })

  it('JSON全体が壊れていれば、エラー位置を表示する', () => {
    // dataの値を欠落させ、JSON.parseできない構文エラーを作る
    const result = importUserDataText('{\n  "version": 1,\n  "data": }')

    // インポートを失敗扱いにし、利用者が修正できる行・文字位置を
    // メッセージへ含める
    expect(result.success).toBe(false)
    expect(result.message).toContain('JSON全体の構文が正しくありません')
    expect(result.message).toMatch(/3行目、\d+文字目付近/)
  })
})

// JSONエクスポート日時の表記を確認する
describe('getUserDataJson', () => {
  beforeEach(() => {
    // エクスポート対象を空にして、日時フィールドだけを検証する
    localStorage.clear()
  })

  it('エクスポート日時をJSTのISO 8601形式で記録する', () => {
    // UTCの16時03分24秒は、JSTでは翌日01時03分24秒になる日時を使う
    const exported = JSON.parse(getUserDataJson(new Date('2026-08-04T16:03:24.673Z'))) as { exportedAt: string }

    // JSONへ記録する日時がUTC表記ではなく、日本標準時のオフセット付きになることを確認する
    expect(exported.exportedAt).toBe('2026-08-05T01:03:24.673+09:00')
  })

  it('エクスポートJSONは整形済み文字列で出力する', () => {
    localStorage.setItem(constant.UNCAP_STORAGE_KEY, JSON.stringify({ テストカード: 4 }))

    const exportedText = getUserDataJson(new Date('2026-08-04T00:00:00.000Z'), [constant.UNCAP_STORAGE_KEY])

    expect(exportedText).toContain('\n  "version": 2,')
    expect(exportedText).toContain(`\n    "${constant.UNCAP_STORAGE_KEY}": {`)
  })

  it('手動入力のパラボ対象値はエクスポートへ含める', () => {
    const manualSettings = {
      ...createDefaultSettings(enums.ScenarioType.Hajime),
      useScheduleLimits: false,
      parameterBonusBase: { vocal: 999, dance: 888, visual: 777 },
    }
    localStorage.setItem(constant.SCORE_SETTINGS_STORAGE_KEY, JSON.stringify(manualSettings))

    const exported = JSON.parse(getUserDataJson()) as { data: Record<string, unknown> }

    expect(exported.data[constant.SCORE_SETTINGS_STORAGE_KEY]).toMatchObject({
      parameterBonusBase: { vocal: 999, dance: 888, visual: 777 },
      useScheduleLimits: false,
    })
  })

  it('未保存キーと壊れたキーを除外し、救出できる配列要素だけを出力する', () => {
    // 正常な凸数、正常・不正が混在するプリセット、未知キーを保存領域へ用意する
    const validPreset = { name: '正常プリセット', settings: createDefaultSettings() }
    const rawPresets = JSON.stringify([validPreset, { name: '壊れたプリセット', settings: null }])
    localStorage.setItem(constant.UNCAP_STORAGE_KEY, JSON.stringify({ テストカード: enums.UncapType.Four }))
    localStorage.setItem(constant.SCORE_PRESETS_STORAGE_KEY, rawPresets)
    localStorage.setItem('gaku-navi-unknown-data', JSON.stringify({ value: true }))

    const exported = JSON.parse(getUserDataJson()) as { data: Record<string, unknown> }

    // 存在しないキーとEXPORT_KEYSにない未知キーは、JSONのdataへ含めない
    expect(Object.keys(exported.data)).toEqual([constant.UNCAP_STORAGE_KEY, constant.SCORE_PRESETS_STORAGE_KEY])
    expect(exported.data['gaku-navi-unknown-data']).toBeUndefined()
    // 正常な凸数はJSON値として出力する
    expect(exported.data[constant.UNCAP_STORAGE_KEY]).toEqual({ テストカード: enums.UncapType.Four })
    // プリセットは正常な要素だけを残し、不正な要素を出力しない
    expect(exported.data[constant.SCORE_PRESETS_STORAGE_KEY]).toEqual([validPreset])
    // エクスポート時の検証では、元の保存文字列を変更しない
    expect(localStorage.getItem(constant.SCORE_PRESETS_STORAGE_KEY)).toBe(rawPresets)
  })

  it('救出できない壊れたキーをJSONから省略する', () => {
    // 配列として読み込めないプリセットを保存領域へ保存する
    const brokenPresets = '[{"name":"壊れたプリセット"'
    localStorage.setItem(constant.SCORE_PRESETS_STORAGE_KEY, brokenPresets)

    const exported = JSON.parse(getUserDataJson()) as { data: Record<string, unknown> }

    // 救出できないキーは出力せず、既存の壊れた文字列も保存領域に残す
    expect(exported.data[constant.SCORE_PRESETS_STORAGE_KEY]).toBeUndefined()
    expect(localStorage.getItem(constant.SCORE_PRESETS_STORAGE_KEY)).toBe(brokenPresets)
  })

  it('選択したキーだけをエクスポートする', () => {
    localStorage.setItem(constant.UNCAP_STORAGE_KEY, JSON.stringify({ 選択カード: 4 }))
    localStorage.setItem(constant.SCORE_PRESETS_STORAGE_KEY, JSON.stringify([]))

    const exported = JSON.parse(
      getUserDataJson(new Date('2026-08-04T00:00:00.000Z'), [constant.UNCAP_STORAGE_KEY]),
    ) as { data: Record<string, unknown> }

    expect(Object.keys(exported.data)).toEqual([constant.UNCAP_STORAGE_KEY])
    expect(exported.data[constant.UNCAP_STORAGE_KEY]).toEqual({ 選択カード: 4 })
  })

  it('選択されていないJSONのキーは既存値を変更しない', () => {
    localStorage.setItem(constant.UNCAP_STORAGE_KEY, JSON.stringify({ 既存カード: 1 }))
    localStorage.setItem(constant.SCORE_PRESETS_STORAGE_KEY, JSON.stringify([{ name: '既存' }]))
    const text = makeImportData({
      [constant.UNCAP_STORAGE_KEY]: JSON.stringify({ 新しいカード: 4 }),
      [constant.SCORE_PRESETS_STORAGE_KEY]: JSON.stringify([]),
    })

    const preview = prepareImportText(text, [constant.UNCAP_STORAGE_KEY])
    expect(preview.canImport).toBe(true)
    expect(preview.excludedKeys).toEqual([constant.SCORE_PRESETS_STORAGE_KEY])
    expect(applyImportPreview(preview).success).toBe(true)
    expect(localStorage.getItem(constant.UNCAP_STORAGE_KEY)).toBe(JSON.stringify({ 新しいカード: 4 }))
    expect(localStorage.getItem(constant.SCORE_PRESETS_STORAGE_KEY)).toBe(JSON.stringify([{ name: '既存' }]))
  })

  it('選択状態による案内とデータ検証の警告を分けて返す', () => {
    const preview = prepareImportText(
      makeImportData({
        [constant.UNCAP_STORAGE_KEY]: JSON.stringify({ カード: 4 }),
        [constant.SCORE_PRESETS_STORAGE_KEY]: JSON.stringify([]),
      }),
      [constant.UNCAP_STORAGE_KEY, constant.USER_SUPPORTS_STORAGE_KEY],
    )

    expect(preview.canImport).toBe(true)
    expect(preview.selectionWarnings).toHaveLength(2)
    expect(preview.validationWarnings).toEqual([])
    expect(preview.warnings).toEqual(preview.selectionWarnings)
  })

  it('選択されているがJSONにないキーは既存値を変更しない', () => {
    localStorage.setItem(constant.UNCAP_STORAGE_KEY, JSON.stringify({ 既存カード: 1 }))
    localStorage.setItem(constant.SCORE_PRESETS_STORAGE_KEY, JSON.stringify([{ name: '既存' }]))

    const preview = prepareImportText(
      makeImportData({ [constant.UNCAP_STORAGE_KEY]: JSON.stringify({ 新しいカード: 4 }) }),
      [constant.UNCAP_STORAGE_KEY, constant.SCORE_PRESETS_STORAGE_KEY],
    )

    expect(preview.missingKeys).toEqual([constant.SCORE_PRESETS_STORAGE_KEY])
    expect(applyImportPreview(preview).success).toBe(true)
    expect(localStorage.getItem(constant.SCORE_PRESETS_STORAGE_KEY)).toBe(JSON.stringify([{ name: '既存' }]))
  })

  it('JSON入力欄を選択キーだけに絞り込む', () => {
    const text = makeImportData({
      [constant.UNCAP_STORAGE_KEY]: JSON.stringify({ カード: 4 }),
      [constant.SCORE_PRESETS_STORAGE_KEY]: JSON.stringify([]),
    })

    const filtered = JSON.parse(filterImportJsonText(text, [constant.UNCAP_STORAGE_KEY])) as {
      data: Record<string, unknown>
    }

    expect(Object.keys(filtered.data)).toEqual([constant.UNCAP_STORAGE_KEY])
    expect(filtered.data[constant.UNCAP_STORAGE_KEY]).toEqual({ カード: 4 })
  })

  it('外側の形式を編集中でもdata内の未選択キーを表示から除外する', () => {
    const text = makeImportData(
      {
        [constant.UNCAP_STORAGE_KEY]: JSON.stringify({ カード: 4 }),
        [constant.SCORE_PRESETS_STORAGE_KEY]: JSON.stringify([]),
      },
      999,
    )

    const filtered = JSON.parse(filterImportJsonText(text, [constant.UNCAP_STORAGE_KEY])) as {
      data: Record<string, unknown>
    }

    expect(Object.keys(filtered.data)).toEqual([constant.UNCAP_STORAGE_KEY])
  })

  it('選択状態を変更しても表示対象外の編集内容を保持する', () => {
    const source = makeImportData({
      [constant.UNCAP_STORAGE_KEY]: { カード: enums.UncapType.Three },
      [constant.SCORE_PRESETS_STORAGE_KEY]: [],
    })
    const edited = filterImportJsonText(source, [constant.UNCAP_STORAGE_KEY])
    // 選択中の凸数を編集したあと、プリセットを再選択した表示を作る
    const mergedSource = mergeImportJsonText(
      source,
      edited.replace(`"カード": ${enums.UncapType.Three}`, `"カード": ${enums.UncapType.Four}`),
      [constant.UNCAP_STORAGE_KEY],
    )
    expect(mergedSource).not.toBeNull()
    const merged = filterImportJsonText(mergedSource ?? source, [
      constant.UNCAP_STORAGE_KEY,
      constant.SCORE_PRESETS_STORAGE_KEY,
    ])

    const data = JSON.parse(merged).data
    expect(data[constant.UNCAP_STORAGE_KEY]).toEqual({ カード: enums.UncapType.Four })
    expect(data[constant.SCORE_PRESETS_STORAGE_KEY]).toEqual([])
  })
})

describe('選択したデータのインポート・エクスポート', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('選択中のキーだけをエクスポートし、他の保存データを変更しない', () => {
    const selectedKeys = [constant.UNCAP_STORAGE_KEY, constant.SETTINGS_PINNED_KEY] as const
    const untouchedPresets = JSON.stringify([{ name: '既存プリセット', settings: createDefaultSettings() }])
    localStorage.setItem(constant.UNCAP_STORAGE_KEY, JSON.stringify({ 選択カード: 4 }))
    localStorage.setItem(constant.SETTINGS_PINNED_KEY, JSON.stringify(true))
    localStorage.setItem(constant.SCORE_PRESETS_STORAGE_KEY, untouchedPresets)
    localStorage.setItem('gaku-navi-unknown-data', JSON.stringify({ value: '既存値' }))

    const exported = JSON.parse(getUserDataJson(new Date('2026-08-16T00:00:00.000Z'), selectedKeys)) as {
      data: Record<string, unknown>
    }

    expect(Object.keys(exported.data)).toEqual([...selectedKeys])
    expect(exported.data[constant.UNCAP_STORAGE_KEY]).toEqual({ 選択カード: 4 })
    expect(exported.data[constant.SETTINGS_PINNED_KEY]).toBe(true)
    expect(localStorage.getItem(constant.SCORE_PRESETS_STORAGE_KEY)).toBe(untouchedPresets)
    expect(localStorage.getItem('gaku-navi-unknown-data')).toBe(JSON.stringify({ value: '既存値' }))
  })

  it('選択中のキーだけをインポートし、未選択キーと未知キーを変更しない', () => {
    const selectedKeys = [constant.UNCAP_STORAGE_KEY, constant.SETTINGS_PINNED_KEY] as const
    const existingPresets = JSON.stringify([{ name: '既存プリセット', settings: createDefaultSettings() }])
    const existingUnknownData = JSON.stringify({ value: '既存値' })
    localStorage.setItem(constant.UNCAP_STORAGE_KEY, JSON.stringify({ 既存カード: 1 }))
    localStorage.setItem(constant.SETTINGS_PINNED_KEY, JSON.stringify(false))
    localStorage.setItem(constant.SCORE_PRESETS_STORAGE_KEY, existingPresets)
    localStorage.setItem('gaku-navi-unknown-data', existingUnknownData)

    const result = importUserDataText(
      makeImportData({
        [constant.UNCAP_STORAGE_KEY]: { 新しいカード: 4 },
        [constant.SETTINGS_PINNED_KEY]: true,
        [constant.SCORE_PRESETS_STORAGE_KEY]: [{ name: 'インポート側' }],
        'gaku-navi-unknown-data': { value: 'インポート側' },
      }),
      selectedKeys,
    )

    expect(result.success).toBe(true)
    expect(result.importedKeys).toBe(selectedKeys.length)
    expect(localStorage.getItem(constant.UNCAP_STORAGE_KEY)).toBe(JSON.stringify({ 新しいカード: 4 }))
    expect(localStorage.getItem(constant.SETTINGS_PINNED_KEY)).toBe(JSON.stringify(true))
    expect(localStorage.getItem(constant.SCORE_PRESETS_STORAGE_KEY)).toBe(existingPresets)
    expect(localStorage.getItem('gaku-navi-unknown-data')).toBe(existingUnknownData)
  })

  it('全項目を未選択にすると空のエクスポートになり、インポートでも既存値を変更しない', () => {
    const existingUncaps = JSON.stringify({ 既存カード: 2 })
    localStorage.setItem(constant.UNCAP_STORAGE_KEY, existingUncaps)

    const exported = JSON.parse(getUserDataJson(new Date('2026-08-16T00:00:00.000Z'), [])) as {
      data: Record<string, unknown>
    }
    const result = importUserDataText(makeImportData({ [constant.UNCAP_STORAGE_KEY]: { 新しいカード: 4 } }), [])

    expect(exported.data).toEqual({})
    expect(result.success).toBe(false)
    expect(localStorage.getItem(constant.UNCAP_STORAGE_KEY)).toBe(existingUncaps)
  })
})
