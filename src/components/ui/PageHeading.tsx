/** サポート一覧から開く独立ページで、戻るボタンとページ名を同じ位置に揃える */
import { useTranslation } from 'react-i18next'
import { ChevronRightIcon } from './icons'

interface PageHeadingProps {
  title: string
  titleId?: string
  onBack: () => void
}

/**
 * サポート一覧へ戻る操作と、現在のページを表す見出しを配置する
 *
 * @param props ページ名、必要に応じて本文から見出しを参照するID、一覧へ戻る処理
 * @returns 独立ページの共通見出し
 */
export function PageHeading({ title, titleId, onBack }: PageHeadingProps) {
  const { t } = useTranslation()
  return (
    <div className="flex items-center gap-2 sm:gap-3">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-sm font-bold text-slate-600 transition-colors hover:bg-slate-50"
      >
        <ChevronRightIcon className="h-4 w-4 rotate-180" />
        {t('achievement_calculator.form.back_to_list')}
      </button>
      <h1
        id={titleId}
        className="min-w-0 flex-1 text-lg font-black text-balance text-slate-900 max-[360px]:text-base sm:text-xl"
      >
        {title}
      </h1>
    </div>
  )
}
