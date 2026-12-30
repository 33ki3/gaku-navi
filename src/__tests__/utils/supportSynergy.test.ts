/**
 * Pアイテムが提供するアクションと発動回数のテスト。
 *
 * スケジュールに連動する無制限トリガーと、Pアイテム本文から抽出する獲得・削除を確認する。
 */
import { describe, expect, it } from 'vitest'

import * as data from '../../data'
import type { PItemEffect, SupportCard } from '../../types/card'
import * as enums from '../../types/enums'
import {
  calculatePItemEffectWasm,
  getProvidedActionDetailsWasm,
  getProvidedActionsWasm,
} from '../../utils/calculator/cardScoringWasm'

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

describe('Rust/WASMの提供アクション計算', () => {
  it.each(['いたずらチャンス♪', '大切な思い出、またひとつ'])('%sの選択獲得と削除は内訳を初期値0で提供する', (name) => {
    const card = data.AllCards.find((c) => c.name === name)!
    const action = enums.ActionIdType
    expect(getProvidedActionsWasm(card)).toMatchObject({
      [action.SkillAcquire]: 2,
      [action.MSkillAcquire]: 0,
      [action.ASkillAcquire]: 0,
      [action.Delete]: 2,
      [action.MSkillDelete]: 0,
      [action.ASkillDelete]: 0,
    })
  })

  it('自動カウントの既定値は呼び出し側の変更や条件付きの計算と混ざらない', () => {
    const source = data.AllCards.find((c) => c.name === 'いたずらチャンス♪')!
    const card = { ...source }
    const action = enums.ActionIdType.Delete
    const first = getProvidedActionsWasm(card)
    expect(first[action]).toBe(2)
    first[action] = 0

    expect(getProvidedActionsWasm(card, { includePItem: false })[action]).toBeUndefined()
    expect(getProvidedActionsWasm({ ...card, p_item: null })[action]).toBeUndefined()
    expect(getProvidedActionsWasm(card)[action]).toBe(2)
  })

  it('居眠り注意！はランダム獲得なので種類別の欄を追加しない', () => {
    const card = data.AllCards.find((c) => c.p_item?.name === '居眠り注意！')!
    const action = enums.ActionIdType
    const provided = getProvidedActionsWasm(card, { actionCounts: { [action.Consult]: 1 } })
    expect(provided[action.SkillAcquire]).toBe(1)
    expect(provided[action.MSkillAcquire]).toBeUndefined()
    expect(provided[action.ASkillAcquire]).toBeUndefined()
  })

  it('Pアイテム由来の強化とイベントの強化を合算した回数で内訳を制限する', () => {
    const card = makeCard(
      {
        trigger: { key: enums.EffectTemplateKeyType.ParamLessonEnd, param: enums.ParameterType.Vocal },
        body: [],
        limit: { key: enums.EffectTemplateKeyType.PerProduce, count: 3 },
      },
      [],
    )
    const action = enums.ActionIdType
    card.events = [
      { release: enums.ReleaseConditionType.Lv40, effect_type: enums.EventEffectType.CardEnhance, title: '' },
    ]
    card.p_item!.provided_action_ids = { [action.SkillEnhance]: 2 }
    for (const count of [3, 1, 0, 3]) {
      const { provided, limits } = getProvidedActionDetailsWasm(card, { actionCounts: { [action.LessonVo]: count } })
      const expected = 1 + 2 * count
      expect(provided[action.SkillEnhance]).toBe(expected)
      expect(limits).toMatchObject({
        [action.SkillEnhance]: expected,
        [action.MSkillEnhance]: expected,
        [action.ASkillEnhance]: expected,
      })
    }
  })

  it('過激め？チョイスの強化はイベント分を含めて最大3回', () => {
    const card = data.AllCards.find((c) => c.name === 'みんなも読んでみてっ！')!
    const action = enums.ActionIdType
    for (const count of [0, 1, 2, 3])
      expect(
        getProvidedActionsWasm(card, { actionCounts: { [action.SkillAcquire]: count } })[action.SkillEnhance],
      ).toBe(1 + Math.min(count, 2))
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

    const provided = getProvidedActionsWasm(card, { actionCounts: { [actionId]: count } })

    expect(provided[enums.ActionIdType.PDrinkAcquire]).toBe(count)
  })

  it('キーワード系スキルカード獲得トリガーを対応する獲得回数へ変換する', () => {
    const card = makeCard({
      trigger: {
        key: enums.EffectTemplateKeyType.KeywordCardAcquire,
        keyword: enums.EffectKeywordType.Reserve,
      },
      body: [{ key: enums.EffectTemplateKeyType.RandomPdrinkCount, count: 1 }],
    })

    const provided = getProvidedActionsWasm(card, {
      actionCounts: { [enums.ActionIdType.ReserveCardAcquire]: 4 },
    })

    expect(provided[enums.ActionIdType.PDrinkAcquire]).toBe(4)
  })

  it('Pアイテム本文から獲得・削除アクションを抽出する', () => {
    const counts = calculatePItemEffectWasm({
      trigger: { key: enums.EffectTemplateKeyType.LessonStart },
      body: [
        { key: enums.EffectTemplateKeyType.GenerateCard, count: 2 },
        { key: enums.EffectTemplateKeyType.RandomSkillCardRAcquire },
        { key: enums.EffectTemplateKeyType.AcquirePdrinkPp },
        { key: enums.EffectTemplateKeyType.SelectDeleteAcquireMentalCard },
        { key: enums.EffectTemplateKeyType.SelectSkillCardRAcquire },
      ],
    }).bodyActionCounts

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

    const provided = getProvidedActionsWasm(card)

    expect(provided[enums.ActionIdType.PDrinkAcquire]).toBe(2)
    expect(provided[enums.ActionIdType.PItemAcquire]).toBeUndefined()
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

    const provided = getProvidedActionsWasm(card, {
      actionCounts: { [enums.ActionIdType.Lesson]: 5 },
    })

    expect(provided[enums.ActionIdType.SkillAcquire]).toBe(10)
  })

  it.each([
    [enums.ActionIdType.MSkillDelete, enums.ActionIdType.Delete],
    [enums.ActionIdType.ASkillDelete, enums.ActionIdType.Delete],
    [enums.ActionIdType.TroubleDelete, enums.ActionIdType.Delete],
    [enums.ActionIdType.MSkillEnhance, enums.ActionIdType.SkillEnhance],
    [enums.ActionIdType.ASkillEnhance, enums.ActionIdType.SkillEnhance],
    [enums.ActionIdType.MSkillAcquire, enums.ActionIdType.SkillAcquire],
    [enums.ActionIdType.ASkillAcquire, enums.ActionIdType.SkillAcquire],
  ] as const)('追加したPアイテムの発動時効果 %s は汎用の %s にも1回含める', (action, total) => {
    const card = makeCard({ trigger: { key: enums.EffectTemplateKeyType.LessonStart }, body: [] }, [])
    card.p_item!.provided_action_ids = { [action]: 1 }
    expect(getProvidedActionsWasm(card)).toEqual({ [action]: 1, [total]: 1 })
  })

  it('Pアイテムに別々に登録した削除・メンタル削除・アクティブ削除・トラブル削除を合算する', () => {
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

    const provided = getProvidedActionsWasm(card)

    expect(provided[enums.ActionIdType.Delete]).toBe(10)
  })

  it('プロデュース全体の回数制限はスケジュール回数をさらに掛けない', () => {
    const effect: PItemEffect = {
      trigger: { key: enums.EffectTemplateKeyType.OutingEnd },
      body: [],
      limit: { key: enums.EffectTemplateKeyType.PerProduce, count: 2 },
    }

    expect(calculatePItemEffectWasm(effect, { [enums.ActionIdType.Outing]: 5 }).fireCount).toBe(2)
  })

  it('制限のないPアイテムは対応するスケジュール回数を使う', () => {
    const effect: PItemEffect = {
      trigger: { key: enums.EffectTemplateKeyType.OutingEnd },
      body: [],
    }

    expect(calculatePItemEffectWasm(effect, { [enums.ActionIdType.Outing]: 5 }).fireCount).toBe(5)
  })

  it('Pアイテム本文の個数と発動回数を掛け合わせて提供アクション数を求める', () => {
    const card = makeCard({
      trigger: { key: enums.EffectTemplateKeyType.LessonStart },
      body: [{ key: enums.EffectTemplateKeyType.GenerateCard, count: 2 }],
      limit: { key: enums.EffectTemplateKeyType.PerLesson, count: 3 },
    })

    const provided = getProvidedActionsWasm(card, {
      actionCounts: { [enums.ActionIdType.Lesson]: 4 },
    })

    expect(provided[enums.ActionIdType.SkillAcquire]).toBe(24)
  })
})
