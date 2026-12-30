/** スクショを確認用の候補へ変換し、利用者が選んだ凸数だけを一括で更新する */
import { type Ref, useCallback, useEffect, useEffectEvent, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import * as constant from '../../constant'
import { useScreenshotReader } from '../../hooks/cardRecognition/useScreenshotReader'
import type { CardImportSession, CardUncaps, ReviewRow, UncapChange } from '../../types/cardRecognition'
import * as enums from '../../types/enums'
import {
  applyChanges,
  collectChanges,
  createReviewOrder,
  groupRows,
  isCurrentStorage,
  selectMissingInBulk,
} from '../../utils/cardRecognition/review'
import { createReviewAccess } from '../../utils/cardRecognition/session'
import { exportUserData } from '../../utils/exportImport'
import { DownloadIcon, UploadIcon } from '../ui/icons'
import { PageHeading } from '../ui/PageHeading'
import { CardName } from './CardName'
import { CardPreview } from './CardPreview'
import { ReviewResults } from './ReviewResults'
import { ScreenshotList } from './ScreenshotList'
import { UncapDiff } from './UncapDiff'

interface ImportProps {
  current: CardUncaps
  onSave: (next: CardUncaps) => boolean
  onBack: () => void
  ref?: Ref<CardImportSession>
}

type Step =
  | { type: typeof enums.CardImportPhase.Review | typeof enums.CardImportPhase.Undone }
  | { type: typeof enums.CardImportPhase.Confirm | typeof enums.CardImportPhase.Done; changes: UncapChange[] }

const primary = constant.CONFIRMATION_PRIMARY_BUTTON + ' disabled:cursor-not-allowed disabled:opacity-40'
const secondary = constant.CONFIRMATION_SECONDARY_BUTTON

/**
 * 画像の選択から差分の確認、反映後の取り消しまでを1画面内で切り替える
 *
 * @param props 現在の凸数、保存処理、一覧への戻り先、外部から確認中の候補を参照するためのref
 * @returns 取り込みの進み具合に対応する画面
 */
export default function CardImportPage({ current, onSave, onBack, ref }: ImportProps) {
  const { t } = useTranslation()
  const {
    sources,
    rows,
    updateRow: updateReading,
    progress,
    failure,
    scan,
    cancel,
    remove,
    discard,
  } = useScreenshotReader()
  const fileInput = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  // 最終確認で見せた値と保存直前の値を比較する。別タブの編集で確認内容が勝手に変わらないようにする
  const [baseline, setBaseline] = useState(current)
  const [step, setStep] = useState<Step>({ type: enums.CardImportPhase.Review })
  const [error, setError] = useState('')
  const [section, setSection] = useState<enums.CardImportTab>(enums.CardImportTab.Changed)
  // 選んだカード名だけを保持し、後から未検出になったカードは自動で未所持にしない
  const [missingSelection, setMissingSelection] = useState<ReadonlySet<string>>(() => new Set())
  const hasInput = !!(sources.length || rows.length)
  const order = useMemo(() => createReviewOrder(baseline), [baseline])
  const groups = useMemo(
    () => groupRows(rows, baseline, hasInput, missingSelection, order),
    [rows, baseline, hasInput, missingSelection, order],
  )
  // 一括操作から除く候補でも、本人が個別にチェックした分は確認・反映の合計に含める
  const eligible = groups.missing.filter((row) => row.canMarkMissing && !row.pendingCandidate)
  const marked = groups.missing.filter((row) => row.selected).length
  const selected = groups.changed.filter((row) => row.selected).length + marked
  // 画像は確認中だけ参照し、保存や取り消しに使う変更内容には含めない
  const previews =
    step.type === enums.CardImportPhase.Confirm
      ? new Map(groups.changed.map((row) => [row.name, row.preview]))
      : undefined

  /** 一括選択の有無にかかわらず、指定されたカードだけの選択を反転する */
  function toggleMissing(name: string) {
    setMissingSelection((previous) => {
      const next = new Set(previous)
      if (!next.delete(name)) next.add(name)
      return next
    })
  }

  /** 画面やWebMCPで凸数を確定したカードが再び未検出になっても、以前の未所持の指定を復活させない */
  const updateRow = useCallback(
    (row: ReviewRow, next: ReviewRow) => {
      updateReading(row, next)
      setMissingSelection((previous) => {
        if (!previous.has(next.name)) return previous
        const selection = new Set(previous)
        selection.delete(next.name)
        return selection
      })
    },
    [updateReading],
  )

  const warnings = sources.flatMap((source, index) => (source.suspect ? [index + 1] : []))
  // 修正や画像の取り消しで現在のタブが空になった場合は、表示できる先頭の区分へ移動する
  const active = groups[section].length ? section : Object.values(enums.CardImportTab).find((id) => groups[id].length)

  const canEdit = !progress && step.type === enums.CardImportPhase.Review

  /** ファイル選択と貼り付けで、画像追加後のタブと未所持の選択状態を揃える */
  function addScreenshots(files: File[]) {
    if (!files.length) return
    setError('')
    // 画像の追加で未検出の範囲が変わるため、未所持にするカードは選び直してもらう
    setMissingSelection(new Set())
    setSection(enums.CardImportTab.Changed)
    void scan(files)
  }

  const onPaste = useEffectEvent((event: ClipboardEvent) => {
    const target = event.target
    if (event.defaultPrevented || !event.clipboardData) return
    // カード名の検索中はブラウザの文字貼り付けを優先する
    if (
      target instanceof HTMLElement &&
      (target.isContentEditable || target.matches('input[type="search"], input[type="text"], textarea'))
    )
      return

    const images = Array.from(event.clipboardData.files).filter((file) => file.type.startsWith('image/'))
    if (!images.length) return
    event.preventDefault()
    addScreenshots(images)
  })

  useEffect(() => {
    // ファイル選択ボタンにフォーカスがなくても、画像を追加できる画面だけで受け付ける
    if (!canEdit) return
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  }, [canEdit])

  const access = useMemo(
    () => createReviewAccess(groups, baseline, canEdit ? updateRow : undefined),
    [groups, baseline, canEdit, updateRow],
  )

  // WebMCPには画面で確認できる数値と名前だけを公開し、カード別の結果は要求された範囲だけ作る
  useImperativeHandle(
    ref,
    (): CardImportSession => ({
      summary: {
        phase: progress
          ? enums.CardImportPhase.Reading
          : step.type === enums.CardImportPhase.Review && !active
            ? enums.CardImportPhase.Choose
            : step.type,
        images: sources.length,
        warnings,
        tab: active,
        counts: {
          changed: groups.changed.length,
          uncertain: groups.uncertain.length,
          unchanged: groups.unchanged.length,
          missing: groups.missing.length,
        },
        selected: step.type === enums.CardImportPhase.Done ? step.changes.length : selected,
        progress,
        error: error ? enums.CardImportError.Storage : (failure ?? undefined),
      },
      ...access,
    }),
  )

  /** 前の段階のエラー表示を持ち越さず、次の確認・完了画面へ切り替える */
  function go(next: Step) {
    setError('')
    setStep(next)
  }

  /**
   * 反映と取り消しのどちらでも、全件の変更前の値を確認してから一度だけ保存する
   *
   * @param items 本人が確認した変更内容
   * @param undo 反映済みの変更を取り消す場合はtrue
   */
  function save(items: UncapChange[], undo = false) {
    // 読み取り中に別の画面で変更されたカードを、反映や取り消しで上書きしない
    const next = applyChanges(current, items, undo)
    if (!next || !isCurrentStorage(current)) {
      if (!undo) {
        setBaseline(current)
        setMissingSelection(new Set())
        setStep({ type: enums.CardImportPhase.Review })
      }
      setError(t('ui.card_import.stale'))
      return
    }
    if (!onSave(next)) {
      setError(t('ui.card_import.save_error'))
      return
    }
    // 保存に失敗したときは、画像と修正内容を保持して再確認できるようにする
    if (!undo) discard()
    go(undo ? { type: enums.CardImportPhase.Undone } : { type: enums.CardImportPhase.Done, changes: items })
  }

  /** 保存値が最新であることを確認してから、画像を含めず既存形式のJSONを書き出す */
  function backup() {
    if (!isCurrentStorage(current)) {
      setError(t('ui.card_import.stale'))
      return
    }
    try {
      // 初めての登録でも空の所持状況へ復元できるように、未設定の状態も書き出す
      exportUserData(undefined, { includeEmptyUncaps: true })
      setError('')
    } catch {
      setError(t('ui.card_import.backup_error'))
    }
  }

  return (
    <div className="flex h-screen flex-col bg-slate-50 font-sans text-slate-900 supports-[height:100dvh]:h-dvh">
      <header className="shrink-0 border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
          {/* スクショ入力の見出しとサポート一覧への戻るボタン */}
          <PageHeading titleId="import-title" title={t('ui.card_import.title')} onBack={onBack} />
        </div>
      </header>
      {/* 翻訳文の改行を本文全体に反映し、案内とエラーを同じルールで表示する */}
      <main
        aria-labelledby="import-title"
        className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col bg-white whitespace-pre-line sm:my-4 sm:overflow-hidden sm:rounded-2xl sm:border sm:border-slate-200 sm:shadow-sm"
      >
        {error && (
          <p role="alert" className="bg-red-50 p-3 text-xs font-bold text-red-700">
            {error}
          </p>
        )}
        {progress ? (
          <div className="space-y-4 px-5 py-8 text-center">
            <p role="status" className="text-sm font-bold">
              {t('ui.card_import.progress', { current: progress.done + 1, total: progress.total })}
            </p>
            <progress className="h-2 w-full accent-blue-600" max={progress.total} value={progress.done} />
            <button type="button" onClick={cancel} className={secondary + ' mx-auto'}>
              {t('ui.card_import.cancel')}
            </button>
          </div>
        ) : step.type === enums.CardImportPhase.Review ? (
          <>
            <input
              type="file"
              className="hidden"
              ref={fileInput}
              accept="image/png,image/jpeg,image/webp,image/avif,image/heic,image/heif"
              multiple
              onChange={(event) => {
                const files = Array.from(event.target.files ?? [])
                // 取り消した画像と同じファイルも再選択できるようにする
                event.target.value = ''
                addScreenshots(files)
              }}
            />
            <div ref={list} className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable]">
              {failure && (
                <p role="alert" className="mx-4 mt-3 rounded-xl bg-red-50 p-3 text-xs font-bold text-red-700">
                  {failure === enums.CardImportError.Reader
                    ? t('ui.card_import.reader_error')
                    : t('ui.card_import.image_error')}
                </p>
              )}
              {!active ? (
                <div className="mx-auto max-w-xl space-y-5 px-5 py-7 sm:py-12">
                  <p className="text-sm font-bold leading-relaxed">{t('ui.card_import.description')}</p>
                  <button
                    type="button"
                    className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white shadow-sm transition-colors hover:bg-blue-700 active:bg-blue-800"
                    onClick={() => fileInput.current?.click()}
                  >
                    {/* 端末から複数のスクショを選択 */}
                    <UploadIcon className="size-5" />
                    {t('ui.card_import.choose')}
                  </button>
                  <p className="hidden text-center text-sm text-slate-600 sm:block">{t('ui.card_import.paste')}</p>
                  <p className="rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
                    {t('ui.card_import.tip')}
                  </p>
                </div>
              ) : (
                // 認識結果の確認、候補の修正、未検出カードの手入力
                <ReviewResults
                  sources={sources}
                  warnings={warnings}
                  groups={groups}
                  active={active}
                  baseline={baseline}
                  order={order}
                  missingAction={{
                    count: eligible.length,
                    marked: eligible.filter((row) => row.selected).length,
                    onChange: (checked) => setMissingSelection(selectMissingInBulk(groups.missing, checked)),
                    onToggle: toggleMissing,
                  }}
                  onSelect={(id) => {
                    setSection(id)
                    if (list.current) list.current.scrollTop = 0
                  }}
                  onAdd={() => fileInput.current?.click()}
                  onRemove={(source) => {
                    setError('')
                    setMissingSelection(new Set())
                    remove(source)
                  }}
                  onChange={updateRow}
                />
              )}
            </div>
            {active && (
              <div className="shrink-0 border-t border-slate-200 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
                <button
                  type="button"
                  className={primary + ' w-full'}
                  disabled={!selected}
                  onClick={() =>
                    go({
                      type: enums.CardImportPhase.Confirm,
                      changes: collectChanges([...groups.changed, ...groups.missing], baseline, order),
                    })
                  }
                >
                  {t('ui.card_import.review', { count: selected })}
                </button>
              </div>
            )}
          </>
        ) : step.type === enums.CardImportPhase.Confirm ? (
          <>
            <div className="min-h-0 overflow-y-auto overscroll-contain [scrollbar-gutter:stable] p-4">
              <h3 className="text-sm font-black">{t('ui.card_import.confirm', { count: step.changes.length })}</h3>
              <p className="mt-1 text-xs text-slate-600">{t('ui.card_import.reselect')}</p>
              {/* 反映する内容の確認。画像の取り消しや行の修正は結果一覧に戻って行う */}
              <ScreenshotList sources={sources} />
              {marked > 0 && (
                <p className="mt-1 text-xs font-bold text-amber-800">
                  {t('ui.card_import.marked_missing', { count: marked })}
                </p>
              )}
              {!!groups.uncertain.length && (
                <p className="mt-1 text-xs font-bold text-amber-800">
                  {t('ui.card_import.skip_review', { count: groups.uncertain.length })}
                </p>
              )}
              <button
                type="button"
                onClick={backup}
                className="flex min-h-10 items-center gap-1 text-xs font-bold text-blue-700"
              >
                {/* 変更前の所持データを含むJSONバックアップ */}
                <DownloadIcon className="size-4" />
                {t('ui.card_import.backup')}
              </button>
              <ul className="divide-y divide-slate-100 border-t border-slate-200 text-xs font-bold sm:text-sm">
                {step.changes.map((item) => {
                  const preview = previews?.get(item.name)
                  return (
                    <li key={item.name} className="flex items-center gap-2 py-3">
                      {preview && (
                        <div className="w-16 shrink-0 sm:w-28">
                          {/* 変更の根拠になったスクショ内のカード画像 */}
                          <CardPreview {...preview} />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        {/* 反映するカード名とサポートタイプの色 */}
                        <CardName name={item.name} />
                      </div>
                      <span className="shrink-0 text-blue-700">
                        {/* 保存済みの凸数と今回反映する値 */}
                        <UncapDiff before={item.before} after={item.after} />
                      </span>
                    </li>
                  )
                })}
              </ul>
            </div>
            <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-slate-200 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
              <button type="button" className={secondary} onClick={() => go({ type: enums.CardImportPhase.Review })}>
                {t('ui.card_import.back')}
              </button>
              <button type="button" className={primary} onClick={() => save(step.changes)}>
                {t('ui.card_import.apply', { count: step.changes.length })}
              </button>
            </div>
          </>
        ) : (
          <div className="mx-auto w-full max-w-md space-y-3 overflow-y-auto px-5 py-8 text-center">
            <p role="status" className="text-sm font-bold">
              {step.type === enums.CardImportPhase.Done
                ? t('ui.card_import.done', { count: step.changes.length })
                : t('ui.card_import.undone')}
            </p>
            {step.type === enums.CardImportPhase.Done && (
              <>
                <p className="text-xs text-slate-600">{t('ui.card_import.undo_hint')}</p>
                <button type="button" className={secondary + ' w-full'} onClick={() => save(step.changes, true)}>
                  {t('ui.card_import.undo')}
                </button>
              </>
            )}
            <button type="button" className={primary + ' w-full'} onClick={onBack}>
              {t('ui.card_import.finish')}
            </button>
          </div>
        )}
      </main>
    </div>
  )
}
