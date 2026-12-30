/** 画面と各Workerが独立したメモリで初期化する採点用WASM */
import wasmUrl from '../../../rust/unit-optimizer-wasm/target/wasm32-unknown-unknown/release/unit_optimizer_wasm.wasm?url'
import type { WasmOperation } from '../../types/enums'
import type { WasmBufferExports } from './invokeWasm'

/** WASMとの入出力契約。ポインターと長さはバイト単位で扱い、計算成功時の戻り値は1 */
type CardScoringWasmExports = WasmBufferExports & Record<WasmOperation, (pointer: number, length: number) => number>

let wasmExports: CardScoringWasmExports | null = null
let initialization: Promise<void> | null = null
/** 新しいWorkerにはコンパイル済みのコードだけを渡し、各計算のメモリは共有しない */
export let cardScoringModule: WebAssembly.Module | undefined
/**
 * 初期化済みのWASMから、カード採点と編成探索で共有する関数とメモリを取得する
 *
 * @returns 入出力領域の管理と各計算の呼び出しに使うWASM API
 * @throws 共有WASMインスタンスが初期化されていない場合
 */
export function getCardScoringWasmExports(): CardScoringWasmExports {
  if (!wasmExports) throw new Error('Rust/WASM has not been initialized')
  return wasmExports
}

/**
 * 同期的な採点に先立ってWASMを一度だけ初期化する。初期化中の呼び出しは同じPromiseを共有する
 *
 * @param source - 画面でコンパイル済みのモジュール、またはテスト用のバイナリ。省略時はWASMを取得する
 * @returns 初期化完了を通知するPromise
 * @throws WASMの取得、コンパイル、初期化に失敗した場合
 */
export function initializeCardScoringWasm(source?: BufferSource | WebAssembly.Module): Promise<void> {
  if (wasmExports) return Promise.resolve()
  if (initialization) return initialization

  initialization = (async () => {
    let module: WebAssembly.Module
    if (source) {
      module = source instanceof WebAssembly.Module ? source : await WebAssembly.compile(source)
    } else {
      const response = await fetch(wasmUrl)
      if (!response.ok) throw new Error(`WASM request failed: ${response.status}`)
      module = await WebAssembly.compileStreaming(response)
    }
    const instance = await WebAssembly.instantiate(module, {})
    cardScoringModule = module
    wasmExports = instance.exports as unknown as CardScoringWasmExports
  })().catch((error: unknown) => {
    initialization = null
    throw error
  })

  return initialization
}
