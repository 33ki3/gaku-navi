/** 最適編成の完了タイミングと事前計算の再利用・無効化を検証する */
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runOptimizerAsync } from '../../application/unitOptimizerRunner'
import * as constant from '../../constant'
import * as data from '../../data'
import { useUnitExhaustiveOptimizer } from '../../hooks/useUnitExhaustiveOptimizer'
import * as enums from '../../types/enums'
import type { UnitResult } from '../../types/unit'
import type { OptimizeInput } from '../../types/unitOptimizer'
import { createEmptyResult } from '../../utils/calculator/emptyCardResult'
import { createDefaultSettings } from '../../utils/scoreSettings'

vi.mock(import('../../application/unitOptimizerRunner'), async (original) => ({
  ...(await original()),
  runOptimizerAsync: vi.fn(),
}))

function createInput(settings = constant.DEFAULT_UNIT_SIMULATOR_SETTINGS): OptimizeInput {
  return {
    settings,
    scoreSettings: createDefaultSettings(),
    cardUncaps: {},
    cardCountCustom: {},
    allCards: [...data.AllCards],
    cardByName: new Map(data.AllCards.map((card) => [card.name, card])),
    excludedCardNames: [],
  }
}

function renderOptimizer(input = createInput()) {
  const options = {
    input,
    applyOptimizedResult: vi.fn(),
    setResult: vi.fn(),
    setHasCalculated: vi.fn(),
    setIsCalculating: vi.fn(),
  }
  const hook = renderHook(useUnitExhaustiveOptimizer, { initialProps: options })
  const changeInput = (next: OptimizeInput) => hook.rerender({ ...options, input: next })
  return { ...hook, ...options, changeInput }
}

// 次の描画フレームへ進めず、同じ操作中の中断を確認するマイクロタスクまで実行する
async function flushWorkerStart() {
  await act(async () => {
    await Promise.resolve()
  })
}

describe('useUnitExhaustiveOptimizer', () => {
  const mockedRunOptimizerAsync = vi.mocked(runOptimizerAsync)
  const zero = { vocal: 0, dance: 0, visual: 0 }
  const optimized: UnitResult = {
    members: data.AllCards.slice(0, constant.UNIT_SIZE).map((card, index) => ({
      card,
      uncap: enums.UncapType.Four,
      isRental: index === constant.UNIT_SIZE - 1,
      result: createEmptyResult(card),
      supportSynergy: 0,
      supportSynergyDetail: {},
      synergyProviders: [],
      paramBonusPercent: zero,
    })),
    totalScore: 123,
    totalParamBonusPercent: zero,
    parameterBonus: zero,
    parameterBonusBase: zero,
    outsideParamBonusPercent: zero,
  }

  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('Worker', function WorkerConstructor() {
      return { terminate: vi.fn() }
    })
    mockedRunOptimizerAsync.mockReset()
    mockedRunOptimizerAsync.mockReturnValue(new Worker('test'))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('開始直前と実行中の連打で同じ探索の開始・確定を重ねない', async () => {
    const hook = renderOptimizer()
    const click = hook.result.current.optimizeRemaining
    act(() => {
      click()
      click()
    })
    await flushWorkerStart()
    act(click)
    await flushWorkerStart()
    expect(hook.setIsCalculating).toHaveBeenCalledExactlyOnceWith(true)
    expect(mockedRunOptimizerAsync).toHaveBeenCalledOnce()
    act(() => mockedRunOptimizerAsync.mock.calls[0][0].onDone(optimized))
    expect(hook.applyOptimizedResult).toHaveBeenCalledExactlyOnceWith(optimized)
    hook.unmount()
  })

  it('事前計算中に同じ設定を読み直しても中断せず、完了を最初の描画前でも受け取る', async () => {
    const input = createInput()
    const hook = renderOptimizer(input)
    act(() => {
      vi.advanceTimersByTime(constant.OPTIMIZER_PRECOMPUTE_DELAY_MS)
    })
    const first = mockedRunOptimizerAsync.mock.calls[0][0]
    hook.changeInput({ ...input, settings: structuredClone(input.settings) })
    expect(first.signal?.aborted).toBe(false)
    act(hook.result.current.optimizeRemaining)
    await act(async () => first.onDone(optimized))
    expect(hook.applyOptimizedResult).toHaveBeenCalledExactlyOnceWith(optimized)
    expect(mockedRunOptimizerAsync).toHaveBeenCalledOnce()
    hook.unmount()
  })

  it('Workerは次の描画を待たずに開始し、完了通知と同時に進捗を消して結果を確定する', async () => {
    const hook = renderOptimizer()
    act(() => hook.result.current.optimizeRemaining())
    expect(hook.setIsCalculating).toHaveBeenCalledWith(true)
    expect(mockedRunOptimizerAsync).not.toHaveBeenCalled()

    await flushWorkerStart()
    const run = mockedRunOptimizerAsync.mock.calls[0][0]
    act(() => run.onProgress(2, 10))
    expect(hook.result.current.exhaustiveProgress).toEqual({ done: 2, total: 10 })
    act(() => run.onDone(optimized))

    expect(hook.setResult).toHaveBeenCalledExactlyOnceWith(optimized)
    expect(hook.applyOptimizedResult).toHaveBeenCalledExactlyOnceWith(optimized)
    expect(hook.result.current.exhaustiveProgress).toBeNull()
    expect(hook.setIsCalculating).toHaveBeenLastCalledWith(false)
    hook.unmount()
  })

  it('Workerがなければ、画面側の計算を始める前に描画を待つ', async () => {
    vi.stubGlobal('Worker', undefined)
    const hook = renderOptimizer()
    act(hook.result.current.optimizeRemaining)
    await flushWorkerStart()
    expect(mockedRunOptimizerAsync).not.toHaveBeenCalled()
    act(() => {
      vi.advanceTimersToNextFrame()
    })
    expect(mockedRunOptimizerAsync).toHaveBeenCalledOnce()
    hook.unmount()
  })

  it('完了済みの事前計算は計算中表示や描画待ちを挟まず一度だけ反映する', () => {
    const hook = renderOptimizer()
    act(() => {
      vi.advanceTimersByTime(constant.OPTIMIZER_PRECOMPUTE_DELAY_MS)
    })
    mockedRunOptimizerAsync.mock.calls[0][0].onDone(optimized)
    expect(hook.setResult).not.toHaveBeenCalled()

    act(() => hook.result.current.optimizeRemaining())

    expect(mockedRunOptimizerAsync).toHaveBeenCalledTimes(1)
    expect(hook.setHasCalculated).toHaveBeenCalledWith(true)
    expect(hook.setIsCalculating).not.toHaveBeenCalledWith(true)
    expect(hook.setResult).toHaveBeenCalledExactlyOnceWith(optimized)
    expect(hook.applyOptimizedResult).toHaveBeenCalledExactlyOnceWith(optimized)
    expect(hook.setIsCalculating).toHaveBeenLastCalledWith(false)
    hook.unmount()
  })

  it('事前計算の候補なしは即時表示し、次の操作では再試行できる', async () => {
    const hook = renderOptimizer()
    act(() => {
      vi.advanceTimersByTime(constant.OPTIMIZER_PRECOMPUTE_DELAY_MS)
    })
    mockedRunOptimizerAsync.mock.calls[0][0].onDone(null)
    act(() => hook.result.current.optimizeRemaining())
    expect(hook.result.current.noCandidates).toBe(true)
    expect(hook.applyOptimizedResult).not.toHaveBeenCalled()
    act(() => hook.result.current.optimizeRemaining())
    await flushWorkerStart()
    expect(mockedRunOptimizerAsync).toHaveBeenCalledTimes(2)
    act(() => mockedRunOptimizerAsync.mock.calls[1][0].onDone(optimized))
    expect(hook.result.current.noCandidates).toBe(false)
    hook.unmount()
  })

  it('自動編成の反映で設定が複製されても、同じ条件の再実行では探索しない', async () => {
    const input = createInput()
    const hook = renderOptimizer(input)
    act(() => hook.result.current.optimizeRemaining())
    await flushWorkerStart()
    act(() => mockedRunOptimizerAsync.mock.calls[0][0].onDone(optimized))

    // 統合版では編成保存時に点数設定・凸数・回数調整も同じ値で作り直される
    const selectedCards = optimized.members.map((member) => member.card.name)
    hook.changeInput({
      ...input,
      settings: { ...input.settings, selectedCards, rentalCardName: selectedCards[constant.UNIT_SIZE - 1] },
      scoreSettings: structuredClone(input.scoreSettings),
      cardUncaps: { ...input.cardUncaps },
      cardCountCustom: { ...input.cardCountCustom },
    })
    act(() => {
      vi.advanceTimersByTime(constant.OPTIMIZER_PRECOMPUTE_DELAY_MS)
    })
    hook.setIsCalculating.mockClear()
    act(() => hook.result.current.optimizeRemaining())
    expect(hook.setIsCalculating).not.toHaveBeenCalledWith(true)
    expect(hook.setResult).toHaveBeenLastCalledWith(optimized)
    await flushWorkerStart()
    expect(mockedRunOptimizerAsync).toHaveBeenCalledTimes(1)
    hook.unmount()
  })

  it('レンタルと通常枠の固定が入れ替わったら同じ6枚でも再探索する', async () => {
    const selectedCards = optimized.members.map((member) => member.card.name)
    const input = createInput({
      ...constant.DEFAULT_UNIT_SIMULATOR_SETTINGS,
      selectedCards,
      lockedCards: [selectedCards[0], selectedCards[constant.UNIT_SIZE - 1]],
      rentalCardName: selectedCards[0],
      unifyRentalLock: true,
    })
    const hook = renderOptimizer(input)
    act(() => hook.result.current.optimizeRemaining())
    await flushWorkerStart()
    act(() => mockedRunOptimizerAsync.mock.calls[0][0].onDone(optimized))
    hook.changeInput({
      ...input,
      settings: { ...input.settings, rentalCardName: selectedCards[constant.UNIT_SIZE - 1] },
    })
    act(() => hook.result.current.optimizeRemaining())
    await flushWorkerStart()
    expect(mockedRunOptimizerAsync).toHaveBeenCalledTimes(2)
    hook.unmount()
  })

  it('固定条件が変わらない再実行では前回の結果を使い、手動で1枚外したら再探索する', async () => {
    const selectedCards = optimized.members.map((member) => member.card.name)
    const input = createInput({
      ...constant.DEFAULT_UNIT_SIMULATOR_SETTINGS,
      selectedCards,
      lockedCards: [selectedCards[0], selectedCards[constant.UNIT_SIZE - 1]],
      rentalCardName: selectedCards[constant.UNIT_SIZE - 1],
    })
    const hook = renderOptimizer(input)
    act(() => hook.result.current.optimizeRemaining())
    await flushWorkerStart()
    act(() => mockedRunOptimizerAsync.mock.calls[0][0].onDone(optimized))
    hook.changeInput({ ...input, settings: structuredClone(input.settings) })
    act(() => hook.result.current.optimizeRemaining())
    await flushWorkerStart()
    expect(mockedRunOptimizerAsync).toHaveBeenCalledTimes(1)

    hook.changeInput({
      ...input,
      settings: { ...input.settings, selectedCards: selectedCards.map((name, index) => (index === 1 ? null : name)) },
    })
    act(() => hook.result.current.optimizeRemaining())
    await flushWorkerStart()
    expect(mockedRunOptimizerAsync).toHaveBeenCalledTimes(2)
    hook.unmount()
  })

  it.each([
    ['凸数', { cardUncaps: { [data.AllCards[0].name]: enums.UncapType.Zero } }],
    [
      '回数調整',
      { cardCountCustom: { [data.AllCards[0].name]: { selfTrigger: { [enums.ActionIdType.PDrinkAcquire]: 0 } } } },
    ],
    ['除外', { excludedCardNames: [data.AllCards[0].name] }],
    ['カード一覧', { allCards: data.AllCards.slice(1) }],
    [
      '点数設定',
      { scoreSettings: { ...createDefaultSettings(), parameterBonusBase: { vocal: 123, dance: 0, visual: 0 } } },
    ],
  ] as const)('%sを変更したら、以前の計算結果を再利用しない', async (_, change) => {
    const input = createInput()
    const hook = renderOptimizer(input)
    act(() => hook.result.current.optimizeRemaining())
    await flushWorkerStart()
    act(() => mockedRunOptimizerAsync.mock.calls[0][0].onDone(optimized))
    hook.changeInput({ ...input, ...change })
    act(() => hook.result.current.optimizeRemaining())
    await flushWorkerStart()
    expect(mockedRunOptimizerAsync).toHaveBeenCalledTimes(2)
    hook.unmount()
  })

  it('実行中の事前計算を再利用し、候補がないときも追加の描画を待たずに終了する', async () => {
    const hook = renderOptimizer()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(constant.OPTIMIZER_PRECOMPUTE_DELAY_MS)
    })
    expect(mockedRunOptimizerAsync).toHaveBeenCalledTimes(1)

    act(() => hook.result.current.optimizeRemaining())
    await flushWorkerStart()
    expect(mockedRunOptimizerAsync).toHaveBeenCalledTimes(1)
    expect(hook.setIsCalculating).toHaveBeenCalledWith(true)
    expect(hook.setHasCalculated).toHaveBeenCalledWith(true)

    const precomputeOptions = mockedRunOptimizerAsync.mock.calls[0][0]
    await act(async () => {
      precomputeOptions.onDone(null)
      await Promise.resolve()
    })

    expect(hook.result.current.noCandidates).toBe(true)
    expect(hook.applyOptimizedResult).not.toHaveBeenCalled()
    expect(hook.setIsCalculating).toHaveBeenLastCalledWith(false)
    hook.unmount()
  })

  it('送信直前にキャンセルした計算は起動しない', async () => {
    const hook = renderOptimizer()
    act(() => hook.result.current.optimizeRemaining())
    act(() => hook.result.current.cancelOptimize())
    await flushWorkerStart()
    expect(mockedRunOptimizerAsync).not.toHaveBeenCalled()
    expect(hook.setHasCalculated).not.toHaveBeenCalled()
    expect(hook.setIsCalculating).toHaveBeenLastCalledWith(false)
    hook.unmount()
  })

  it('手動キャンセルで確定した途中結果は次の最適編成に再利用しない', async () => {
    const hook = renderOptimizer()
    act(() => hook.result.current.optimizeRemaining())
    await flushWorkerStart()
    const run = mockedRunOptimizerAsync.mock.calls[0][0]
    act(() => {
      run.onBetter(optimized)
      hook.result.current.cancelOptimize()
    })
    expect(run.signal?.aborted).toBe(true)
    expect(hook.applyOptimizedResult).toHaveBeenCalledExactlyOnceWith(optimized)
    act(() => hook.result.current.optimizeRemaining())
    await flushWorkerStart()
    expect(mockedRunOptimizerAsync).toHaveBeenCalledTimes(2)
    hook.unmount()
  })

  it('事前計算の完了直後にキャンセルしたときは結果を確定しない', async () => {
    const hook = renderOptimizer()
    act(() => {
      vi.advanceTimersByTime(constant.OPTIMIZER_PRECOMPUTE_DELAY_MS)
    })
    act(() => hook.result.current.optimizeRemaining())
    await flushWorkerStart()
    await act(async () => {
      mockedRunOptimizerAsync.mock.calls[0][0].onDone(optimized)
      hook.result.current.cancelOptimize()
    })
    expect(hook.setResult).not.toHaveBeenCalled()
    expect(hook.applyOptimizedResult).not.toHaveBeenCalled()
    expect(hook.result.current.noCandidates).toBe(false)
    expect(hook.setIsCalculating).toHaveBeenLastCalledWith(false)
    hook.unmount()
  })

  it.each(['開始前', '実行中'])('通常計算の%sに条件を変更したら古い編成を保存しない', async (timing) => {
    const input = createInput()
    const hook = renderOptimizer(input)
    act(() => hook.result.current.optimizeRemaining())
    if (timing === '実行中') await flushWorkerStart()
    hook.changeInput({ ...input, settings: { ...input.settings, paramCapOverride: 3000 } })
    await flushWorkerStart()
    if (timing === '実行中') {
      const oldRun = mockedRunOptimizerAsync.mock.calls[0][0]
      expect(oldRun.isCancelled()).toBe(true)
      act(() => oldRun.onDone(optimized))
    } else {
      expect(mockedRunOptimizerAsync).not.toHaveBeenCalled()
    }
    expect(hook.setIsCalculating).toHaveBeenLastCalledWith(false)
    expect(hook.applyOptimizedResult).not.toHaveBeenCalled()
    expect(hook.result.current.noCandidates).toBe(false)
    hook.unmount()
  })

  it('ボタンから待っている事前計算の中断を候補なしとして扱わない', async () => {
    const input = createInput()
    const hook = renderOptimizer(input)
    act(() => {
      vi.advanceTimersByTime(constant.OPTIMIZER_PRECOMPUTE_DELAY_MS)
      hook.result.current.optimizeRemaining()
    })
    await flushWorkerStart()
    const pending = mockedRunOptimizerAsync.mock.calls[0][0]
    hook.changeInput({ ...input, cardUncaps: { [data.AllCards[0].name]: enums.UncapType.Zero } })
    expect(pending.signal?.aborted).toBe(true)
    await act(async () => pending.onCancel?.())
    expect(hook.setIsCalculating).toHaveBeenLastCalledWith(false)
    expect(hook.result.current.noCandidates).toBe(false)
    expect(hook.applyOptimizedResult).not.toHaveBeenCalled()
    hook.unmount()
  })

  it('パネルを閉じたら未完了の探索結果を保存しない', async () => {
    const hook = renderOptimizer()
    act(() => hook.result.current.optimizeRemaining())
    await flushWorkerStart()
    const run = mockedRunOptimizerAsync.mock.calls[0][0]
    hook.unmount()
    expect(run.isCancelled()).toBe(true)
    act(() => run.onDone(optimized))
    expect(hook.applyOptimizedResult).not.toHaveBeenCalled()
  })

  it('設定変更時に古い事前計算を中断する', async () => {
    const firstInput = createInput()
    const secondInput = createInput({
      ...constant.DEFAULT_UNIT_SIMULATOR_SETTINGS,
      paramCapOverride: 3000,
    })
    const hook = renderOptimizer(firstInput)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(constant.OPTIMIZER_PRECOMPUTE_DELAY_MS)
    })
    const firstOptions = mockedRunOptimizerAsync.mock.calls[0][0]
    hook.changeInput(secondInput)

    expect(firstOptions.signal?.aborted).toBe(true)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(constant.OPTIMIZER_PRECOMPUTE_DELAY_MS)
    })
    expect(mockedRunOptimizerAsync).toHaveBeenCalledTimes(2)
    hook.unmount()
  })
})
