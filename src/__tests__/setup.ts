/** テストで使うカードマスタを、ブラウザ起動時と同じ初期化経路へ渡す */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cwd } from 'node:process'
import { initializeCards } from '../data/card/cards'
import { initializePIdols } from '../data/pIdol'
import rawCards from '../data/json/cards.json'
import rawPIdols from '../data/json/pIdol.json'
import { initializeI18n } from '../i18n'
import { initializeCardScoringWasm } from '../utils/calculator/cardScoringWasm'
import ja from '../i18n/locales/ja.json'

initializeCards(rawCards)
initializePIdols(rawPIdols)
await initializeI18n(ja)
const wasmFile = readFileSync(
  resolve(cwd(), 'rust/unit-optimizer-wasm/target/wasm32-unknown-unknown/release/unit_optimizer_wasm.wasm'),
)
const wasmBytes = new Uint8Array(wasmFile.byteLength)
wasmBytes.set(wasmFile)
await initializeCardScoringWasm(wasmBytes.buffer)
