/** 読み取り結果、選択候補、最終確認でサポカ一覧と同じタイプ色を表示する */
import { useTranslation } from 'react-i18next'
import * as data from '../../data'

/**
 * 未確定の名前には候補であることを明示し、確定済みのカードと区別する
 *
 * @param props 表示するカード名と候補かどうか
 * @returns タイプ色の線を添えた名前
 */
export function CardName({ name, candidate = false }: { name: string; candidate?: boolean }) {
  const { t } = useTranslation()
  const type = data.getCardNameEntry(name)?.type
  return (
    <span className={type ? `border-l-4 pl-1.5 ${type.stripe}` : ''} title={type && t(type.displayLabel)}>
      {candidate ? t('ui.card_import.candidate', { name }) : name}
    </span>
  )
}
