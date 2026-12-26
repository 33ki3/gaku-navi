/**
 * 最適編成のテスト
 *
 * パラメータボーナスの二重計算防止、サポート間連携計算、最適性検証を行う。
 */
import { describe, expect, it } from 'vitest'
import * as constant from '../../constant'
import { AllCards, TriggerActionMap, getScheduleData } from '../../data'
import * as scoreData from '../../data/score'
import { resolveParamCap } from '../../data/score/paramCap'
import type { ScoreSettings, SupportCard } from '../../types/card'
import * as enums from '../../types/enums'
import type { UnitSimulatorSettings } from '../../types/unit'
import { calculateCardParameter } from '../../utils/calculator/calculateCard'
import { getSelfAcquisitionBonus } from '../../utils/calculator/events'
import { mergeScheduleCounts } from '../../utils/scoreSettings'
import { computeUnitSupportSynergy, getProvidedActions } from '../../utils/supportSynergy'
import { evaluateManualUnit, exhaustiveOptimizeAsync } from '../../utils/unitSimulator'
import { createTestCardByName } from '../fixtures/cards'

const cardByName = createTestCardByName()

/** デフォルトのスコア設定を作る */
function makeScoreSettings(overrides: Partial<ScoreSettings> = {}): ScoreSettings {
  return {
    name: 'test',
    scenario: enums.ScenarioType.Hajime,
    difficulty: enums.DifficultyType.Regular,
    useFixedUncap: true,
    scheduleSelections: {},
    useScheduleLimits: false,
    includeSelfTrigger: true,
    includePItem: true,
    parameterBonusBase: { vocal: 0, dance: 0, visual: 0 },
    actionCounts: {},
    useCustomMode: false,
    customParamBonusRows: [{ vocal: 0, dance: 0, visual: 0 }],
    customClassBonus: { vocal: 0, dance: 0, visual: 0 },
    customNonBonusGain: { vocal: 0, dance: 0, visual: 0 },
    hifExamRatios: [
      { vocal: 0, dance: 0, visual: 0 },
      { vocal: 0, dance: 0, visual: 0 },
      { vocal: 0, dance: 0, visual: 0 },
    ],
    hifLessonSplitSub: true,
    ...overrides,
  }
}

/** デフォルトのシミュレーター設定を作る */
function makeSimulatorSettings(
  cardNames: string[],
  overrides: Partial<UnitSimulatorSettings> = {},
): UnitSimulatorSettings {
  return {
    plan: enums.PlanType.Anomaly,
    allowedTypes: [],
    spConstraint: { vocal: 0, dance: 0, visual: 0 },
    typeCountMin: {
      [enums.ParameterType.Vocal]: constant.TYPE_COUNT_MIN_DEFAULT,
      [enums.ParameterType.Dance]: constant.TYPE_COUNT_MIN_DEFAULT,
      [enums.ParameterType.Visual]: constant.TYPE_COUNT_MIN_DEFAULT,
    },
    typeCountMax: {
      [enums.ParameterType.Vocal]: constant.TYPE_COUNT_MAX_DEFAULT,
      [enums.ParameterType.Dance]: constant.TYPE_COUNT_MAX_DEFAULT,
      [enums.ParameterType.Visual]: constant.TYPE_COUNT_MAX_DEFAULT,
    },
    paramBonusPercent: { vocal: 0, dance: 0, visual: 0 },
    rentalCardName: null,
    lockedCards: [],
    selectedCards: cardNames,
    excludedCardNames: [],
    initialParams: { vocal: 0, dance: 0, visual: 0 },
    ...overrides,
  }
}

describe('最適編成', () => {
  it('美鈴からの贈り物のメンタル強化は保存値を維持しながらVoのSP回数に追従する', () => {
    const provider = '今はあえて、背を向けて'
    const selectedCards = [provider, 'ピューとシューの二重奏', 'ほっとけないクラスメイト']
    const action = enums.ActionIdType
    const selfTrigger = { [action.MSkillEnhance]: 2, [action.SkillEnhance]: 5 }
    for (const count of [2, 1, 0, 2]) {
      const result = evaluateManualUnit({
        settings: makeSimulatorSettings(selectedCards),
        scoreSettings: makeScoreSettings({ actionCounts: { [action.SpLessonVo]: count } }),
        cardCountCustom: { [provider]: { selfTrigger } },
        cardUncaps: {},
        excludedCardNames: [],
        allCards: AllCards,
        cardByName,
      })
      expect(result?.members[0].result.autoCounts[action.SpLessonVo]).toBe(count)
      expect(result?.members[1].supportSynergyDetail[enums.TriggerKeyType.MSkillEnhance] ?? 0).toBe(count)
      expect(result?.members[2].supportSynergyDetail[enums.TriggerKeyType.SkillEnhance] ?? 0).toBe(count)
    }
  })

  it('カスタム行の丸めが単体・手動編成・最適編成で一致する', async () => {
    const cards: SupportCard[] = Array.from({ length: 6 }, (_, index) => ({
      ...AllCards[0],
      name: `丸め確認${index}`,
      type: enums.CardType.Vocal,
      parameter_type: enums.ParameterType.Vocal,
      plan: enums.PlanType.Free,
      events: [],
      p_item: null,
      skill_card: null,
      abilities:
        index === 0
          ? [
              {
                name_key: enums.AbilityNameKeyType.ParameterBonus,
                trigger_key: enums.TriggerKeyType.VoParameterBonus,
                values: { '4': '10%' },
                is_parameter_bonus: true,
                is_percentage: true,
                parameter_type: enums.ParameterType.Vocal,
              },
            ]
          : [],
    }))
    const scoreSettings = makeScoreSettings({
      scenario: enums.ScenarioType.Custom,
      difficulty: enums.DifficultyType.None,
      useCustomMode: true,
      customParamBonusRows: [
        { vocal: 15, dance: 0, visual: 0 },
        { vocal: 15, dance: 0, visual: 0 },
      ],
      parameterBonusBase: { vocal: 30, dance: 0, visual: 0 },
    })
    const settings = makeSimulatorSettings(
      cards.map((card) => card.name),
      {
        allowedTypes: [enums.CardType.Vocal],
        typeCountMax: { vocal: 6, dance: 6, visual: 6 },
        rentalCardName: cards[5].name,
        lockedCards: [cards[5].name],
      },
    )
    const input = {
      settings,
      scoreSettings,
      cardUncaps: {},
      allCards: cards,
      excludedCardNames: [],
      cardByName: new Map(cards.map((card) => [card.name, card])),
    }
    const single = calculateCardParameter(cards[0], enums.UncapType.Four, {}, {}, scoreSettings.customParamBonusRows)
    expect(single.parameterBonus).toBe(2)
    const manual = evaluateManualUnit(input)
    const optimized = await exhaustiveOptimizeAsync(
      input,
      () => undefined,
      () => false,
    )
    expect(manual?.parameterBonus).toEqual({ vocal: 2, dance: 0, visual: 0 })
    expect(manual?.totalScore).toBe(32)
    expect(optimized?.parameterBonus).toEqual(manual?.parameterBonus)
    expect(optimized?.totalScore).toBe(manual?.totalScore)
  })

  describe('パラメータ上限値', () => {
    it('通常シナリオではoverrideを無視してシナリオ既定値を使う', () => {
      expect(resolveParamCap(enums.ScenarioType.Hajime, enums.DifficultyType.Legend, 3200)).toBe(3000)
    })

    it('カスタムシナリオではoverride未設定時に3200を使う', () => {
      expect(resolveParamCap(enums.ScenarioType.Custom, enums.DifficultyType.None, null)).toBe(3200)
    })
  })

  describe('パラメータボーナス二重計算防止', () => {
    it('パラボ持ちサポートの totalScore がサポート個別パラボとユニットパラボで二重計算されない', () => {
      // パラメータボーナスを持つサポートを使用する
      const cards = AllCards.filter((c) => c.plan === enums.PlanType.Anomaly || c.plan === enums.PlanType.Free)
      const paramBonusCard = cards.find((c) => c.abilities.some((a) => a.is_parameter_bonus))
      if (!paramBonusCard) return // パラボ持ちサポートがなければスキップ

      const scoreSettings = makeScoreSettings({
        parameterBonusBase: { vocal: 1000, dance: 1000, visual: 1000 },
      })
      const builderSettings = makeSimulatorSettings([paramBonusCard.name], {
        paramBonusPercent: { vocal: 0, dance: 0, visual: 0 },
      })

      const result = evaluateManualUnit({
        settings: builderSettings,
        scoreSettings,
        cardUncaps: {},
        excludedCardNames: [],
        allCards: AllCards,
        cardByName,
      })

      if (!result) return

      // サポート個別の計算
      if (scoreSettings.difficulty === null) {
        throw new Error('テスト前提エラー: difficulty が null です')
      }
      const schedule = getScheduleData(scoreSettings.scenario, scoreSettings.difficulty)
      const effectiveCounts = mergeScheduleCounts(scoreSettings, schedule)
      const cardResult = calculateCardParameter(
        paramBonusCard,
        enums.UncapType.Four,
        effectiveCounts,
        {},
        [scoreSettings.parameterBonusBase],
        scoreSettings.includeSelfTrigger,
        scoreSettings.includePItem,
      )

      // サポート個別のパラボ
      const cardParamBonus = cardResult.parameterBonus
      // ユニット結果のパラボ（1枚なので同じ%）
      const unitParamBonus = result.parameterBonus.vocal + result.parameterBonus.dance + result.parameterBonus.visual

      // 1枚ユニットなので: totalScore = (totalIncrease - cardParamBonus) + supportSynergy + unitParamBonus
      // もし二重計算されていたら totalScore = totalIncrease + unitParamBonus になる
      const member = result.members[0]
      const expectedTotal =
        member.result.totalIncrease - member.result.parameterBonus + member.supportSynergy + unitParamBonus

      expect(result.totalScore).toBe(expectedTotal)

      // 二重計算されていないことの確認: totalScore ≠ totalIncrease + unitParamBonus
      if (cardParamBonus > 0) {
        const doubleCountedTotal = member.result.totalIncrease + member.supportSynergy + unitParamBonus
        expect(result.totalScore).not.toBe(doubleCountedTotal)
      }
    })

    it('パラボなしサポートの場合 totalScore = totalIncrease + supportSynergy', () => {
      // パラボを持たないサポート（bonusBase = 0 なので結果的にパラボ = 0）
      const cards = AllCards.filter((c) => c.plan === enums.PlanType.Anomaly || c.plan === enums.PlanType.Free)
      const noParamCard = cards.find((c) => !c.abilities.some((a) => a.is_parameter_bonus))
      if (!noParamCard) return

      const scoreSettings = makeScoreSettings({
        parameterBonusBase: { vocal: 0, dance: 0, visual: 0 },
      })
      const builderSettings = makeSimulatorSettings([noParamCard.name])

      const result = evaluateManualUnit({
        settings: builderSettings,
        scoreSettings,
        cardUncaps: {},
        excludedCardNames: [],
        allCards: AllCards,
        cardByName,
      })

      if (!result) return

      const member = result.members[0]
      expect(result.totalScore).toBe(member.result.totalIncrease + member.supportSynergy)
    })

    it('カスタムモードではパラボ対象上昇と対象外上昇が合計値に加算される', () => {
      const card = AllCards.find(
        (c) =>
          (c.plan === enums.PlanType.Anomaly || c.plan === enums.PlanType.Free) &&
          !c.abilities.some((a) => a.is_parameter_bonus),
      )
      if (!card) return

      const baseSettings = makeScoreSettings({
        scenario: enums.ScenarioType.Custom,
        useCustomMode: true,
        parameterBonusBase: { vocal: 0, dance: 0, visual: 0 },
        customParamBonusRows: [{ vocal: 0, dance: 0, visual: 0 }],
        customClassBonus: { vocal: 0, dance: 0, visual: 0 },
        customNonBonusGain: { vocal: 0, dance: 0, visual: 0 },
      })
      const customSettings = makeScoreSettings({
        scenario: enums.ScenarioType.Custom,
        useCustomMode: true,
        parameterBonusBase: { vocal: 10, dance: 20, visual: 30 },
        customParamBonusRows: [{ vocal: 10, dance: 20, visual: 30 }],
        customClassBonus: { vocal: 1, dance: 2, visual: 3 },
        customNonBonusGain: { vocal: 4, dance: 5, visual: 6 },
      })
      const builderSettings = makeSimulatorSettings([card.name])

      const baseResult = evaluateManualUnit({
        settings: builderSettings,
        scoreSettings: baseSettings,
        cardUncaps: {},
        excludedCardNames: [],
        allCards: AllCards,
        cardByName,
      })
      const customResult = evaluateManualUnit({
        settings: builderSettings,
        scoreSettings: customSettings,
        cardUncaps: {},
        excludedCardNames: [],
        allCards: AllCards,
        cardByName,
      })

      if (!baseResult || !customResult) return

      expect(customResult.totalScore - baseResult.totalScore).toBe(81)
    })

    it('通常モードでは授業上昇量がサポート外パラメータに加算される', () => {
      const card = AllCards.find(
        (c) =>
          (c.plan === enums.PlanType.Anomaly || c.plan === enums.PlanType.Free) &&
          !c.abilities.some((a) => a.is_parameter_bonus),
      )
      if (!card) return

      const baseSettings = makeScoreSettings({
        scenario: enums.ScenarioType.Hif,
        difficulty: enums.DifficultyType.None,
        useCustomMode: false,
        scheduleSelections: {},
        parameterBonusBase: { vocal: 0, dance: 0, visual: 0 },
      })
      const classVoSettings = makeScoreSettings({
        scenario: enums.ScenarioType.Hif,
        difficulty: enums.DifficultyType.None,
        useCustomMode: false,
        scheduleSelections: { 3: enums.ActivityIdType.ClassVo },
        parameterBonusBase: { vocal: 0, dance: 0, visual: 0 },
      })
      const builderSettings = makeSimulatorSettings([card.name])

      const baseResult = evaluateManualUnit({
        settings: builderSettings,
        scoreSettings: baseSettings,
        cardUncaps: {},
        excludedCardNames: [],
        allCards: AllCards,
        cardByName,
      })
      const classVoResult = evaluateManualUnit({
        settings: builderSettings,
        scoreSettings: classVoSettings,
        cardUncaps: {},
        excludedCardNames: [],
        allCards: AllCards,
        cardByName,
      })

      if (!baseResult || !classVoResult) return

      // HIF 3週目の ClassVo は +120
      expect(classVoResult.totalScore - baseResult.totalScore).toBe(120)
    })

    it('HIFのSPサブ値と選抜試験を配分モードどおりtotalScoreへ反映する', () => {
      const card = AllCards.find(
        (candidate) =>
          (candidate.plan === enums.PlanType.Anomaly || candidate.plan === enums.PlanType.Free) &&
          !candidate.abilities.some((ability) => ability.is_parameter_bonus),
      )
      if (!card) throw new Error('テスト用のパラボなしサポートがありません')

      const lessonWeeks = [2, 4, 9, 11, 15, 18, 22, 25]
      const cases: {
        hifLessonSplitSub: boolean
        activityId: enums.ActivityIdType
        expectedSpLesson: Record<enums.ParameterType, number>
      }[] = [
        {
          hifLessonSplitSub: true,
          activityId: enums.ActivityIdType.VoLesson,
          expectedSpLesson: {
            [enums.ParameterType.Vocal]: 800,
            [enums.ParameterType.Dance]: 170,
            [enums.ParameterType.Visual]: 170,
          },
        },
        {
          hifLessonSplitSub: false,
          activityId: enums.ActivityIdType.VoLessonDa,
          expectedSpLesson: {
            [enums.ParameterType.Vocal]: 800,
            [enums.ParameterType.Dance]: 340,
            [enums.ParameterType.Visual]: 0,
          },
        },
      ]

      for (const testCase of cases) {
        const scheduleSelections: Record<number, enums.ActivityIdType> = {}
        for (const week of lessonWeeks) scheduleSelections[week] = testCase.activityId

        const scoreSettings = makeScoreSettings({
          scenario: enums.ScenarioType.Hif,
          difficulty: enums.DifficultyType.None,
          useScheduleLimits: false,
          scheduleSelections,
          hifLessonSplitSub: testCase.hifLessonSplitSub,
          parameterBonusBase: {
            [enums.ParameterType.Vocal]: 0,
            [enums.ParameterType.Dance]: 0,
            [enums.ParameterType.Visual]: 0,
          },
        })
        const result = evaluateManualUnit({
          settings: makeSimulatorSettings([card.name]),
          scoreSettings,
          cardUncaps: {},
          excludedCardNames: [],
          allCards: AllCards,
          cardByName,
        })
        if (!result) throw new Error('HIFのSPレッスン合計を計算できませんでした')

        const spLesson = scoreData.getSpLessonTotal(
          scoreSettings.scenario,
          scoreSettings.difficulty,
          scheduleSelections,
          scoreSettings.hifLessonSplitSub,
        )
        expect(spLesson).toEqual(testCase.expectedSpLesson)

        const supportScores: Record<enums.ParameterType, number> = {
          [enums.ParameterType.Vocal]: 0,
          [enums.ParameterType.Dance]: 0,
          [enums.ParameterType.Visual]: 0,
        }
        for (const member of result.members) {
          const score = member.result.totalIncrease - member.result.parameterBonus + member.supportSynergy
          if (member.card.parameter_type === enums.ParameterType.Vocal) {
            supportScores[enums.ParameterType.Vocal] += score
          }
          if (member.card.parameter_type === enums.ParameterType.Dance) {
            supportScores[enums.ParameterType.Dance] += score
          }
          if (member.card.parameter_type === enums.ParameterType.Visual) {
            supportScores[enums.ParameterType.Visual] += score
          }
        }

        const examTotal: Record<enums.ParameterType, number> = {
          [enums.ParameterType.Vocal]: 365,
          [enums.ParameterType.Dance]: 365,
          [enums.ParameterType.Visual]: 370,
        }
        expect(scoreData.getHifExamTotalData()).toEqual(examTotal)
        const cap = resolveParamCap(scoreSettings.scenario, scoreSettings.difficulty, null)
        const expectedTotal = Object.values(enums.ParameterType).reduce((total, parameterType) => {
          const raw =
            supportScores[parameterType] +
            testCase.expectedSpLesson[parameterType] +
            examTotal[parameterType] +
            result.parameterBonus[parameterType]
          return total + (cap === null ? raw : Math.min(cap, raw))
        }, 0)

        expect(result.totalScore).toBe(expectedTotal)
      }
    })

    it('初編のSPサブ値は従来どおり残り2属性に加算する', () => {
      expect(
        scoreData.getSpLessonTotal(enums.ScenarioType.Hajime, enums.DifficultyType.Legend, {
          4: enums.ActivityIdType.VoLesson,
        }),
      ).toEqual({ vocal: 140, dance: 55, visual: 55 })
    })
  })

  describe('サポート間連携', () => {
    it('2枚ユニットでサポート間連携がある場合に effectiveScore に反映される', () => {
      // スキルカード獲得イベントを持つサポートと、skill_acquire トリガーのアビリティを持つサポートの組み合わせ
      const providerCard = AllCards.find(
        (c) =>
          (c.plan === enums.PlanType.Anomaly || c.plan === enums.PlanType.Free) &&
          c.events.some((e) => e.effect_type === enums.EventEffectType.SkillCard),
      )
      const receiverCard = AllCards.find(
        (c) =>
          (c.plan === enums.PlanType.Anomaly || c.plan === enums.PlanType.Free) &&
          c.name !== providerCard?.name &&
          c.abilities.some(
            (a) =>
              !a.skip_calculation &&
              !a.is_percentage &&
              !a.is_event_boost &&
              !a.is_parameter_bonus &&
              a.trigger_key === enums.TriggerKeyType.SkillAcquire,
          ),
      )

      if (!providerCard || !receiverCard) return

      const scoreSettings = makeScoreSettings()
      const builderSettings = makeSimulatorSettings([providerCard.name, receiverCard.name])

      const result = evaluateManualUnit({
        settings: builderSettings,
        scoreSettings,
        cardUncaps: {},
        excludedCardNames: [],
        allCards: AllCards,
        cardByName,
      })

      if (!result) return

      // receiverCard のサポート間連携が 0 以上であることを確認する
      const receiver = result.members.find((m) => m.card.name === receiverCard.name)
      expect(receiver).toBeDefined()
      expect(receiver!.supportSynergy).toBeGreaterThan(0)
    })

    it('基本カードチェンジイベントは汎用と基本の両方を1回提供する', () => {
      const card = AllCards.find((c) => c.name === 'もうすぐ本番ですね')
      expect(card).toBeDefined()
      if (!card) return

      const provided = getProvidedActions(card)
      expect(provided[enums.ActionIdType.Change]).toBe(1)
      expect(provided[enums.ActionIdType.BasicCardChange]).toBe(1)
    })

    it('Pアイテムの汎用チェンジは基本カードチェンジを0回で提供する', () => {
      const card = AllCards.find((c) => c.name === 'パクパクもぐもぐ')
      expect(card).toBeDefined()
      if (!card) return

      const provided = getProvidedActions(card)
      expect(provided[enums.ActionIdType.Change]).toBe(2)
      expect(provided[enums.ActionIdType.BasicCardChange]).toBe(0)
    })

    it('cardCountCustom で提供回数が変動する', () => {
      // 他サポートに何かを提供していて、かつ自身も同じアクションの自動ボーナスを持つサポートを探す
      // provided > 0 条件で ZERO_DEFAULT_ACTIONS（MSkillEnhance 等）を除外する
      const providerCard = AllCards.find((c) => {
        const provided = getProvidedActions(c)
        const selfBonus = getSelfAcquisitionBonus(c)
        return Object.keys(provided).some(
          (aid) =>
            (provided[aid as enums.ActionIdType] ?? 0) > 0 &&
            aid in selfBonus &&
            (selfBonus[aid as enums.ActionIdType] ?? 0) > 0,
        )
      })

      if (!providerCard) return

      const provided = getProvidedActions(providerCard)
      const selfBonus = getSelfAcquisitionBonus(providerCard)
      const commonAction = Object.keys(provided).find(
        (aid) =>
          (provided[aid as enums.ActionIdType] ?? 0) > 0 &&
          aid in selfBonus &&
          (selfBonus[aid as enums.ActionIdType] ?? 0) > 0,
      ) as enums.ActionIdType

      // receiverCard: commonAction をトリガーにするアビリティを持つサポート
      const receiverCard = AllCards.find(
        (c) =>
          c.name !== providerCard.name &&
          c.abilities.some(
            (a) =>
              !a.skip_calculation &&
              !a.is_percentage &&
              a.trigger_key &&
              TriggerActionMap[a.trigger_key] === commonAction,
          ),
      )

      if (!receiverCard) return

      // 回数調整なし
      const baseResult = computeUnitSupportSynergy([providerCard, receiverCard])
      const baseCount = baseResult.bonusMap.get(receiverCard.name)?.[commonAction] ?? 0

      // 回数調整で自動ボーナスを0にする
      const customCounts = {
        [providerCard.name]: {
          selfTrigger: { [commonAction]: 0 },
        },
      }
      const customResult = computeUnitSupportSynergy([providerCard, receiverCard], customCounts)
      const customCount = customResult.bonusMap.get(receiverCard.name)?.[commonAction] ?? 0

      // 回数調整により受取回数が減ることを確認する
      expect(customCount).toBeLessThan(baseCount)
    })

    it('evaluateManualUnit に cardCountCustom を渡すとスコアが変動する', () => {
      // 他サポートに提供するサポートと、そのアクションのアビリティを持つサポートの組で検証する
      const providerCard = AllCards.find((c) => {
        const provided = getProvidedActions(c)
        const selfBonus = getSelfAcquisitionBonus(c)
        return Object.keys(provided).some((aid) => aid in selfBonus && (selfBonus[aid as enums.ActionIdType] ?? 0) > 0)
      })
      if (!providerCard) return

      const provided = getProvidedActions(providerCard)
      const selfBonus = getSelfAcquisitionBonus(providerCard)
      const commonAction = Object.keys(provided).find(
        (aid) => aid in selfBonus && (selfBonus[aid as enums.ActionIdType] ?? 0) > 0,
      ) as enums.ActionIdType

      const receiverCard = AllCards.find(
        (c) =>
          c.name !== providerCard.name &&
          c.abilities.some(
            (a) =>
              !a.skip_calculation &&
              !a.is_percentage &&
              a.trigger_key &&
              TriggerActionMap[a.trigger_key] === commonAction,
          ),
      )
      if (!receiverCard) return

      const scoreSettings = makeScoreSettings()
      const builderSettings = makeSimulatorSettings([providerCard.name, receiverCard.name])

      // 回数調整なしで計算
      const baseResult = evaluateManualUnit({
        settings: builderSettings,
        scoreSettings,
        cardUncaps: {},
        excludedCardNames: [],
        allCards: AllCards,
        cardByName,
      })
      // 回数調整で自動ボーナスを 0 にして計算
      const customCounts = { [providerCard.name]: { selfTrigger: { [commonAction]: 0 } } }
      const customResult = evaluateManualUnit({
        settings: builderSettings,
        scoreSettings,
        cardUncaps: {},
        cardCountCustom: customCounts,
        excludedCardNames: [],
        allCards: AllCards,
        cardByName,
      })

      if (!baseResult || !customResult) return

      // receiver のサポート間連携が変動することを確認する
      const baseReceiver = baseResult.members.find((m) => m.card.name === receiverCard.name)
      const customReceiver = customResult.members.find((m) => m.card.name === receiverCard.name)
      expect(baseReceiver).toBeDefined()
      expect(customReceiver).toBeDefined()

      // 回数調整により合計スコアが変動する
      expect(customResult.totalScore).not.toBe(baseResult.totalScore)
    })

    it('メンタル強化の調整は他サポートが受け取る強化合計とアクティブ強化を変えない', () => {
      const provider = AllCards.find((card) => card.name === 'いたずらチャンス♪')!
      const action = enums.ActionIdType
      const trigger = enums.TriggerKeyType
      const ability = enums.AbilityNameKeyType
      const receiver: SupportCard = {
        ...provider,
        name: '強化回数の受け手',
        abilities: [
          { name_key: ability.SkillEnhance, trigger_key: trigger.SkillEnhance, values: {} },
          { name_key: ability.MSkillEnhance, trigger_key: trigger.MSkillEnhance, values: {} },
          { name_key: ability.ASkillEnhance, trigger_key: trigger.ASkillEnhance, values: {} },
        ],
      }
      const result = computeUnitSupportSynergy([provider, receiver], {
        [provider.name]: { selfTrigger: { [action.MSkillEnhance]: 1 } },
      })

      expect(result.bonusMap.get(receiver.name)).toMatchObject({
        [action.SkillEnhance]: 1,
        [action.MSkillEnhance]: 1,
        [action.ASkillEnhance]: 0,
      })
    })

    it('サポート間連携の extraCount が max_count を超えない', () => {
      // max_count付きアビリティを持つサポートと、そのトリガーを提供するサポートを探す
      const receiverCard = AllCards.find((c) =>
        c.abilities.some(
          (a) =>
            !a.skip_calculation &&
            !a.is_percentage &&
            !a.is_event_boost &&
            !a.is_parameter_bonus &&
            !a.is_initial_stat &&
            a.max_count !== undefined &&
            a.max_count > 0 &&
            a.trigger_key,
        ),
      )
      if (!receiverCard) return

      const maxCountAbility = receiverCard.abilities.find(
        (a) => a.max_count !== undefined && a.max_count > 0 && a.trigger_key && !a.skip_calculation && !a.is_percentage,
      )!
      const actionId = TriggerActionMap[maxCountAbility.trigger_key]

      const providerCard = AllCards.find(
        (c) => c.name !== receiverCard.name && getProvidedActions(c)[actionId] !== undefined,
      )
      if (!providerCard) return

      const scoreSettings = makeScoreSettings({
        actionCounts: { [actionId]: maxCountAbility.max_count! },
      })
      const builderSettings = makeSimulatorSettings([providerCard.name, receiverCard.name])
      const result = evaluateManualUnit({
        settings: builderSettings,
        scoreSettings,
        cardUncaps: {},
        excludedCardNames: [],
        allCards: AllCards,
        cardByName,
      })
      if (!result) return

      const receiver = result.members.find((m) => m.card.name === receiverCard.name)
      expect(receiver).toBeDefined()
      // baseCount が max_count に到達しているので、supportSynergyDetail のこのトリガーは 0 のはず
      const extraCount = receiver!.supportSynergyDetail[maxCountAbility.trigger_key] ?? 0
      expect(extraCount).toBe(0)
    })

    it('Pアイテムの無制限トリガーがスケジュール回数で発動する', () => {
      // ふわふわでワクワク: Pアイテムがダンスsplesson終了時にPドリンク×2獲得（回数制限なし）
      const fuwafuwa = AllCards.find((c) => c.name === 'ふわふわでワクワク')
      // いつまでも続けばいいのに: Pドリンク獲得時アビリティを持つ
      const itsumademo = AllCards.find((c) => c.name === 'いつまでも続けばいいのに')
      if (!fuwafuwa || !itsumademo) return

      // DaSPレッスン3回のスケジュール
      const scoreSettings = makeScoreSettings({
        actionCounts: { [enums.ActionIdType.SpLessonDa]: 3 },
      })

      // actionCounts あり: 3回発動 × 2個 = 6
      const withSchedule = computeUnitSupportSynergy([fuwafuwa, itsumademo], undefined, {
        actionCounts: scoreSettings.actionCounts,
      })
      const synergyCount = withSchedule.bonusMap.get(itsumademo.name)?.[enums.ActionIdType.PDrinkAcquire] ?? 0
      expect(synergyCount).toBe(6)

      // actionCounts なし: フォールバック1回 × 2個 = 2
      const withoutSchedule = computeUnitSupportSynergy([fuwafuwa, itsumademo])
      const fallbackCount = withoutSchedule.bonusMap.get(itsumademo.name)?.[enums.ActionIdType.PDrinkAcquire] ?? 0
      expect(fallbackCount).toBe(2)
    })

    it('per_produce制限ありのPドリンク獲得カードもシナジーに反映される', () => {
      // はっぴぃはろうぃ～～ん！: per_produce 2回、body=param_up_random_pdrink（1個/回）
      const happii = AllCards.find((c) => c.name === 'はっぴぃはろうぃ～～ん！')
      const itsumademo = AllCards.find((c) => c.name === 'いつまでも続けばいいのに')
      if (!happii || !itsumademo) return

      const result = computeUnitSupportSynergy([happii, itsumademo])
      const synergyCount = result.bonusMap.get(itsumademo.name)?.[enums.ActionIdType.PDrinkAcquire] ?? 0
      // limit:2 × 1個/回 = 2
      expect(synergyCount).toBe(2)
    })

    it('ユーザー設定再現: ふわふわでワクワクがはっぴぃはろうぃ～～ん！より高シナジーになる', () => {
      // ユーザーのスケジュール: da_lesson×3, vi_lesson×2 → SpLessonDa=3, SpLessonVi=2
      const fuwafuwa = AllCards.find((c) => c.name === 'ふわふわでワクワク')
      const happii = AllCards.find((c) => c.name === 'はっぴぃはろうぃ～～ん！')
      const itsumademo = AllCards.find((c) => c.name === 'いつまでも続けばいいのに')
      if (!fuwafuwa || !happii || !itsumademo) return

      const actionCounts: Partial<Record<enums.ActionIdType, number>> = {
        [enums.ActionIdType.SpLessonDa]: 3,
        [enums.ActionIdType.SpLessonVi]: 2,
      }

      // ふわふわでワクワク: DaSP3回×2個=6
      const fuwafuwaResult = computeUnitSupportSynergy([fuwafuwa, itsumademo], undefined, { actionCounts })
      const fuwafuwaSynergy = fuwafuwaResult.bonusMap.get(itsumademo.name)?.[enums.ActionIdType.PDrinkAcquire] ?? 0

      // はっぴぃはろうぃ～～ん！: limit:2×1個=2
      const happiiResult = computeUnitSupportSynergy([happii, itsumademo], undefined, { actionCounts })
      const happiiSynergy = happiiResult.bonusMap.get(itsumademo.name)?.[enums.ActionIdType.PDrinkAcquire] ?? 0

      expect(fuwafuwaSynergy).toBe(6)
      expect(happiiSynergy).toBe(2)
      expect(fuwafuwaSynergy).toBeGreaterThan(happiiSynergy)
    })

    it('Pアイテムの無制限おでかけトリガーもスケジュール回数で発動する', () => {
      const shinseikatsu = AllCards.find((c) => c.name === '新生活のはじまりだね')
      if (!shinseikatsu) return

      const provided = getProvidedActions(shinseikatsu, {
        actionCounts: { [enums.ActionIdType.Outing]: 3 },
      })

      expect(provided[enums.ActionIdType.Change]).toBe(3)
    })

    it('Pアイテム本文のスキルカード生成も獲得回数として扱う', () => {
      const generator = AllCards.find((c) => c.name === 'すっかり仲良しって感じ♪')
      if (!generator) return

      const provided = getProvidedActions(generator, {
        actionCounts: { [enums.ActionIdType.Lesson]: 5 },
      })

      expect(provided[enums.ActionIdType.SkillAcquire]).toBe(5)
    })

    it('Pアイテム本文のPドリンク獲得も獲得回数として扱う', () => {
      const itemAcquirer = AllCards.find((c) => c.name === '自分と向き合う時間だ')
      if (!itemAcquirer) return

      const provided = getProvidedActions(itemAcquirer)

      // サポートイベントのPアイテム獲得1回と、Pアイテム本文のPドリンク獲得2回
      expect(provided[enums.ActionIdType.PItemAcquire]).toBe(1)
      expect(provided[enums.ActionIdType.PDrinkAcquire]).toBe(2)
    })
  })

  describe('Exhaustive stats', () => {
    it('少ない組み合わせでも中間進捗を通知する', async () => {
      // レンタル1枚と残り6枚から5枚を選ぶ、6通りだけの小規模探索を作る
      const testCards = AllCards.filter((c) => c.plan === enums.PlanType.Sense || c.plan === enums.PlanType.Free).slice(
        0,
        7,
      )
      if (testCards.length < 7) return

      const progressValues: number[] = []
      const input = {
        settings: makeSimulatorSettings([], {
          plan: enums.PlanType.Sense,
          lockedCards: [testCards[0].name],
          rentalCardName: testCards[0].name,
          typeCountMax: {
            [enums.ParameterType.Vocal]: constant.UNIT_SIZE,
            [enums.ParameterType.Dance]: constant.UNIT_SIZE,
            [enums.ParameterType.Visual]: constant.UNIT_SIZE,
          },
        }),
        scoreSettings: makeScoreSettings(),
        cardUncaps: {},
        excludedCardNames: [],
        allCards: testCards,
        cardByName: new Map(testCards.map((c) => [c.name, c])),
      }

      await exhaustiveOptimizeAsync(
        input,
        (done, total) => {
          // UIへ渡す進捗の履歴を保存し、開始と完了の間の通知があることを確認する
          progressValues.push(done)
          expect(total).toBe(6)
        },
        () => false,
      )

      // 0%と100%だけでなく、途中の評価数も通知されることを確認する
      expect(progressValues).toContain(0)
      expect(progressValues).toContain(6)
      expect(progressValues.some((done) => done > 0 && done < 6)).toBe(true)
    })

    it('onStats で探索統計を受け取れる', async () => {
      const testCards = AllCards.filter((c) => c.plan === enums.PlanType.Sense || c.plan === enums.PlanType.Free).slice(
        0,
        14,
      )
      if (testCards.length < 6) return

      let stats = { evaluatedCombos: 0, rentalBranchesVisited: 0 }

      const input = {
        settings: makeSimulatorSettings([], {
          plan: enums.PlanType.Sense,
          rentalCardName: null,
          exhaustiveCandidateLimit: 14,
        }),
        scoreSettings: makeScoreSettings({
          parameterBonusBase: { vocal: 1200, dance: 1200, visual: 1200 },
          includeSelfTrigger: true,
          includePItem: true,
        }),
        cardUncaps: {},
        excludedCardNames: [],
        allCards: testCards,
        cardByName: new Map(testCards.map((c) => [c.name, c])),
      }

      const result = await exhaustiveOptimizeAsync(
        input,
        () => {
          // no-op
        },
        () => false,
        undefined,
        {
          onStats: (currentStats) => {
            stats = currentStats
          },
        },
      )

      expect(result).not.toBeNull()
      expect(stats.rentalBranchesVisited).toBeGreaterThan(0)
      expect(stats.evaluatedCombos).toBeGreaterThan(0)
    })
  })
})
