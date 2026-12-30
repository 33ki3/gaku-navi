/** 一覧用のカードマスタをWASMと共有し、点数一覧と必要なカードの内訳を取得する */
import * as constant from '../../constant'
import type { CardScoreCalculationContext } from '../../types/calculation'
import type { CardCalculationResult, CardCountCustom, ScoreSettings, SupportCard } from '../../types/card'
import * as enums from '../../types/enums'
import { isFiniteNumber } from '../valueValidation'
import {
  type CardScoringEntry,
  createWasmScoreContext,
  invokeScoringWasm,
  isWasmCardResult,
  toCardScoringInput,
} from './cardScoringWasm'

/** 一覧の表示に必要な合計点と、同じ条件で採点した内訳へのアクセス手段 */
export interface CardListScores {
  /** ソートと一覧表示にすぐ利用できる点数 */
  cardScores: Map<string, number>
  /** 指定したカードだけを採点する。未所持などの対象外はundefined */
  getCardResult: (name: string) => CardCalculationResult | undefined
  /** 一括で全件の内訳が必要な場合だけ呼び出す */
  getCardResults: () => Map<string, CardCalculationResult>
}

// 登録済みの一覧と採点条件はこの画面のWASMと同じ寿命を持ち、ページの再読み込み時に両方とも破棄される
let registeredCards: readonly SupportCard[] = []
let registeredIndices = new Map<SupportCard, number>()
let registeredContext: string | undefined

// 同名カードの編集や並び替えも検知するため、登録時の参照と順序を照合する
function runCardListWasm(
  allCards: readonly SupportCard[],
  entries: readonly CardScoringEntry[],
  settings: ScoreSettings,
  context: CardScoreCalculationContext,
  options: { details?: boolean; uncaps?: readonly number[] },
): unknown[] {
  // 一覧で登録済みの1枚は、詳細画面で凸数を変えるたびにマスタから再送しない
  const replaceCatalog =
    !(allCards.length === 1 && registeredIndices.has(allCards[0])) &&
    (registeredCards.length !== allCards.length || allCards.some((card, i) => registeredCards[i] !== card))
  const indices = replaceCatalog ? new Map(allCards.map((card, index) => [card, index])) : registeredIndices
  // 一覧・内訳・凸別比較で条件が同じときだけ、前回の対応表と回数を使う
  const conditions = JSON.stringify([
    context.effectiveCounts,
    context.parameterBonusRows,
    settings.includeSelfTrigger,
    settings.includePItem,
  ])
  const request = {
    ...options,
    catalog: replaceCatalog ? allCards.map(toCardScoringInput) : undefined,
    context:
      conditions === registeredContext
        ? undefined
        : createWasmScoreContext(
            context.effectiveCounts,
            context.parameterBonusRows,
            settings.includeSelfTrigger,
            settings.includePItem,
          ),
    cards: entries.map(({ card, uncap, custom }) => {
      const index = indices.get(card)
      if (index === undefined) throw new Error(`Unknown card in list: ${card.name}`)
      // RustのListEntryと同じ順。回数を調整したカードだけ3項目目を渡す
      return custom ? [index, uncap, custom] : [index, uncap]
    }),
  }

  const values = invokeScoringWasm(request, enums.WasmOperation.CardListScoring)
  registeredContext = conditions
  if (replaceCatalog) {
    registeredCards = allCards.slice()
    registeredIndices = indices
  }
  if (!Array.isArray(values) || values.length !== entries.length * (options.uncaps?.length ?? 1)) {
    throw new Error('Invalid Rust/WASM list length')
  }
  return values
}

function readTotals(values: unknown[]): number[] {
  if (!values.every(isFiniteNumber)) {
    throw new Error('Invalid Rust/WASM list totals')
  }
  return values
}

/** 所持状態を変えず、回数調整を含む0〜4凸の点数をカード別にまとめる */
export function calculateUncapScores(
  cards: readonly SupportCard[],
  settings: ScoreSettings,
  context: CardScoreCalculationContext,
  custom: CardCountCustom,
): ReadonlyMap<string, readonly number[]> {
  const scores = new Map<string, number[]>()
  if (cards.length === 0) return scores
  const width = constant.OWNED_UNCAPS.length
  if (!context.hasAnyAction && !context.hasAnyBonus) {
    for (const card of cards) scores.set(card.name, Array<number>(width).fill(0))
    return scores
  }
  const entries = cards.map((card) => ({ card, uncap: constant.DEFAULT_UNCAP, custom: custom[card.name] }))
  const values = readTotals(runCardListWasm(cards, entries, settings, context, { uncaps: constant.OWNED_UNCAPS }))
  cards.forEach((card, index) => scores.set(card.name, values.slice(index * width, (index + 1) * width)))
  return scores
}

/** 一覧の採点条件と、その条件で取得した合計点 */
export interface CardListEntry extends CardScoringEntry {
  /** 同じカード・凸数・回数調整なら再採点を省ける */
  total?: number
  /** この行と同じ条件で、すでに取得した内訳 */
  detail?: CardCalculationResult
}

/**
 * 画面に表示する一覧は合計点だけ取得し、内訳は要求されたときに同じ条件で採点する
 *
 * @param allCards - 全カードのマスタ
 * @param entries - 採点対象のカードと今回の凸数・回数調整
 * @param settings - 自己発動とPアイテムの設定
 * @param context - 行動回数と上昇機会
 * @param totalsOnly - 画面用に合計点だけを先に取得するか
 * @param baseResults - 既定の凸数で採点済みの内訳
 * @returns カード名ごとの点数と、指定カードまたは全件の内訳を取得する関数
 */
export function prepareCardListWasm(
  allCards: readonly SupportCard[],
  entries: readonly CardListEntry[],
  settings: ScoreSettings,
  context: CardScoreCalculationContext,
  totalsOnly = false,
  baseResults?: ReadonlyMap<string, CardCalculationResult>,
): CardListScores {
  const cardScores = new Map<string, number>()
  if (entries.length !== allCards.length || baseResults) {
    // 未所持は0点のまま、後から採点するカードも元の一覧順にする
    for (const card of allCards) cardScores.set(card.name, 0)
  }
  const results = new Map<string, CardCalculationResult>()
  let complete = !totalsOnly || entries.length === 0
  function loadDetails(rows: readonly CardListEntry[]) {
    if (rows.length === 0) return
    const details = runCardListWasm(allCards, rows, settings, context, { details: true })
    rows.forEach(({ card }, index) => {
      const item = details[index]
      if (
        !isWasmCardResult(item) ||
        item.cardName !== card.name ||
        (totalsOnly && item.totalIncrease !== cardScores.get(card.name))
      ) {
        throw new Error('Rust/WASM list details do not match totals')
      }
      if (totalsOnly) rows[index].detail = item
      else {
        cardScores.set(card.name, item.totalIncrease)
        results.set(card.name, item)
      }
    })
  }
  if (totalsOnly) {
    const changed = entries.filter((entry) => entry.total === undefined)
    if (changed.length) {
      const totals = readTotals(runCardListWasm(allCards, changed, settings, context, {}))
      changed.forEach((entry, i) => {
        entry.total = totals[i]
      })
    }
    for (const entry of entries) cardScores.set(entry.card.name, entry.total ?? 0)
  } else if (baseResults) {
    // 呼び出し元の既定凸の内訳は変更しない
    const adjusted = entries.filter(({ card, uncap, custom }) => {
      const base = baseResults.get(card.name)
      if (base) results.set(card.name, base)
      if (uncap !== constant.DEFAULT_UNCAP || custom) return true
      if (base) cardScores.set(card.name, base.totalIncrease)
      return false
    })
    loadDetails(adjusted)
  } else loadDetails(entries)
  return {
    cardScores,
    getCardResult(name) {
      if (!results.has(name) && cardScores.has(name)) {
        const entry = entries.find(({ card }) => card.name === name)
        if (entry) {
          if (!entry.detail) loadDetails([entry])
          if (entry.detail) results.set(name, entry.detail)
        }
      }
      return results.get(name)
    },
    getCardResults() {
      if (!complete) {
        // 点数設定や凸数が同じ行の内訳は引き継ぎ、開いた順にはよらず元の一覧順に並べる
        loadDetails(entries.filter((entry) => !entry.detail))
        results.clear()
        for (const { card, detail } of entries) {
          if (detail) results.set(card.name, detail)
        }
        complete = true
      }
      return results
    },
  }
}
