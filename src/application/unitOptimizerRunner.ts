/**
 * 最適編成計算を補助スレッドまたは画面側で実行する共通処理
 *
 * 画面操作と条件比較が同じ実行経路を使えるよう、補助スレッドの起動・進捗・
 * 中断・利用できない場合の代替実行をここへ集約する
 */
import * as constant from '../constant'
import type { ApplicationOperationStatusType } from '../types/application'
import { ApplicationOperationStatus } from '../types/application'
import type { SupportCard } from '../types/card'
import type { UnitResult } from '../types/unit'
import type { OptimizeInput } from '../types/unitOptimizer'
import type {
  UnitOptimizerWorkerRequestMessage,
  UnitOptimizerWorkerResponseMessage,
} from '../types/unitOptimizerWorker'
import { UnitOptimizerWorkerMessageType } from '../types/unitOptimizerWorker'
import {
  encodeOptimizerRequest,
  readOptimizerResponse,
  runUnitOptimizerWasm,
} from '../utils/unitOptimizer/unitOptimizerWasm'
import { getOptimizerPlanCards } from '../utils/unitOptimizer/unitScoringContext'
import { cardScoringModule } from '../utils/wasm/scoringInstance'
import { decodeWasmMessage } from '../utils/wasm/wasmProtocol'

function createOptimizerWorker() {
  return new Worker(new URL('../workers/unitOptimizerWorker.ts', import.meta.url), { type: 'module' })
}

/**
 * 比較処理または編成パネル単位で、待機中のWorkerを1個だけ次の計算へ引き渡す
 *
 * @param idleMs - 待機中の解放期限。比較処理は終了時に必ず解放するため指定不要
 * @returns 待機中のWorkerと要求番号の管理操作
 */
export function createUnitOptimizerWorkerSlot(idleMs?: number) {
  let idle: { worker: Worker; cards?: readonly SupportCard[] } | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  const take = () => {
    clearTimeout(timer)
    const entry = idle
    idle = null
    return entry
  }
  const dispose = () => take()?.worker.terminate()
  const put = (worker: Worker, cards?: readonly SupportCard[]) => {
    dispose()
    idle = { worker, cards }
    if (idleMs !== undefined) timer = setTimeout(dispose, idleMs)
  }
  return {
    nextRequestId: 0,
    take,
    dispose,
    put,
    // パネルを開いた時点で起動だけ済ませる。設定が落ち着くまでカードも条件も送らない
    prepare() {
      if (idle || typeof Worker === 'undefined') return
      try {
        const worker = createOptimizerWorker()
        worker.onerror = () => {
          if (idle?.worker === worker) dispose()
        }
        put(worker)
      } catch {
        // 起動できなければ、計算要求時の通常の代替処理に任せる
      }
    },
  }
}

type UnitOptimizerWorkerSlot = ReturnType<typeof createUnitOptimizerWorkerSlot>

/** 画面の探索と条件比較で共通の入力と実行環境 */
interface OptimizerRequest {
  /** 最適化入力 */
  input: OptimizeInput
  /** 同じパネル・比較内の再利用に使う保管先 */
  workerSlot?: UnitOptimizerWorkerSlot
  /** 外部からの中断通知 */
  signal?: AbortSignal
}

/** 探索中の中断条件と経過通知 */
interface OptimizerCallbacks {
  isCancelled: () => boolean
  onProgress: (done: number, total: number) => void
  onBetter: (result: UnitResult) => void
}

/** コールバックで結果を受け取る場合は正常終了と中断を分けて扱う */
interface RunOptimizerOptions extends OptimizerRequest, OptimizerCallbacks {
  /** 完了通知（キャンセルされた場合は呼ばれない） */
  onDone: (result: UnitResult | null) => void
  /** AbortSignalまたはisCancelledで中断したときの通知 */
  onCancel?: () => void
}

/** Promiseで受け取る場合は進捗通知と中断条件を省略できる */
type RunUnitOptimizerOptions = OptimizerRequest & Partial<OptimizerCallbacks>

/** 非同期最適化の終了状態と結果 */
interface UnitOptimizerRunResult {
  /** 完了・AbortSignal中断・その他のキャンセルを区別する */
  status: Exclude<ApplicationOperationStatusType, typeof ApplicationOperationStatus.Stale>
  /** 完了した場合の結果。候補がなければnull */
  result: UnitResult | null
}

/**
 * Workerで最適編成を探索する。Workerが使えない場合は画面側で実行し、同期計算中は中断できない
 *
 * @param options - 編成条件、中断の判定と結果の通知先
 * @returns 実行中のWorker。起動前に中断した場合や画面側で計算を始めた場合はnull
 */
export function runOptimizerAsync(options: RunOptimizerOptions): Worker | null {
  const { input, isCancelled, signal, onProgress, onBetter, onDone, onCancel, workerSlot } = options
  let activeWorker: Worker | null = null
  let finished = false

  const isSignalAborted = () => signal?.aborted ?? false
  const shouldCancel = () => isSignalAborted() || isCancelled()
  let handleAbort = () => {}
  const cleanupSignal = () => signal?.removeEventListener(constant.ABORT_EVENT_NAME, handleAbort)
  // 条件ごとの通知先と入力を切り離す。単発の計算や失敗したWorkerはここで終了する
  const releaseWorker = (cards?: readonly SupportCard[]) => {
    const worker = activeWorker
    if (!worker) return
    activeWorker = null
    worker.onmessage = null
    worker.onerror = null
    worker.onmessageerror = null
    if (workerSlot && cards) workerSlot.put(worker, cards)
    else worker.terminate()
  }
  // 中断時は完了通知を出さず、登録した中断監視だけを片付ける
  const notifyCancel = () => {
    if (finished) return
    finished = true
    cleanupSignal()
    onCancel?.()
  }
  // 完了時は中断通知と重複しないよう、一度だけ結果を返す
  const finish = (result: UnitResult | null) => {
    if (finished) return
    finished = true
    cleanupSignal()
    onDone(result)
  }
  // 中断通知を受けたら、補助スレッドを止めてから中断結果を確定する
  handleAbort = () => {
    releaseWorker()
    notifyCancel()
  }

  if (isSignalAborted()) {
    notifyCancel()
    return null
  }
  signal?.addEventListener(constant.ABORT_EVENT_NAME, handleAbort, { once: true })

  // 画面側の同期計算中は中断できないため、完了時にも中断状態を確認する
  const runOnMainThread = () => {
    if (finished) return
    void runUnitOptimizerWasm(input)
      .then((result) => {
        if (finished) return
        if (shouldCancel()) {
          notifyCancel()
          return
        }
        finish(result)
      })
      .catch((error: unknown) => {
        if (finished) return
        if (shouldCancel()) {
          notifyCancel()
          return
        }
        console.error('Main-thread Rust/WASM optimization failed:', error)
        finish(null)
      })
  }

  if (typeof Worker === 'undefined') {
    runOnMainThread()
    return null
  }

  try {
    // 同名カードの編集や並び替えも検出できるよう、対象カードの参照と順序を照合する
    const cards = getOptimizerPlanCards(input)
    const cached = workerSlot?.take()
    // 起動しただけのWorkerは初回のカード一覧とWASMモジュールをまだ持っていない
    const loaded = cached?.cards
    const sameCards = loaded?.length === cards.length && cards.every((card, i) => card === loaded[i])
    const worker = cached?.worker ?? createOptimizerWorker()
    const requestId = workerSlot ? workerSlot.nextRequestId++ : undefined
    activeWorker = worker
    // 計算の準備中に中断された場合は、入力を送らずに終了する
    if (finished) {
      releaseWorker()
      return null
    }

    worker.onmessage = (event: MessageEvent<UnitOptimizerWorkerResponseMessage>) => {
      if (finished || activeWorker !== worker || event.data.requestId !== requestId) return
      // 中断通知を受けた場合は、監視側で補助スレッドを止める
      if (shouldCancel()) {
        handleAbort()
        return
      }
      const message = event.data

      if (message.type === UnitOptimizerWorkerMessageType.Progress) {
        onProgress(message.payload.done, message.payload.total)
        return
      }
      if (message.type === UnitOptimizerWorkerMessageType.Better && message.payload.result) {
        onBetter(message.payload.result)
        return
      }
      if (message.type === UnitOptimizerWorkerMessageType.Done) {
        let result: UnitResult | null
        try {
          result = readOptimizerResponse(decodeWasmMessage(message.payload.output), input.cardByName)
        } catch {
          handleWorkerError()
          return
        }
        releaseWorker(cards)
        finish(result)
        return
      }
      if (message.type === UnitOptimizerWorkerMessageType.Error) {
        // 計算失敗時に同じ処理で画面をブロックしないよう、再試行せず結果なしで終了する
        releaseWorker()
        console.error('Worker optimization failed:', message.payload.message)
        finish(null)
      }
    }

    // Workerの異常や受信失敗時は、現在の条件だけを画面側で実行し直す
    const handleWorkerError = () => {
      if (finished || activeWorker !== worker) return
      releaseWorker()
      if (shouldCancel()) {
        notifyCancel()
        return
      }
      runOnMainThread()
    }
    worker.onerror = handleWorkerError
    worker.onmessageerror = handleWorkerError

    // 計算条件は毎回渡す。カード本体だけはWorkerに残っている同じ一覧を使える
    const workerPayload = encodeOptimizerRequest(input, sameCards ? undefined : cards, !loaded)
    const workerInput: UnitOptimizerWorkerRequestMessage = {
      type: UnitOptimizerWorkerMessageType.Start,
      requestId,
      payload: { input: workerPayload, module: loaded ? undefined : cardScoringModule },
    }
    try {
      worker.postMessage(workerInput, [workerPayload.buffer])
    } catch (error) {
      // モジュールを複製できない環境ではWorker自身がWASMを読み込む
      if (!workerInput.payload.module || !(error instanceof DOMException && error.name === 'DataCloneError'))
        throw error
      worker.postMessage({ ...workerInput, payload: { input: workerPayload } }, [workerPayload.buffer])
    }
    return worker
  } catch {
    // Workerの作成や入力の送信に失敗した場合は画面側で実行する
    releaseWorker()
    runOnMainThread()
    return null
  }
}

/**
 * 通知を受け取る計算を、終了状態と結果を返す処理へ変換する
 *
 * @param options - 入力、中断通知、進捗・結果の通知
 * @returns 完了・中断状態と最適化結果
 */
export function runUnitOptimizer(options: RunUnitOptimizerOptions): Promise<UnitOptimizerRunResult> {
  return new Promise((resolve) => {
    const isCancelled = () => options.signal?.aborted || options.isCancelled?.() || false
    const onCancel = () =>
      resolve({
        status: options.signal?.aborted ? ApplicationOperationStatus.Aborted : ApplicationOperationStatus.Cancelled,
        result: null,
      })

    if (isCancelled()) return onCancel()
    runOptimizerAsync({
      ...options,
      isCancelled,
      onProgress: options.onProgress ?? (() => {}),
      onBetter: options.onBetter ?? (() => {}),
      onDone: (result) => {
        if (isCancelled()) return onCancel()
        resolve({ status: ApplicationOperationStatus.Complete, result })
      },
      onCancel,
    })
  })
}
