/**
 * Pアイテムが提供するアクションと発動回数のテスト。
 *
 * スケジュールに連動する無制限トリガーと、Pアイテム本文から抽出する獲得・削除を確認する。
 */
import { describe, expect, it } from 'vitest'

import * as data from '../../data'
import type { PItemEffect, SupportCard } from '../../types/card'
import * as enums from '../../types/enums'
import { getSelfAcquisitionBonus } from '../../utils/calculator/events'
import {
  getAdjustedProvidedActions,
  getPItemBodyActionCounts,
  getProvidedActions,
  resolvePItemFireCount,
} from '../../utils/supportSynergy'

function makeCard(
  effect: PItemEffect,
  actions: enums.PItemActionType[] = [enums.PItemActionType.PDrinkAcquire],
): SupportCard {
  return {
    name: 'テストPアイテム提供元',
    rarity: enums.RarityType.SR,
    plan: enums.PlanType.Free,
    type: enums.CardType.Vocal,
    parameter_type: enums.ParameterType.Vocal,
    source: enums.SourceType.Gacha,
    release_date: '2026/01/01',
    abilities: [],
    events: [],
    p_item: {
      name: 'テストPアイテム',
      rarity: enums.PItemRarityType.SR,
      memory: enums.PItemMemoryType.NonMemorizable,
      effect,
      actions,
    },
    skill_card: null,
  }
}

describe('supportSynergy', () => {
  it.each(['いたずらチャンス♪', '大切な思い出、またひとつ'])('%sの選択獲得と削除は種類別に調整できる', (name) => {
    const card = data.AllCards.find((entry) => entry.name === name)!
    const action = enums.ActionIdType
    expect(getProvidedActions(card)).toMatchObject({
      [action.SkillAcquire]: 2,
      [action.MSkillAcquire]: 0,
      [action.ASkillAcquire]: 0,
      [action.Delete]: 2,
      [action.MSkillDelete]: 0,
      [action.ASkillDelete]: 0,
    })
    expect(getAdjustedProvidedActions(card, {}, { [action.MSkillAcquire]: 1, [action.ASkillDelete]: 2 })).toMatchObject(
      {
        [action.SkillAcquire]: 2,
        [action.MSkillAcquire]: 1,
        [action.ASkillAcquire]: 0,
        [action.Delete]: 2,
        [action.MSkillDelete]: 0,
        [action.ASkillDelete]: 2,
      },
    )
    const withoutItem = getProvidedActions(card, { includePItem: false })
    expect(withoutItem[action.SkillAcquire]).toBeUndefined()
    expect(withoutItem[action.Delete]).toBeUndefined()
  })

  it('選択獲得のないPアイテムでも削除の内訳を合計とは独立して調整できる', () => {
    const card = makeCard(
      {
        trigger: { key: enums.EffectTemplateKeyType.ClassWorkEnd },
        body: [{ key: enums.EffectTemplateKeyType.SelectDelete }],
        limit: { key: enums.EffectTemplateKeyType.PerProduce, count: 2 },
      },
      [enums.PItemActionType.Delete],
    )
    const action = enums.ActionIdType
    const provided = getAdjustedProvidedActions(card, {}, { [action.MSkillDelete]: 1 })
    expect(provided).toMatchObject({
      [action.Delete]: 2,
      [action.MSkillDelete]: 1,
      [action.ASkillDelete]: 0,
    })
  })

  it('いたずらチャンス♪の削除を自身のアビリティへ二重加算しない', () => {
    const card = data.AllCards.find((entry) => entry.name === 'いたずらチャンス♪')!
    expect(getSelfAcquisitionBonus(card)[enums.ActionIdType.Delete]).toBe(2)
  })

  it('ランダムなRカード獲得には種類別の調整を追加しない', () => {
    const card = data.AllCards.find((entry) => entry.name === 'ゆるるんあくび顔')!
    const provided = getProvidedActions(card)
    expect(provided[enums.ActionIdType.SkillAcquire]).toBe(2)
    expect(provided[enums.ActionIdType.MSkillAcquire]).toBeUndefined()
    expect(provided[enums.ActionIdType.ASkillAcquire]).toBeUndefined()
  })

  it.each([
    [enums.EffectTemplateKeyType.SenseSkillAcquire, enums.ActionIdType.SenseSkillAcquire, 2],
    [enums.EffectTemplateKeyType.LogicSkillAcquire, enums.ActionIdType.LogicSkillAcquire, 2],
    [enums.EffectTemplateKeyType.AnomalySkillAcquire, enums.ActionIdType.AnomalySkillAcquire, 2],
    [enums.EffectTemplateKeyType.SpLessonEnd, enums.ActionIdType.SpLesson, 3],
    [enums.EffectTemplateKeyType.SpLesson20, enums.ActionIdType.SpLesson20, 2],
    [enums.EffectTemplateKeyType.OutingEnd, enums.ActionIdType.Outing, 2],
    [enums.EffectTemplateKeyType.ClassWorkEnd, enums.ActionIdType.ClassWork, 4],
    [enums.EffectTemplateKeyType.ConsultSelection, enums.ActionIdType.Consult, 5],
    [enums.EffectTemplateKeyType.SpecialTrainingStart, enums.ActionIdType.SpecialTraining, 6],
  ] as const)('%sをスケジュール回数へ変換する', (triggerKey, actionId, count) => {
    const card = makeCard({
      trigger: { key: triggerKey },
      body: [{ key: enums.EffectTemplateKeyType.RandomPdrinkCount, count: 1 }],
    })

    const provided = getProvidedActions(card, { actionCounts: { [actionId]: count } })

    expect(provided[enums.ActionIdType.PDrinkAcquire]).toBe(count)
  })

  it.each([
    [enums.EffectKeywordType.Vitality, enums.ActionIdType.VitalityCardAcquire],
    [enums.EffectKeywordType.GoodCondition, enums.ActionIdType.GoodConditionCardAcquire],
    [enums.EffectKeywordType.Concentration, enums.ActionIdType.ConcentrationCardAcquire],
    [enums.EffectKeywordType.GoodImpression, enums.ActionIdType.GoodImpressionCardAcquire],
    [enums.EffectKeywordType.Motivation, enums.ActionIdType.MotivationCardAcquire],
    [enums.EffectKeywordType.Aggressive, enums.ActionIdType.AggressiveCardAcquire],
    [enums.EffectKeywordType.Reserve, enums.ActionIdType.ReserveCardAcquire],
    [enums.EffectKeywordType.FullPower, enums.ActionIdType.FullPowerCardAcquire],
  ] as const)('%sのスキルカード獲得時に対応する獲得回数を使う', (keyword, actionId) => {
    const card = makeCard({
      trigger: {
        key: enums.EffectTemplateKeyType.KeywordCardAcquire,
        keyword,
      },
      body: [{ key: enums.EffectTemplateKeyType.RandomPdrinkCount, count: 1 }],
    })

    const provided = getProvidedActions(card, {
      actionCounts: { [actionId]: 4 },
    })

    expect(provided[enums.ActionIdType.PDrinkAcquire]).toBe(4)
  })

  it('Pアイテム本文から獲得・削除アクションを抽出する', () => {
    const counts = getPItemBodyActionCounts({
      trigger: { key: enums.EffectTemplateKeyType.LessonStart },
      body: [
        { key: enums.EffectTemplateKeyType.GenerateCard, count: 2 },
        { key: enums.EffectTemplateKeyType.RandomSkillCardRAcquire },
        { key: enums.EffectTemplateKeyType.AcquirePdrinkPp },
        { key: enums.EffectTemplateKeyType.SelectDeleteAcquireMentalCard },
        { key: enums.EffectTemplateKeyType.SelectSkillCardRAcquire },
      ],
    })

    expect(counts).toEqual({
      [enums.ActionIdType.SkillAcquire]: 5,
      [enums.ActionIdType.MSkillAcquire]: 1,
      [enums.ActionIdType.PDrinkAcquire]: 1,
      [enums.ActionIdType.Delete]: 1,
    })
  })

  it('Pドリンク獲得本文をPアイテム獲得として数えない', () => {
    const card = makeCard(
      {
        trigger: { key: enums.EffectTemplateKeyType.ClassWorkEnd },
        body: [{ key: enums.EffectTemplateKeyType.AcquirePdrinkPp }],
        limit: { key: enums.EffectTemplateKeyType.PerProduce, count: 2 },
      },
      [],
    )

    const provided = getProvidedActions(card)

    expect(provided[enums.ActionIdType.PDrinkAcquire]).toBe(2)
    expect(provided[enums.ActionIdType.PItemAcquire]).toBeUndefined()
  })

  it('みんなも読んでみてっ！のイベント強化に過激め？チョイスのランダム強化を最大2回加える', () => {
    const card = data.AllCards.find((entry) => entry.name === 'みんなも読んでみてっ！')!
    const action = enums.ActionIdType
    for (const acquired of [0, 1, 2, 3]) {
      const provided = getProvidedActions(card, { actionCounts: { [action.SkillAcquire]: acquired } })
      expect(provided[action.SkillEnhance]).toBe(1 + Math.min(acquired, 2))
    }
  })

  it('ユーザー定義の強化内訳もイベント1回とVoレッスンごとの強化2回の合計に追従する', () => {
    const action = enums.ActionIdType
    const card = makeCard(
      {
        trigger: { key: enums.EffectTemplateKeyType.ParamLessonEnd, param: enums.ParameterType.Vocal },
        body: [],
        limit: { key: enums.EffectTemplateKeyType.PerProduce, count: 3 },
      },
      [],
    )
    card.events = [
      { release: enums.ReleaseConditionType.Lv40, effect_type: enums.EventEffectType.CardEnhance, title: '' },
    ]
    card.p_item!.provided_action_ids = { [action.SkillEnhance]: 2 }
    const custom = { [action.MSkillEnhance]: 7, [action.ASkillEnhance]: 7 }
    for (const [lessons, expected] of [
      [4, 7],
      [2, 5],
      [1, 3],
      [0, 1],
      [3, 7],
    ]) {
      const options = { actionCounts: { [action.LessonVo]: lessons } }
      expect(getAdjustedProvidedActions(card, options, custom)).toMatchObject({
        [action.SkillEnhance]: expected,
        [action.MSkillEnhance]: expected,
        [action.ASkillEnhance]: expected,
      })
    }
  })

  it('ユーザー定義Pアイテムのレッスンごとの回数制限を反映する', () => {
    const card = makeCard(
      {
        trigger: { key: enums.EffectTemplateKeyType.LessonStart },
        body: [],
        limit: { key: enums.EffectTemplateKeyType.PerLesson, count: 2 },
      },
      [],
    )
    card.p_item!.provided_action_ids = { [enums.ActionIdType.SkillAcquire]: 1 }

    const provided = getProvidedActions(card, {
      actionCounts: { [enums.ActionIdType.Lesson]: 5 },
    })

    expect(provided[enums.ActionIdType.SkillAcquire]).toBe(10)
  })

  it('トラブル削除をスキルカード削除の合計へ一度だけ加える', () => {
    const card = makeCard(
      {
        trigger: { key: enums.EffectTemplateKeyType.LessonStart },
        body: [],
      },
      [],
    )
    card.p_item!.provided_action_ids = {
      [enums.ActionIdType.Delete]: 1,
      [enums.ActionIdType.MSkillDelete]: 2,
      [enums.ActionIdType.ASkillDelete]: 3,
      [enums.ActionIdType.TroubleDelete]: 4,
    }

    const provided = getProvidedActions(card)

    expect(provided[enums.ActionIdType.Delete]).toBe(10)
  })

  it.each([
    [0, 0],
    [1, 1],
    [2, 2],
    [5, 2],
  ])('DaSPが%d回のとき好き放題アレンジ♪は%d回発動する', (lessons, count) => {
    const card = data.AllCards.find((entry) => entry.name === 'いたずらチャンス♪')!
    const action = enums.ActionIdType
    const actionCounts = { [action.SpLessonDa]: lessons }
    const provided = getAdjustedProvidedActions(card, { actionCounts }, { [action.MSkillAcquire]: 2 })
    expect(provided[action.SkillAcquire]).toBe(count)
    expect(provided[action.MSkillAcquire]).toBe(count)
    expect(provided[action.Delete]).toBe(count)
    expect(getSelfAcquisitionBonus(card, actionCounts)[action.Delete]).toBe(count)
    const drink = data.AllCards.find((entry) => entry.name === 'ふわふわでワクワク')!
    expect(getProvidedActions(drink, { actionCounts })[action.PDrinkAcquire]).toBe(lessons * 2)
  })

  it('Pアイテムの手動発動回数で内訳を制限しても保存値と別イベントの回数を維持する', () => {
    const card = data.AllCards.find((entry) => entry.name === 'いたずらチャンス♪')!
    const action = enums.ActionIdType
    const actionCounts = { [action.SpLessonDa]: 2 }
    const custom = { [action.MSkillAcquire]: 2, [action.ASkillDelete]: 2, [action.MSkillEnhance]: 1 }
    for (const count of [2, 1, 0, 2]) {
      const pItemCount = { [action.SpLessonDa]: count }
      const provided = getAdjustedProvidedActions(card, { actionCounts, pItemCount }, custom)
      expect(provided[action.MSkillAcquire]).toBe(count)
      expect(provided[action.ASkillDelete]).toBe(count)
      expect(provided[action.MSkillEnhance]).toBe(1)
      expect(getSelfAcquisitionBonus(card, actionCounts, pItemCount)[action.Delete]).toBe(count)
    }
  })

  it('制限のないPアイテムは対応するスケジュール回数を使う', () => {
    const effect: PItemEffect = {
      trigger: { key: enums.EffectTemplateKeyType.OutingEnd },
      body: [],
    }

    expect(resolvePItemFireCount(effect, { [enums.ActionIdType.Outing]: 5 })).toBe(5)
  })

  it('Pアイテム本文の個数と発動回数を掛け合わせて提供アクション数を求める', () => {
    const card = makeCard({
      trigger: { key: enums.EffectTemplateKeyType.LessonStart },
      body: [{ key: enums.EffectTemplateKeyType.GenerateCard, count: 2 }],
      limit: { key: enums.EffectTemplateKeyType.PerLesson, count: 3 },
    })

    const provided = getProvidedActions(card, {
      actionCounts: { [enums.ActionIdType.Lesson]: 4 },
    })

    expect(provided[enums.ActionIdType.SkillAcquire]).toBe(24)
  })
})
