/** 共有出力領域を使うWASM関数の呼び出しとJSONの受け渡しを担当する */
import type { WasmOperation } from '../../types/enums'
import { isRecord } from '../valueValidation'
import { decodeWasmMessage, encodeWasmMessage } from './wasmProtocol'

/** 入力を呼び出し側で確保し、出力を次の呼び出しまで保持するWASMの共通契約 */
export interface WasmBufferExports {
  /** 入力の書き込みと応答の読み出しで共有する線形メモリ */
  memory: WebAssembly.Memory
  /** 要求のバイト数を指定して入力領域を確保する。失敗時は0 */
  binary_alloc: (size: number) => number
  /** 確保時と同じアドレスとバイト数で入力領域を解放する */
  binary_dealloc: (pointer: number, size: number) => void
  /** 次の応答で上書きされる出力領域の先頭アドレス */
  binary_output_ptr: () => number
  /** 直近の応答が占めるバイト数 */
  binary_output_len: () => number
}

/** 計算中にメモリが拡張される場合があるため、応答は呼び出し後のバッファから読み出す */
function outputBytes(wasm: WasmBufferExports): Uint8Array {
  return new Uint8Array(wasm.memory.buffer, wasm.binary_output_ptr(), wasm.binary_output_len())
}

/**
 * JSONの要求をWASMへ渡し、計算や応答の復号が失敗しても入力領域を解放する
 *
 * @param wasm - 呼び出す関数と同じインスタンスのメモリと入出力用関数
 * @param request - JSONとして送る入力値
 * @param operation - エラーで失敗箇所を識別するための処理名
 * @param run - 入力を読み取り、WASMの共有出力領域に結果を書き込む関数
 * @returns 成功した計算のJSON応答。呼び出し元で用途ごとの型を検証する
 * @throws 入力領域の確保、計算、JSONの変換のいずれかに失敗した場合
 */
export function invokeWasm(
  wasm: WasmBufferExports,
  request: unknown,
  operation: WasmOperation,
  run: (pointer: number, length: number) => number,
): unknown {
  return decodeWasmMessage(invokeWasmBytes(wasm, encodeWasmMessage(request), operation, run))
}

/**
 * 送信前に符号化した要求を、そのままWASMへ渡す
 *
 * @param wasm - 呼び出す関数と同じインスタンス
 * @param bytes - UTF-8の入力
 * @param operation - エラーに含める操作名
 * @param run - WASMの計算関数
 * @returns 次の計算まで有効な共有出力。Workerから送信するときはコピーする
 */
export function invokeWasmBytes(
  wasm: WasmBufferExports,
  bytes: Uint8Array,
  operation: WasmOperation,
  run: (pointer: number, length: number) => number,
): Uint8Array {
  const pointer = wasm.binary_alloc(bytes.byteLength)
  if (!pointer) throw new Error(`Rust/WASM ${operation} input allocation failed`)
  let status: number
  try {
    new Uint8Array(wasm.memory.buffer, pointer, bytes.byteLength).set(bytes)
    status = run(pointer, bytes.byteLength)
  } finally {
    wasm.binary_dealloc(pointer, bytes.byteLength)
  }
  // 入力解放時にメモリが拡張されても、最新のバッファから応答を取得する
  if (status === 1) return outputBytes(wasm)
  // 理由付きの失敗だけ新しい応答を持つ。出力のない失敗で前回の計算結果を読み込まない
  if (status === 2) {
    const error = decodeWasmMessage(outputBytes(wasm))
    if (isRecord(error) && typeof error.error === 'string') {
      throw new Error(`Rust/WASM ${operation} failed: ${error.error}`)
    }
  }
  throw new Error(`Rust/WASM ${operation} failed with status ${status}`)
}
