/** 表示名や保存キーはそのままに、サポート検索の表記だけを揃える */
import type { SupportCard } from '../types/card'
import * as enums from '../types/enums'

/**
 * 半角カナと濁点を先に合成し、全角英数字・英字の大小・カタカナを揃える
 *
 * @param text カード名などの表示名または入力した検索語
 * @returns 表記の違いを吸収して部分一致を調べるための文字列
 */
export function normalizeCardSearch(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶヽヾ]/g, (kana) => String.fromCharCode(kana.charCodeAt(0) - 0x60))
}

const fieldsByCard = new WeakMap<SupportCard, string[]>()

/**
 * マスターの検索対象は初回のみ変換する。自作カードは同名で編集されても現在の内容で探す
 *
 * @param card 検索対象のサポートカード
 * @param term 入力欄と同じ規則で正規化した検索語
 * @returns カード名、イベント名、Pアイテム名、スキルカード名のいずれかが検索語を含めばtrue
 */
export function matchesCardSearch(card: SupportCard, term: string): boolean {
  let fields = fieldsByCard.get(card)
  if (!fields) {
    fields = [card.name, ...card.events.map((event) => event.title)]
    if (card.p_item) fields.push(card.p_item.name)
    if (card.skill_card) fields.push(card.skill_card.name)
    fields = fields.map(normalizeCardSearch)
    if (card.source !== enums.SourceType.User) fieldsByCard.set(card, fields)
  }
  return fields.some((field) => field.includes(term))
}
