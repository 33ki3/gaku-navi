/** 切り取った画像と新旧の凸数を見比べ、必要な行だけカード名や凸数を訂正する */
import { memo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import * as constant from '../../constant'
import type { ReviewRow } from '../../types/cardRecognition'
import * as enums from '../../types/enums'
import { decideReviewRow, reviewUncap } from '../../utils/cardRecognition/review'
import { CardName } from './CardName'
import { CardPreview } from './CardPreview'
import { EditReading } from './EditReading'
import { MissingCheckbox } from './MissingCheckbox'
import { UncapDiff } from './UncapDiff'

interface ReviewProps {
  row: ReviewRow
  order: ReadonlyMap<string, number>
  onToggleMissing?: (name: string) => void
  before?: enums.UncapType
  onChange: (row: ReviewRow, next: ReviewRow) => void
}

/**
 * 読み取り結果に合わせて操作を切り替え、カード名と凸数が判明した行だけをチェックで選べるようにする
 *
 * @param props 確認する行、表示順、保存済みの凸数、未検出の個別選択と訂正の処理
 * @returns カード1枚分の確認欄と編集中のフォーム
 */
export const ReviewCard = memo(function ReviewCard({ row, before, order, onToggleMissing, onChange }: ReviewProps) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState(false)
  // 手入力した行も画像を持たないため、未検出かどうかは編集履歴と凸数の競合も含めて判定する
  const missing = !row.preview && !row.edited && !row.conflict
  const needsReview = !row.name || row.uncap === null
  // 凸数が読めた候補だけ、表示した名前と凸数の組をチェック1回で確認できる
  const candidate = !row.name && row.uncap !== null ? row.candidates[0] : undefined
  const changed = !needsReview && (before ?? constant.DEFAULT_UNCAP) !== row.uncap
  const label =
    !row.preview && !row.conflict
      ? t('ui.card_import.hand_entered')
      : row.conflict
        ? t('ui.card_import.conflict')
        : needsReview
          ? t('ui.card_import.check')
          : row.edited
            ? t('ui.card_import.manual')
            : t('ui.card_import.auto')
  return (
    <li className="py-3 text-xs" aria-label={row.name || undefined}>
      <div className="flex items-center gap-2">
        {/* 未検出のカードを個別に未所持にするチェック欄 */}
        {onToggleMissing && <MissingCheckbox name={row.name} checked={row.selected} onToggle={onToggleMissing} />}
        {/* 変更の反映または読み取った候補の承認 */}
        {(changed || candidate) && (
          <input
            className="size-5 shrink-0 accent-blue-600"
            type="checkbox"
            checked={row.selected}
            disabled={!!candidate && editing}
            aria-label={
              candidate && row.uncap !== null
                ? t('ui.card_import.accept', { name: candidate, count: row.uncap })
                : t('ui.card_import.pick', { name: row.name })
            }
            onChange={(e) => {
              // 要確認は名前と凸数を確定してから振り分け直す。確定済みの行は反映対象だけを切り替える
              if (candidate && row.uncap !== null) {
                onChange(row, decideReviewRow(row, candidate, row.uncap))
              } else {
                onChange(row, { ...row, selected: e.target.checked })
              }
            }}
          />
        )}
        {row.preview && (
          <div className="w-16 shrink-0 sm:w-28">
            {/* 確認対象のカード画像 */}
            <CardPreview {...row.preview} />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="break-words font-bold leading-snug text-slate-900 sm:text-sm">
            {/* 確定したカード名、または要確認の第一候補 */}
            {row.name || row.candidates.length ? (
              <CardName name={row.name || row.candidates[0]} candidate={!row.name} />
            ) : (
              t('ui.card_import.unknown')
            )}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            {(row.name || candidate) && (
              <span className="font-bold text-slate-700">
                {/* 現在の凸数とチェックした場合の変更内容 */}
                <UncapDiff before={before} after={missing && !row.selected ? undefined : reviewUncap(row)} />
              </span>
            )}
            {/* 要確認の候補は一括選択に含めず、個別に未所持にできることを示す */}
            {row.pendingCandidate && (
              <span className="font-bold text-amber-800">{t('ui.card_import.pending_candidate')}</span>
            )}
            {!missing && <span className={needsReview ? 'font-bold text-amber-800' : 'text-slate-500'}>{label}</span>}
          </div>
        </div>
        <button
          type="button"
          className="min-h-10 shrink-0 rounded-lg px-2 font-bold text-blue-700 hover:bg-blue-50"
          aria-expanded={editing}
          onClick={() => setEditing(!editing)}
        >
          {missing ? t('ui.card_import.input') : needsReview ? t('ui.card_import.resolve') : t('ui.card_import.edit')}
        </button>
      </div>
      {/* この行のカード名と凸数を修正するフォーム */}
      {editing && (
        <EditReading
          row={row}
          order={order}
          onCancel={() => setEditing(false)}
          onSubmit={(next) => {
            setEditing(false)
            onChange(row, next)
          }}
        />
      )}
    </li>
  )
})
