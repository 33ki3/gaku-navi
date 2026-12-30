/** 未所持と未設定（既定の凸数）を区別して表示する */
import { useTranslation } from 'react-i18next'
import * as constant from '../../constant'
import * as enums from '../../types/enums'

/**
 * 設定のないカードには既定値を補い、変更先が決まっている場合は差分を示す
 *
 * @param props 変更前後の値。変更先のundefinedは比較対象なし、nullは凸数の読み取り不能を表す
 * @returns 画面に表示する現在の凸数または変更前後の表記
 */
export function UncapDiff({ before, after }: { before?: enums.UncapType; after?: enums.UncapType | null }) {
  const { t } = useTranslation()
  const format = (count: enums.UncapType) =>
    count === enums.UncapType.NotOwned ? t('ui.uncap.not_owned') : t('ui.card_import.count', { count })
  const current = format(before ?? constant.DEFAULT_UNCAP)
  // 未検出では現在値だけを表示し、画像から凸数を読めなかった場合は判定不能と明示する
  if (after === undefined) return current
  return t('ui.card_import.diff', {
    before: current,
    after: after === null ? t('ui.card_import.no_mark') : format(after),
  })
}
