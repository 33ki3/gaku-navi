/** 取り込み中の候補を画像の参照から切り離し、本人の最終確認までの修正を受け付ける */
import * as constant from '../../constant'
import * as data from '../../data'
import type { CardImportAccess, CardUncaps, ReviewRow } from '../../types/cardRecognition'
import * as enums from '../../types/enums'
import { decideReviewRow, reviewUncap } from './review'

// 順番や画像番号をIDにすると画像の取り消しで別のカードを指す。画面を離れたら行も画像も保持しない
const ids = new WeakMap<ReviewRow, number>()
let serial = 0
/**
 * 同じ行の参照に限って番号を再利用し、再読込後の別の行を誤って修正しないようにする
 *
 * @param row 今回の一覧にある行
 * @returns 画面上の並び順に依存しない番号
 */
function rowId(row: ReviewRow): number {
  const existing = ids.get(row)
  if (existing) return existing
  ids.set(row, ++serial)
  return serial
}

/**
 * 画像や一時URLを公開せず、WebMCPから確認中の候補を取得・訂正できるようにする
 *
 * @param groups 現在のタブ別の行
 * @param baseline 取り込み前の所持データ
 * @param onChange 画面と共有する修正処理。省略時は読み取り専用
 * @returns 指定範囲の取得と、保存前の行を修正する操作
 */
export function createReviewAccess(
  groups: Record<enums.CardImportTab, ReviewRow[]>,
  baseline: CardUncaps,
  onChange?: (row: ReviewRow, next: ReviewRow) => void,
): CardImportAccess {
  return {
    /** 指定した件数だけ組み立て、要確認の行に限って候補名と競合した凸数を返す */
    list: (tab, offset, limit) =>
      groups[tab].slice(offset, offset + limit).map((row) => ({
        rowId: rowId(row),
        name: row.name || null,
        before: row.name ? (baseline[row.name] ?? constant.DEFAULT_UNCAP) : null,
        after: reviewUncap(row),
        selected: (tab === enums.CardImportTab.Changed || tab === enums.CardImportTab.Missing) && row.selected,
        ...(row.pendingCandidate && { pendingCandidate: true }),
        ...(tab === enums.CardImportTab.Uncertain && {
          candidates: [...row.candidates],
          conflict: row.conflict?.map((item) => item.uncap),
        }),
      })),
    /** 現在の画面から取得した行番号だけを受け付け、修正が完了した番号は再利用しない */
    edit(input) {
      if (!onChange) return enums.CardImportEditResult.Stale
      const row = Object.values(groups)
        .flat()
        .find((item) => ids.get(item) === input.rowId)
      if (!row) return enums.CardImportEditResult.Stale
      const name = input.cardName ?? row.name
      const uncap = input.uncap ?? row.uncap
      // 手入力と凸数の競合解消は名前が決まっている。画面で選べるマスターカードのみ許可する
      if (
        uncap === null ||
        ((!row.preview || row.conflict) && name !== row.name) ||
        !data.AllCards.some((card) => card.name === name)
      )
        return enums.CardImportEditResult.Invalid
      ids.delete(row)
      onChange(row, decideReviewRow(row, name, uncap))
      return enums.CardImportEditResult.Changed
    },
  }
}
