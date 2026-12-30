/** 省略形のカードマスタ、回帰比較、保存済みのサポート追加の境界を確認する */
import { describe, expect, it } from 'vitest'
import { restoreCardDefinitions } from '../../data/card/cardAsset'
import { AllCards, inflateCards } from '../../data/card/cards'
import rawCards from '../../data/json/cards.json'
import * as enums from '../../types/enums'
import { deriveAbilityConfig } from '../../utils/abilityDeriver'

describe('カードマスタの復元', () => {
  it('空の凸別値を省き、一部の凸数だけ指定した場合も明示値を優先する', () => {
    for (const card of rawCards) {
      for (const slot of card.abilities) {
        if ('values' in slot && slot.values !== undefined) expect(Object.keys(slot.values)).not.toHaveLength(0)
      }
    }
    const card = AllCards.find(({ name }) => name === '次はボクの番や！')
    expect(card?.abilities[1].values).toStrictEqual({ '4': '28' })
  })

  it('画面用の全項目を持つ従来のカード配列もそのまま復元できる', () => {
    expect(inflateCards(AllCards)).toStrictEqual(AllCards)
  })

  it('回帰比較では省略と明示を同一視し、個別に設定された凸別値は区別する', () => {
    const restored = restoreCardDefinitions(rawCards)
    expect(restoreCardDefinitions(restored)).toStrictEqual(restored)
    expect(restored[0].abilities[0].values).toStrictEqual({})
    const changed = { ...restored[0].abilities[0], values: { '4': '99' } }
    const [actual] = restoreCardDefinitions([{ ...rawCards[0], abilities: [changed] }])
    expect(actual.abilities[0].values).toStrictEqual({ '4': '99' })
  })

  it('同じアビリティを持つ場合も凸別値・対象パラメータ・イベントをカードごとに決める', () => {
    const ability = { name_key: enums.AbilityNameKeyType.InitialStat }
    const card = { ...rawCards[0], abilities: [ability], events: [{}] }
    const [first, second] = inflateCards([
      { ...card, type: enums.CardType.Dance },
      { ...card, type: enums.CardType.Vocal },
    ])
    expect(first.abilities[0].trigger_key).toBe(enums.TriggerKeyType.DaInitialStat)
    expect(second.abilities[0].trigger_key).toBe(enums.TriggerKeyType.VoInitialStat)
    expect(first.abilities[0].values).not.toBe(second.abilities[0].values)
    expect(first.events[0]).toStrictEqual({
      title: '',
      release: enums.ReleaseConditionType.Initial,
      effect_type: enums.EventEffectType.ParamBoost,
      param_type: enums.ParameterType.Dance,
      param_value: 10,
    })
    expect(second.events[0].param_type).toBe(enums.ParameterType.Vocal)
  })

  it('入手先や能力から補うフラグより明示したfalse・回数・対象・トリガーを優先する', () => {
    const card = {
      ...rawCards[0],
      rarity: enums.RarityType.SSR,
      source: enums.SourceType.Event,
      abilities: [{ name_key: enums.AbilityNameKeyType.EventBoost }],
      events: [{ effect_type: enums.EventEffectType.HpRecovery, param_value: 7 }],
    }
    const override = {
      ...card.abilities[0],
      trigger_key: enums.TriggerKeyType.DaLessonEnd,
      parameter_type: enums.ParameterType.Dance,
      max_count: 2,
      is_event_boost: false,
    }
    const [first, second] = inflateCards([{ ...card, is_event_source: false, abilities: [override] }, card])
    expect(first.is_event_source).toBe(false)
    expect(first.abilities[0]).toMatchObject(override)
    expect(second.is_event_source).toBe(true)
    expect(second.abilities[0].is_event_boost).toBe(true)
    expect(second.events[0]).toMatchObject(card.events[0])
  })

  it('個別に指定されたアシストの能力だけカードと異なるパラメータを使う', () => {
    const card = AllCards.find(({ name }) => name === '私たちも成長していくぞ！')
    expect(card?.parameter_type).toBe(enums.ParameterType.Vocal)
    expect(card?.abilities[1].parameter_type).toBe(enums.ParameterType.Visual)
    expect(card?.abilities[4].parameter_type).toBe(enums.ParameterType.Dance)
    expect(card?.abilities[5]).toMatchObject({ is_event_boost: true, is_percentage: true })
  })

  it('対象パラメータや獲得物が不明な場合は別の効果として扱わない', () => {
    const card = { ...rawCards[0], type: enums.CardType.Assist }
    expect(() => inflateCards([card])).toThrow('Missing parameter_type')
    expect(() => inflateCards([{ ...rawCards[0], rarity: enums.RarityType.SSR, events: [{}] }])).toThrow(
      'Missing event data',
    )
  })

  it('カードマスタ固有の計算フラグをサポート追加の出力に混ぜない', () => {
    const key = enums.AbilityNameKeyType.SpLessonRate
    const config = deriveAbilityConfig(key, enums.ParameterType.Vocal)
    expect(config).toStrictEqual({ trigger_key: enums.TriggerKeyType.VoSpLessonRate })
    const [card] = inflateCards([{ ...rawCards[0], type: enums.CardType.Vocal, abilities: [{ name_key: key }] }])
    expect(card.abilities[0]).toMatchObject({ ...config, is_percentage: true, skip_calculation: true })
  })

  it('どのアビリティと対象パラメータの組でも定義済みの発動条件になる', () => {
    const triggers = new Set(Object.values(enums.TriggerKeyType))
    for (const name of Object.values(enums.AbilityNameKeyType)) {
      for (const parameter of Object.values(enums.ParameterType)) {
        expect(triggers.has(deriveAbilityConfig(name, parameter).trigger_key)).toBe(true)
      }
    }
  })
})
