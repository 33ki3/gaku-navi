/**
 * useCardScores フックの点数算出テスト
 *
 * 点数設定（シナリオ・難易度・アクション回数・パラメータボーナス）に基づいて
 * 全サポートのスコアを一括計算する useCardScores フックの動作を検証する。
 * サポート一覧画面でスコア順ソートや点数表示に使われるため、入力条件に応じて正しく計算結果が変化することを確認する。
 */
import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as constant from '../../constant'
import * as data from '../../data'
import { useCardScores } from '../../hooks/useCardScores'
import type { ScoreSettings } from '../../types/card'
import * as enums from '../../types/enums'
import { calculateCardScores } from '../../utils/calculator/calculateCardScores'
import * as protocol from '../../utils/wasm/wasmProtocol'
import { createDefaultSettings } from '../../utils/scoreSettings'
import { createTestCardByName } from '../fixtures/cards'

const cardByName = createTestCardByName()

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

/** 空のスコア設定（全アクション回数 0・パラメータボーナス 0） */
function emptySettings(): ScoreSettings {
  return {
    name: 'test',
    scenario: enums.ScenarioType.Hajime,
    difficulty: enums.DifficultyType.Legend,
    parameterBonusBase: { vocal: 0, dance: 0, visual: 0 },
    actionCounts: {},
    scheduleSelections: {},
    useScheduleLimits: false,
    includeSelfTrigger: true,
    includePItem: true,
    useFixedUncap: false,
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
  }
}

describe('useCardScores', () => {
  it('未所持を含む全カードの0〜4凸が個別採点と一致し、現在の点数と内訳を上書きしない', () => {
    const settings = createDefaultSettings()
    const [missing, adjusted] = data.AllCards
    const cardUncaps = { [missing.name]: enums.UncapType.NotOwned, [adjusted.name]: enums.UncapType.One }
    const { result, unmount } = renderHook(() => useCardScores(data.AllCards, cardByName, settings, cardUncaps))
    // 既定凸と個別調整の内訳をまだ参照していない時点で、比較を開始する
    const scores = result.current.getUncapScores()
    expect(constant.OWNED_UNCAPS).toEqual([0, 1, 2, 3, 4])
    expect(scores.size).toBe(data.AllCards.length)
    expect(result.current.cardScores.get(missing.name)).toBe(0)
    const details = result.current.getCardResults()
    expect(details.has(missing.name)).toBe(false)
    expect(details.get(adjusted.name)?.totalIncrease).toBe(scores.get(adjusted.name)?.[enums.UncapType.One])
    for (const card of data.AllCards) {
      const expected = constant.OWNED_UNCAPS.map((level) => result.current.calculateForCard(card, level)?.totalIncrease)
      expect(scores.get(card.name), card.name).toEqual(expected)
    }
    unmount()
  })

  it('Pアイテムの回数調整を未所持の各凸数と内訳にも反映し、回数を戻すと元に戻る', () => {
    const card = data.AllCards.find(
      (c) =>
        c.p_item?.boost && c.p_item.boost.value > 0 && data.TriggerActionMap[c.p_item.boost.trigger_key] !== undefined,
    )!
    const boost = card.p_item!.boost!
    const action = data.TriggerActionMap[boost.trigger_key]
    const settings = createDefaultSettings()
    const uncaps = { [card.name]: enums.UncapType.NotOwned }
    const { result, rerender, unmount } = renderHook(
      (count: number) =>
        useCardScores(data.AllCards, cardByName, settings, uncaps, {
          [card.name]: { pItemCount: { [action]: count } },
        }),
      { initialProps: 0 },
    )
    const before = result.current.getUncapScores().get(card.name)!
    rerender(1)
    const after = result.current.getUncapScores().get(card.name)!
    for (const level of constant.OWNED_UNCAPS) {
      expect(after[level] - before[level]).toBe(Math.floor(boost.value))
      expect(result.current.calculateForCard(card, level)?.totalIncrease).toBe(after[level])
    }
    rerender(0)
    expect(result.current.getUncapScores().get(card.name)).toEqual(before)
    unmount()
  })

  it('同じカードでも回数調整の変更前後で別の内訳を返し、一括取得時の並びを保つ', () => {
    const card = data.AllCards.find((c) => c.p_item?.boost && data.TriggerActionMap[c.p_item.boost.trigger_key])!
    const action = data.TriggerActionMap[card.p_item!.boost!.trigger_key]
    const settings = createDefaultSettings()
    const { result, rerender } = renderHook(
      (count: number) =>
        useCardScores(data.AllCards, cardByName, settings, {}, { [card.name]: { pItemCount: { [action]: count } } }),
      { initialProps: 0 },
    )
    const previous = result.current
    rerender(1)
    const current = result.current
    const detail = current.getCardResult(card.name)
    expect(detail).toEqual(current.calculateForCard(card, constant.DEFAULT_UNCAP))
    expect(previous.getCardResult(card.name)).toEqual(previous.calculateForCard(card, constant.DEFAULT_UNCAP))
    expect(detail?.totalIncrease).not.toBe(previous.cardScores.get(card.name))
    const last = data.AllCards.at(-1)!
    expect(current.getCardResult(last.name)).toEqual(current.calculateForCard(last, constant.DEFAULT_UNCAP))
    const results = current.getCardResults()
    expect([...results.keys()]).toEqual([...current.cardScores.keys()])
    expect(results.get(card.name)).toBe(detail)
  })

  it('全件の内訳を表示中に1枚の凸数を変えると、その1枚の内訳だけを再取得する', () => {
    const encode = vi.spyOn(protocol, 'encodeWasmMessage')
    const settings = createDefaultSettings()
    settings.useFixedUncap = false
    const cards = data.AllCards.slice(0, 4)
    const [first, second, third] = cards
    const { result, rerender } = renderHook<ReturnType<typeof useCardScores>, enums.UncapType>(
      (level) =>
        useCardScores(cards, cardByName, settings, { [first.name]: level, [third.name]: enums.UncapType.NotOwned }),
      { initialProps: enums.UncapType.One },
    )
    const single = result.current.getCardResult(second.name)
    encode.mockClear()
    const previous = result.current.getCardResults()
    expect(encode.mock.calls[0][0]).toMatchObject({
      details: true,
      cards: [
        [0, enums.UncapType.One],
        [3, constant.DEFAULT_UNCAP],
      ],
    })
    expect(previous.get(second.name)).toBe(single)
    rerender(enums.UncapType.Two)
    encode.mockClear()
    expect(result.current.getCardResult(second.name)).toBe(single)
    const current = result.current.getCardResults()
    expect(encode).toHaveBeenCalledOnce()
    expect(encode.mock.calls[0][0]).toMatchObject({ details: true, cards: [[0, enums.UncapType.Two]] })
    expect([...current.keys()]).toEqual([...previous.keys()])
    expect(current.get(first.name)).not.toBe(previous.get(first.name))
    expect(current.get(second.name)).toBe(single)
    expect(current.has(third.name)).toBe(false)
  })

  it('所持凸数では比較結果を再利用し、点数設定が変われば再計算する', () => {
    const [card] = data.AllCards
    const settings = createDefaultSettings()
    const initialProps: { level: enums.UncapType; settings: ScoreSettings } = {
      level: enums.UncapType.NotOwned,
      settings,
    }
    const { result, rerender, unmount } = renderHook(
      ({ level, settings }) => useCardScores(data.AllCards, cardByName, settings, { [card.name]: level }),
      { initialProps },
    )
    const scores = result.current.getUncapScores()
    rerender({ level: enums.UncapType.Zero, settings })
    expect(result.current.getUncapScores()).toBe(scores)
    expect(result.current.cardScores.get(card.name)).toBe(scores.get(card.name)?.[enums.UncapType.Zero])
    rerender({ level: enums.UncapType.Zero, settings: { ...settings, useFixedUncap: true } })
    expect(result.current.getUncapScores().get(card.name)).toEqual(scores.get(card.name))
    expect(result.current.cardScores.get(card.name)).toBe(scores.get(card.name)?.[enums.UncapType.Four])
    rerender({ level: enums.UncapType.Zero, settings: emptySettings() })
    expect(result.current.getUncapScores().get(card.name)).toEqual([0, 0, 0, 0, 0])
    unmount()
  })

  it('描画後も全件の内訳を転送せず、選択した1枚だけを取得して再利用する', () => {
    vi.useFakeTimers()
    const decode = vi.spyOn(protocol, 'decodeWasmMessage')
    const encode = vi.spyOn(protocol, 'encodeWasmMessage')
    const settings = emptySettings()
    settings.actionCounts = { [enums.ActionIdType.NormalLessonVi]: 2 }
    const [missing, card] = data.AllCards
    const uncaps = { [missing.name]: enums.UncapType.NotOwned, [card.name]: enums.UncapType.One }
    const { result, unmount } = renderHook(() => useCardScores(data.AllCards, cardByName, settings, uncaps))
    expect(decode.mock.results.at(-1)?.value).toEqual(expect.arrayContaining([expect.any(Number)]))
    decode.mockClear()
    vi.advanceTimersByTime(100)
    expect(result.current.getCardResult(missing.name)).toBeUndefined()
    expect(decode).not.toHaveBeenCalled()

    const detail = result.current.getCardResult(card.name)
    expect(detail?.totalIncrease).toBe(result.current.cardScores.get(card.name))
    expect(decode.mock.results[0].value).toHaveLength(1)
    expect(encode.mock.calls.at(-1)?.[0]).toMatchObject({ details: true, context: undefined, catalog: undefined })
    expect(result.current.getCardResult(card.name)).toBe(detail)
    expect(decode).toHaveBeenCalledOnce()
    expect(detail).toEqual(result.current.calculateForCard(card, enums.UncapType.One))
    unmount()
  })

  it('凸数が混在していても1枚の変更時にはそのカードだけを採点し、以前の一覧も保持する', () => {
    const encode = vi.spyOn(protocol, 'encodeWasmMessage')
    const settings = emptySettings()
    settings.actionCounts = { [enums.ActionIdType.NormalLessonVi]: 2 }
    const cards = data.AllCards.slice(0, 4)
    const [first, second] = cards
    const initialProps: Record<string, enums.UncapType> = Object.fromEntries(
      cards.map((card) => [card.name, enums.UncapType.One]),
    )
    const { result, rerender } = renderHook(
      (uncaps: Record<string, enums.UncapType>) => useCardScores(cards, cardByName, settings, uncaps),
      { initialProps },
    )
    const old = result.current
    expect(encode).toHaveBeenCalledOnce()
    encode.mockClear()
    rerender({ ...initialProps, [first.name]: enums.UncapType.Zero })
    expect(encode).toHaveBeenCalledOnce()
    expect(encode.mock.calls[0][0]).toMatchObject({ cards: [[0, enums.UncapType.Zero]] })
    expect(old.getCardResult(first.name)).toEqual(old.calculateForCard(first, enums.UncapType.One))
    expect(result.current.getCardResult(first.name)).toEqual(old.calculateForCard(first, enums.UncapType.Zero))
    encode.mockClear()
    rerender({ ...initialProps, [first.name]: enums.UncapType.Zero, [second.name]: enums.UncapType.NotOwned })
    expect(result.current.cardScores.get(second.name)).toBe(0)
    expect(result.current.getCardResult(second.name)).toBeUndefined()
    expect(encode).not.toHaveBeenCalled()
  })

  it('既定凸の内訳を渡した比較では補正対象を1回で採点し元の一覧は変更しない', () => {
    const settings = emptySettings()
    settings.actionCounts = { [enums.ActionIdType.NormalLessonVi]: 2 }
    const allCards = data.AllCards.slice(0, 3)
    const [first, second] = allCards
    const input = { allCards, cardByName, scoreSettings: settings }
    const baseResults = calculateCardScores({ ...input, cardUncaps: {} }).cardResults
    const saved = structuredClone(baseResults)
    const cardUncaps = { [first.name]: enums.UncapType.NotOwned, [second.name]: enums.UncapType.Zero }
    const expected = calculateCardScores({ ...input, cardUncaps })
    const encode = vi.spyOn(protocol, 'encodeWasmMessage')
    const adjusted = calculateCardScores({ ...input, cardUncaps, baseResults })
    expect(encode).toHaveBeenCalledOnce()
    expect(encode.mock.calls[0][0]).toMatchObject({ cards: [[1, enums.UncapType.Zero]] })
    expect(adjusted).toEqual(expected)
    expect(baseResults).toEqual(saved)
  })

  it('内訳を一括で取得する場合は既定凸と調整分をまとめ、後続フレームで再取得しない', () => {
    vi.useFakeTimers()
    const decode = vi.spyOn(protocol, 'decodeWasmMessage')
    const settings = emptySettings()
    settings.actionCounts = { [enums.ActionIdType.NormalLessonVi]: 2 }
    const card = data.AllCards[0]
    const { result, unmount } = renderHook(() =>
      useCardScores(data.AllCards, cardByName, settings, {
        [card.name]: enums.UncapType.Zero,
        [data.AllCards[1].name]: enums.UncapType.NotOwned,
      }),
    )
    decode.mockClear()
    const first = result.current.getCardResults()
    expect(decode).toHaveBeenCalledOnce()
    expect(first.get(card.name)?.totalIncrease).toBe(result.current.cardScores.get(card.name))
    expect(first.has(data.AllCards[1].name)).toBe(false)
    vi.advanceTimersByTime(100)
    expect(result.current.getCardResults()).toBe(first)
    expect(decode).toHaveBeenCalledOnce()
    unmount()
  })

  it('設定変更ではマスタを再送せず、同名のカード編集では再登録して古い内訳と混ぜない', () => {
    const encode = vi.spyOn(protocol, 'encodeWasmMessage')
    const original = data.AllCards[0]
    const edited = { ...original, abilities: [], events: [], p_item: null }
    const { result, rerender, unmount } = renderHook(
      ({ card, count }) => {
        const settings = emptySettings()
        settings.actionCounts = { [enums.ActionIdType.NormalLessonVi]: count }
        return useCardScores([card], new Map([[card.name, card]]), settings, {})
      },
      { initialProps: { card: original, count: 2 } },
    )
    const old = result.current
    rerender({ card: original, count: 3 })
    expect(encode.mock.calls.at(-1)?.[0]).toHaveProperty('catalog', undefined)
    rerender({ card: edited, count: 3 })
    expect(encode.mock.calls.at(-1)?.[0]).toHaveProperty('catalog', [
      [
        original.name,
        original.parameter_type,
        original.rarity,
        original.type,
        original.skill_card?.type ?? null,
        [],
        [],
        null,
      ],
    ])
    expect(result.current.getCardResults().get(original.name)?.totalIncrease).toBe(0)
    expect(old.getCardResult(original.name)?.totalIncrease).toBe(old.cardScores.get(original.name))
    expect(result.current.getCardResult(original.name)?.totalIncrease).toBe(0)
    expect(old.getCardResults().get(original.name)?.totalIncrease).toBe(old.cardScores.get(original.name))
    expect(old.cardScores.get(original.name)).toBeGreaterThan(0)
    unmount()
  })
  it('アクション回数・ボーナスが全て0なら計算結果は空でスコアは全て0', () => {
    // 全アクション回数0・パラメータボーナス0の設定でフックを実行する
    const { result } = renderHook(() => useCardScores(data.AllCards, cardByName, emptySettings(), {}))

    // アクション回数が0なので計算対象サポートなし
    expect(result.current.getCardResults().size).toBe(0)
    // cardScoresは全サポートを含むが、スコアは全て0であること（サポート一覧でスコア順ソートしても全サポートが0点として扱われる）
    expect(result.current.cardScores.size).toBeGreaterThan(0)
    for (const score of result.current.cardScores.values()) {
      expect(score).toBe(0)
    }
  })

  it('アクション回数を設定すると全サポートにスコアが算出される', () => {
    // 通常レッスン（Vo）を10回に設定してフックを実行する
    const settings = emptySettings()
    settings.actionCounts = { [enums.ActionIdType.NormalLessonVo]: 10 }
    const { result } = renderHook(() => useCardScores(data.AllCards, cardByName, settings, {}))

    // lesson_end トリガーのアビリティを持つサポートがスコア > 0 で計算されること
    expect(result.current.getCardResults().size).toBeGreaterThan(0)
    // cardScores のサイズが cardResults と一致すること（全計算対象サポートにスコアが割り当てられる）
    expect(result.current.cardScores.size).toBe(result.current.getCardResults().size)
  })

  it('cardScores は cardResults の totalIncrease を返す', () => {
    // 通常レッスン（Vo）5回でフックを実行し、cardScores と cardResults の整合性を確認する
    const settings = emptySettings()
    settings.actionCounts = { [enums.ActionIdType.NormalLessonVo]: 5 }
    const { result } = renderHook(() => useCardScores(data.AllCards, cardByName, settings, {}))

    // cardScoresの各値が対応するcardResults.totalIncreaseと一致すること（サポート一覧のスコア表示が計算詳細の合計と食い違わないための検証）
    for (const [name, score] of result.current.cardScores) {
      const detail = result.current.getCardResults().get(name)
      expect(detail).toBeDefined()
      expect(score).toBe(detail!.totalIncrease)
    }
  })

  it('全カードで凸数が混在しても一覧の合計点と内訳が個別計算に一致する', () => {
    const settings = emptySettings()
    settings.actionCounts = { [enums.ActionIdType.NormalLessonVo]: 5 }
    const levels = constant.OWNED_UNCAPS
    const uncaps = Object.fromEntries(data.AllCards.map(({ name }, index) => [name, levels[index % levels.length]]))
    const { result, unmount } = renderHook(() => useCardScores(data.AllCards, cardByName, settings, uncaps))
    const details = result.current.getCardResults()
    expect(details.size).toBe(data.AllCards.length)
    for (const card of data.AllCards) {
      const individual = result.current.calculateForCard(card, uncaps[card.name])
      expect(details.get(card.name), card.name).toEqual(individual)
      expect(result.current.cardScores.get(card.name), card.name).toBe(individual?.totalIncrease)
    }
    unmount()
  })

  it('アクション回数が0で calculateForCard は undefined を返す', () => {
    // アクション回数が全て0の状態で個別計算を試み、計算不要と判定されることを確認する
    // 計算入力（アクション回数）がない場合は undefined を返すのが正しい動作
    const settings = emptySettings()
    const { result } = renderHook(() => useCardScores(data.AllCards, cardByName, settings, {}))

    // ダミーサポートを作成して calculateForCard を呼び出す
    const dummyCard = {
      name: 'dummy',
      rarity: enums.RarityType.R,
      plan: enums.PlanType.Free,
      type: enums.CardType.Vocal,
      parameter_type: enums.ParameterType.Vocal,
      source: enums.SourceType.Gacha,
      release_date: '2024/01/01',
      abilities: [],
      events: [],
      p_item: null,
      skill_card: null,
    }
    // 計算入力がないので undefined が返ること
    expect(result.current.calculateForCard(dummyCard, enums.UncapType.Four)).toBeUndefined()
  })

  it('parameterBonusBase のみでもスコアが算出される', () => {
    // パラメータボーナスの基礎値のみ設定（アクション回数は0のまま）
    // パラボ% アビリティを持つサポートはパラボ基礎値だけでスコアが発生する
    const settings = emptySettings()
    settings.parameterBonusBase = { vocal: 50, dance: 0, visual: 0 }
    const { result } = renderHook(() => useCardScores(data.AllCards, cardByName, settings, {}))

    // パラメータボーナスのアビリティを持つサポートが計算対象に含まれること
    expect(result.current.getCardResults().size).toBeGreaterThan(0)
  })

  it('HIF選抜比率の変更がカード一覧スコアに反映される', () => {
    const paramBonusCard = data.AllCards.find((c) => c.abilities.some((a) => a.is_parameter_bonus))
    if (!paramBonusCard) return

    const ownType = paramBonusCard.parameter_type
    const otherType =
      ownType === enums.ParameterType.Vocal
        ? enums.ParameterType.Dance
        : ownType === enums.ParameterType.Dance
          ? enums.ParameterType.Visual
          : enums.ParameterType.Vocal

    const base = emptySettings()
    base.scenario = enums.ScenarioType.Hif
    base.difficulty = enums.DifficultyType.None
    base.useScheduleLimits = true
    base.actionCounts = { [enums.ActionIdType.Lesson]: 1 }
    base.hifLessonSplitSub = false
    base.hifExamRatios = [
      {
        vocal: ownType === enums.ParameterType.Vocal ? 1 : 0,
        dance: ownType === enums.ParameterType.Dance ? 1 : 0,
        visual: ownType === enums.ParameterType.Visual ? 1 : 0,
      },
      {
        vocal: ownType === enums.ParameterType.Vocal ? 1 : 0,
        dance: ownType === enums.ParameterType.Dance ? 1 : 0,
        visual: ownType === enums.ParameterType.Visual ? 1 : 0,
      },
      {
        vocal: ownType === enums.ParameterType.Vocal ? 1 : 0,
        dance: ownType === enums.ParameterType.Dance ? 1 : 0,
        visual: ownType === enums.ParameterType.Visual ? 1 : 0,
      },
    ]
    base.parameterBonusBase = { vocal: 1, dance: 1, visual: 1 }

    const compare = {
      ...base,
      hifExamRatios: [
        {
          vocal: otherType === enums.ParameterType.Vocal ? 1 : 0,
          dance: otherType === enums.ParameterType.Dance ? 1 : 0,
          visual: otherType === enums.ParameterType.Visual ? 1 : 0,
        },
        {
          vocal: otherType === enums.ParameterType.Vocal ? 1 : 0,
          dance: otherType === enums.ParameterType.Dance ? 1 : 0,
          visual: otherType === enums.ParameterType.Visual ? 1 : 0,
        },
        {
          vocal: otherType === enums.ParameterType.Vocal ? 1 : 0,
          dance: otherType === enums.ParameterType.Dance ? 1 : 0,
          visual: otherType === enums.ParameterType.Visual ? 1 : 0,
        },
      ],
    }

    const ownFocus = renderHook(() => useCardScores(data.AllCards, cardByName, base, {}))
    const otherFocus = renderHook(() => useCardScores(data.AllCards, cardByName, compare, {}))

    const ownScore = ownFocus.result.current.cardScores.get(paramBonusCard.name) ?? 0
    const otherScore = otherFocus.result.current.cardScores.get(paramBonusCard.name) ?? 0
    expect(ownScore).toBeGreaterThan(otherScore)
  })
})
