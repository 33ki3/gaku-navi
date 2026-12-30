/** サポートカードのマスタを読み込み、各画面で使う一覧を初期化する */
import type { SupportCard } from '../../types/card'
import { resolveAbilityValues } from '../../utils/abilityValueResolver'
import { restoreCardDefinitions } from './cardAsset'

/** 開発時も本番もカードごとの配列を受け取り、凸別値を含む計算用データにする */
export function inflateCards(rawCards: unknown): SupportCard[] {
  return restoreCardDefinitions(rawCards, resolveAbilityValues)
}

/**
 * アプリ全体で参照するサポートカード一覧
 * 起動時に読み込み、以降は各画面から同じ一覧を参照する
 */
export let AllCards: SupportCard[] = []

/** 外部から読み込んだカードデータを、アプリ全体で使う形へ初期化する */
export function initializeCards(rawCards: unknown): void {
  AllCards = inflateCards(rawCards)
}
