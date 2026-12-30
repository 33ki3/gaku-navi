/** 単体採点で凸数・発動上限・各種ボーナスを反映した点数と、詳細表示に使う内訳を検証する */
import { describe, expect, it } from 'vitest'
import { AllCards } from '../../../data'
import type { SupportCard } from '../../../types/card'
import type { ActionIdType } from '../../../types/enums'
import * as enums from '../../../types/enums'
import { deriveAbilityConfig } from '../../../utils/abilityDeriver'
import { calculateCardParameterWasm } from '../../../utils/calculator/cardScoringWasm'

/** 最小限のサポートを作るファクトリ */
function makeCard(overrides: Partial<SupportCard> = {}): SupportCard {
  return {
    name: 'テストサポート',
    rarity: enums.RarityType.SR,
    plan: enums.PlanType.Free,
    type: enums.CardType.Vocal,
    parameter_type: enums.ParameterType.Vocal,
    source: enums.SourceType.Gacha,
    release_date: '2024/01/01',
    abilities: [],
    events: [],
    p_item: null,
    skill_card: null,
    ...overrides,
  }
}

describe('calculateCardParameterWasm', () => {
  const emptyActions: Partial<Record<ActionIdType, number>> = {}
  const emptyExtra: Partial<Record<ActionIdType, number>> = {}
  const zeroBonusBase = { vocal: 0, dance: 0, visual: 0 }

  it.each([
    [0, 0],
    [1, 10],
    [2, 20],
    [3, 20],
  ])('居眠り注意！は相談%d回でビジュアルを%d上げる', (consultCount, expected) => {
    const card = AllCards.find((entry) => entry.p_item?.name === '居眠り注意！')!
    const result = calculateCardParameterWasm(
      card,
      enums.UncapType.Four,
      { [enums.ActionIdType.Consult]: consultCount },
      emptyExtra,
      [zeroBonusBase],
    )
    const item = result.allAbilityDetails.find((detail) => detail.displayName === card.p_item?.name)
    expect(item?.total).toBe(expected)
  })

  it('アビリティもイベントもない場合は合計 0', () => {
    const card = makeCard()
    const result = calculateCardParameterWasm(card, enums.UncapType.Zero, emptyActions, emptyExtra, [zeroBonusBase])
    expect(result.totalIncrease).toBe(0)
    expect(result.eventBoost).toBe(0)
    expect(result.parameterBonus).toBe(0)
    expect(result.abilityBoosts).toHaveLength(0)
  })

  it('イベントパラメータ上昇のみ（ブーストなし）', () => {
    const card = makeCard({
      events: [
        {
          release: enums.ReleaseConditionType.Lv20,
          effect_type: enums.EventEffectType.ParamBoost,
          param_value: 20,
          title: 'テスト',
        },
      ],
    })
    const result = calculateCardParameterWasm(card, enums.UncapType.Zero, emptyActions, emptyExtra, [zeroBonusBase])
    // ブースト倍率 = 1.0 → 20 * 1.0 = 20
    expect(result.eventBoost).toBe(20)
    expect(result.eventBoostBase).toBe(20)
    expect(result.eventBoostPercent).toBe(0)
    expect(result.totalIncrease).toBe(20)
  })

  it('イベントパラメータ上昇 + イベントブースト 50%', () => {
    const card = makeCard({
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.EventBoost,
          trigger_key: enums.TriggerKeyType.Nothing,
          values: { '0': '50%' },
          is_percentage: true,
          is_event_boost: true,
        },
      ],
      events: [
        {
          release: enums.ReleaseConditionType.Lv20,
          effect_type: enums.EventEffectType.ParamBoost,
          param_value: 20,
          title: 'テスト',
        },
      ],
    })
    const result = calculateCardParameterWasm(card, enums.UncapType.Zero, emptyActions, emptyExtra, [zeroBonusBase])
    // 20 * 1.5 = 30
    expect(result.eventBoost).toBe(30)
    expect(result.totalIncrease).toBe(30)
  })

  it('レッスントリガーアビリティ × アクション回数', () => {
    const card = makeCard({
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.LessonEnd,
          trigger_key: enums.TriggerKeyType.VoLessonEnd,
          parameter_type: enums.ParameterType.Vocal,
          values: { '0': '3' },
        },
      ],
    })
    const actions = { [enums.ActionIdType.LessonVo]: 5 }
    const result = calculateCardParameterWasm(card, enums.UncapType.Zero, actions, emptyExtra, [zeroBonusBase])
    // 3 * 5 = 15
    expect(result.abilityBoosts).toHaveLength(1)
    expect(result.abilityBoosts[0].total).toBe(15)
    expect(result.abilityBoosts[0].count).toBe(5)
    expect(result.abilityBoosts[0].valuePerTrigger).toBe(3)
    expect(result.totalIncrease).toBe(15)
  })

  it('凸数で値が変わる', () => {
    const card = makeCard({
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.LessonEnd,
          trigger_key: enums.TriggerKeyType.LessonEnd,
          values: { '0': '1', '4': '3' },
        },
      ],
    })
    const actions = { [enums.ActionIdType.Lesson]: 10 }
    const r0 = calculateCardParameterWasm(card, enums.UncapType.Zero, actions, emptyExtra, [zeroBonusBase])
    const r4 = calculateCardParameterWasm(card, enums.UncapType.Four, actions, emptyExtra, [zeroBonusBase])
    expect(r0.totalIncrease).toBe(10) // 1 * 10
    expect(r4.totalIncrease).toBe(30) // 3 * 10
  })

  it('max_count で回数が制限される', () => {
    const card = makeCard({
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.LessonEnd,
          trigger_key: enums.TriggerKeyType.LessonEnd,
          values: { '0': '5' },
          max_count: 3,
        },
      ],
    })
    const actions = { [enums.ActionIdType.Lesson]: 10 }
    const result = calculateCardParameterWasm(card, enums.UncapType.Zero, actions, emptyExtra, [zeroBonusBase])
    // 5 * 3 = 15（max_count 3 で制限）
    expect(result.abilityBoosts[0].count).toBe(3)
    expect(result.totalIncrease).toBe(15)
  })

  it('サポート追加の delete_count は専用トリガーから削除回数に紐づき、4回を上限に加算される', () => {
    const derived = deriveAbilityConfig(enums.AbilityNameKeyType.DeleteCount)
    const card = makeCard({
      rarity: enums.RarityType.SSR,
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.DeleteCount,
          trigger_key: derived.trigger_key,
          parameter_type: enums.ParameterType.Vocal,
          values: { '4': '20' },
          max_count: 4,
        },
      ],
    })
    const result = calculateCardParameterWasm(
      card,
      enums.UncapType.Four,
      { [enums.ActionIdType.Delete]: 6 },
      emptyExtra,
      [zeroBonusBase],
    )

    expect(derived.trigger_key).toBe(enums.TriggerKeyType.DeleteCount)
    expect(result.abilityBoosts[0].count).toBe(4)
    expect(result.abilityBoosts[0].total).toBe(80)
    expect(result.totalIncrease).toBe(80)
  })

  it('サポート追加の p_drink_acquire_count は専用トリガーからPドリンク獲得回数に紐づき、10回を上限に加算される', () => {
    const derived = deriveAbilityConfig(enums.AbilityNameKeyType.PDrinkAcquireCount)
    const card = makeCard({
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.PDrinkAcquireCount,
          trigger_key: derived.trigger_key,
          parameter_type: enums.ParameterType.Vocal,
          values: { '0': '6' },
          max_count: 10,
        },
      ],
    })
    const result = calculateCardParameterWasm(
      card,
      enums.UncapType.Zero,
      { [enums.ActionIdType.PDrinkAcquire]: 12 },
      emptyExtra,
      [zeroBonusBase],
    )

    expect(derived.trigger_key).toBe(enums.TriggerKeyType.PDrinkAcquireCount)
    expect(result.abilityBoosts[0].count).toBe(10)
    expect(result.abilityBoosts[0].total).toBe(60)
    expect(result.totalIncrease).toBe(60)
  })

  it('好印象8枚以上時発動は専用回数を使い4回で制限される', () => {
    const card = makeCard({
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.GoodImpressionCardAcquire8,
          trigger_key: enums.TriggerKeyType.GoodImpressionCardAcquire8,
          parameter_type: enums.ParameterType.Vocal,
          values: { '0': '16', '4': '22' },
          max_count: 4,
        },
      ],
    })

    const twice = calculateCardParameterWasm(
      card,
      enums.UncapType.Four,
      {
        [enums.ActionIdType.GoodImpressionCardAcquire]: 8,
        [enums.ActionIdType.GoodImpressionCardAcquire8]: 2,
      },
      emptyExtra,
      [zeroBonusBase],
    )
    const capped = calculateCardParameterWasm(
      card,
      enums.UncapType.Four,
      { [enums.ActionIdType.GoodImpressionCardAcquire8]: 8 },
      emptyExtra,
      [zeroBonusBase],
    )

    expect(twice.abilityBoosts[0].count).toBe(2)
    expect(twice.totalIncrease).toBe(44)
    expect(capped.abilityBoosts[0].count).toBe(4)
    expect(capped.totalIncrease).toBe(88)
  })

  it.each([
    ['+8.5%', 8.5],
    [' 12.75% ', 12.75],
    ['+2.5e+1Pt', 25],
    ['数値なし', 0],
    ['0', 0],
    ['', 6],
  ] as const)('表示値「%s」を変換し、空欄のときだけ0凸の値を参照する', (value, expected) => {
    const card = makeCard({
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.InitialStat,
          trigger_key: enums.TriggerKeyType.Nothing,
          parameter_type: enums.ParameterType.Vocal,
          values: { '0': '6', '4': value },
          is_initial_stat: true,
        },
      ],
    })
    const result = calculateCardParameterWasm(card, enums.UncapType.Four, emptyActions, emptyExtra, [zeroBonusBase])
    expect(result.abilityBoosts[0].valuePerTrigger).toBe(expected)
    expect(result.totalIncrease).toBe(Math.floor(expected))
    expect(card.abilities[0].values['4']).toBe(value)
  })

  it('初期値上昇は固定 1回分（トリガー不要）', () => {
    const card = makeCard({
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.InitialStat,
          trigger_key: enums.TriggerKeyType.Nothing,
          parameter_type: enums.ParameterType.Vocal,
          values: { '0': '52' },
          is_initial_stat: true,
        },
      ],
    })
    const result = calculateCardParameterWasm(card, enums.UncapType.Zero, emptyActions, emptyExtra, [zeroBonusBase])
    expect(result.abilityBoosts).toHaveLength(1)
    expect(result.abilityBoosts[0].total).toBe(52)
    expect(result.abilityBoosts[0].count).toBe(1)
    expect(result.totalIncrease).toBe(52)
  })

  it('skip_calculation のアビリティは計算に含まない', () => {
    const card = makeCard({
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.SupportRate,
          trigger_key: enums.TriggerKeyType.Nothing,
          values: { '0': '100%' },
          is_percentage: true,
          skip_calculation: true,
        },
        {
          name_key: enums.AbilityNameKeyType.LessonEnd,
          trigger_key: enums.TriggerKeyType.LessonEnd,
          values: { '0': '5' },
        },
      ],
    })
    const actions = { [enums.ActionIdType.Lesson]: 2 }
    const result = calculateCardParameterWasm(card, enums.UncapType.Zero, actions, emptyExtra, [zeroBonusBase])
    expect(result.totalIncrease).toBe(10) // 5 * 2 only
  })

  it('パラメータボーナス%: bonusBase × percent / 100（小数切り捨て）', () => {
    const card = makeCard({
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.ParameterBonus,
          trigger_key: enums.TriggerKeyType.Nothing,
          parameter_type: enums.ParameterType.Vocal,
          values: { '0': '4.3%' },
          is_percentage: true,
          is_parameter_bonus: true,
        },
      ],
    })
    // vocal bonusBase = 1000, 4.3% → 1000 * 4.3 / 100 = 43
    const bonusBase = { vocal: 1000, dance: 500, visual: 500 }
    const result = calculateCardParameterWasm(card, enums.UncapType.Zero, emptyActions, emptyExtra, [bonusBase])
    expect(result.parameterBonus).toBe(43)
    expect(result.paramBonusPercent).toBeCloseTo(4.3)
    expect(result.paramBonusBase).toBe(1000) // vocal サポートなので vocal の値
    expect(result.totalIncrease).toBe(43)
  })

  it('パラメータボーナス%: 小数は切り捨て', () => {
    const card = makeCard({
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.ParameterBonus,
          trigger_key: enums.TriggerKeyType.Nothing,
          values: { '0': '2.8%' },
          is_percentage: true,
          is_parameter_bonus: true,
        },
      ],
    })
    // vocal bonusBase = 100, 2.8% → 100 * 2.8 / 100 = 2.8 → floor(2.8) = 2
    const result = calculateCardParameterWasm(card, enums.UncapType.Zero, emptyActions, emptyExtra, [
      {
        vocal: 100,
        dance: 0,
        visual: 0,
      },
    ])
    expect(result.parameterBonus).toBe(2)
  })

  it('パラメータボーナス: number 指定時はそのまま bonusBase として使う', () => {
    const card = makeCard({
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.ParameterBonus,
          trigger_key: enums.TriggerKeyType.Nothing,
          values: { '0': '10%' },
          is_percentage: true,
          is_parameter_bonus: true,
        },
      ],
    })
    const result = calculateCardParameterWasm(card, enums.UncapType.Zero, emptyActions, emptyExtra, [
      { vocal: 200, dance: 200, visual: 200 },
    ])
    // 200 * 10 / 100 = 20
    expect(result.parameterBonus).toBe(20)
  })

  it('extraEventCounts が加算される', () => {
    const card = makeCard({
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.SkillAcquire,
          trigger_key: enums.TriggerKeyType.SkillAcquire,
          values: { '0': '10' },
        },
      ],
    })
    const actions = { [enums.TriggerKeyType.SkillAcquire]: 2 }
    const extra = { [enums.TriggerKeyType.SkillAcquire]: 3 }
    const result = calculateCardParameterWasm(card, enums.UncapType.Zero, actions, extra, [zeroBonusBase])
    // 10 * (2 + 3) = 50
    expect(result.abilityBoosts[0].count).toBe(5)
    expect(result.totalIncrease).toBe(50)
  })

  it('selfTrigger ボーナスが加算される（スキルカード提供サポート）', () => {
    const card = makeCard({
      events: [
        { release: enums.ReleaseConditionType.Initial, effect_type: enums.EventEffectType.SkillCard, title: 'テスト' },
      ],
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.SkillAcquire,
          trigger_key: enums.TriggerKeyType.SkillAcquire,
          values: { '0': '10' },
        },
      ],
    })
    const actions = { [enums.TriggerKeyType.SkillAcquire]: 2 }
    // selfTrigger → SkillAcquire +1 → total = 2 + 0 + 1 = 3
    const result = calculateCardParameterWasm(card, enums.UncapType.Zero, actions, emptyExtra, [zeroBonusBase], true)
    expect(result.abilityBoosts[0].count).toBe(3)
    expect(result.totalIncrease).toBe(30) // 10 * 3
  })

  it('includeSelfTrigger = false なら自己ボーナスなし', () => {
    const card = makeCard({
      events: [
        { release: enums.ReleaseConditionType.Initial, effect_type: enums.EventEffectType.SkillCard, title: 'テスト' },
      ],
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.SkillAcquire,
          trigger_key: enums.TriggerKeyType.SkillAcquire,
          values: { '0': '10' },
        },
      ],
    })
    const actions = { [enums.TriggerKeyType.SkillAcquire]: 2 }
    const result = calculateCardParameterWasm(card, enums.UncapType.Zero, actions, emptyExtra, [zeroBonusBase], false)
    expect(result.abilityBoosts[0].count).toBe(2)
    expect(result.totalIncrease).toBe(20)
  })

  it('Pアイテム効果が加算される', () => {
    const card = makeCard({
      p_item: {
        name: 'テストアイテム',
        rarity: enums.PItemRarityType.SR,
        memory: enums.PItemMemoryType.Memorizable,
        boost: {
          trigger_key: enums.TriggerKeyType.VoLessonEnd,
          parameter_type: enums.ParameterType.Vocal,
          value: 6,
        },
      },
    })
    const actions = { [enums.ActionIdType.LessonVo]: 4 }
    const result = calculateCardParameterWasm(card, enums.UncapType.Zero, actions, emptyExtra, [zeroBonusBase])
    // 6 * 4 = 24
    expect(result.totalIncrease).toBe(24)
  })

  it('includePItem = false ならPアイテム効果なし', () => {
    const card = makeCard({
      p_item: {
        name: 'テストアイテム',
        rarity: enums.PItemRarityType.SR,
        memory: enums.PItemMemoryType.Memorizable,
        boost: {
          trigger_key: enums.TriggerKeyType.LessonEnd,
          parameter_type: enums.ParameterType.Vocal,
          value: 6,
        },
      },
    })
    const actions = { [enums.ActionIdType.Lesson]: 4 }
    const result = calculateCardParameterWasm(
      card,
      enums.UncapType.Zero,
      actions,
      emptyExtra,
      [zeroBonusBase],
      true,
      false,
    )
    expect(result.totalIncrease).toBe(0)
  })

  it.each([true, false])(
    '直接加点の対象外でもイベント補正とパラメータボーナスを適用する（skip_calculation = %s）',
    (skipCalculation) => {
      const card = makeCard({
        abilities: [
          // イベントブースト 50%
          {
            name_key: enums.AbilityNameKeyType.EventBoost,
            trigger_key: enums.TriggerKeyType.Nothing,
            values: { '0': '50%' },
            is_percentage: true,
            skip_calculation: skipCalculation,
            is_event_boost: true,
          },
          // パラメータボーナス 10%
          {
            name_key: enums.AbilityNameKeyType.ParameterBonus,
            trigger_key: enums.TriggerKeyType.Nothing,
            values: { '0': '10%' },
            is_percentage: true,
            skip_calculation: skipCalculation,
            is_parameter_bonus: true,
          },
          // レッスンアビリティ
          {
            name_key: enums.AbilityNameKeyType.LessonEnd,
            trigger_key: enums.TriggerKeyType.LessonEnd,
            values: { '0': '5' },
          },
        ],
        events: [
          {
            release: enums.ReleaseConditionType.Lv20,
            effect_type: enums.EventEffectType.ParamBoost,
            param_value: 20,
            title: 'テスト',
          },
        ],
      })
      const actions = { [enums.ActionIdType.Lesson]: 3 }
      const bonusBase = { vocal: 200, dance: 0, visual: 0 }
      const result = calculateCardParameterWasm(card, enums.UncapType.Zero, actions, emptyExtra, [bonusBase])

      // イベント: 20 * 1.5 = 30
      expect(result.eventBoost).toBe(30)
      // アビリティ: 5 * 3 = 15
      expect(result.abilityBoosts.find((b) => b.nameKey === enums.AbilityNameKeyType.LessonEnd)?.total).toBe(15)
      // パラメータボーナス: 200 * 10 / 100 = 20
      expect(result.parameterBonus).toBe(20)
      // 合計: 30 + 15 + 20 = 65
      expect(result.totalIncrease).toBe(65)
    },
  )

  it('perLesson パラメータボーナス: レッスンごとに切り捨て合算', () => {
    const card = makeCard({
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.ParameterBonus,
          trigger_key: enums.TriggerKeyType.Nothing,
          values: { '0': '10%' },
          is_percentage: true,
          is_parameter_bonus: true,
        },
      ],
    })
    // 各レッスンのパラメータ上昇値 [15, 13, 17]
    // 15 * 10 / 100 = 1.5 → 1
    // 13 * 10 / 100 = 1.3 → 1
    // 17 * 10 / 100 = 1.7 → 1
    // 合計 = 3
    const perLesson = [
      { vocal: 15, dance: 5, visual: 5 },
      { vocal: 13, dance: 5, visual: 5 },
      { vocal: 17, dance: 5, visual: 5 },
    ]
    const result = calculateCardParameterWasm(
      card,
      enums.UncapType.Zero,
      emptyActions,
      emptyExtra,
      perLesson,
      true,
      true,
    )
    expect(result.parameterBonus).toBe(3)
  })

  it('allAbilityDetails に 0点のアビリティも含まれる', () => {
    const card = makeCard({
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.LessonEnd,
          trigger_key: enums.TriggerKeyType.LessonEnd,
          values: { '0': '5' },
        },
        {
          name_key: enums.AbilityNameKeyType.Consult,
          trigger_key: enums.TriggerKeyType.Consult,
          values: { '0': '10' },
        },
      ],
    })
    // lesson のみ回数あり(3)、consult は 0
    const actions = { [enums.ActionIdType.Lesson]: 3 }
    const result = calculateCardParameterWasm(card, enums.UncapType.Zero, actions, emptyExtra, [zeroBonusBase])
    expect(result.abilityBoosts).toHaveLength(1) // lesson のみ
    expect(result.allAbilityDetails).toHaveLength(2) // lesson + consult 両方
    const consultDetail = result.allAbilityDetails.find((d) => d.nameKey === enums.AbilityNameKeyType.Consult)
    expect(consultDetail?.total).toBe(0)
    expect(consultDetail?.count).toBe(0)
  })

  it('allAbilityDetails の各エントリに trigger フィールドが含まれる', () => {
    const card = makeCard({
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.LessonEnd,
          trigger_key: enums.TriggerKeyType.LessonEnd,
          values: { '0': '5' },
        },
        {
          name_key: enums.AbilityNameKeyType.Consult,
          trigger_key: enums.TriggerKeyType.Consult,
          values: { '0': '10' },
        },
      ],
    })
    const actions = { [enums.ActionIdType.Lesson]: 3 }
    const result = calculateCardParameterWasm(card, enums.UncapType.Zero, actions, emptyExtra, [zeroBonusBase])
    for (const detail of result.allAbilityDetails) {
      expect(detail.trigger).toBeDefined()
    }
    const lessonDetail = result.allAbilityDetails.find((d) => d.nameKey === enums.AbilityNameKeyType.LessonEnd)
    expect(lessonDetail?.trigger).toBe(enums.TriggerKeyType.LessonEnd)
    const consultDetail2 = result.allAbilityDetails.find((d) => d.nameKey === enums.AbilityNameKeyType.Consult)
    expect(consultDetail2?.trigger).toBe(enums.TriggerKeyType.Consult)
  })

  it('パーセンテージアビリティは abilityBoosts に含まれない', () => {
    const card = makeCard({
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.SpLessonRate,
          trigger_key: enums.TriggerKeyType.SpLessonRate,
          values: { '0': '14%' },
          is_percentage: true,
          skip_calculation: true,
        },
      ],
    })
    const result = calculateCardParameterWasm(card, enums.UncapType.Zero, emptyActions, emptyExtra, [zeroBonusBase])
    expect(result.abilityBoosts).toHaveLength(0)
    expect(result.totalIncrease).toBe(0)
  })

  it('cardName と parameterType が正しくセットされる', () => {
    const card = makeCard({ name: 'テスト花咲', parameter_type: enums.ParameterType.Dance })
    const result = calculateCardParameterWasm(card, enums.UncapType.Zero, emptyActions, emptyExtra, [zeroBonusBase])
    expect(result.cardName).toBe('テスト花咲')
    expect(result.parameterType).toBe(enums.ParameterType.Dance)
  })

  it('visual サポートは visual の bonusBase を使う', () => {
    const card = makeCard({
      parameter_type: enums.ParameterType.Visual,
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.ParameterBonus,
          trigger_key: enums.TriggerKeyType.Nothing,
          values: { '0': '10%' },
          is_percentage: true,
          is_parameter_bonus: true,
        },
      ],
    })
    const bonusBase = { vocal: 100, dance: 200, visual: 300 }
    const result = calculateCardParameterWasm(card, enums.UncapType.Zero, emptyActions, emptyExtra, [bonusBase])
    // visual bonusBase 300 * 10% = 30
    expect(result.parameterBonus).toBe(30)
    expect(result.paramBonusBase).toBe(300)
  })

  it('dance サポートは dance の bonusBase を使う', () => {
    const card = makeCard({
      parameter_type: enums.ParameterType.Dance,
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.ParameterBonus,
          trigger_key: enums.TriggerKeyType.Nothing,
          values: { '0': '5%' },
          is_percentage: true,
          is_parameter_bonus: true,
        },
      ],
    })
    const bonusBase = { vocal: 100, dance: 400, visual: 200 }
    const result = calculateCardParameterWasm(card, enums.UncapType.Zero, emptyActions, emptyExtra, [bonusBase])
    // dance bonusBase 400 * 5% = 20
    expect(result.parameterBonus).toBe(20)
    expect(result.paramBonusBase).toBe(400)
  })

  it('イベントブースト 0%（空文字の凸0）では倍率 1.0', () => {
    const card = makeCard({
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.EventBoost,
          trigger_key: enums.TriggerKeyType.Nothing,
          values: { '0': '', '4': '100%' },
          is_percentage: true,
          is_event_boost: true,
        },
      ],
      events: [
        {
          release: enums.ReleaseConditionType.Lv20,
          effect_type: enums.EventEffectType.ParamBoost,
          param_value: 20,
          title: 'テスト',
        },
      ],
    })
    const result = calculateCardParameterWasm(card, enums.UncapType.Zero, emptyActions, emptyExtra, [zeroBonusBase])
    // 空文字 → 0% → 倍率 1.0 → 20 * 1.0 = 20
    expect(result.eventBoost).toBe(20)
    expect(result.eventBoostPercent).toBe(0)
  })

  it('SSR自己発火: SkillCard + SSR + ssr_card_acquire', () => {
    const card = makeCard({
      rarity: enums.RarityType.SSR,
      events: [
        { release: enums.ReleaseConditionType.Initial, effect_type: enums.EventEffectType.SkillCard, title: 'テスト' },
      ],
      skill_card: {
        name: 'テスト',
        rarity: enums.RarityType.SSR,
        type: enums.SkillCardType.Active,
        lesson_limit: 0,
        no_duplicate: false,
        effects: [],
        custom_cap: 0,
        custom_slot: [],
      },
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.SsrCardAcquire,
          trigger_key: enums.TriggerKeyType.SsrCardAcquire,
          values: { '0': '10' },
        },
      ],
    })
    const actions = { [enums.TriggerKeyType.SsrCardAcquire]: 2 }
    const result = calculateCardParameterWasm(card, enums.UncapType.Zero, actions, emptyExtra, [zeroBonusBase], true)
    // selfTrigger → SsrCardAcquire +1 → 10 * (2 + 1) = 30
    expect(result.abilityBoosts[0].count).toBe(3)
    expect(result.totalIncrease).toBe(30)
  })

  it.each([
    [0, undefined, 0],
    [1, undefined, 1],
    [4, undefined, 3],
    [2, 0, 0],
    [1, 2, 2],
    [1, 4, 3],
  ] as const)('提供アクション付きPアイテムもレッスン%d回・手動指定%sで%d回発動する', (lessons, override, expected) => {
    const card = makeCard({
      p_item: {
        name: 'テストアイテム',
        rarity: enums.PItemRarityType.SR,
        memory: enums.PItemMemoryType.NonMemorizable,
        boost: {
          trigger_key: enums.TriggerKeyType.VoLessonEnd,
          parameter_type: enums.ParameterType.Vocal,
          value: 6,
          max_count: 3,
        },
        provided_action_ids: { [enums.ActionIdType.SkillAcquire]: 1 },
      },
    })
    const action = enums.ActionIdType.LessonVo
    const result = calculateCardParameterWasm(
      card,
      enums.UncapType.Zero,
      { [action]: lessons },
      emptyExtra,
      [zeroBonusBase],
      true,
      true,
      undefined,
      override === undefined ? undefined : { [action]: override },
    )
    expect(result.totalIncrease).toBe(6 * expected)
    expect(result.autoCounts[action]).toBe(lessons)
  })

  it('Pアイテム max_count で回数が制限される', () => {
    const card = makeCard({
      p_item: {
        name: 'テストアイテム',
        rarity: enums.PItemRarityType.SR,
        memory: enums.PItemMemoryType.Memorizable,
        boost: {
          trigger_key: enums.TriggerKeyType.VoLessonEnd,
          parameter_type: enums.ParameterType.Vocal,
          value: 6,
          max_count: 3,
        },
      },
    })
    const actions = { [enums.ActionIdType.LessonVo]: 10 }
    const result = calculateCardParameterWasm(card, enums.UncapType.Zero, actions, emptyExtra, [zeroBonusBase])
    // 6 * 3 = 18（max_count 3 で制限、10→3）
    expect(result.totalIncrease).toBe(18)
  })

  it('allAbilityDetails に Pアイテム効果も含まれる', () => {
    const card = makeCard({
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.LessonEnd,
          trigger_key: enums.TriggerKeyType.LessonEnd,
          values: { '0': '5' },
        },
      ],
      p_item: {
        name: 'テストアイテム',
        rarity: enums.PItemRarityType.SR,
        memory: enums.PItemMemoryType.Memorizable,
        boost: {
          trigger_key: enums.TriggerKeyType.LessonEnd,
          parameter_type: enums.ParameterType.Vocal,
          value: 6,
        },
      },
    })
    const actions = { [enums.ActionIdType.Lesson]: 3, [enums.ActionIdType.LessonVo]: 3 }
    const result = calculateCardParameterWasm(card, enums.UncapType.Zero, actions, emptyExtra, [zeroBonusBase])
    // アビリティ: 5*3=15, Pアイテム: 6*3=18 → total=33
    expect(result.totalIncrease).toBe(33)
    expect(result.allAbilityDetails).toHaveLength(2)
    const pItemDetail = result.allAbilityDetails.find((d) => d.displayName === 'テストアイテム')
    expect(pItemDetail).toBeDefined()
    expect(pItemDetail?.total).toBe(18)
  })

  it('自身のカードチェンジがチェンジ時発動Pアイテムに自動加算され、回数調整で置換できる', () => {
    const card = AllCards.find((c) => c.name === 'もうすぐ本番ですね')
    expect(card).toBeDefined()
    if (!card) return

    const result = calculateCardParameterWasm(card, enums.UncapType.Zero, emptyActions, emptyExtra, [zeroBonusBase])
    const pItemDetail = result.allAbilityDetails.find((d) => d.displayName === '素敵なお仕事')
    expect(pItemDetail).toMatchObject({ count: 1, total: 25 })

    const adjustedResult = calculateCardParameterWasm(
      card,
      enums.UncapType.Zero,
      emptyActions,
      emptyExtra,
      [zeroBonusBase],
      true,
      true,
      { [enums.ActionIdType.Change]: 0 },
    )
    const adjustedPItemDetail = adjustedResult.allAbilityDetails.find((d) => d.displayName === '素敵なお仕事')
    expect(adjustedPItemDetail).toMatchObject({ count: 0, total: 0 })

    const customOneResult = calculateCardParameterWasm(
      card,
      enums.UncapType.Zero,
      emptyActions,
      emptyExtra,
      [zeroBonusBase],
      false,
      true,
      { [enums.ActionIdType.Change]: 1 },
    )
    const customOnePItemDetail = customOneResult.allAbilityDetails.find((d) => d.displayName === '素敵なお仕事')
    expect(customOnePItemDetail).toMatchObject({ count: 1, total: 25 })
  })

  it('複数の初期値アビリティが合算される', () => {
    const card = makeCard({
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.InitialStat,
          trigger_key: enums.TriggerKeyType.Nothing,
          parameter_type: enums.ParameterType.Vocal,
          values: { '0': '30' },
          is_initial_stat: true,
        },
        {
          name_key: enums.AbilityNameKeyType.InitialStat,
          trigger_key: enums.TriggerKeyType.Nothing,
          parameter_type: enums.ParameterType.Vocal,
          values: { '0': '20' },
          is_initial_stat: true,
        },
      ],
    })
    const result = calculateCardParameterWasm(card, enums.UncapType.Zero, emptyActions, emptyExtra, [zeroBonusBase])
    expect(result.totalIncrease).toBe(50)
    expect(result.abilityBoosts).toHaveLength(2)
  })

  it('max_count が指定されたアビリティは回数が上限を超えない', () => {
    const card = makeCard({
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.SpecialTraining,
          trigger_key: enums.TriggerKeyType.SpecialTraining,
          values: { '0': '10' },
          max_count: 3,
        },
      ],
    })
    // baseCount=5 で max_count=3 を超過するが、キャップされる
    const actions = { [enums.ActionIdType.SpecialTraining]: 5 }
    const result = calculateCardParameterWasm(card, enums.UncapType.Zero, actions, emptyExtra, [zeroBonusBase])
    expect(result.abilityBoosts[0].count).toBe(3)
    expect(result.totalIncrease).toBe(30) // 10 * 3
    expect(result.allAbilityDetails[0].maxCount).toBe(3)
  })

  it('max_count キャップは selfBonus 含む合計に適用される', () => {
    const card = makeCard({
      events: [
        { release: enums.ReleaseConditionType.Initial, effect_type: enums.EventEffectType.SkillCard, title: 'テスト' },
      ],
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.SkillAcquire,
          trigger_key: enums.TriggerKeyType.SkillAcquire,
          values: { '0': '10' },
          max_count: 4,
        },
      ],
    })
    // base=3, selfBonus=1(SkillCard提供) → total=4 → ちょうど max_count=4
    const actions = { [enums.ActionIdType.SkillAcquire]: 3 }
    const result = calculateCardParameterWasm(card, enums.UncapType.Zero, actions, emptyExtra, [zeroBonusBase])
    expect(result.abilityBoosts[0].count).toBe(4)
    expect(result.totalIncrease).toBe(40)
  })
  it('max_count キャップは selfBonusCustom 含む場合もカバーする', () => {
    const card = makeCard({
      events: [
        { release: enums.ReleaseConditionType.Initial, effect_type: enums.EventEffectType.SkillCard, title: 'テスト' },
      ],
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.SkillAcquire,
          trigger_key: enums.TriggerKeyType.SkillAcquire,
          values: { '0': '10' },
          max_count: 3,
        },
      ],
    })
    // base=2, selfBonusCustom=5 → total=7 → max_count=3 でキャップ
    const actions = { [enums.ActionIdType.SkillAcquire]: 2 }
    const selfBonusCustom = { [enums.ActionIdType.SkillAcquire]: 5 }
    const result = calculateCardParameterWasm(
      card,
      enums.UncapType.Zero,
      actions,
      emptyExtra,
      [zeroBonusBase],
      true,
      true,
      selfBonusCustom,
    )
    expect(result.abilityBoosts[0].count).toBe(3)
    expect(result.totalIncrease).toBe(30) // 10 * 3
  })
})
