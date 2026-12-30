/**
 * バックグラウンド総当たり計算で使うメッセージ型
 *
 * 画面とバックグラウンド計算の間で同じ形式を使い、
 * 計算開始・進捗・完了の通知を取り違えないようにする
 */
import type { ExhaustiveProgress, UnitResult } from './unit'

/** WASMにはカード一覧の差し替えと再利用を明示し、通常の採点では保持しない */
export const WorkerCardMode = {
  Replace: 'replace',
  Reuse: 'reuse',
} as const
export type WorkerCardMode = (typeof WorkerCardMode)[keyof typeof WorkerCardMode]

/** バックグラウンド計算との通信メッセージ種別 */
export const UnitOptimizerWorkerMessageType = {
  Start: 'start',
  Progress: 'progress',
  Better: 'better',
  Done: 'done',
  Error: 'error',
} as const

/** 同じWorkerを再利用するときに、前の条件の通知を識別する */
interface UnitOptimizerWorkerMessage {
  /** 再利用するWorkerの要求番号。単発の計算では省略する */
  requestId?: number
}

/** バックグラウンド計算の開始要求 */
export interface UnitOptimizerWorkerStartRequest extends UnitOptimizerWorkerMessage {
  type: (typeof UnitOptimizerWorkerMessageType)['Start']
  payload: {
    /** 画面で組み立てたWASMの入力。カード本体を別途複製せずバッファを移す */
    input: Uint8Array<ArrayBuffer>
    /** 初回にだけ送る画面側でコンパイル済みのWASM */
    module?: WebAssembly.Module
  }
}

/** バックグラウンド計算の進捗通知 */
export interface UnitOptimizerWorkerProgressResponse extends UnitOptimizerWorkerMessage {
  type: (typeof UnitOptimizerWorkerMessageType)['Progress']
  payload: ExhaustiveProgress
}

/** バックグラウンド計算中に見つかった最良結果の通知 */
export interface UnitOptimizerWorkerBetterResponse extends UnitOptimizerWorkerMessage {
  type: (typeof UnitOptimizerWorkerMessageType)['Better']
  payload: {
    result: UnitResult | null
  }
}

/** バックグラウンド計算の完了通知 */
export interface UnitOptimizerWorkerDoneResponse extends UnitOptimizerWorkerMessage {
  type: (typeof UnitOptimizerWorkerMessageType)['Done']
  payload: {
    /** カード名だけを含むWASMの応答。画面のマスタへ照合してカードを復元する */
    output: Uint8Array<ArrayBuffer>
  }
}

/** バックグラウンド計算の異常通知 */
export interface UnitOptimizerWorkerErrorResponse extends UnitOptimizerWorkerMessage {
  type: (typeof UnitOptimizerWorkerMessageType)['Error']
  payload: {
    message: string
  }
}

/** バックグラウンド計算へ送るメッセージ */
export type UnitOptimizerWorkerRequestMessage = UnitOptimizerWorkerStartRequest

/** バックグラウンド計算から受け取るメッセージ */
export type UnitOptimizerWorkerResponseMessage =
  | UnitOptimizerWorkerProgressResponse
  | UnitOptimizerWorkerBetterResponse
  | UnitOptimizerWorkerDoneResponse
  | UnitOptimizerWorkerErrorResponse
