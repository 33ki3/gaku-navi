/** 絵柄と凸数を確定するまで修正内容はローカルに保つ */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import * as constant from '../../constant'
import type { ReviewRow } from '../../types/cardRecognition'
import * as enums from '../../types/enums'
import { decideReviewRow } from '../../utils/cardRecognition/review'
import { UncapSelector } from '../ui/UncapSelector'
import { CardNamePicker } from './CardNamePicker'
import { CardPreview } from './CardPreview'

/**
 * 選んだカード名と凸数が揃うまで確定を無効にし、同名の競合では凸数だけを選ばせる
 *
 * @param props 修正する行、カードの表示順、確定と取り消しの処理
 * @returns 画像を見比べながら候補を直せる入力欄
 */
export function EditReading({
  row,
  order,
  onSubmit,
  onCancel,
}: {
  row: ReviewRow
  order: ReadonlyMap<string, number>
  onSubmit: (row: ReviewRow) => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  // 認識結果を初期値にして、キャンセル時は一覧の候補とチェック状態をそのまま残す
  const [name, setName] = useState(row.name || row.candidates[0] || '')
  const [uncap, setUncap] = useState(row.uncap)
  return (
    <div className="mt-2 space-y-3 rounded-xl bg-slate-50 p-3">
      {row.preview && !row.conflict && (
        <div className="mx-auto w-full max-w-64">
          {/* カード名と凸数を読み直すための拡大画像 */}
          <CardPreview {...row.preview} />
        </div>
      )}
      {/* 同じカードに異なる凸数がある場合は、凸数ごとに代表の画像を並べる */}
      {row.conflict && (
        <div className="flex flex-wrap gap-2">
          {row.conflict.map((item) => (
            <div key={item.uncap} className="min-w-24 max-w-52 flex-1 text-center font-bold">
              {/* 凸数ごとの画像または手入力の表示 */}
              {item.preview ? <CardPreview {...item.preview} /> : <p>{t('ui.card_import.hand_entered')}</p>}
              {item.uncap !== null && t('ui.card_import.count', { count: item.uncap })}
            </div>
          ))}
        </div>
      )}
      {/* 認識候補と全カードから選べる検索欄。未検出の手入力と同名カードの競合では名前を固定する */}
      {row.preview && !row.conflict && (
        <CardNamePicker value={name} candidates={row.candidates} order={order} onChange={setName} />
      )}
      {/* 凸数が不明な行は0凸と区別し、明示的に選ぶまで未選択にする */}
      <UncapSelector
        variant={enums.UncapSelectorVariantType.Segmented}
        value={uncap ?? enums.UncapType.NotOwned}
        showNotOwned={false}
        onChange={(v) => {
          if (v !== enums.UncapType.NotOwned) setUncap(v)
        }}
        inactiveClass="text-slate-600 hover:bg-white/70"
      />
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={constant.CONFIRMATION_SECONDARY_BUTTON} onClick={onCancel}>
          {t('ui.card_import.cancel')}
        </button>
        <button
          type="button"
          className={constant.CONFIRMATION_PRIMARY_BUTTON + ' disabled:opacity-40'}
          disabled={!name || uncap === null}
          onClick={() => {
            if (uncap !== null && name) onSubmit(decideReviewRow(row, name, uncap))
          }}
        >
          {t('ui.card_import.decide')}
        </button>
      </div>
    </div>
  )
}
