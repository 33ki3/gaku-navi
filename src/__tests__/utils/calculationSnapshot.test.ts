/**
 * 計算開始時点の条件を固定し、snapshot上の設定変更が独立することを検証する
 *
 * 条件変更は画面の設定や保存値を書き換えず、元の条件から独立したsnapshotを返す
 */
import { describe, expect, it, vi } from 'vitest'
import * as constant from '../../constant'
import * as data from '../../data'
import * as enums from '../../types/enums'
import {
  applyCalculationVariant,
  createCalculationSnapshot,
  createOptimizeInput,
  validateScoreSettingsForCalculation,
} from '../../utils/calculationSnapshot'
import { calculateCardScores } from '../../utils/calculator/calculateCardScores'
import { createDefaultSettings } from '../../utils/scoreSettings'
import { createTestCardByName } from '../fixtures/cards'

const cardByName = createTestCardByName()

function createSnapshot() {
  return createCalculationSnapshot({
    scoreSettings: createDefaultSettings(),
    unitSettings: constant.DEFAULT_UNIT_SIMULATOR_SETTINGS,
    cardUncaps: {},
    cardCountCustom: {},
    allCards: data.AllCards,
    cardByName,
  })
}

function applyScoreSettingsVariantFromUnknown(snapshot: ReturnType<typeof createSnapshot>, patch: unknown) {
  return Reflect.apply(applyCalculationVariant, undefined, [snapshot, { scoreSettings: patch }])
}

const applyScoreSettingsVariant = (
  snapshot: Parameters<typeof applyCalculationVariant>[0],
  patch: NonNullable<Parameters<typeof applyCalculationVariant>[1]['scoreSettings']>,
) => applyCalculationVariant(snapshot, { scoreSettings: patch })

const applyUnitSettingsVariant = (
  snapshot: Parameters<typeof applyCalculationVariant>[0],
  patch: NonNullable<Parameters<typeof applyCalculationVariant>[1]['unitSettings']>,
) => applyCalculationVariant(snapshot, { unitSettings: patch })

describe('calculationSnapshot', () => {
  it('比較条件や画面で手動入力の退避値を変更しても元の値や別の条件へ伝わらない', () => {
    const base = createSnapshot()
    const id = enums.ActionIdType.ClassWork
    base.scoreSettings.manualScheduleActionCounts = { [id]: 3 }
    base.scoreSettings.manualParameterBonusBase = { vocal: 100, dance: 200, visual: 300 }
    const variant = applyCalculationVariant(base, {})
    const prepared = validateScoreSettingsForCalculation(base.scoreSettings)
    if (!variant?.scoreSettings.manualScheduleActionCounts || !prepared?.manualParameterBonusBase)
      throw new Error('手動の退避値がありません')
    variant.scoreSettings.manualScheduleActionCounts[id] = 9
    prepared.manualParameterBonusBase.dance = 800
    expect(base.scoreSettings.manualScheduleActionCounts[id]).toBe(3)
    expect(base.scoreSettings.manualParameterBonusBase.dance).toBe(200)
    expect(variant.scoreSettings.manualParameterBonusBase?.dance).toBe(200)
  })

  it('HIFの主属性編集は副属性を保持し、重複する場合だけ補正する', () => {
    const snapshot = createSnapshot()
    snapshot.scoreSettings = {
      ...createDefaultSettings(enums.ScenarioType.Hif),
      hifLessonSplitSub: true,
      scheduleSelections: { 2: enums.ActivityIdType.VoLessonVi },
    }
    const changed = applyScoreSettingsVariant(snapshot, { scheduleSelections: { 2: enums.ActivityIdType.DaLesson } })
    expect(changed?.scoreSettings.scheduleSelections[2]).toBe(enums.ActivityIdType.DaLessonVi)
    const overlapping = applyScoreSettingsVariant(snapshot, {
      scheduleSelections: { 2: enums.ActivityIdType.ViLesson },
    })
    expect(overlapping?.scoreSettings.scheduleSelections[2]).toBe(enums.ActivityIdType.ViLessonVo)
    expect(snapshot.scoreSettings.scheduleSelections[2]).toBe(enums.ActivityIdType.VoLessonVi)
    expect(
      applyScoreSettingsVariant(snapshot, { scheduleSelections: { 2: enums.ActivityIdType.DaLessonVi } }),
    ).toBeNull()
  })

  it('snapshot上の自動・手動切り替えでも手動値を復元し、明示入力を優先する', () => {
    const manual = applyScoreSettingsVariant(createSnapshot(), {
      useScheduleLimits: false,
      parameterBonusBase: { vocal: 999, dance: 888, visual: 777 },
      actionCounts: { [enums.ActionIdType.SpLessonVo]: 7, [enums.ActionIdType.ClassWork]: 5 },
    })
    if (!manual) throw new Error('manual settings should be valid')
    const automatic = applyScoreSettingsVariant(manual, { useScheduleLimits: true })
    if (!automatic) throw new Error('automatic settings should be valid')
    const restored = applyScoreSettingsVariant(automatic, { useScheduleLimits: false })
    expect(restored?.scoreSettings.parameterBonusBase).toEqual({ vocal: 999, dance: 888, visual: 777 })
    expect(restored?.scoreSettings.actionCounts).toMatchObject({
      [enums.ActionIdType.SpLessonVo]: 7,
      [enums.ActionIdType.ClassWork]: 5,
    })
    const explicit = applyScoreSettingsVariant(automatic, {
      useScheduleLimits: false,
      parameterBonusBase: { vocal: 1, dance: 2, visual: 3 },
      actionCounts: { [enums.ActionIdType.SpLessonVo]: 9 },
    })
    expect(explicit?.scoreSettings.parameterBonusBase).toEqual({ vocal: 1, dance: 2, visual: 3 })
    expect(explicit?.scoreSettings.actionCounts[enums.ActionIdType.SpLessonVo]).toBe(9)
    expect(automatic.scoreSettings.manualParameterBonusBase).toEqual({ vocal: 999, dance: 888, visual: 777 })
  })

  it('計算入力の入れ子をコピーして、元のstate参照を保持しない', () => {
    const scoreSettings = createDefaultSettings()
    const card = data.AllCards.find((candidate) =>
      candidate.events.some((event) => event.effect_type === enums.EventEffectType.PItem),
    )!
    const cardUncaps = { [card.name]: enums.UncapType.Zero }
    const cardCountCustom = {
      [card.name]: { selfTrigger: { [enums.ActionIdType.PItemAcquire]: 2 } },
    }
    const snapshot = createCalculationSnapshot({
      scoreSettings,
      unitSettings: constant.DEFAULT_UNIT_SIMULATOR_SETTINGS,
      cardUncaps,
      cardCountCustom,
      allCards: data.AllCards,
      cardByName,
    })

    expect(snapshot.scoreSettings).not.toBe(scoreSettings)
    expect(snapshot.scoreSettings.actionCounts).not.toBe(scoreSettings.actionCounts)
    expect(snapshot.unitSettings).not.toBe(constant.DEFAULT_UNIT_SIMULATOR_SETTINGS)
    expect(snapshot.cardUncaps).not.toBe(cardUncaps)
    expect(snapshot.cardCountCustom).not.toBe(cardCountCustom)
    expect(snapshot.cardCountCustom[card.name].selfTrigger).not.toBe(cardCountCustom[card.name].selfTrigger)
  })

  it('点数variantは元snapshotを変更せず、variant同士も独立して計算できる', () => {
    const snapshot = createSnapshot()
    const first = applyScoreSettingsVariant(snapshot, {
      useScheduleLimits: false,
      actionCounts: { [enums.ActionIdType.NormalLessonVo]: 5 },
    })
    const second = applyScoreSettingsVariant(snapshot, {
      useScheduleLimits: false,
      actionCounts: { [enums.ActionIdType.NormalLessonDa]: 3 },
    })

    expect(first).not.toBeNull()
    expect(second).not.toBeNull()
    expect(snapshot.scoreSettings.actionCounts[enums.ActionIdType.NormalLessonVo]).toBe(0)
    expect(first!.scoreSettings.actionCounts[enums.ActionIdType.NormalLessonVo]).toBe(5)
    expect(first!.scoreSettings.actionCounts[enums.ActionIdType.NormalLessonDa]).toBe(0)
    expect(second!.scoreSettings.actionCounts[enums.ActionIdType.NormalLessonDa]).toBe(3)
    expect(second!.scoreSettings.actionCounts[enums.ActionIdType.NormalLessonVo]).toBe(0)
  })

  it('編成variantは保存値を変更せず、存在しないカード名を拒否する', () => {
    const snapshot = createSnapshot()
    const cardName = data.AllCards[0].name
    const variant = applyUnitSettingsVariant(snapshot, {
      selectedCards: [cardName],
      lockedCards: [cardName],
    })
    const invalid = applyUnitSettingsVariant(snapshot, {
      selectedCards: ['存在しないカード'],
    })

    expect(variant).not.toBeNull()
    expect(snapshot.unitSettings.selectedCards).toEqual([])
    expect(variant!.unitSettings.selectedCards).toEqual([cardName])
    expect(invalid).toBeNull()
  })

  it('SP条件は各属性の上限まで許可し、超過・負数・小数を拒否する', () => {
    const base = createSnapshot()
    const variant = (vocal: number) => applyUnitSettingsVariant(base, { spConstraint: { vocal, dance: 0, visual: 0 } })
    expect(variant(constant.UNIT_SIZE)?.unitSettings.spConstraint.vocal).toBe(constant.UNIT_SIZE)
    for (const count of [constant.UNIT_SIZE + 1, -1, 0.5]) expect(variant(count)).toBeNull()
  })

  it('編成のパラメータ上限値は画面で指定できる最大値まで上書きできる', () => {
    const snapshot = createSnapshot()
    const maximum = constant.INITIAL_PARAMETER_MAX
    const variant = applyUnitSettingsVariant(snapshot, { paramCapOverride: maximum })

    expect(variant?.unitSettings.paramCapOverride).toBe(maximum)
    expect(applyUnitSettingsVariant(snapshot, { paramCapOverride: maximum + 1 })).toBeNull()
  })

  it('点数と最適編成のどちらの入力でも3軸以外の値を含む条件を拒否する', () => {
    const base = createSnapshot()
    const values = { vocal: 10, dance: 20, visual: 30 }
    const extra = { ...values, other: 40 }
    expect(applyUnitSettingsVariant(base, { initialParams: values })).not.toBeNull()
    expect(applyUnitSettingsVariant(base, { initialParams: extra })).toBeNull()
    expect(
      applyScoreSettingsVariant(base, { scenario: enums.ScenarioType.Custom, customClassBonus: values }),
    ).not.toBeNull()
    expect(applyScoreSettingsVariant(base, { scenario: enums.ScenarioType.Custom, customClassBonus: extra })).toBeNull()
  })

  it('提供効果だけのPアイテムは新規の上昇回数指定を拒否し、提供回数の調整と既存値は維持する', () => {
    const original = createSnapshot()
    const card = original.cardByName.get('いたずらチャンス♪')
    if (!card?.p_item?.boost) throw new Error('回数上限付きのPアイテムがありません')
    const custom = {
      ...card,
      name: '削除のみ',
      source: enums.SourceType.User,
      p_item: { ...card.p_item, boost: { ...card.p_item.boost, value: 0 } },
    }
    const pItemCount = { [enums.ActionIdType.SpLessonDa]: 1 }
    const selfTrigger = { [enums.ActionIdType.Delete]: 1 }
    const saved = { [custom.name]: { pItemCount } }
    const snapshot = createCalculationSnapshot({
      ...original,
      allCards: [custom],
      cardByName: new Map([[custom.name, custom]]),
      cardCountCustom: saved,
    })
    expect(snapshot.cardCountCustom).toEqual(saved)
    expect(applyCalculationVariant(snapshot, { cardCountCustom: saved })).toBeNull()
    const adjusted = { [custom.name]: { selfTrigger } }
    expect(applyCalculationVariant(snapshot, { cardCountCustom: adjusted })?.cardCountCustom).toEqual(adjusted)
    expect(snapshot.cardCountCustom).toEqual(saved)
    expect(applyCalculationVariant(original, { cardCountCustom: { [card.name]: { pItemCount } } })).not.toBeNull()
  })

  it('不正なenum・負数のvariantを計算前に拒否する', () => {
    const snapshot = createSnapshot()

    expect(
      applyScoreSettingsVariantFromUnknown(snapshot, {
        scenario: 'invalid',
      }),
    ).toBeNull()
    expect(
      applyScoreSettingsVariant(snapshot, {
        actionCounts: { [enums.ActionIdType.Lesson]: -1 },
      }),
    ).toBeNull()
    expect(
      applyCalculationVariant(snapshot, {
        cardCountCustom: { [data.AllCards[0].name]: { selfTrigger: { [enums.ActionIdType.Lesson]: -1 } } },
      }),
    ).toBeNull()
  })

  it('凸数と回数調整のvariantも保存値を変更せずに適用する', () => {
    const snapshot = createSnapshot()
    const cardName = data.AllCards.find((card) =>
      card.events.some((event) => event.effect_type === enums.EventEffectType.PItem),
    )!.name
    const variant = applyCalculationVariant(snapshot, {
      cardUncaps: { [cardName]: enums.UncapType.Zero },
      cardCountCustom: { [cardName]: { selfTrigger: { [enums.ActionIdType.PItemAcquire]: 2 } } },
    })

    expect(variant).not.toBeNull()
    expect(snapshot.cardUncaps).toEqual({})
    expect(snapshot.cardCountCustom).toEqual({})
    expect(variant!.cardUncaps[cardName]).toBe(enums.UncapType.Zero)
    expect(variant!.cardCountCustom[cardName].selfTrigger?.[enums.ActionIdType.PItemAcquire]).toBe(2)
  })

  it('snapshotから編成評価入力を作り、除外設定を計算入力へ反映する', () => {
    const snapshot = createSnapshot()
    const cardName = data.AllCards[0].name
    const variant = applyUnitSettingsVariant(snapshot, { excludedCardNames: [cardName] })
    expect(variant).not.toBeNull()

    const input = createOptimizeInput(variant!)
    expect(input.excludedCardNames).toEqual([cardName])
    expect(input.settings).toBe(variant!.unitSettings)
    expect(input.cardByName).toBe(variant!.cardByName)

    const ignoredVariant = applyUnitSettingsVariant(variant!, { ignoreCardExclusions: true })
    expect(ignoredVariant).not.toBeNull()
    expect(createOptimizeInput(ignoredVariant!).excludedCardNames).toEqual([])
  })

  it('固定したsnapshotだけでカードスコアを計算できる', () => {
    const snapshot = createSnapshot()
    const variant = applyScoreSettingsVariant(snapshot, {
      useScheduleLimits: false,
      actionCounts: { [enums.ActionIdType.NormalLessonVo]: 5 },
    })
    expect(variant).not.toBeNull()

    const result = calculateCardScores(createOptimizeInput(variant!))

    expect(result.cardResults.size).toBeGreaterThan(0)
    expect(result.cardScores.size).toBe(data.AllCards.length)
  })

  it('variant適用中にlocalStorageやCustomEventへ副作用を出さない', () => {
    const snapshot = createSnapshot()
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem')
    const dispatchEventSpy = vi.spyOn(window, 'dispatchEvent')

    applyCalculationVariant(snapshot, {
      scoreSettings: { useScheduleLimits: false },
      unitSettings: { initialParams: { vocal: 10, dance: 0, visual: 0 } },
    })

    expect(setItemSpy).not.toHaveBeenCalled()
    expect(dispatchEventSpy).not.toHaveBeenCalled()
  })
})
