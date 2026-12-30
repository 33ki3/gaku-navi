/** Rustの編成探索で所持凸数とレンタルの区別が選択結果と合計点に反映されることを検証する */
import { describe, expect, it } from 'vitest'
import * as constant from '../../../constant'
import { AllCards } from '../../../data'
import type { ScoreSettings, SupportCard } from '../../../types/card'
import * as enums from '../../../types/enums'
import type { UnitSimulatorSettings } from '../../../types/unit'
import type { OptimizeInput } from '../../../types/unitOptimizer'
import { runManualUnitWasm, runUnitOptimizerWasm } from '../../../utils/unitOptimizer/unitOptimizerWasm'

function createInput(): OptimizeInput {
  const parameterTypes = [
    enums.ParameterType.Vocal,
    enums.ParameterType.Dance,
    enums.ParameterType.Visual,
    enums.ParameterType.Vocal,
    enums.ParameterType.Dance,
    enums.ParameterType.Visual,
    enums.ParameterType.Vocal,
    enums.ParameterType.Dance,
  ]
  const scores = [20, 19, 18, 17, 16, 15, 14, 13]
  const cards: SupportCard[] = parameterTypes.map((parameterType, index) => ({
    ...AllCards[0]!,
    name: `Rust optimizer ${index}`,
    rarity: enums.RarityType.SSR,
    plan: enums.PlanType.Free,
    type: parameterType,
    parameter_type: parameterType,
    abilities: [],
    events: [
      {
        release: enums.ReleaseConditionType.Initial,
        effect_type: enums.EventEffectType.ParamBoost,
        param_type: parameterType,
        param_value: scores[index],
        title: 'optimizer test',
      },
    ],
    p_item: null,
    skill_card: null,
  }))
  const scoreSettings: ScoreSettings = {
    name: 'Rust optimizer test',
    scenario: enums.ScenarioType.Custom,
    difficulty: enums.DifficultyType.None,
    useFixedUncap: true,
    scheduleSelections: {},
    useScheduleLimits: false,
    includeSelfTrigger: true,
    includePItem: true,
    parameterBonusBase: { vocal: 0, dance: 0, visual: 0 },
    actionCounts: {},
    useCustomMode: true,
    customParamBonusRows: [{ vocal: 0, dance: 0, visual: 0 }],
    customClassBonus: { vocal: 0, dance: 0, visual: 0 },
    customNonBonusGain: { vocal: 0, dance: 0, visual: 0 },
    hifExamRatios: [
      { vocal: 0, dance: 0, visual: 0 },
      { vocal: 0, dance: 0, visual: 0 },
      { vocal: 0, dance: 0, visual: 0 },
    ],
    hifLessonSplitSub: true,
  }
  const settings: UnitSimulatorSettings = {
    plan: enums.PlanType.Sense,
    allowedTypes: [enums.CardType.Vocal, enums.CardType.Dance, enums.CardType.Visual],
    spConstraint: { vocal: 0, dance: 0, visual: 0 },
    typeCountMin: { vocal: 1, dance: 1, visual: 1 },
    typeCountMax: { vocal: 4, dance: 4, visual: 4 },
    paramBonusPercent: { vocal: 0, dance: 0, visual: 0 },
    rentalCardName: null,
    lockedCards: [],
    selectedCards: [],
    excludedCardNames: [],
    initialParams: { vocal: 0, dance: 0, visual: 0 },
  }
  return {
    settings,
    scoreSettings,
    cardUncaps: {},
    allCards: cards,
    cardByName: new Map(cards.map((card) => [card.name, card])),
    excludedCardNames: [],
  }
}

describe('Rust/WASM unit optimizer', () => {
  it('自動探索では対象プランとフリーだけを使い、手動採点では指定カードをそのまま採点する', async () => {
    const input = createInput()
    const [other, matching] = input.allCards
    if (!other || !matching) throw new Error('テスト用カードが不足しています')
    other.plan = enums.PlanType.Logic
    matching.plan = input.settings.plan
    input.settings.lockedCards = [other.name]
    const optimized = await runUnitOptimizerWasm(input)
    expect(optimized?.members.map((member) => member.card.name)).not.toContain(other.name)
    expect(optimized?.members.map((member) => member.card.name)).toContain(matching.name)
    expect(optimized?.totalScore).toBe(99)

    // 別プランの固定レンタルを自動で置き換えない
    input.settings.rentalCardName = other.name
    expect(await runUnitOptimizerWasm(input)).toBeNull()
    input.settings.selectedCards = [other.name]
    expect(runManualUnitWasm(input)?.members[0]?.card.name).toBe(other.name)
  })

  it('通常枠と4凸レンタルの単体点を区別し、所持凸数を変えたら最適なレンタルを選び直す', async () => {
    const input = createInput()
    input.scoreSettings.useFixedUncap = false
    const [first, second] = input.allCards
    if (!first || !second) throw new Error('テスト用カードが不足しています')
    for (const card of [first, second]) {
      card.abilities = [
        {
          name_key: enums.AbilityNameKeyType.InitialStat,
          trigger_key: enums.TriggerKeyType.LessonEnd,
          is_initial_stat: true,
          values: { '0': '0', '4': card === first ? '100' : '80' },
          parameter_type: card.parameter_type,
        },
      ]
      input.cardUncaps[card.name] = enums.UncapType.Zero
    }

    const before = await runUnitOptimizerWasm(input)
    expect(before?.members.find((member) => member.isRental)?.card.name).toBe(first.name)
    expect(before?.totalScore).toBe(205)

    input.cardUncaps[first.name] = enums.UncapType.Four
    const after = await runUnitOptimizerWasm(input)
    expect(after?.members.find((member) => member.isRental)?.card.name).toBe(second.name)
    expect(after?.totalScore).toBe(285)
    expect(new Set(after?.members.map((member) => member.card.name)).size).toBe(constant.UNIT_SIZE)
  })

  it('runs candidate preparation, selection, search, and final scoring in Rust', async () => {
    const input = createInput()
    const result = await runUnitOptimizerWasm(input)

    expect(result?.totalScore).toBe(105)
    expect(result?.members.map((member) => member.card.name).sort()).toEqual(
      Array.from({ length: 6 }, (_, index) => `Rust optimizer ${index}`).sort(),
    )
    expect(result?.members).toHaveLength(constant.UNIT_SIZE)
  })
})
