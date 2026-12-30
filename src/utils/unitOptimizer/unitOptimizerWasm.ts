/** アプリの編成条件をRustに渡し、返された点数と内訳を検証して画面用の編成に戻す */
import * as constant from '../../constant'
import type { SupportCard } from '../../types/card'
import * as enums from '../../types/enums'
import type { UnitMember, UnitResult } from '../../types/unit'
import type { OptimizeInput } from '../../types/unitOptimizer'
import { WorkerCardMode } from '../../types/unitOptimizerWorker'
import { createCardScoreCalculationContext } from '../calculator/calculateCardScores'
import {
  createWasmScoreContext,
  initializeCardScoringWasm,
  invokeScoringWasm,
  isWasmCardResult,
  toCardScoringInput,
} from '../calculator/cardScoringWasm'
import { isParameterValues } from '../domainValueValidation'
import { isSynergyProviderDetail } from '../unitResultStorageValidation'
import { isEnumValue, isFiniteNumber, isRecord } from '../valueValidation'
import { encodeWasmMessage } from '../wasm/wasmProtocol'
import { createUnitScoringContext, getOptimizerPlanCards } from './unitScoringContext'

/** 探索量と完了状態。完成した編成数と途中の訪問ノード数を区別する */
export interface RustOptimizerStats {
  /** 全枠が埋まり、実際に点数を計算した編成数 */
  evaluatedCombos: number
  /** 編成途中の状態も含めて探索したノード数 */
  visitedNodes: number
  /** 制約や得点の上界でそれ以降の探索を省いたノード数 */
  prunedNodes: number
  /** 自動レンタルの探索分岐数。レンタル固定時は0 */
  rentalBranchesVisited: number
  /** ノード上限による打ち切りがなく探索を終えたか */
  complete: boolean
}

interface OptimizerRequestOptions {
  /** 同一Workerへの連続リクエストでのみ指定する */
  workerCards?: WorkerCardMode
  /** 新しいWorkerにだけ固定表を添付する */
  sendRules?: boolean
  /** 指定時は探索を省き、列挙したカードをこの順で採点する */
  manualCardNames?: string[]
  /** 手動編成でレンタルの凸数を適用するカード名 */
  manualRentalName?: string | null
}

/**
 * 条件に合う全候補から、得点の上限と編成制約を使って枝刈りしながら最適編成を探す
 *
 * @param input - カードマスタ、所持状況、点数設定と編成条件
 * @param options - 探索量や完了状態を受け取るコールバックの指定
 * @returns 最良編成と内訳。条件を満たす編成が見つからなければnull
 */
export async function runUnitOptimizerWasm(
  input: OptimizeInput,
  options?: { onStats?: (stats: RustOptimizerStats) => void },
): Promise<UnitResult | null> {
  await initializeCardScoringWasm()
  const request = buildOptimizerRequest(input)
  return readOptimizerResponse(
    invokeScoringWasm(request, enums.WasmOperation.UnitOptimizer),
    input.cardByName,
    options?.onStats,
  )
}

/**
 * 初期化済みのWASMで手動編成を同期的に採点する
 *
 * @param input - 選択済みのカード、レンタル指定と採点条件
 * @returns 編成の点数と内訳。採点対象がない場合や全枠選択時にレンタルが含まれない場合はnull
 */
export function runManualUnitWasm(input: OptimizeInput): UnitResult | null {
  const { selectedCards, rentalCardName } = input.settings
  const cardNames = selectedCards.filter((name): name is string => name !== null)
  if (cardNames.length === 0) return null
  // 全枠が埋まった編成では、選択したカードのうち1枚をレンタル枠に充てる必要がある
  if (cardNames.length === constant.UNIT_SIZE && !cardNames.includes(rentalCardName ?? '')) return null

  const manualRentalName = rentalCardName && cardNames.includes(rentalCardName) ? rentalCardName : null
  const selectedNames = new Set(cardNames)
  const cards = input.allCards.filter((card) => selectedNames.has(card.name))
  if (cards.length === 0) return null

  const request = buildOptimizerRequest(input, { manualCardNames: cardNames, manualRentalName }, cards)
  return readOptimizerResponse(invokeScoringWasm(request, enums.WasmOperation.UnitOptimizer), input.cardByName)
}

function buildOptimizerRequest(
  input: OptimizeInput,
  options: OptimizerRequestOptions = {},
  cards: readonly SupportCard[] = getOptimizerPlanCards(input),
) {
  const { settings, scoreSettings } = input
  // 画面と同じスケジュールの解釈を使い、Rustには確定した回数と上昇量を送る
  const schedule = createCardScoreCalculationContext(scoreSettings)
  const unitScoring = createUnitScoringContext(input)
  // 手動採点では凸数・回数調整を選択中のカードに絞る。自動探索ではこの段階でカード名による絞り込みをしない
  function forSelectedCards<T>(values: Record<string, T> | undefined) {
    const names = options.manualCardNames
    if (!names || !values) return values
    return Object.fromEntries(names.filter((name) => Object.hasOwn(values, name)).map((name) => [name, values[name]]))
  }
  // 一律4凸では所持状況を参照しない。個別指定も既定値だけのカードは省き、未所持と0凸は残す
  const uncaps = scoreSettings.useFixedUncap ? undefined : forSelectedCards(input.cardUncaps)
  return {
    cards: cards.map(toCardScoringInput),
    workerCards: options.workerCards,
    settings: {
      allowedTypes: settings.allowedTypes,
      spConstraint: settings.spConstraint,
      typeCountMin: settings.typeCountMin,
      typeCountMax: settings.typeCountMax,
      rentalCardName: settings.rentalCardName,
      lockedCards: settings.lockedCards,
      excludeContestSkillCards: settings.excludeContestSkillCards,
      excludeContestPItems: settings.excludeContestPItems,
      unifyRentalLock: settings.unifyRentalLock ?? false,
    },
    cardUncaps:
      uncaps && Object.fromEntries(Object.entries(uncaps).filter(([, uncap]) => uncap !== constant.DEFAULT_UNCAP)),
    // 回数調整の省略された項目はRust側で空の回数表になる
    cardCountCustom: forSelectedCards(input.cardCountCustom),
    excludedCardNames: options.manualCardNames ? undefined : input.excludedCardNames,
    scoreContext: createWasmScoreContext(
      schedule.effectiveCounts,
      schedule.parameterBonusRows,
      scoreSettings.includeSelfTrigger,
      scoreSettings.includePItem,
      options.sendRules,
    ),
    nonSupportParams: unitScoring.nonSupportParams,
    outsideParamBonusPercent: settings.paramBonusPercent,
    parameterBonusBase: scoreSettings.parameterBonusBase,
    paramCap: unitScoring.paramCap,
    defaultUncap: constant.DEFAULT_UNCAP,
    fourUncap: enums.UncapType.Four,
    notOwnedUncap: enums.UncapType.NotOwned,
    useFixedUncap: scoreSettings.useFixedUncap,
    manualCardNames: options.manualCardNames,
    manualRentalName: options.manualRentalName,
    unitSize: constant.UNIT_SIZE,
  }
}

/**
 * Workerに送る計算条件を組み立て、画面側とは別に初回だけ対応表を添付する
 *
 * @param input - 最適編成の条件
 * @param cards - プランに合うカード。Workerの前回の一覧を使うときは省略する
 * @param sendRules - 新しく作成したWorkerへ送るか
 * @returns WASMへ直接書き込める入力バイト列
 */
export function encodeOptimizerRequest(input: OptimizeInput, cards: SupportCard[] | undefined, sendRules: boolean) {
  const workerCards = cards ? WorkerCardMode.Replace : WorkerCardMode.Reuse
  return encodeWasmMessage(buildOptimizerRequest(input, { workerCards, sendRules }, cards ?? []))
}

/** 探索の終了を確認する統計値は画面側の直接実行でもWorkerでも検証する */
function isOptimizerStats(value: unknown): value is RustOptimizerStats {
  return (
    isRecord(value) &&
    isFiniteNumber(value.evaluatedCombos) &&
    isFiniteNumber(value.visitedNodes) &&
    isFiniteNumber(value.prunedNodes) &&
    isFiniteNumber(value.rentalBranchesVisited) &&
    typeof value.complete === 'boolean'
  )
}

/**
 * Rustから受け取ったカード名と内訳を、計算時のマスタに対応付ける
 *
 * @param output - WASMの計算結果と探索統計
 * @param cardByName - ユーザー定義カードを含む計算時のカードマスタ
 * @param onStats - 探索量の通知先
 * @returns 検証した編成。候補がなければnull
 */
export function readOptimizerResponse(
  output: unknown,
  cardByName: ReadonlyMap<string, SupportCard>,
  onStats?: (stats: RustOptimizerStats) => void,
): UnitResult | null {
  if (!isRecord(output) || !isOptimizerStats(output.stats))
    throw new Error('Rust/WASM optimizer returned an invalid response')
  const { result, stats } = output
  if (result === null) {
    onStats?.(stats)
    return null
  }
  if (
    !isRecord(result) ||
    !Array.isArray(result.members) ||
    !isFiniteNumber(result.totalScore) ||
    !isParameterValues(result.totalParamBonusPercent) ||
    !isParameterValues(result.parameterBonus) ||
    !isParameterValues(result.parameterBonusBase) ||
    !isParameterValues(result.outsideParamBonusPercent)
  ) {
    throw new Error('Rust/WASM optimizer returned an invalid unit result')
  }
  const members = result.members.map((value: unknown): UnitMember => {
    if (
      !isRecord(value) ||
      typeof value.cardName !== 'string' ||
      !isEnumValue(value.uncap, enums.UncapType) ||
      typeof value.isRental !== 'boolean' ||
      !isWasmCardResult(value.result) ||
      value.result.cardName !== value.cardName ||
      !isFiniteNumber(value.supportSynergy) ||
      !isRecord(value.supportSynergyDetail) ||
      !Object.values(value.supportSynergyDetail).every(isFiniteNumber) ||
      !Array.isArray(value.synergyProviders) ||
      !value.synergyProviders.every(isSynergyProviderDetail) ||
      !isParameterValues(value.paramBonusPercent)
    )
      throw new Error('Rust/WASM optimizer returned an invalid member')
    const card = cardByName.get(value.cardName)
    if (!card) throw new Error(`Rust/WASM optimizer returned an unknown card: ${value.cardName}`)
    return {
      card,
      uncap: value.uncap,
      isRental: value.isRental,
      result: value.result,
      supportSynergy: value.supportSynergy,
      supportSynergyDetail: value.supportSynergyDetail,
      synergyProviders: value.synergyProviders,
      paramBonusPercent: value.paramBonusPercent,
    }
  })
  onStats?.(stats)
  return {
    members,
    totalScore: result.totalScore,
    totalParamBonusPercent: result.totalParamBonusPercent,
    parameterBonus: result.parameterBonus,
    parameterBonusBase: result.parameterBonusBase,
    outsideParamBonusPercent: result.outsideParamBonusPercent,
  }
}
