/**
 * 総当たり最適化の実行、進捗、キャンセルを管理する
 *
 * 重い最適編成計算の起動・終了と、古い結果を無効にする制御をまとめる
 * 最適編成の表示内容と計算の進行管理を分ける
 */
import { type Dispatch, type SetStateAction, useCallback, useEffect, useRef, useState } from 'react'

import { createUnitOptimizerWorkerSlot, runOptimizerAsync } from '../application/unitOptimizerRunner'
import * as constant from '../constant'
import type { ExhaustiveProgress, UnitResult } from '../types/unit'
import type { OptimizeInput } from '../types/unitOptimizer'
import { isSameDomainValue } from '../utils/domainRevision'
import { getLockedRentalCardName } from '../utils/unitCardSelection'
import { isUnitResultSynchronized } from '../utils/unitSelectedCards'

/** 総当たり最適化フックの引数 */
interface UseUnitExhaustiveOptimizerOptions {
  input: OptimizeInput
  applyOptimizedResult: (optimized: UnitResult) => void
  setResult: Dispatch<SetStateAction<UnitResult | null>>
  setHasCalculated: Dispatch<SetStateAction<boolean>>
  setIsCalculating: Dispatch<SetStateAction<boolean>>
}

/** 総当たり最適化フックの返却値 */
interface UnitExhaustiveOptimizerState {
  /** 残り枠の探索を始め、条件が一致する事前計算があれば結果を再利用する */
  optimizeRemaining: () => void
  /** 呼び出し元が明示的に探索を中断する操作。現在の画面には中断ボタンを設けていない */
  cancelOptimize: () => void
  /** 候補がなく、最適化結果を得られなかった状態 */
  noCandidates: boolean
  /** 現在の探索進捗。探索中でない場合はnull */
  exhaustiveProgress: ExhaustiveProgress | null
}

/** 事前計算もボタン操作も同じ探索を使い、押すまでは画面と保存値に触れない */
interface OptimizerRun {
  input: OptimizeInput
  controller: AbortController
  /** undefinedは未完了、nullは候補なし */
  result?: UnitResult | null
  /** 反映後の6枠は次の実行で照合する */
  applied?: boolean
  /** ボタンから実行したときだけ結果を確定する */
  onDone?: (result: UnitResult | null) => void
  best?: UnitResult
}

/**
 * 保存で作り直された設定も照合し、手動編集やレンタル固定先の変更を区別する
 *
 * @param run - 直近の探索と反映済みの結果
 * @param after - 現在の入力
 * @returns 前の探索を継続または再利用できる場合はtrue
 */
function hasSameOptimizerInput(run: OptimizerRun, after: OptimizeInput): boolean {
  const before = run.input
  if (before.allCards !== after.allCards || before.cardByName !== after.cardByName) return false
  if (run.applied && run.result && before.settings !== after.settings) {
    const { selectedCards, rentalCardName } = after.settings
    if (!isUnitResultSynchronized(run.result, selectedCards, rentalCardName)) return false
    if (getLockedRentalCardName(before.settings) !== getLockedRentalCardName(after.settings)) return false
    if (!isSameDomainValue({ ...before.settings, selectedCards, rentalCardName }, after.settings)) return false
  } else if (!isSameDomainValue(before.settings, after.settings)) return false
  return (
    isSameDomainValue(before.scoreSettings, after.scoreSettings) &&
    isSameDomainValue(before.cardUncaps, after.cardUncaps) &&
    isSameDomainValue(before.cardCountCustom, after.cardCountCustom) &&
    isSameDomainValue(before.excludedCardNames, after.excludedCardNames)
  )
}

/**
 * 最適編成パネルの表示中だけ、直近の探索結果と計算済みのWorkerを保持する
 *
 * @param options - 計算条件と画面への反映処理
 * @returns 実行・キャンセル操作と進捗状態
 */
export function useUnitExhaustiveOptimizer(options: UseUnitExhaustiveOptimizerOptions): UnitExhaustiveOptimizerState {
  const { input, applyOptimizedResult, setResult, setHasCalculated, setIsCalculating } = options
  const [exhaustiveProgress, setExhaustiveProgress] = useState<ExhaustiveProgress | null>(null)
  const [noCandidates, setNoCandidates] = useState(false)
  const [workerSlot] = useState(() => createUnitOptimizerWorkerSlot(constant.OPTIMIZER_WORKER_IDLE_MS))
  const runRef = useRef<OptimizerRun | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const stop = useCallback(() => {
    clearTimeout(timer.current)
    runRef.current?.controller.abort()
    runRef.current = null
  }, [])

  // パネルを閉じた後に結果が届いても、次の編成や保存値を上書きしない
  useEffect(() => {
    workerSlot.prepare()
    return () => {
      stop()
      workerSlot.dispose()
    }
  }, [stop, workerSlot])

  const start = useCallback(
    ({ input, controller }: OptimizerRun) => {
      const { signal } = controller
      runOptimizerAsync({
        input,
        workerSlot,
        signal,
        isCancelled: () => signal.aborted,
        onProgress: (done, total) => {
          if (!signal.aborted && runRef.current?.onDone)
            setExhaustiveProgress({ done: Math.min(Math.max(done, 0), total), total })
        },
        onBetter: (result) => {
          const run = runRef.current
          if (run?.controller !== controller || !run.onDone) return
          runRef.current = { ...run, best: result }
          setResult(result)
        },
        onDone: (result) => {
          const run = runRef.current
          if (run?.controller !== controller) return
          if (run.onDone) run.onDone(result)
          else runRef.current = { ...run, result }
        },
      })
    },
    [workerSlot, setResult],
  )

  useEffect(() => {
    if (runRef.current && hasSameOptimizerInput(runRef.current, input)) return

    // 条件変更時は途中結果も古いので確定せず、操作が落ち着いてから再探索する
    stop()
    if (typeof Worker === 'undefined') return
    timer.current = setTimeout(() => {
      const run = { input, controller: new AbortController() }
      runRef.current = run
      start(run)
    }, constant.OPTIMIZER_PRECOMPUTE_DELAY_MS)
  }, [input, start, stop])

  const cancelOptimize = useCallback(() => {
    // 条件変更による中断と区別し、途中結果の通知があった場合だけ確定する。現在のWASMは最終結果のみを返す
    const best = runRef.current?.best
    stop()
    if (best) {
      setResult(best)
      setHasCalculated(true)
      applyOptimizedResult(best)
    }
  }, [stop, setResult, setHasCalculated, applyOptimizedResult])

  const optimizeRemaining = useCallback(() => {
    clearTimeout(timer.current)
    if (runRef.current && !hasSameOptimizerInput(runRef.current, input)) stop()
    const prepared = runRef.current
    if (prepared?.onDone) return
    const controller = prepared?.controller ?? new AbortController()
    const { signal } = controller

    const clearProgress = () => {
      setIsCalculating(false)
      setExhaustiveProgress(null)
    }
    const finalize = (result: UnitResult | null) => {
      if (runRef.current?.controller !== controller) return
      signal.removeEventListener(constant.ABORT_EVENT_NAME, clearProgress)
      // 候補なしは再試行できるようにし、成功時は古いコールバックと途中経過を残さない
      runRef.current = result && { input, controller, result, applied: true }
      if (result !== null) {
        setResult(result)
        applyOptimizedResult(result)
      }
      setNoCandidates(result === null)
      clearProgress()
    }

    // 完了済みなら開始待ちと計算中表示の両方を省く
    if (prepared?.result !== undefined) {
      setHasCalculated(true)
      finalize(prepared.result)
      return
    }

    runRef.current = {
      input,
      controller,
      onDone: prepared ? (result) => queueMicrotask(() => finalize(result)) : finalize,
    }
    signal.addEventListener(constant.ABORT_EVENT_NAME, clearProgress, { once: true })
    setIsCalculating(true)
    // 事前計算はもう動いているので、次の描画を待たずに完了を受け取る
    if (prepared) {
      setHasCalculated(true)
      return
    }
    // Workerには同じ操作中の中断を確認してから送る。画面側で計算する場合だけ描画を待つ
    const begin = () => {
      if (runRef.current?.controller !== controller) return
      setHasCalculated(true)
      start(runRef.current)
    }
    if (typeof Worker === 'undefined') requestAnimationFrame(begin)
    else queueMicrotask(begin)
  }, [input, applyOptimizedResult, start, stop, setResult, setHasCalculated, setIsCalculating])

  return { optimizeRemaining, cancelOptimize, noCandidates, exhaustiveProgress }
}
