/** 最適編成計算の共通実行と中断通知の扱いを検証する */
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createUnitOptimizationQuery } from '../../application/query/unitOptimizationQuery'
import { createUnitOptimizerWorkerSlot, runUnitOptimizer } from '../../application/unitOptimizerRunner'
import * as constant from '../../constant'
import * as data from '../../data'
import { useUnitExhaustiveOptimizer } from '../../hooks/useUnitExhaustiveOptimizer'
import { ApplicationOperationStatus } from '../../types/application'
import type { UnitResult } from '../../types/unit'
import type { OptimizeInput } from '../../types/unitOptimizer'
import type {
  UnitOptimizerWorkerRequestMessage,
  UnitOptimizerWorkerResponseMessage,
} from '../../types/unitOptimizerWorker'
import { UnitOptimizerWorkerMessageType, WorkerCardMode } from '../../types/unitOptimizerWorker'
import { createCalculationSnapshot } from '../../utils/calculationSnapshot'
import { createDefaultSettings } from '../../utils/scoreSettings'
import {
  encodeOptimizerRequest,
  readOptimizerResponse,
  runUnitOptimizerWasm,
} from '../../utils/unitOptimizer/unitOptimizerWasm'
import { createUnitScoringContext, getOptimizerPlanCards } from '../../utils/unitOptimizer/unitScoringContext'
import { decodeWasmMessage, encodeWasmMessage } from '../../utils/wasm/wasmProtocol'

vi.mock(import('../../utils/unitOptimizer/unitOptimizerWasm'), async (original) => ({
  ...(await original()),
  runUnitOptimizerWasm: vi.fn(),
}))

function createInput(): OptimizeInput {
  return {
    settings: constant.DEFAULT_UNIT_SIMULATOR_SETTINGS,
    scoreSettings: createDefaultSettings(),
    cardUncaps: {},
    cardCountCustom: {},
    allCards: [...data.AllCards],
    cardByName: new Map(data.AllCards.map((card) => [card.name, card])),
    excludedCardNames: [],
  }
}

class MockWorker {
  onmessage: ((event: MessageEvent<UnitOptimizerWorkerResponseMessage>) => void) | null = null
  onerror: (() => void) | null = null
  onmessageerror: (() => void) | null = null
  terminate = vi.fn()
  postMessage = vi.fn<(message: UnitOptimizerWorkerRequestMessage, transfer: Transferable[]) => void>()

  respond(message: UnitOptimizerWorkerResponseMessage) {
    this.onmessage?.(new MessageEvent('message', { data: message }))
  }

  complete(result: UnitResult | null = null) {
    this.respond({
      type: UnitOptimizerWorkerMessageType.Done,
      requestId: this.postMessage.mock.lastCall?.[0].requestId,
      payload: {
        output: encodeWasmMessage({
          result,
          stats: { evaluatedCombos: 0, visitedNodes: 0, prunedNodes: 0, rentalBranchesVisited: 0, complete: true },
        }),
      },
    })
  }
}

function recordWorkers() {
  const workers: MockWorker[] = []
  vi.stubGlobal('Worker', function WorkerConstructor() {
    const worker = new MockWorker()
    workers.push(worker)
    return worker
  })
  return workers
}

function createQuery(getCurrentRevision?: () => string) {
  const input = createInput()
  const snapshot = createCalculationSnapshot({ ...input, unitSettings: input.settings, cardCountCustom: {} })
  return createUnitOptimizationQuery(snapshot, { revision: '1', getCurrentRevision })
}

function createResult(totalScore: number): UnitResult {
  const zero = { vocal: 0, dance: 0, visual: 0 }
  return {
    members: [],
    totalScore,
    totalParamBonusPercent: zero,
    parameterBonus: zero,
    parameterBonusBase: zero,
    outsideParamBonusPercent: zero,
  }
}

describe('application/unitOptimizerRunner', () => {
  const mockedUnitOptimizer = vi.mocked(runUnitOptimizerWasm)

  beforeEach(() => {
    mockedUnitOptimizer.mockReset()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('準備中に読み込めなかったWorkerを次の計算へ渡さない', async () => {
    const workers = recordWorkers()
    const slot = createUnitOptimizerWorkerSlot()
    slot.prepare()
    slot.prepare()
    expect(workers).toHaveLength(1)
    workers[0].onerror?.()
    expect(workers[0].terminate).toHaveBeenCalledOnce()

    const pending = runUnitOptimizer({ input: createInput(), workerSlot: slot })
    workers[1].complete(createResult(10))
    expect((await pending).result?.totalScore).toBe(10)
    slot.dispose()
    expect(workers[1].terminate).toHaveBeenCalledOnce()
  })

  it('パネル内で事前計算と通常計算のWorkerを共有し、待機中だけ期限と画面破棄で終了する', async () => {
    vi.useFakeTimers()
    const workers = recordWorkers()
    const input = createInput()
    const hook = renderHook(useUnitExhaustiveOptimizer, {
      initialProps: {
        input,
        setResult: vi.fn(),
        setIsCalculating: vi.fn(),
        setHasCalculated: vi.fn(),
        applyOptimizedResult: vi.fn(),
      },
    })
    expect(workers).toHaveLength(1)
    expect(workers[0].postMessage).not.toHaveBeenCalled()
    act(() => {
      vi.advanceTimersByTime(constant.OPTIMIZER_PRECOMPUTE_DELAY_MS)
    })
    expect(decodeWasmMessage(workers[0].postMessage.mock.calls[0][0].payload.input)).toMatchObject({
      workerCards: WorkerCardMode.Replace,
      cards: expect.arrayContaining([expect.arrayContaining([input.allCards[0].name])]),
    })
    act(() => workers[0].complete())
    expect(workers[0].terminate).not.toHaveBeenCalled()
    act(() => hook.result.current.optimizeRemaining())
    act(() => hook.result.current.optimizeRemaining())
    await act(async () => {
      await Promise.resolve()
    })
    expect(workers).toHaveLength(1)
    expect(workers[0].postMessage).toHaveBeenCalledTimes(2)
    act(() => {
      vi.advanceTimersByTime(constant.OPTIMIZER_WORKER_IDLE_MS)
    })
    expect(workers[0].terminate).not.toHaveBeenCalled()
    act(() => workers[0].complete())
    act(() => {
      vi.advanceTimersByTime(constant.OPTIMIZER_WORKER_IDLE_MS)
    })
    expect(workers[0].terminate).toHaveBeenCalledOnce()
    act(() => hook.result.current.optimizeRemaining())
    await act(async () => {
      await Promise.resolve()
    })
    expect(workers).toHaveLength(2)
    act(() => workers[1].complete())
    hook.unmount()
    expect(workers[1].terminate).toHaveBeenCalledOnce()
  })

  it('Worker未対応環境ではPromise形式で完了結果を返す', async () => {
    vi.stubGlobal('Worker', undefined)
    mockedUnitOptimizer.mockResolvedValueOnce(null)

    const result = await runUnitOptimizer({ input: createInput() })

    expect(result).toEqual({ status: ApplicationOperationStatus.Complete, result: null })
    expect(mockedUnitOptimizer).toHaveBeenCalledTimes(1)
  })

  it('開始前にAbortSignalが中断済みなら計算を起動しない', async () => {
    vi.stubGlobal('Worker', undefined)
    const controller = new AbortController()
    controller.abort()

    const result = await runUnitOptimizer({ input: createInput(), signal: controller.signal })

    expect(result).toEqual({ status: ApplicationOperationStatus.Aborted, result: null })
    expect(mockedUnitOptimizer).not.toHaveBeenCalled()
  })

  it('Worker実行中のAbortSignalでWorkerを終了しPromiseを中断する', async () => {
    const worker = new MockWorker()
    vi.stubGlobal('Worker', function WorkerConstructor() {
      return worker
    })
    const controller = new AbortController()

    const resultPromise = runUnitOptimizer({ input: createInput(), signal: controller.signal })
    controller.abort()
    const result = await resultPromise

    expect(result).toEqual({ status: ApplicationOperationStatus.Aborted, result: null })
    expect(worker.terminate).toHaveBeenCalledTimes(1)
  })

  it('画面側の非同期結果よりAbortSignalの中断を優先する', async () => {
    vi.stubGlobal('Worker', undefined)
    let resolveOptimization: ((result: null) => void) | undefined
    mockedUnitOptimizer.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveOptimization = resolve
        }),
    )
    const controller = new AbortController()
    const resultPromise = runUnitOptimizer({ input: createInput(), signal: controller.signal })
    await Promise.resolve()

    controller.abort()
    await expect(resultPromise).resolves.toEqual({ status: ApplicationOperationStatus.Aborted, result: null })
    resolveOptimization?.(null)
  })

  it('Worker本体は完了時もエラー時も受け取った要求番号を返す', async () => {
    const scope = {
      onmessage: vi.fn<(event: MessageEvent<UnitOptimizerWorkerRequestMessage>) => Promise<void>>(),
      postMessage: vi.fn<(message: UnitOptimizerWorkerResponseMessage) => void>(),
    }
    vi.stubGlobal('self', scope)
    await import('../../workers/unitOptimizerWorker')
    const input = createInput()
    for (const [requestId, bytes] of [
      [3, encodeOptimizerRequest(input, getOptimizerPlanCards(input), true)],
      [4, encodeOptimizerRequest(input, undefined, false)],
      [5, new Uint8Array([255])],
    ] as const) {
      const data: UnitOptimizerWorkerRequestMessage = {
        type: UnitOptimizerWorkerMessageType.Start,
        requestId,
        payload: { input: bytes },
      }
      await scope.onmessage(new MessageEvent('message', { data }))
    }
    const messages = scope.postMessage.mock.calls.map(([message]) => message)
    expect(messages).toMatchObject([
      { type: UnitOptimizerWorkerMessageType.Done, requestId: 3 },
      { type: UnitOptimizerWorkerMessageType.Done, requestId: 4 },
      { type: UnitOptimizerWorkerMessageType.Error, requestId: 5 },
    ])
    const results = messages.slice(0, 2).map((message) => {
      if (message.type !== UnitOptimizerWorkerMessageType.Done) throw new Error('完了通知がありません')
      return readOptimizerResponse(decodeWasmMessage(message.payload.output), input.cardByName)
    })
    expect(results[0]?.members).toHaveLength(constant.UNIT_SIZE)
    expect(results[0]).toEqual(results[1])
    for (const member of results[0]?.members ?? []) expect(member.card).toBe(input.cardByName.get(member.card.name))
  })

  it('応答を復元できないWorkerを再利用せず、その条件だけ画面側で計算する', async () => {
    const workers = recordWorkers()
    mockedUnitOptimizer.mockResolvedValueOnce(createResult(42))
    const pending = runUnitOptimizer({ input: createInput(), workerSlot: createUnitOptimizerWorkerSlot() })
    const [worker] = workers
    worker.respond({
      type: UnitOptimizerWorkerMessageType.Done,
      requestId: worker.postMessage.mock.calls[0][0].requestId,
      payload: { output: encodeWasmMessage({}) },
    })
    expect((await pending).result?.totalScore).toBe(42)
    expect(mockedUnitOptimizer).toHaveBeenCalledTimes(1)
    expect(worker.terminate).toHaveBeenCalledTimes(1)
  })

  it('同名カードの編集と一覧の並び替えは再利用中のWorkerにも送り直す', async () => {
    const workers = recordWorkers()
    const workerSlot = createUnitOptimizerWorkerSlot()
    const input = createInput()
    const [a, b] = input.allCards.filter((card) => card.plan === input.settings.plan)
    const edited = { ...a }
    // カード名はWASM用の配列の先頭に置く
    const sentCard = (name: string) => expect.objectContaining({ 0: name })
    for (const allCards of [
      [a, b],
      [a, b],
      [edited, b],
      [b, edited],
    ]) {
      const pending = runUnitOptimizer({ input: { ...input, allCards }, workerSlot })
      workers[0].complete()
      await pending
    }
    expect(workers).toHaveLength(1)
    expect(
      workers[0].postMessage.mock.calls.map(([msg, transfer]) => {
        expect(transfer).toEqual([msg.payload.input.buffer])
        return decodeWasmMessage(msg.payload.input)
      }),
    ).toMatchObject([
      { workerCards: WorkerCardMode.Replace, cards: [sentCard(a.name), sentCard(b.name)] },
      { workerCards: WorkerCardMode.Reuse, cards: [] },
      { workerCards: WorkerCardMode.Replace, cards: [sentCard(edited.name), sentCard(b.name)] },
      { workerCards: WorkerCardMode.Replace, cards: [sentCard(b.name), sentCard(edited.name)] },
    ])
    workerSlot.dispose()
  })

  it('比較ごとにWorkerを1つだけ起動し、条件ごとに入力と通知先を切り替える', async () => {
    const workers = recordWorkers()
    const query = createQuery()
    const onProgress = vi.fn()
    const onBetter = vi.fn()
    const pending = query.compare(
      [
        { patch: { unitSettings: { initialParams: { vocal: 10, dance: 0, visual: 0 } } } },
        { patch: { unitSettings: { lockedCards: ['存在しないカード'] } } },
        { patch: { unitSettings: { initialParams: { vocal: 20, dance: 0, visual: 0 } } } },
      ],
      { onProgress, onBetter },
    )
    const [worker] = workers
    const first = worker.postMessage.mock.calls[0][0]
    worker.complete(null)
    await Promise.resolve()
    expect(workers).toHaveLength(1)
    expect(worker.terminate).not.toHaveBeenCalled()
    expect(worker.postMessage).toHaveBeenCalledTimes(2)
    const second = worker.postMessage.mock.calls[1][0]
    const base = createInput()
    const vocal = createUnitScoringContext(base).nonSupportParams.vocal - base.settings.initialParams.vocal
    expect(decodeWasmMessage(first.payload.input)).toMatchObject({
      nonSupportParams: { vocal: vocal + 10 },
      workerCards: WorkerCardMode.Replace,
      scoreContext: { rules: expect.any(Object) },
    })
    expect(decodeWasmMessage(second.payload.input)).toMatchObject({
      nonSupportParams: { vocal: vocal + 20 },
      workerCards: WorkerCardMode.Reuse,
      cards: [],
      scoreContext: { rules: null },
    })
    expect(first.payload.module).toBeInstanceOf(WebAssembly.Module)
    expect(second.payload.module).toBeUndefined()
    expect(second.requestId).not.toBe(first.requestId)

    // 同じWorkerに遅れて届いた前の条件の通知で、次の条件を完了させない
    const progress = { type: UnitOptimizerWorkerMessageType.Progress, payload: { done: 1, total: 2 } } as const
    worker.respond({ ...progress, requestId: first.requestId })
    worker.respond({
      type: UnitOptimizerWorkerMessageType.Done,
      requestId: first.requestId,
      payload: { output: new Uint8Array() },
    })
    worker.respond({ ...progress, requestId: second.requestId })
    const result = createResult(99)
    worker.respond({ type: UnitOptimizerWorkerMessageType.Better, requestId: second.requestId, payload: { result } })
    worker.complete(result)

    expect((await pending).variants).toMatchObject([{ result: null }, { valid: false }, { result }])
    expect(onProgress).toHaveBeenCalledExactlyOnceWith(2, 1, 2)
    expect(onBetter).toHaveBeenCalledExactlyOnceWith(2, result)
    expect(worker.terminate).toHaveBeenCalledTimes(1)
    expect(worker.onmessage).toBeNull()
    expect(worker.onerror).toBeNull()
    expect(worker.onmessageerror).toBeNull()
    expect(mockedUnitOptimizer).not.toHaveBeenCalled()
  })

  it('同じ問い合わせを並行して比較しても、一方の中断で他方のWorkerを止めない', async () => {
    const workers = recordWorkers()
    const query = createQuery()
    const variants = [{ patch: {} }, { patch: {} }]
    const controller = new AbortController()
    const cancelled = query.compare(variants, { signal: controller.signal })
    const other = query.compare(variants)
    expect(workers).toHaveLength(2)
    workers[0].complete(createResult(1))
    workers[1].complete(createResult(2))
    await Promise.resolve()
    expect(workers[0].postMessage).toHaveBeenCalledTimes(2)
    controller.abort()
    await expect(cancelled).resolves.toMatchObject({ status: ApplicationOperationStatus.Aborted, variants: [] })
    expect(workers[0].terminate).toHaveBeenCalledTimes(1)
    expect(workers[1].terminate).not.toHaveBeenCalled()
    workers[1].complete(createResult(3))
    expect((await other).variants.map((v) => v.result?.totalScore)).toEqual([2, 3])
    expect(workers[1].terminate).toHaveBeenCalledTimes(1)
  })

  it('条件変更で比較を打ち切った場合も待機中のWorkerを終了する', async () => {
    const workers = recordWorkers()
    let revision = '1'
    const pending = createQuery(() => revision).compare([{ patch: {} }, { patch: {} }])
    revision = '2'
    workers[0].complete()
    await expect(pending).resolves.toMatchObject({ status: ApplicationOperationStatus.Stale, variants: [] })
    expect(workers[0].postMessage).toHaveBeenCalledTimes(1)
    expect(workers[0].terminate).toHaveBeenCalledTimes(1)
  })

  it('計算エラーを返したWorkerは終了し、次の条件は新しいWorkerで計算する', async () => {
    const workers = recordWorkers()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const pending = createQuery().compare([{ patch: {} }, { patch: {} }])
    workers[0].respond({
      type: UnitOptimizerWorkerMessageType.Error,
      requestId: workers[0].postMessage.mock.calls[0][0].requestId,
      payload: { message: '計算エラー' },
    })
    await Promise.resolve()
    expect(workers).toHaveLength(2)
    expect(workers[0].terminate).toHaveBeenCalledTimes(1)
    workers[1].complete(createResult(10))
    expect((await pending).variants.map((v) => v.result?.totalScore)).toEqual([undefined, 10])
    expect(mockedUnitOptimizer).not.toHaveBeenCalled()
    expect(workers[1].terminate).toHaveBeenCalledTimes(1)
  })

  it('WASMモジュールを複製できないときは同じWorkerに入力だけを再送する', async () => {
    const worker = new MockWorker()
    worker.postMessage.mockImplementationOnce(() => {
      throw new DOMException('複製失敗', 'DataCloneError')
    })
    vi.stubGlobal('Worker', function WorkerConstructor() {
      return worker
    })
    const pending = runUnitOptimizer({ input: createInput() })
    const [[first], [retry]] = worker.postMessage.mock.calls
    expect(first.payload.module).toBeInstanceOf(WebAssembly.Module)
    expect(retry.payload.module).toBeUndefined()
    expect(retry.payload.input).toBe(first.payload.input)
    worker.complete(createResult(20))
    expect((await pending).result?.totalScore).toBe(20)
    expect(mockedUnitOptimizer).not.toHaveBeenCalled()
  })

  it.each(['postMessage', 'onerror', 'onmessageerror'] as const)(
    '再利用時に%sで失敗したらWorkerを止め、該当条件だけを画面側で採点する',
    async (failure) => {
      const workers = recordWorkers()
      mockedUnitOptimizer.mockResolvedValueOnce(createResult(20))
      const pending = createQuery().compare([{ patch: {} }, { patch: {} }])
      const [worker] = workers
      if (failure === 'postMessage') {
        worker.postMessage.mockImplementationOnce(() => {
          throw new Error('送信失敗')
        })
      }
      worker.complete(createResult(10))
      await Promise.resolve()
      if (failure !== 'postMessage') {
        // 同じ障害で複数の通知が来ても再試行は1回に限る
        const notify = worker[failure]
        notify?.()
        notify?.()
      }
      expect((await pending).variants.map((v) => v.result?.totalScore)).toEqual([10, 20])
      expect(mockedUnitOptimizer).toHaveBeenCalledTimes(1)
      expect(worker.terminate).toHaveBeenCalledTimes(1)
    },
  )
})
