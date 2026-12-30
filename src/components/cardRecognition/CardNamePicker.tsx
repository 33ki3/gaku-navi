/** 認識候補とマスターを同じ一覧から選び、入力した検索語はカード名として保存しない */
import { type KeyboardEvent, useId, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import * as constant from '../../constant'
import * as data from '../../data'
import { normalizeCardSearch } from '../../utils/cardSearch'
import { ChevronDownIcon, CloseIcon, SearchIcon } from '../ui/icons'
import { CardName } from './CardName'

interface CardNamePickerProps {
  value: string
  candidates: string[]
  order: ReadonlyMap<string, number>
  onChange: (name: string) => void
}

/**
 * 絵柄の候補を先頭に並べた選択欄を開き、入力中の文字で全カードを絞り込む
 *
 * @param props 選択中のカード名、照合候補、一覧での表示順、名前を決めたときの処理
 * @returns 選択が完了するまで元の名前を保持する検索欄
 */
export function CardNamePicker({ value, candidates, order, onChange }: CardNamePickerProps) {
  const { t } = useTranslation()
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const picker = useRef<HTMLDivElement>(null)
  const justComposed = useRef(false)
  const [search, setSearch] = useState<string | null>(null)
  const [index, setIndex] = useState(-1)
  const open = search !== null
  const term = normalizeCardSearch(search?.trim() ?? '')
  const matches = (name: string) => !term || data.getCardNameEntry(name)?.searchKey.includes(term)
  // 認識候補を一致度順で先頭に置き、残りのカードは結果一覧と同じ順序で並べる
  const top = open ? candidates.filter(matches) : []
  const options = open
    ? [...top, ...Array.from(order.keys()).filter((name) => !candidates.includes(name) && matches(name))]
    : []
  const type = data.getCardNameEntry(value)?.type

  // 画面下部で開いた場合も、入力欄と候補を固定フッターの上に出す
  useLayoutEffect(() => {
    if (open) picker.current?.scrollIntoView?.({ block: 'nearest' })
  }, [open])

  /** null は候補を閉じた状態、空文字は検索せず全件を開いた状態を表す */
  function update(next: string | null) {
    setSearch(next)
    setIndex(-1)
  }

  /** 一覧から選んだ名前だけを渡し、ソフトウェアキーボードを閉じる */
  function choose(name: string) {
    onChange(name)
    update(null)
    input.current?.blur()
  }

  /** 検索欄にフォーカスを残し、変換中の操作と候補の移動・確定を区別する */
  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing || (event.key === 'Enter' && justComposed.current)) return
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      update(null)
      input.current?.blur()
    } else if (event.key === 'Enter' && (options[index] || (term && options.length === 1))) {
      event.preventDefault()
      choose(options[index] ?? options[0])
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) return update('')
      if (!options.length) return
      const next =
        event.key === 'ArrowDown'
          ? Math.min(index + 1, options.length - 1)
          : index < 0
            ? options.length - 1
            : Math.max(index - 1, 0)
      setIndex(next)
      document.getElementById(id + '-' + next)?.scrollIntoView?.({ block: 'nearest' })
    }
  }

  return (
    <div
      ref={picker}
      className="scroll-mt-20 scroll-mb-2"
      onKeyDown={navigate}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) update(null)
      }}
    >
      <label htmlFor={id} className="block font-bold">
        {t('ui.card_import.name')}
      </label>
      <div className="relative mt-1">
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center">
          {/* 確定済みのタイプ色と検索アイコンの切り替え */}
          {!open && type ? (
            <span className={`h-4 border-l-4 ${type.stripe}`} />
          ) : (
            <SearchIcon className="size-3.5 text-slate-400" />
          )}
        </span>
        <input
          ref={input}
          type="search"
          role="combobox"
          id={id}
          autoComplete="off"
          aria-expanded={open}
          aria-controls={open ? id + '-options' : undefined}
          aria-autocomplete="list"
          aria-activedescendant={open && options[index] ? id + '-' + index : undefined}
          className={`${constant.INPUT_TEXT_XS} min-h-11 pr-11 sm:text-sm [&::-webkit-search-cancel-button]:hidden`}
          value={search ?? value}
          placeholder={t('ui.card_import.search')}
          onFocus={() => {
            if (!open) update('')
          }}
          onCompositionEnd={() => {
            // 変換終了が確定キーより先に届く場合も、同じ操作でカードを選ばない
            justComposed.current = true
            window.setTimeout(() => {
              justComposed.current = false
            }, 0)
          }}
          onChange={(event) => update(event.target.value)}
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label={search ? t('ui.accessibility.clear_search') : t('ui.card_import.all_cards')}
          aria-expanded={search ? undefined : open}
          className="absolute inset-y-0 right-0 grid w-11 place-items-center text-slate-600"
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            if (search) {
              update('')
              input.current?.focus({ preventScroll: true })
              return
            }
            // 矢印からはソフトウェアキーボードを出さずに全候補から選べる
            event.currentTarget.focus({ preventScroll: true })
            update(open ? null : '')
          }}
        >
          {/* 検索語の消去または候補一覧の開閉 */}
          {search ? (
            <CloseIcon className="size-4" />
          ) : (
            <ChevronDownIcon className={`size-4 ${open ? 'rotate-180' : ''}`} />
          )}
        </button>
      </div>
      {open && (
        <div className="mt-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div
            key={term}
            id={id + '-options'}
            role="listbox"
            aria-label={t('ui.card_import.name')}
            className="max-h-52 overflow-y-auto overscroll-contain"
            onMouseDown={(event) => event.preventDefault()}
          >
            {options.map((name, i) => (
              <div key={name} role="presentation">
                {(i === 0 || i === top.length) && (
                  <div className="bg-slate-50 px-3 py-1 text-xs font-bold text-slate-600">
                    {i < top.length ? t('ui.card_import.candidates') : t('ui.card_import.all_cards')}
                  </div>
                )}
                <div
                  role="option"
                  id={id + '-' + i}
                  aria-selected={value === name}
                  className={`flex min-h-11 cursor-pointer items-center px-3 text-sm hover:bg-sky-50 ${i === index ? 'bg-sky-100' : ''} ${name === value ? 'font-bold text-blue-700' : 'text-slate-800'}`}
                  onClick={() => choose(name)}
                >
                  {/* 選択候補のカード名とサポートタイプの色 */}
                  <CardName name={name} />
                </div>
              </div>
            ))}
          </div>
          {!options.length && (
            <p role="status" className="py-4 text-center text-slate-600">
              {t('ui.card_import.no_match')}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
