/** 取り込み元の縮小画像を横に並べる。最終確認では読み取り専用で表示する */
import { useLayoutEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import type { Screenshot } from '../../types/cardRecognition'
import { CloseIcon } from '../ui/icons'

interface ScreenshotListProps {
  sources: Screenshot[]
  onRemove?: (source: Screenshot) => void
}

/**
 * 画像の選択順を警告の番号に揃え、表示幅に収まらないときだけ横移動を有効にする
 *
 * @param props プレビューの一覧と任意の取り消し処理。省略時は画像を閲覧するだけになる
 * @returns 画像一覧と横移動用のスクロールバー
 */
export function ScreenshotList({ sources, onRemove }: ScreenshotListProps) {
  const { t } = useTranslation()
  const list = useRef<HTMLUListElement>(null)
  const bar = useRef<HTMLInputElement>(null)

  // OSがスクロールバーを隠す端末でも操作できるようにする。スクロール中は一覧を再描画しない
  useLayoutEffect(() => {
    const viewport = list.current
    const slider = bar.current
    if (!viewport || !slider) return
    const measure = () => {
      const width = viewport.clientWidth
      const total = viewport.scrollWidth
      slider.hidden = total <= width
      if (slider.hidden) return
      // スライダーの値を実際のスクロール位置に合わせ、つまみの幅で表示中の範囲を示す
      slider.max = String(total - width)
      slider.value = String(viewport.scrollLeft)
      slider.style.setProperty('--thumb', Math.max(24, (width * width) / total) + 'px')
    }
    measure()
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    resize?.observe(viewport)
    return () => resize?.disconnect()
  }, [sources])

  if (!sources.length) return null
  return (
    <div className="relative min-w-0 flex-1 pb-3">
      <ul
        ref={list}
        aria-label={t('ui.card_import.sources')}
        className="scrollbar-none flex gap-2 overflow-x-auto overscroll-x-contain py-1"
        onScroll={(event) => {
          if (bar.current) bar.current.value = String(event.currentTarget.scrollLeft)
        }}
      >
        {sources.map((source, index) => (
          <li
            key={source.url}
            className={`flex min-h-11 shrink-0 items-center rounded-lg border pl-1 text-xs font-bold ${onRemove ? '' : 'pr-2'} ${source.suspect ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-slate-200 text-slate-600'}`}
          >
            <img loading="lazy" className="mr-1.5 h-10 w-8 rounded object-cover" src={source.url} alt="" />
            {t('ui.card_import.source', { number: index + 1 })}
            {/* 確認前のみ表示する画像の取り消しボタン */}
            {onRemove && (
              <button
                type="button"
                className="grid size-11 place-items-center rounded-lg hover:bg-slate-100 hover:text-red-700"
                aria-label={t('ui.card_import.remove', { number: index + 1 })}
                onClick={() => onRemove(source)}
              >
                <CloseIcon className="size-4" />
              </button>
            )}
          </li>
        ))}
      </ul>
      <input
        ref={bar}
        type="range"
        min={0}
        defaultValue={0}
        aria-label={t('ui.card_import.scroll_sources')}
        className="absolute inset-x-0 bottom-0 h-4 w-full cursor-ew-resize touch-pan-y appearance-none rounded-full bg-transparent align-middle outline-none focus-visible:ring-2 focus-visible:ring-blue-500 [&::-webkit-slider-runnable-track]:h-1.5 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-slate-200 [&::-webkit-slider-thumb]:h-1.5 [&::-webkit-slider-thumb]:w-[var(--thumb)] [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-slate-500 [&::-moz-range-track]:h-1.5 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:bg-slate-200 [&::-moz-range-thumb]:h-1.5 [&::-moz-range-thumb]:w-[var(--thumb)] [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-slate-500"
        onChange={(event) => {
          if (list.current) list.current.scrollLeft = event.currentTarget.valueAsNumber
        }}
      />
    </div>
  )
}
