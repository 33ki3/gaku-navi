/** 読み取った画像の取り消しと、カードごとの確認・訂正を一覧で扱う */
import { type KeyboardEvent, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import * as constant from '../../constant'
import * as data from '../../data'
import type { CardUncaps, ReviewRow, Screenshot } from '../../types/cardRecognition'
import * as enums from '../../types/enums'
import { normalizeCardSearch } from '../../utils/cardSearch'
import { FilterSearchInput } from '../filterBar/FilterSearchInput'
import { PlusIcon } from '../ui/icons'
import { ReviewCard } from './ReviewCard'
import { ScreenshotList } from './ScreenshotList'

interface ReviewResultsProps {
  sources: Screenshot[]
  warnings: number[]
  groups: Record<enums.CardImportTab, ReviewRow[]>
  baseline: CardUncaps
  active: enums.CardImportTab
  onSelect: (tab: enums.CardImportTab) => void
  order: ReadonlyMap<string, number>
  missingAction: {
    count: number
    marked: number
    onChange: (checked: boolean) => void
    onToggle: (name: string) => void
  }
  onAdd: () => void
  onRemove: (source: Screenshot) => void
  onChange: (row: ReviewRow, next: ReviewRow) => void
}

/**
 * 空の区分を飛ばし、選択中のタブにキーボードのフォーカスを合わせる
 *
 * @param event タブ一覧で発生したキー入力
 */
function moveTab(event: KeyboardEvent<HTMLElement>) {
  const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'))
  const current = tabs.findIndex((tab) => tab === event.target)
  if (current < 0) return
  let next: number
  switch (event.key) {
    case 'ArrowRight':
      next = (current + 1) % tabs.length
      break
    case 'ArrowLeft':
      next = (current + tabs.length - 1) % tabs.length
      break
    case 'Home':
      next = 0
      break
    case 'End':
      next = tabs.length - 1
      break
    default:
      return
  }
  event.preventDefault()
  tabs[next].focus()
  tabs[next].click()
}

/**
 * 表示中のタブに応じてカードを並べ、未検出のときだけ検索と一括選択を表示する
 *
 * @param props 画像と警告、タブ別の候補、比較元の所持データ、画像や候補の変更処理
 * @returns 読み取ったスクショとカードごとの確認欄
 */
export function ReviewResults({
  sources,
  warnings,
  groups,
  baseline,
  active,
  onSelect,
  missingAction,
  order,
  onAdd,
  onRemove,
  onChange,
}: ReviewResultsProps) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const tabs = [
    { id: enums.CardImportTab.Changed, label: t('ui.card_import.changed') },
    { id: enums.CardImportTab.Uncertain, label: t('ui.card_import.uncertain') },
    { id: enums.CardImportTab.Unchanged, label: t('ui.card_import.unchanged') },
    { id: enums.CardImportTab.Missing, label: t('ui.card_import.missing') },
  ]
  const missing = active === enums.CardImportTab.Missing
  const items = useRef<HTMLUListElement>(null)
  const entered = useRef<string | null>(null)

  /**
   * 手入力後の凸数を比較し、入力したカードが表示されるタブへ切り替える
   *
   * @param row 未検出のカード
   * @param next 利用者が凸数を入力したカード
   */
  function submitMissing(row: ReviewRow, next: ReviewRow) {
    entered.current = next.name
    onChange(row, next)
    const current = baseline[next.name] ?? constant.DEFAULT_UNCAP
    onSelect(current === next.uncap ? enums.CardImportTab.Unchanged : enums.CardImportTab.Changed)
  }

  useLayoutEffect(() => {
    if (!entered.current) return
    // タブを切り替えた後の並びで対象を探し、次の修正操作をキーボードからも続けられるようにする
    const index = groups[active].findIndex((row) => row.name === entered.current)
    entered.current = null
    const item = items.current?.children.item(index)
    item?.querySelector('button')?.focus({ preventScroll: true })
    item?.scrollIntoView?.({ block: 'center' })
  }, [active, groups])

  // 検索で絞り込むのは未検出の表示行だけ。一括操作に使う対象とタブの件数は維持する
  const query = normalizeCardSearch(search.trim())
  const rows =
    missing && query
      ? groups.missing.filter((row) => data.getCardNameEntry(row.name)?.searchKey.includes(query))
      : groups[active]
  return (
    <>
      {/* スクロールバーの有無にかかわらず、追加ボタンと画像の中央を揃える */}
      <div className="flex items-center gap-2 px-4 pt-3 sm:px-6">
        <button
          type="button"
          className={constant.CONFIRMATION_SECONDARY_BUTTON + ' mb-3 shrink-0 gap-1'}
          onClick={onAdd}
        >
          <PlusIcon className="size-4" />
          {t('ui.card_import.add')}
        </button>
        {/* 取り込み元のスクショと画像ごとの取り消しボタン */}
        <ScreenshotList sources={sources} onRemove={onRemove} />
      </div>
      {!!warnings.length && (
        <p
          role="alert"
          className="mx-4 mt-2 rounded-xl bg-amber-50 p-3 text-xs font-bold leading-relaxed text-amber-900 sm:mx-6"
        >
          {/* 所持一覧の配置を確認できなかった画像の警告 */}
          {t('ui.card_import.not_list', { numbers: warnings.join('、') })}
        </p>
      )}
      <div className="sticky top-0 z-10 bg-white px-4 py-3 sm:px-6">
        {/* 変更あり・要確認・変更なし・未検出の切り替え */}
        <nav
          role="tablist"
          aria-label={t('ui.card_import.tabs')}
          onKeyDown={moveTab}
          className="relative grid grid-cols-4 rounded-lg border-4 border-slate-100 bg-slate-100"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 w-1/4 rounded-md bg-white shadow-sm ring-1 ring-slate-200 transition-[left] duration-300 ease-out motion-reduce:transition-none"
            style={{ left: `${(tabs.findIndex((tab) => tab.id === active) * 100) / tabs.length}%` }}
          />
          {tabs.map(({ id, label }) => (
            <button
              type="button"
              role="tab"
              id={'import-tab-' + id}
              key={id}
              aria-selected={id === active}
              aria-controls="import-results"
              disabled={!groups[id].length}
              tabIndex={active === id ? 0 : -1}
              onClick={() => onSelect(id)}
              className={`relative flex min-h-11 flex-col items-center justify-center rounded-md text-xs font-bold whitespace-nowrap transition-colors motion-reduce:transition-none disabled:opacity-50 sm:flex-row sm:gap-2 sm:text-sm ${active === id ? 'text-sky-800' : 'text-slate-600 enabled:hover:bg-white/70'}`}
            >
              {label} <span className="tabular-nums">{groups[id].length}</span>
            </button>
          ))}
        </nav>
      </div>
      <section
        role="tabpanel"
        aria-labelledby={'import-tab-' + active}
        id="import-results"
        className="px-4 pb-3 sm:px-6"
      >
        {missing && (
          <>
            <p className="mb-2 text-xs leading-relaxed text-slate-600">{t('ui.card_import.missing_help')}</p>
            {missingAction.count > 0 && (
              <div
                className={`mb-3 rounded-xl border px-3 py-2 ${missingAction.marked > 0 ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-white'}`}
              >
                <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm font-bold">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0 accent-blue-600"
                    checked={missingAction.marked === missingAction.count}
                    ref={(input) => {
                      // 一部のカードだけ選んだ状態はHTML属性で指定できないため、描画時にDOMへ反映する
                      if (input)
                        input.indeterminate = missingAction.marked > 0 && missingAction.marked < missingAction.count
                    }}
                    onChange={(event) => missingAction.onChange(event.target.checked)}
                    aria-describedby="mark-missing-help"
                  />
                  <span>{t('ui.card_import.mark_missing')}</span>
                  <span className="ml-auto shrink-0 text-xs tabular-nums">
                    {t('ui.card_import.missing_count', { count: missingAction.marked, total: missingAction.count })}
                  </span>
                </label>
                <p id="mark-missing-help" className="pl-7 text-xs leading-relaxed text-slate-600">
                  {t('ui.card_import.mark_missing_help')}
                </p>
              </div>
            )}
            {/* 未検出のカード名による絞り込み */}
            <FilterSearchInput value={search} onChange={setSearch} fullWidth placeholder={t('ui.card_import.search')} />
            {!rows.length && (
              <p role="status" className="py-5 text-center text-sm text-slate-600">
                {t('ui.card_import.no_match')}
              </p>
            )}
          </>
        )}
        {/* カードごとの確認欄。同名候補の編集中の行は画像と枠の位置で区別する */}
        <ul ref={items} className="divide-y divide-slate-200">
          {rows.map((row) => (
            <ReviewCard
              key={
                row.preview
                  ? [row.preview.source.url, row.preview.region.x, row.preview.region.y, row.name, row.uncap].join('-')
                  : row.name
              }
              row={row}
              order={order}
              onToggleMissing={row.canMarkMissing ? missingAction.onToggle : undefined}
              before={baseline[row.name || row.candidates[0]]}
              onChange={missing ? submitMissing : onChange}
            />
          ))}
        </ul>
      </section>
    </>
  )
}
