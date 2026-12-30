/** 一括選択後でも、手元に残したいカードを除外できる */
import { useTranslation } from 'react-i18next'

/**
 * 未検出の行から未所持にするカードを1枚ずつ指定する
 *
 * @param props 対象のカード名、選択状態、個別の切り替え処理
 * @returns どのカードを未所持にするか読み上げられるチェック欄
 */
export function MissingCheckbox({
  name,
  checked,
  onToggle,
}: {
  name: string
  checked: boolean
  onToggle: (name: string) => void
}) {
  const { t } = useTranslation()
  return (
    <input
      type="checkbox"
      className="size-5 shrink-0 accent-blue-600"
      checked={checked}
      aria-label={t('ui.card_import.mark_one', { name })}
      onChange={() => onToggle(name)}
    />
  )
}
