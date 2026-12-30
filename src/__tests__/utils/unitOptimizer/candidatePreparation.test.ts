/** 通常枠とレンタル枠の採用条件、イベントとPアイテムの連携を実際の編成結果で検証する */
import { describe, expect, it } from 'vitest'

import * as constant from '../../../constant'
import type { Ability, SkillCardInfo, SupportCard } from '../../../types/card'
import * as enums from '../../../types/enums'
import type { UnitSimulatorSettings } from '../../../types/unit'
import type { OptimizeInput } from '../../../types/unitOptimizer'
import { createDefaultSettings } from '../../../utils/scoreSettings'
import { runManualUnitWasm, runUnitOptimizerWasm } from '../../../utils/unitOptimizer/unitOptimizerWasm'

/** テスト用スキルカード */
const testSkillCard: SkillCardInfo = {
  name: 'テストスキル',
  rarity: enums.SkillCardRarityType.SR,
  type: enums.SkillCardType.Mental,
  lesson_limit: 0,
  no_duplicate: false,
  effects: [
    {
      level: enums.SkillCardLevelType.Base,
      cost_type: enums.CostType.None,
      cost_value: 0,
    },
  ],
  custom_cap: 0,
  custom_slot: [],
}

/** テスト用サポートを作る */
function makeCard(name: string, overrides: Partial<SupportCard> = {}): SupportCard {
  return {
    name,
    rarity: enums.RarityType.SSR,
    plan: enums.PlanType.Sense,
    type: enums.CardType.Vocal,
    parameter_type: enums.ParameterType.Vocal,
    source: enums.SourceType.Gacha,
    release_date: '2026/01/01',
    abilities: [],
    events: [],
    p_item: null,
    skill_card: null,
    ...overrides,
  }
}

/** テスト用最適編成設定を作る */
function makeSettings(overrides: Partial<UnitSimulatorSettings> = {}): UnitSimulatorSettings {
  return {
    plan: enums.PlanType.Sense,
    allowedTypes: [],
    spConstraint: { vocal: 0, dance: 0, visual: 0 },
    typeCountMin: { vocal: 0, dance: 0, visual: 0 },
    typeCountMax: { vocal: constant.UNIT_SIZE, dance: constant.UNIT_SIZE, visual: constant.UNIT_SIZE },
    paramBonusPercent: { vocal: 0, dance: 0, visual: 0 },
    rentalCardName: null,
    lockedCards: [],
    selectedCards: [],
    excludedCardNames: [],
    initialParams: { vocal: 0, dance: 0, visual: 0 },
    excludeContestSkillCards: true,
    excludeContestPItems: true,
    ...overrides,
  }
}

function makeInput(cards: SupportCard[], overrides: Partial<UnitSimulatorSettings> = {}): OptimizeInput {
  return {
    settings: makeSettings(overrides),
    scoreSettings: { ...createDefaultSettings(enums.ScenarioType.Custom), useScheduleLimits: false },
    cardUncaps: {},
    excludedCardNames: [],
    allCards: cards,
    cardByName: new Map(cards.map((card) => [card.name, card])),
  }
}

describe('通常枠とレンタル枠の除外条件', () => {
  const normal = makeCard('通常サポート')
  const skillCard = makeCard('スキルカード持ち', { skill_card: testSkillCard })
  const memorizablePItem = makeCard('メモリ化Pアイテム持ち', {
    p_item: {
      name: 'メモリ化アイテム',
      rarity: enums.PItemRarityType.SR,
      memory: enums.PItemMemoryType.Memorizable,
    },
  })
  const nonMemorizablePItem = makeCard('メモリ化不可Pアイテム持ち', {
    p_item: {
      name: 'メモリ化不可アイテム',
      rarity: enums.PItemRarityType.SR,
      memory: enums.PItemMemoryType.NonMemorizable,
    },
  })
  const fillers = Array.from({ length: constant.UNIT_SIZE - 1 }, (_, i) => makeCard(`自由枠${i}`))

  it.each([
    { card: normal, allowed: true },
    { card: skillCard, allowed: false },
    { card: memorizablePItem, allowed: false },
    { card: nonMemorizablePItem, allowed: true },
    { card: skillCard, allowed: true, settings: { excludeContestSkillCards: false } },
    { card: memorizablePItem, allowed: true, settings: { excludeContestPItems: false } },
    { card: normal, allowed: false, excluded: true },
    {
      card: makeCard('許可対象外のDa', { type: enums.CardType.Dance, parameter_type: enums.ParameterType.Dance }),
      allowed: false,
      settings: { allowedTypes: [enums.CardType.Vocal] },
    },
  ])('$card.name の通常枠とレンタル枠での採用可否は $allowed', async ({ card, allowed, settings, excluded }) => {
    // 残りの5枚を共通にし、固定レンタルと未所持指定で検証対象の枠を切り替える
    const input = makeInput([...fillers, card], settings)
    if (excluded) input.excludedCardNames = [card.name]
    input.settings.lockedCards = [fillers[0].name]
    input.settings.rentalCardName = fillers[0].name
    const normalResult = await runUnitOptimizerWasm(input)

    input.settings.lockedCards = []
    input.settings.rentalCardName = null
    input.cardUncaps[card.name] = enums.UncapType.NotOwned
    const rentalResult = await runUnitOptimizerWasm(input)

    if (allowed) {
      expect(normalResult?.members.find((member) => member.card.name === card.name)?.isRental).toBe(false)
      expect(rentalResult?.members.find((member) => member.card.name === card.name)?.isRental).toBe(true)
    } else {
      expect(normalResult).toBeNull()
      expect(rentalResult).toBeNull()
    }
  })

  it.each([skillCard, normal])('コンテスト除外や指定除外より $name の通常ロックを優先する', async (card) => {
    const input = makeInput([...fillers, card], { lockedCards: [card.name] })
    if (card === normal) input.excludedCardNames = [card.name]
    const result = await runUnitOptimizerWasm(input)
    expect(result?.members.find((member) => member.card.name === card.name)?.isRental).toBe(false)
  })
})

const synergyCases = [
  {
    label: 'Pアイテム獲得',
    event: enums.EventEffectType.PItem,
    action: enums.ActionIdType.PItemAcquire,
    trigger: enums.TriggerKeyType.PItemAcquire,
    ability: enums.AbilityNameKeyType.PItemAcquire,
  },
  {
    label: 'スキルカード獲得',
    event: enums.EventEffectType.SkillCard,
    action: enums.ActionIdType.SkillAcquire,
    trigger: enums.TriggerKeyType.SkillAcquire,
    ability: enums.AbilityNameKeyType.SkillAcquire,
  },
  {
    label: 'スキルカード強化',
    event: enums.EventEffectType.CardEnhance,
    action: enums.ActionIdType.SkillEnhance,
    trigger: enums.TriggerKeyType.SkillEnhance,
    ability: enums.AbilityNameKeyType.SkillEnhance,
  },
  {
    label: 'スキルカード削除',
    event: enums.EventEffectType.CardDelete,
    action: enums.ActionIdType.Delete,
    trigger: enums.TriggerKeyType.Delete,
    ability: enums.AbilityNameKeyType.Delete,
  },
  {
    label: 'スキルカードチェンジ',
    event: enums.EventEffectType.CardChange,
    action: enums.ActionIdType.Change,
    trigger: enums.TriggerKeyType.Change,
    ability: enums.AbilityNameKeyType.Change,
  },
]

function makeSynergyPair(testCase: (typeof synergyCases)[number], receiverOverrides: Partial<Ability> = {}) {
  const provider = makeCard('提供元', {
    events: [{ release: enums.ReleaseConditionType.Initial, effect_type: testCase.event, title: '提供イベント' }],
  })
  const receiver = makeCard('受け手', {
    abilities: [
      {
        name_key: testCase.ability,
        trigger_key: testCase.trigger,
        parameter_type: enums.ParameterType.Vocal,
        values: { '0': '1000' },
        ...receiverOverrides,
      },
    ],
  })
  const fillers = Array.from({ length: 12 }, (_, index) =>
    makeCard(`基礎点上位${index}`, {
      events: [
        {
          release: enums.ReleaseConditionType.Initial,
          effect_type: enums.EventEffectType.ParamBoost,
          param_type: enums.ParameterType.Vocal,
          param_value: 100,
          title: '基礎点',
        },
      ],
    }),
  )
  return { provider, receiver, cards: [...fillers, provider, receiver] }
}

describe('通常枠とレンタル枠の連携', () => {
  it('固定レンタルは4凸、通常ロックは所持凸数で採点する', async () => {
    const rental = makeCard('固定レンタル')
    const normal = makeCard('通常固定')
    const input = makeInput([rental, normal, ...Array.from({ length: 4 }, (_, i) => makeCard(`自由枠${i}`))], {
      rentalCardName: rental.name,
      lockedCards: [rental.name, normal.name],
    })
    input.cardUncaps = { [rental.name]: enums.UncapType.Zero, [normal.name]: enums.UncapType.Zero }

    const result = await runUnitOptimizerWasm(input)
    expect(result?.members.find((member) => member.isRental)).toMatchObject({
      card: { name: rental.name },
      uncap: enums.UncapType.Four,
    })
    expect(result?.members.find((member) => member.card.name === normal.name)?.uncap).toBe(enums.UncapType.Zero)
  })

  it('同じ発動条件でも上限の異なるアビリティは、それぞれの使用済み回数で結果表示へ加点する', () => {
    const provider = makeCard('提供3回', {
      events: Array.from({ length: 3 }, () => ({
        release: enums.ReleaseConditionType.Initial,
        effect_type: enums.EventEffectType.PItem,
        title: '提供イベント',
      })),
    })
    const receiver = makeCard('上限の異なる受け手', {
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.PItemAcquire,
          trigger_key: enums.TriggerKeyType.PItemAcquire,
          parameter_type: enums.ParameterType.Vocal,
          values: { '0': '100' },
          max_count: 3,
        },
        {
          name_key: enums.AbilityNameKeyType.SkillAcquire,
          trigger_key: enums.TriggerKeyType.PItemAcquire,
          parameter_type: enums.ParameterType.Vocal,
          values: { '0': '200' },
          max_count: 1,
        },
      ],
    })
    const input = makeInput([provider, receiver], { selectedCards: [provider.name, receiver.name] })
    input.scoreSettings.actionCounts = { [enums.ActionIdType.PItemAcquire]: 2 }

    const result = runManualUnitWasm(input)
    const member = result?.members.find((member) => member.card.name === receiver.name)

    expect(member?.supportSynergy).toBe(100)
    expect(member?.supportSynergyDetail[enums.TriggerKeyType.PItemAcquire]).toBe(1)
  })

  it.each(synergyCases)('$labelで低基礎点の2枚を採用し、連携を1回だけ加点する', async (testCase) => {
    const { cards, provider, receiver } = makeSynergyPair(testCase)
    const input = makeInput(cards)
    const result = await runUnitOptimizerWasm(input)
    if (!result) throw new Error('連携を含む編成が見つかりません')

    const names = result.members.map((member) => member.card.name)
    expect(names).toEqual(expect.arrayContaining([provider.name, receiver.name]))
    expect(result.members.find((member) => member.card.name === receiver.name)?.supportSynergy).toBe(1000)
    // 基礎点100の4枚に、提供元と受け手の連携1000点を加算する
    expect(result.totalScore).toBe(1400)
    input.settings.selectedCards = names
    input.settings.rentalCardName = result.members.find((member) => member.isRental)?.card.name ?? null
    expect(runManualUnitWasm(input)?.totalScore).toBe(result.totalScore)
  })

  it('同じ提供元の連携内訳は登録順にかかわらず点数設定と同じ獲得、削除の順になる', () => {
    const { provider, receiver } = makeSynergyPair(synergyCases[3])
    const acquire = makeSynergyPair(synergyCases[1])
    provider.events.push(...acquire.provider.events)
    receiver.abilities.push(...acquire.receiver.abilities)
    const input = makeInput([provider, receiver], { selectedCards: [provider.name, receiver.name] })
    const member = runManualUnitWasm(input)?.members.find((entry) => entry.card.name === receiver.name)
    expect(member?.synergyProviders.map(({ actionId }) => actionId)).toEqual([
      enums.ActionIdType.SkillAcquire,
      enums.ActionIdType.Delete,
    ])
  })

  it('同点の候補を逆順で渡しても編成の表示順とレンタルが変わらない', async () => {
    const { cards } = makeSynergyPair(synergyCases[3])
    const forward = await runUnitOptimizerWasm(makeInput(cards))
    const reversed = await runUnitOptimizerWasm(makeInput([...cards].reverse()))
    expect(forward?.totalScore).toBe(1400)
    expect(reversed?.members).toEqual(forward?.members)
  })

  it.each([
    {
      selfTrigger: {
        [enums.ActionIdType.SkillEnhance]: 3,
        [enums.ActionIdType.MSkillEnhance]: 3,
        [enums.ActionIdType.ASkillEnhance]: 3,
      },
      expected: 3,
    },
    { selfTrigger: { [enums.ActionIdType.MSkillEnhance]: 3, [enums.ActionIdType.ASkillEnhance]: 3 }, expected: 3 },
    { selfTrigger: { [enums.ActionIdType.MSkillEnhance]: 1, [enums.ActionIdType.ASkillEnhance]: 2 }, expected: 3 },
    { selfTrigger: { [enums.ActionIdType.ASkillEnhance]: 2, [enums.ActionIdType.MSkillEnhance]: 1 }, expected: 3 },
    { selfTrigger: { [enums.ActionIdType.SkillEnhance]: 1, [enums.ActionIdType.MSkillEnhance]: 1 }, expected: 1 },
    { selfTrigger: { [enums.ActionIdType.MSkillEnhance]: 1, [enums.ActionIdType.SkillEnhance]: 1 }, expected: 1 },
  ])('強化3回で $selfTrigger を指定しても種類別の回数を汎用強化に加算しない', async ({ selfTrigger, expected }) => {
    const { cards, provider, receiver } = makeSynergyPair(synergyCases[2])
    provider.p_item = {
      name: '選択強化',
      rarity: enums.PItemRarityType.SR,
      memory: enums.PItemMemoryType.NonMemorizable,
      actions: [enums.PItemActionType.Enhance],
      effect: {
        trigger: { key: enums.EffectTemplateKeyType.LessonStart },
        body: [{ key: enums.EffectTemplateKeyType.SelectEnhance }],
        limit: { key: enums.EffectTemplateKeyType.PerProduce, count: 2 },
      },
    }
    const input = makeInput(cards, { selectedCards: [provider.name, receiver.name] })
    input.scoreSettings.actionCounts = { [enums.ActionIdType.SpLessonDa]: 2 }
    input.cardCountCustom = { [provider.name]: { selfTrigger } }
    for (const result of [runManualUnitWasm(input), await runUnitOptimizerWasm(input)]) {
      const member = result?.members.find((entry) => entry.card.name === receiver.name)
      expect(member?.supportSynergyDetail[enums.TriggerKeyType.SkillEnhance]).toBe(expected)
      expect(member?.supportSynergy).toBe(1000 * expected)
    }
  })

  it.each([
    { testCase: synergyCases[1], action: enums.ActionIdType.MSkillAcquire, count: 0 },
    { testCase: synergyCases[3], action: enums.ActionIdType.MSkillDelete, count: 1 },
    { testCase: synergyCases[3], action: enums.ActionIdType.ASkillDelete, count: 1 },
  ])('$action を$count回にしても汎用の連携は1回のまま', async ({ testCase, action, count }) => {
    const { cards, provider, receiver } = makeSynergyPair(testCase)
    if (testCase.event === enums.EventEffectType.SkillCard) provider.skill_card = testSkillCard
    const input = makeInput(cards, {
      selectedCards: [provider.name, receiver.name],
      excludeContestSkillCards: false,
    })
    input.cardCountCustom = { [provider.name]: { selfTrigger: { [action]: count } } }
    for (const result of [runManualUnitWasm(input), await runUnitOptimizerWasm(input)]) {
      const member = result?.members.find((entry) => entry.card.name === receiver.name)
      expect(member?.supportSynergyDetail[testCase.trigger]).toBe(1)
      expect(member?.supportSynergy).toBe(1000)
    }
  })

  it.each([
    {
      testCase: synergyCases[2],
      mentalAction: enums.ActionIdType.MSkillEnhance,
      mentalTrigger: enums.TriggerKeyType.MSkillEnhance,
      mentalAbility: enums.AbilityNameKeyType.MSkillEnhance,
    },
    {
      testCase: synergyCases[3],
      mentalAction: enums.ActionIdType.MSkillDelete,
      mentalTrigger: enums.TriggerKeyType.MSkillDelete,
      mentalAbility: enums.AbilityNameKeyType.MSkillDelete,
    },
  ])(
    '$testCase.label は汎用1回とメンタル2回を合算し、調整した合計に内訳を加算しない',
    async ({ testCase, mentalAction, mentalTrigger, mentalAbility }) => {
      const { cards, provider, receiver } = makeSynergyPair(testCase)
      provider.events = []
      provider.p_item = {
        name: '発動時効果のテスト',
        rarity: enums.PItemRarityType.SR,
        memory: enums.PItemMemoryType.NonMemorizable,
        provided_action_ids: { [testCase.action]: 1, [mentalAction]: 2 },
      }
      receiver.abilities.push({
        ...receiver.abilities[0],
        name_key: mentalAbility,
        trigger_key: mentalTrigger,
      })
      const input = makeInput(cards, { selectedCards: [provider.name, receiver.name] })
      for (const expected of [3, 1]) {
        for (const result of [runManualUnitWasm(input), await runUnitOptimizerWasm(input)]) {
          const member = result?.members.find((entry) => entry.card.name === receiver.name)
          expect(member?.supportSynergyDetail).toEqual({
            [testCase.trigger]: expected,
            [mentalTrigger]: 2,
          })
          expect(member?.supportSynergy).toBe((expected + 2) * 1000)
        }
        input.cardCountCustom = { [provider.name]: { selfTrigger: { [testCase.action]: 1 } } }
      }
    },
  )

  it('スキルカード削除とトラブル削除は指定した方の連携だけを無効にする', async () => {
    const { cards, provider, receiver } = makeSynergyPair(synergyCases[3])
    provider.events[0].effect_type = enums.EventEffectType.TroubleDelete
    receiver.abilities.push({
      ...receiver.abilities[0],
      trigger_key: enums.TriggerKeyType.TroubleDelete,
      values: { '0': '500' },
    })
    const input = makeInput(cards)
    expect((await runUnitOptimizerWasm(input))?.totalScore).toBe(1900)
    input.cardCountCustom = { [provider.name]: { selfTrigger: { [enums.ActionIdType.Delete]: 0 } } }
    expect((await runUnitOptimizerWasm(input))?.totalScore).toBe(900)
    input.cardCountCustom = { [provider.name]: { selfTrigger: { [enums.ActionIdType.TroubleDelete]: 0 } } }
    expect((await runUnitOptimizerWasm(input))?.totalScore).toBe(1400)
  })

  it('DaのSP条件を満たす残り枠で連携の2枚を同時に採用できるか判定する', async () => {
    const { cards } = makeSynergyPair(synergyCases[3])
    for (const card of cards.slice(0, 5)) {
      card.type = enums.CardType.Dance
      card.parameter_type = enums.ParameterType.Dance
      card.abilities = [
        {
          name_key: enums.AbilityNameKeyType.SpLessonRate,
          trigger_key: enums.TriggerKeyType.DaSpLessonRate,
          values: { '0': '10' },
          is_percentage: true,
          skip_calculation: true,
        },
      ]
    }
    const input = makeInput(cards, { spConstraint: { vocal: 0, dance: 4, visual: 0 } })
    expect((await runUnitOptimizerWasm(input))?.totalScore).toBe(1400)
    input.settings.spConstraint.dance = 5
    expect((await runUnitOptimizerWasm(input))?.totalScore).toBe(600)
  })

  it('イベント無効・提供回数ゼロ・受け手の上限消費済みなら連携を加算しない', async () => {
    const testCase = synergyCases[3]
    const { cards, provider } = makeSynergyPair(testCase, { max_count: 1 })
    const disabled = makeInput(cards)
    disabled.scoreSettings.includeSelfTrigger = false
    const zero = makeInput(cards)
    zero.cardCountCustom = { [provider.name]: { selfTrigger: { [testCase.action]: 0 } } }
    const consumed = makeInput(cards)
    consumed.scoreSettings.actionCounts = { [testCase.action]: 1 }
    for (const input of [disabled, zero, consumed]) {
      const result = await runUnitOptimizerWasm(input)
      expect(result?.members.map((member) => member.card.name)).not.toContain(provider.name)
      expect(result?.members.every((member) => member.supportSynergy === 0)).toBe(true)
    }
  })

  it('Pアイテムを無効にすると削除アクションによる連携がなくなる', async () => {
    const { cards, provider, receiver } = makeSynergyPair(synergyCases[3])
    provider.events = []
    provider.p_item = {
      name: '削除',
      rarity: enums.PItemRarityType.SR,
      memory: enums.PItemMemoryType.NonMemorizable,
      actions: [enums.PItemActionType.Delete],
    }
    const input = makeInput(cards)
    const enabled = await runUnitOptimizerWasm(input)
    expect(enabled?.members.find((member) => member.card.name === receiver.name)?.supportSynergy).toBe(1000)
    input.scoreSettings.includePItem = false
    const disabled = await runUnitOptimizerWasm(input)
    expect(disabled?.totalScore).toBe(600)
  })

  it('自身の提供アクションを他カードからの連携に含めない', () => {
    const { provider, receiver } = makeSynergyPair(synergyCases[3])
    const input = makeInput([{ ...receiver, events: provider.events }], { selectedCards: [receiver.name] })
    expect(runManualUnitWasm(input)?.members[0]?.supportSynergy).toBe(0)
  })

  it.each([false, true])('提供元の固定枠がレンタルかどうかにかかわらず連携する（レンタル %s）', async (isRental) => {
    const { cards, provider, receiver } = makeSynergyPair(synergyCases[3])
    const input = makeInput(cards, { lockedCards: [provider.name], rentalCardName: isRental ? provider.name : null })
    const result = await runUnitOptimizerWasm(input)
    expect(result?.members.find((member) => member.card.name === provider.name)?.isRental).toBe(isRental)
    expect(result?.members.find((member) => member.card.name === receiver.name)?.supportSynergy).toBe(1000)
  })

  it('未所持の提供元はレンタルで連携できるが、受け手まで未所持なら両方を採用できない', async () => {
    const { cards, provider, receiver } = makeSynergyPair(synergyCases[3])
    const input = makeInput(cards)
    input.cardUncaps[provider.name] = enums.UncapType.NotOwned
    const result = await runUnitOptimizerWasm(input)
    expect(result?.members.find((member) => member.card.name === provider.name)?.isRental).toBe(true)
    expect(result?.members.find((member) => member.card.name === receiver.name)?.supportSynergy).toBe(1000)

    input.cardUncaps[receiver.name] = enums.UncapType.NotOwned
    expect((await runUnitOptimizerWasm(input))?.totalScore).toBe(600)
  })
})
