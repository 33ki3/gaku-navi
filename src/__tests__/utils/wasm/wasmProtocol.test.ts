/** WASMとのJSONの受け渡しと、失敗時の応答・メモリの扱いを検証する */
import { describe, expect, it, vi } from 'vitest'
import * as constant from '../../../constant'
import { AllCards } from '../../../data'
import * as enums from '../../../types/enums'
import type { SupportCard } from '../../../types/card'
import { getCardScoringWasmExports } from '../../../utils/calculator/cardScoringWasm'
import { createDefaultSettings } from '../../../utils/scoreSettings'
import {
  encodeOptimizerRequest,
  readOptimizerResponse,
  runUnitOptimizerWasm,
} from '../../../utils/unitOptimizer/unitOptimizerWasm'
import { getOptimizerPlanCards } from '../../../utils/unitOptimizer/unitScoringContext'
import { invokeWasm, invokeWasmBytes } from '../../../utils/wasm/invokeWasm'
import { decodeWasmMessage, encodeWasmMessage } from '../../../utils/wasm/wasmProtocol'

describe('WASMメッセージ', () => {
  it('Workerのカード一覧だけを再利用し、除外指定と空の一覧への差し替えを反映する', async () => {
    const input = {
      settings: constant.DEFAULT_UNIT_SIMULATOR_SETTINGS,
      scoreSettings: createDefaultSettings(),
      allCards: [...AllCards],
      cardByName: new Map(AllCards.map((card) => [card.name, card])),
      cardUncaps: {},
      excludedCardNames: [],
    }
    const wasm = getCardScoringWasmExports()
    const operation = enums.WasmOperation.UnitOptimizer
    const run = (excludedCardNames: string[], cards?: SupportCard[], sendRules = false) => {
      const bytes = encodeOptimizerRequest({ ...input, excludedCardNames }, cards, sendRules)
      const output = invokeWasmBytes(wasm, bytes, operation, wasm[operation])
      return readOptimizerResponse(decodeWasmMessage(output), input.cardByName)
    }
    expect(() => run([], undefined, true)).toThrow('Missing cards')
    const first = run([], getOptimizerPlanCards(input), true)
    if (!first) throw new Error('初回の編成がありません')
    const excludedCardNames = [first.members[0].card.name]
    const expected = await runUnitOptimizerWasm({ ...input, excludedCardNames })
    expect(expected).not.toEqual(first)
    expect(run(excludedCardNames)).toEqual(expected)
    run([], [])
    expect(run([])).toBeNull()
  })

  it('Workerに既定凸のカードを再送せず、0凸と未所持は区別する', () => {
    const [a, b, c] = AllCards
    const input = {
      settings: constant.DEFAULT_UNIT_SIMULATOR_SETTINGS,
      scoreSettings: { ...createDefaultSettings(), useFixedUncap: false },
      allCards: [a, b, c],
      cardByName: new Map(AllCards.map((card) => [card.name, card])),
      cardUncaps: {
        [a.name]: constant.DEFAULT_UNCAP,
        [b.name]: enums.UncapType.Zero,
        [c.name]: enums.UncapType.NotOwned,
      },
      excludedCardNames: [],
    }
    const message = decodeWasmMessage(encodeOptimizerRequest(input, undefined, false))
    expect(message).toMatchObject({ scoreContext: { rules: null } })
    expect(message).toHaveProperty('cardUncaps', { [b.name]: enums.UncapType.Zero, [c.name]: enums.UncapType.NotOwned })
    input.scoreSettings.useFixedUncap = true
    expect(decodeWasmMessage(encodeOptimizerRequest(input, undefined, false))).not.toHaveProperty('cardUncaps')
  })

  it('JSONをUTF-8経由で符号化・復号する', () => {
    const decoded = decodeWasmMessage(
      encodeWasmMessage({
        optional: undefined,
        nested: [{ name: 'テストカード', score: 12.5 }, Number.POSITIVE_INFINITY],
      }),
    )

    expect(decoded).toEqual({ nested: [{ name: 'テストカード', score: 12.5 }, null] })
  })

  it('不正なJSONを復号すると例外を投げる', () => {
    expect(() => decodeWasmMessage(new TextEncoder().encode('{'))).toThrow()
  })

  it('計算エラーの理由を伝え、出力のない失敗で前回の理由を再利用しない', () => {
    const wasm = getCardScoringWasmExports()
    const operation = enums.WasmOperation.UnitOptimizer
    expect(() => invokeWasm(wasm, {}, operation, wasm.run_full_unit_optimizer_binary)).toThrow(
      `Rust/WASM ${operation} failed: Invalid optimizer request`,
    )
    expect(() => invokeWasm(wasm, {}, operation, () => 0)).toThrow(`Rust/WASM ${operation} failed with status 0`)
  })

  it('計算中や入力解放時にメモリが拡張されても新しい応答を読み、不正なJSONでも入力領域を解放する', () => {
    const memory = new WebAssembly.Memory({ initial: 1 })
    const wasm = {
      memory,
      binary_alloc: () => 8,
      binary_dealloc: vi.fn(() => memory.grow(1)),
      binary_output_ptr: () => 32,
      binary_output_len: () => 1,
    }
    const request = { name: 'テスト' }
    const length = encodeWasmMessage(request).byteLength
    const output = invokeWasm(wasm, request, enums.WasmOperation.CardScoring, (pointer, size) => {
      expect(decodeWasmMessage(new Uint8Array(memory.buffer, pointer, size))).toEqual(request)
      memory.grow(1)
      new Uint8Array(memory.buffer)[32] = '7'.charCodeAt(0)
      return 1
    })
    expect(output).toBe(7)
    expect(wasm.binary_dealloc).toHaveBeenCalledExactlyOnceWith(8, length)

    wasm.binary_dealloc.mockClear()
    new Uint8Array(memory.buffer)[32] = '{'.charCodeAt(0)
    expect(() => invokeWasm(wasm, request, enums.WasmOperation.CardScoring, () => 1)).toThrow(SyntaxError)
    expect(wasm.binary_dealloc).toHaveBeenCalledExactlyOnceWith(8, length)
  })
})
