/** 最適編成のWASM計算を画面とは別のスレッドで実行し、完了または計算エラーを通知する */
import { WasmOperation } from '../types/enums'
import type {
  UnitOptimizerWorkerRequestMessage,
  UnitOptimizerWorkerResponseMessage,
} from '../types/unitOptimizerWorker'
import { UnitOptimizerWorkerMessageType } from '../types/unitOptimizerWorker'
import { invokeWasmBytes } from '../utils/wasm/invokeWasm'
import { getCardScoringWasmExports, initializeCardScoringWasm } from '../utils/wasm/scoringInstance'

interface WorkerScopeLike {
  onmessage: ((event: MessageEvent<UnitOptimizerWorkerRequestMessage>) => void) | null
  postMessage: (message: UnitOptimizerWorkerResponseMessage, transfer?: Transferable[]) => void
}

const workerScope = self as unknown as WorkerScopeLike

workerScope.onmessage = async (event: MessageEvent<UnitOptimizerWorkerRequestMessage>) => {
  if (event.data.type !== UnitOptimizerWorkerMessageType.Start) return
  const { requestId } = event.data
  try {
    const { input, module } = event.data.payload
    await initializeCardScoringWasm(module)
    const wasm = getCardScoringWasmExports()
    const operation = WasmOperation.UnitOptimizer
    // 次回も使うWASMのメモリは渡さず、今回の応答分だけ切り出して転送する
    const output = invokeWasmBytes(wasm, input, operation, wasm[operation]).slice()
    workerScope.postMessage({ type: UnitOptimizerWorkerMessageType.Done, requestId, payload: { output } }, [
      output.buffer,
    ])
  } catch (error) {
    // 計算の失敗をWorker自体の障害と区別し、画面側で同じ計算を繰り返さないようにする
    const message: UnitOptimizerWorkerResponseMessage = {
      type: UnitOptimizerWorkerMessageType.Error,
      requestId,
      payload: { message: error instanceof Error ? error.message : 'unknown worker error' },
    }
    workerScope.postMessage(message)
  }
}
