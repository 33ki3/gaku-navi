/** WASMの単体採点で、イベントとPアイテムによる上昇値や自己発動の回数を検証する */
import { describe, expect, it } from 'vitest'
import { AllCards } from '../../../data'
import { getActionCategory } from '../../../data/score'
import type { SupportCard } from '../../../types/card'
import * as enums from '../../../types/enums'
import {
  calculateCardParameterWasm,
  calculateCardParametersWasm,
  getProvidedActionsWasm,
} from '../../../utils/calculator/cardScoringWasm'

const emptyActionCounts: Partial<Record<enums.ActionIdType, number>> = {}
const emptyExtraEventCounts: Partial<Record<enums.ActionIdType, number>> = {}
const zeroParameterBonusRows = [{ vocal: 0, dance: 0, visual: 0 }]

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

/** スケジュール由来の加点を除いてカード自身の効果を調べる */
function calculateWasmCard(card: SupportCard) {
  return calculateCardParameterWasm(
    card,
    enums.UncapType.Zero,
    emptyActionCounts,
    emptyExtraEventCounts,
    zeroParameterBonusRows,
  )
}

function getWasmEventBoostBase(card: SupportCard): number {
  return calculateWasmCard(card).eventBoostBase
}

function getWasmPItemBoostDetails(card: SupportCard) {
  const pItemName = card.p_item?.name
  if (pItemName === undefined) return []
  // 通常のアビリティとPアイテムの効果が同じ内訳に並ぶため、Pアイテム名で区別する
  return calculateWasmCard(card).allAbilityDetails.filter((detail) => detail.displayName === pItemName)
}

function getWasmAutoCounts(card: SupportCard) {
  return calculateWasmCard(card).autoCounts
}

describe('Rust/WASMのイベントパラメータ上昇', () => {
  it('param_boost イベントのパラメータ上昇値を返す', () => {
    const card = makeCard({
      events: [
        {
          release: enums.ReleaseConditionType.Lv20,
          effect_type: enums.EventEffectType.ParamBoost,
          param_type: enums.ParameterType.Vocal,
          param_value: 20,
          title: 'テスト',
        },
      ],
    })
    expect(getWasmEventBoostBase(card)).toBe(20)
  })

  it('param_boost イベントがなければ 0', () => {
    const card = makeCard({
      events: [
        { release: enums.ReleaseConditionType.Initial, effect_type: enums.EventEffectType.SkillCard, title: 'テスト' },
      ],
    })
    expect(getWasmEventBoostBase(card)).toBe(0)
  })

  it('events が空なら 0', () => {
    expect(getWasmEventBoostBase(makeCard())).toBe(0)
  })

  it('最初に見つかった param_boost の值を返す', () => {
    const card = makeCard({
      events: [
        {
          release: enums.ReleaseConditionType.Initial,
          effect_type: enums.EventEffectType.ParamBoost,
          param_value: 15,
          title: '1st',
        },
        {
          release: enums.ReleaseConditionType.Lv20,
          effect_type: enums.EventEffectType.ParamBoost,
          param_value: 25,
          title: '2nd',
        },
      ],
    })
    expect(getWasmEventBoostBase(card)).toBe(15)
  })
})

describe('Rust/WASMのPアイテム効果内訳', () => {
  it('boost がある場合、効果情報を配列で返す', () => {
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
    const result = getWasmPItemBoostDetails(card)
    expect(result).toHaveLength(1)
    expect(result[0].trigger).toBe(enums.TriggerKeyType.LessonEnd)
    expect(result[0].valuePerTrigger).toBe(6)
    expect(result[0].parameterType).toBe(enums.ParameterType.Vocal)
    expect(result[0].displayName).toBe('テストアイテム')
  })

  it('boost がない場合は空配列', () => {
    const card = makeCard({
      p_item: {
        name: 'テスト',
        rarity: enums.PItemRarityType.SR,
        memory: enums.PItemMemoryType.Memorizable,
      },
    })
    expect(getWasmPItemBoostDetails(card)).toEqual([])
  })

  it('p_item が null なら空配列', () => {
    expect(getWasmPItemBoostDetails(makeCard())).toEqual([])
  })

  it('boost.value が 0 なら空配列', () => {
    const card = makeCard({
      p_item: {
        name: 'テスト',
        rarity: enums.PItemRarityType.SR,
        memory: enums.PItemMemoryType.Memorizable,
        boost: {
          trigger_key: enums.TriggerKeyType.LessonEnd,
          parameter_type: enums.ParameterType.Vocal,
          value: 0,
        },
      },
    })
    expect(getWasmPItemBoostDetails(card)).toEqual([])
  })

  it('boost.max_count が設定されていれば反映', () => {
    const card = makeCard({
      p_item: {
        name: 'テスト',
        rarity: enums.PItemRarityType.SR,
        memory: enums.PItemMemoryType.Memorizable,
        boost: {
          trigger_key: enums.TriggerKeyType.LessonEnd,
          parameter_type: enums.ParameterType.Vocal,
          value: 5,
          max_count: 3,
        },
      },
    })
    const result = getWasmPItemBoostDetails(card)
    expect(result[0].maxCount).toBe(3)
  })
})

describe('Rust/WASMの自動カウント', () => {
  it('スキルカード提供 + skill_acquire トリガー → SkillAcquire +1', () => {
    const card = makeCard({
      events: [
        { release: enums.ReleaseConditionType.Initial, effect_type: enums.EventEffectType.SkillCard, title: 'テスト' },
      ],
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.SkillAcquire,
          trigger_key: enums.TriggerKeyType.SkillAcquire,
          values: { '0': '5' },
        },
      ],
    })
    const bonus = getWasmAutoCounts(card)
    expect(bonus[enums.ActionIdType.SkillAcquire]).toBe(1)
  })

  it('メンタルスキルカード提供 + m_skill_acquire トリガー → MSkillAcquire +1', () => {
    const card = makeCard({
      events: [
        { release: enums.ReleaseConditionType.Initial, effect_type: enums.EventEffectType.SkillCard, title: 'テスト' },
      ],
      skill_card: {
        name: 'テスト',
        rarity: enums.RarityType.SR,
        type: enums.SkillCardType.Mental,
        lesson_limit: 0,
        no_duplicate: false,
        effects: [],
        custom_cap: 0,
        custom_slot: [],
      },
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.MSkillAcquire,
          trigger_key: enums.TriggerKeyType.MSkillAcquire,
          values: { '0': '5' },
        },
      ],
    })
    const bonus = getWasmAutoCounts(card)
    expect(bonus[enums.ActionIdType.MSkillAcquire]).toBe(1)
  })

  it('SSR + スキルカード提供 + ssr_card_acquire トリガー → SsrCardAcquire +1', () => {
    const card = makeCard({
      rarity: enums.RarityType.SSR,
      events: [
        { release: enums.ReleaseConditionType.Initial, effect_type: enums.EventEffectType.SkillCard, title: 'テスト' },
      ],
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.SsrCardAcquire,
          trigger_key: enums.TriggerKeyType.SsrCardAcquire,
          values: { '0': '5' },
        },
      ],
    })
    const bonus = getWasmAutoCounts(card)
    expect(bonus[enums.ActionIdType.SsrCardAcquire]).toBe(1)
  })

  it('Pアイテム提供 + p_item_acquire トリガー → PItemAcquire +1', () => {
    const card = makeCard({
      events: [
        { release: enums.ReleaseConditionType.Initial, effect_type: enums.EventEffectType.PItem, title: 'テスト' },
      ],
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.PItemAcquire,
          trigger_key: enums.TriggerKeyType.PItemAcquire,
          values: { '0': '5' },
        },
      ],
    })
    const bonus = getWasmAutoCounts(card)
    expect(bonus[enums.ActionIdType.PItemAcquire]).toBe(1)
  })

  it('サポート強化イベント + skill_enhance トリガー → SkillEnhance +1', () => {
    const card = makeCard({
      events: [
        {
          release: enums.ReleaseConditionType.Initial,
          effect_type: enums.EventEffectType.CardEnhance,
          title: 'テスト',
        },
      ],
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.SkillEnhance,
          trigger_key: enums.TriggerKeyType.SkillEnhance,
          values: { '0': '5' },
        },
      ],
    })
    const bonus = getWasmAutoCounts(card)
    expect(bonus[enums.ActionIdType.SkillEnhance]).toBe(1)
  })

  it('サポート削除イベント + delete トリガー → Delete +1', () => {
    const card = makeCard({
      events: [
        { release: enums.ReleaseConditionType.Initial, effect_type: enums.EventEffectType.CardDelete, title: 'テスト' },
      ],
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.ASkillDelete,
          trigger_key: enums.TriggerKeyType.Delete,
          values: { '0': '5' },
        },
      ],
    })
    const bonus = getWasmAutoCounts(card)
    expect(bonus[enums.ActionIdType.Delete]).toBe(1)
  })

  it('skip_calculation のアビリティは無視される', () => {
    const card = makeCard({
      events: [
        { release: enums.ReleaseConditionType.Initial, effect_type: enums.EventEffectType.SkillCard, title: 'テスト' },
      ],
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.SkillAcquire,
          trigger_key: enums.TriggerKeyType.SkillAcquire,
          values: { '0': '5' },
          skip_calculation: true,
        },
      ],
    })
    const bonus = getWasmAutoCounts(card)
    expect(bonus[enums.ActionIdType.SkillAcquire]).toBeUndefined()
  })

  it('イベントがない場合は空オブジェクト', () => {
    expect(getWasmAutoCounts(makeCard())).toEqual({})
  })

  it('イベント強化 + Pアイテム強化で SkillEnhance +2', () => {
    const card = makeCard({
      events: [
        {
          release: enums.ReleaseConditionType.Initial,
          effect_type: enums.EventEffectType.CardEnhance,
          title: 'テスト',
        },
      ],
      p_item: {
        name: 'テスト',
        rarity: enums.PItemRarityType.SR,
        memory: enums.PItemMemoryType.Memorizable,
        actions: [enums.PItemActionType.Enhance],
      },
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.SkillEnhance,
          trigger_key: enums.TriggerKeyType.SkillEnhance,
          values: { '0': '5' },
        },
      ],
    })
    const bonus = getWasmAutoCounts(card)
    expect(bonus[enums.ActionIdType.SkillEnhance]).toBe(2)
  })

  it('Pドリンク獲得アクション + p_drink_acquire トリガー → PDrinkAcquire +1', () => {
    const card = makeCard({
      events: [
        {
          release: enums.ReleaseConditionType.Initial,
          effect_type: enums.EventEffectType.ParamBoost,
          param_value: 10,
          title: 'テスト',
        },
      ],
      p_item: {
        name: 'テスト',
        rarity: enums.PItemRarityType.SR,
        memory: enums.PItemMemoryType.Memorizable,
        actions: [enums.PItemActionType.PDrinkAcquire],
      },
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.PDrinkAcquire,
          trigger_key: enums.TriggerKeyType.PDrinkAcquire,
          values: { '0': '5' },
        },
      ],
    })
    const bonus = getWasmAutoCounts(card)
    expect(bonus[enums.ActionIdType.PDrinkAcquire]).toBe(1)
  })

  it('Pドリンク獲得アクション + p_drink_acquire_count トリガー → PDrinkAcquire +1', () => {
    const card = makeCard({
      events: [
        {
          release: enums.ReleaseConditionType.Initial,
          effect_type: enums.EventEffectType.ParamBoost,
          param_value: 10,
          title: 'テスト',
        },
      ],
      p_item: {
        name: 'テスト',
        rarity: enums.PItemRarityType.SR,
        memory: enums.PItemMemoryType.Memorizable,
        actions: [enums.PItemActionType.PDrinkAcquire],
      },
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.PDrinkAcquireCount,
          trigger_key: enums.TriggerKeyType.PDrinkAcquireCount,
          values: { '0': '5' },
          max_count: 10,
        },
      ],
    })
    const bonus = getWasmAutoCounts(card)
    expect(bonus[enums.ActionIdType.PDrinkAcquire]).toBe(1)
  })

  it('Pアイテム本文のPドリンク獲得 → PDrinkAcquire + 発動回数分', () => {
    const card = makeCard({
      p_item: {
        name: 'テスト',
        rarity: enums.PItemRarityType.SR,
        memory: enums.PItemMemoryType.Memorizable,
        actions: [],
        effect: {
          trigger: { key: enums.EffectTemplateKeyType.ClassWorkEnd },
          body: [{ key: enums.EffectTemplateKeyType.AcquirePdrinkPp }],
          limit: { key: enums.EffectTemplateKeyType.PerProduce, count: 2 },
        },
      },
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.PDrinkAcquire,
          trigger_key: enums.TriggerKeyType.PDrinkAcquire,
          values: { '0': '5' },
        },
      ],
    })

    const bonus = getWasmAutoCounts(card)

    expect(bonus[enums.ActionIdType.PDrinkAcquire]).toBe(2)
    expect(bonus[enums.ActionIdType.PItemAcquire]).toBeUndefined()
  })

  it('Pアイテム本文のメンタルスキルカード獲得 → 汎用・メンタル獲得回数を加算する', () => {
    const card = makeCard({
      p_item: {
        name: 'テスト',
        rarity: enums.PItemRarityType.SR,
        memory: enums.PItemMemoryType.Memorizable,
        actions: [enums.PItemActionType.Delete],
        effect: {
          trigger: { key: enums.EffectTemplateKeyType.ClassWorkEnd },
          body: [{ key: enums.EffectTemplateKeyType.SelectDeleteAcquireMentalCard }],
          limit: { key: enums.EffectTemplateKeyType.PerProduce, count: 2 },
        },
      },
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.SkillAcquire,
          trigger_key: enums.TriggerKeyType.SkillAcquire,
          values: { '0': '5' },
        },
        {
          name_key: enums.AbilityNameKeyType.MSkillAcquire,
          trigger_key: enums.TriggerKeyType.MSkillAcquire,
          values: { '0': '5' },
        },
      ],
    })

    const bonus = getWasmAutoCounts(card)

    expect(bonus[enums.ActionIdType.SkillAcquire]).toBe(2)
    expect(bonus[enums.ActionIdType.MSkillAcquire]).toBe(2)
    expect(bonus[enums.ActionIdType.PItemAcquire]).toBeUndefined()
  })

  it('アクティブスキルカード提供 + a_skill_acquire トリガー → ASkillAcquire +1', () => {
    const card = makeCard({
      events: [
        { release: enums.ReleaseConditionType.Initial, effect_type: enums.EventEffectType.SkillCard, title: 'テスト' },
      ],
      skill_card: {
        name: 'テスト',
        rarity: enums.RarityType.SR,
        type: enums.SkillCardType.Active,
        lesson_limit: 0,
        no_duplicate: false,
        effects: [],
        custom_cap: 0,
        custom_slot: [],
      },
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.ASkillAcquire,
          trigger_key: enums.TriggerKeyType.ASkillAcquire,
          values: { '0': '5' },
        },
      ],
    })
    const bonus = getWasmAutoCounts(card)
    expect(bonus[enums.ActionIdType.ASkillAcquire]).toBe(1)
  })

  it('SelectEnhance イベント + skill_enhance トリガー → SkillEnhance +1', () => {
    const card = makeCard({
      events: [
        {
          release: enums.ReleaseConditionType.Initial,
          effect_type: enums.EventEffectType.SelectEnhance,
          title: 'テスト',
        },
      ],
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.SkillEnhance,
          trigger_key: enums.TriggerKeyType.SkillEnhance,
          values: { '0': '5' },
        },
      ],
    })
    const bonus = getWasmAutoCounts(card)
    expect(bonus[enums.ActionIdType.SkillEnhance]).toBe(1)
  })

  it('SelectDelete イベント + delete トリガー → Delete +1', () => {
    const card = makeCard({
      events: [
        {
          release: enums.ReleaseConditionType.Initial,
          effect_type: enums.EventEffectType.SelectDelete,
          title: 'テスト',
        },
      ],
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.ASkillDelete,
          trigger_key: enums.TriggerKeyType.Delete,
          values: { '0': '5' },
        },
      ],
    })
    const bonus = getWasmAutoCounts(card)
    expect(bonus[enums.ActionIdType.Delete]).toBe(1)
  })

  it('SelectDelete イベント + delete_count トリガー → Delete +1', () => {
    const card = makeCard({
      events: [
        {
          release: enums.ReleaseConditionType.Initial,
          effect_type: enums.EventEffectType.SelectDelete,
          title: 'テスト',
        },
      ],
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.DeleteCount,
          trigger_key: enums.TriggerKeyType.DeleteCount,
          values: { '0': '5' },
          max_count: 4,
        },
      ],
    })
    const bonus = getWasmAutoCounts(card)
    expect(bonus[enums.ActionIdType.Delete]).toBe(1)
  })

  it.each([false, true])(
    'トラブル削除1枚で自身と他カードの両方の削除条件を1回ずつ満たす（Pアイテムあり %s）',
    (hasItem) => {
      const card = makeCard({
        events: [
          {
            release: enums.ReleaseConditionType.Initial,
            effect_type: enums.EventEffectType.TroubleDelete,
            title: 'テスト',
          },
        ],
        p_item: hasItem
          ? { name: 'テスト', rarity: enums.PItemRarityType.SR, memory: enums.PItemMemoryType.NonMemorizable }
          : null,
        abilities: [
          { name_key: enums.AbilityNameKeyType.Delete, trigger_key: enums.TriggerKeyType.Delete, values: { '0': '8' } },
          {
            name_key: enums.AbilityNameKeyType.Delete,
            trigger_key: enums.TriggerKeyType.TroubleDelete,
            values: { '0': '5' },
          },
        ],
      })
      const expected = { [enums.ActionIdType.TroubleDelete]: 1, [enums.ActionIdType.Delete]: 1 }
      const score = calculateWasmCard(card)
      expect(score.autoCounts).toEqual(expected)
      expect(score.totalIncrease).toBe(13)
      expect(getProvidedActionsWasm(card)).toEqual(expected)
      expect(getProvidedActionsWasm(card, { includeSelfTrigger: false })).toEqual({})
      // 片方の判定だけ使わない場合も、元のトラブル削除は1回残る
      const adjusted = calculateCardParameterWasm(card, enums.UncapType.Zero, {}, {}, [], true, true, {
        [enums.ActionIdType.Delete]: 0,
      })
      expect(adjusted.totalIncrease).toBe(5)
    },
  )

  it('CardChange イベント + change トリガー → Change +1', () => {
    const card = makeCard({
      events: [
        { release: enums.ReleaseConditionType.Initial, effect_type: enums.EventEffectType.CardChange, title: 'テスト' },
      ],
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.Change,
          trigger_key: enums.TriggerKeyType.Change,
          values: { '0': '5' },
        },
      ],
    })
    const bonus = getWasmAutoCounts(card)
    expect(bonus[enums.ActionIdType.Change]).toBe(1)
  })

  it('カードチェンジイベントは基本チェンジの初期値を増やさない', () => {
    const card = makeCard({
      events: [
        { release: enums.ReleaseConditionType.Initial, effect_type: enums.EventEffectType.CardChange, title: 'テスト' },
      ],
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.BasicCardChange,
          trigger_key: enums.TriggerKeyType.BasicCardChange,
          values: { '0': '5' },
        },
      ],
    })
    const bonus = getWasmAutoCounts(card)
    expect(bonus[enums.ActionIdType.BasicCardChange]).toBe(0)
    expect(bonus[enums.ActionIdType.Change]).toBeUndefined()
  })

  it('Pアイテム強化アクションのみ（イベント強化なし）→ SkillEnhance +1', () => {
    const card = makeCard({
      events: [
        {
          release: enums.ReleaseConditionType.Initial,
          effect_type: enums.EventEffectType.ParamBoost,
          param_value: 10,
          title: 'テスト',
        },
      ],
      p_item: {
        name: 'テスト',
        rarity: enums.PItemRarityType.SR,
        memory: enums.PItemMemoryType.Memorizable,
        actions: [enums.PItemActionType.Enhance],
      },
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.SkillEnhance,
          trigger_key: enums.TriggerKeyType.SkillEnhance,
          values: { '0': '5' },
        },
      ],
    })
    const bonus = getWasmAutoCounts(card)
    expect(bonus[enums.ActionIdType.SkillEnhance]).toBe(1)
  })

  it('Pアイテム削除アクション + delete トリガー → Delete +1', () => {
    const card = makeCard({
      events: [
        {
          release: enums.ReleaseConditionType.Initial,
          effect_type: enums.EventEffectType.ParamBoost,
          param_value: 10,
          title: 'テスト',
        },
      ],
      p_item: {
        name: 'テスト',
        rarity: enums.PItemRarityType.SR,
        memory: enums.PItemMemoryType.Memorizable,
        actions: [enums.PItemActionType.Delete],
      },
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.ASkillDelete,
          trigger_key: enums.TriggerKeyType.Delete,
          values: { '0': '5' },
        },
      ],
    })
    const bonus = getWasmAutoCounts(card)
    expect(bonus[enums.ActionIdType.Delete]).toBe(1)
  })

  it('Pアイテムチェンジアクション + change トリガー → Change +1', () => {
    const card = makeCard({
      events: [
        {
          release: enums.ReleaseConditionType.Initial,
          effect_type: enums.EventEffectType.ParamBoost,
          param_value: 10,
          title: 'テスト',
        },
      ],
      p_item: {
        name: 'テスト',
        rarity: enums.PItemRarityType.SR,
        memory: enums.PItemMemoryType.Memorizable,
        actions: [enums.PItemActionType.Change],
      },
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.Change,
          trigger_key: enums.TriggerKeyType.Change,
          values: { '0': '5' },
        },
      ],
    })
    const bonus = getWasmAutoCounts(card)
    expect(bonus[enums.ActionIdType.Change]).toBe(1)
  })

  it('Pアイテムの汎用チェンジは basic_card_change トリガーを自己加算しない', () => {
    const card = makeCard({
      events: [
        {
          release: enums.ReleaseConditionType.Initial,
          effect_type: enums.EventEffectType.ParamBoost,
          param_value: 10,
          title: 'テスト',
        },
      ],
      p_item: {
        name: 'テスト',
        rarity: enums.PItemRarityType.SR,
        memory: enums.PItemMemoryType.Memorizable,
        actions: [enums.PItemActionType.Change],
      },
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.BasicCardChange,
          trigger_key: enums.TriggerKeyType.BasicCardChange,
          values: { '0': '5' },
        },
      ],
    })
    const bonus = getWasmAutoCounts(card)
    expect(bonus[enums.ActionIdType.BasicCardChange]).toBe(0)
  })

  it.each([
    { actions: [enums.PItemActionType.TroubleDelete] },
    { actions: [enums.PItemActionType.Delete, enums.PItemActionType.TroubleDelete] },
  ])('Pアイテムのトラブル削除を通常の削除に一度だけ含める（$actions）', ({ actions }) => {
    const card = makeCard({
      events: [
        {
          release: enums.ReleaseConditionType.Initial,
          effect_type: enums.EventEffectType.ParamBoost,
          param_value: 10,
          title: 'テスト',
        },
      ],
      p_item: {
        name: 'テスト',
        rarity: enums.PItemRarityType.SR,
        memory: enums.PItemMemoryType.Memorizable,
        actions,
      },
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.DeleteCount,
          trigger_key: enums.TriggerKeyType.DeleteCount,
          values: { '0': '8' },
        },
        {
          name_key: enums.AbilityNameKeyType.Delete,
          trigger_key: enums.TriggerKeyType.TroubleDelete,
          values: { '0': '5' },
        },
      ],
    })
    const expected = { [enums.ActionIdType.TroubleDelete]: 1, [enums.ActionIdType.Delete]: 1 }
    expect(getWasmAutoCounts(card)).toEqual(expected)
    expect(getProvidedActionsWasm(card)).toMatchObject(expected)
  })

  it('SSRサポート + アクティブスキル: SkillAcquire + ASkillAcquire + SsrCardAcquire の複合', () => {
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
          name_key: enums.AbilityNameKeyType.SkillAcquire,
          trigger_key: enums.TriggerKeyType.SkillAcquire,
          values: { '0': '5' },
        },
        {
          name_key: enums.AbilityNameKeyType.ASkillAcquire,
          trigger_key: enums.TriggerKeyType.ASkillAcquire,
          values: { '0': '5' },
        },
        {
          name_key: enums.AbilityNameKeyType.SsrCardAcquire,
          trigger_key: enums.TriggerKeyType.SsrCardAcquire,
          values: { '0': '5' },
        },
      ],
    })
    const bonus = getWasmAutoCounts(card)
    expect(bonus[enums.ActionIdType.SkillAcquire]).toBe(1)
    expect(bonus[enums.ActionIdType.ASkillAcquire]).toBe(1)
    expect(bonus[enums.ActionIdType.SsrCardAcquire]).toBe(1)
  })

  it('イベント強化 + Pアイテムチェンジの複合 → SkillEnhance +1, Change +1', () => {
    const card = makeCard({
      events: [
        {
          release: enums.ReleaseConditionType.Initial,
          effect_type: enums.EventEffectType.CardEnhance,
          title: 'テスト',
        },
      ],
      p_item: {
        name: 'テスト',
        rarity: enums.PItemRarityType.SR,
        memory: enums.PItemMemoryType.Memorizable,
        actions: [enums.PItemActionType.Change],
      },
      abilities: [
        {
          name_key: enums.AbilityNameKeyType.SkillEnhance,
          trigger_key: enums.TriggerKeyType.SkillEnhance,
          values: { '0': '5' },
        },
        {
          name_key: enums.AbilityNameKeyType.Change,
          trigger_key: enums.TriggerKeyType.Change,
          values: { '0': '5' },
        },
      ],
    })
    const bonus = getWasmAutoCounts(card)
    expect(bonus[enums.ActionIdType.SkillEnhance]).toBe(1)
    expect(bonus[enums.ActionIdType.Change]).toBe(1)
  })

  it('全サポートでWASMが自動加算するactionIdがActionCategoryに存在する', () => {
    const missingLabels: string[] = []
    const results = calculateCardParametersWasm(
      AllCards.map((card) => ({ card, uncap: enums.UncapType.Zero, actionCounts: emptyActionCounts })),
      zeroParameterBonusRows,
    )

    for (const [index, result] of results.entries()) {
      const card = AllCards[index]
      if (!card) continue
      for (const [actionId, count] of Object.entries(result.autoCounts)) {
        if (count > 0 && !getActionCategory(actionId as enums.ActionIdType)) {
          missingLabels.push(`${card.name}: ${actionId}`)
        }
      }
    }
    expect(missingLabels).toEqual([])
  })
})
