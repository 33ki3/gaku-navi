/**
 * 凸数セレクター共通コンポーネント
 *
 * 0凸〜4凸までの5つのボタンを横に並べて、
 * サポートの凸数（限界突破回数）を選べるUI。
 * サポート一覧・サポート詳細・スクショの読み取り結果で使われる。
 */
import { useTranslation } from 'react-i18next'
import * as constant from '../../constant'
import { getUncapSelectorVariantStyle } from '../../data/ui'
import type { UncapSelectorVariantType, UncapType } from '../../types/enums'
import * as enums from '../../types/enums'

/** UncapSelector コンポーネントに渡すプロパティ */
interface UncapSelectorProps {
  /** 今選ばれている凸数 */
  value: UncapType
  /** 凸数が変わった時に呼ばれる関数 */
  onChange: (uncap: UncapType) => void
  /** 選択中のボタン色。既定は凸数設定の黄色 */
  activeClass?: string
  /** 未選択のボタン色クラス */
  inactiveClass: string
  /** 未所持ボタンを表示するか（デフォルト: true） */
  showNotOwned?: boolean
  /** 見た目のバリアント（compact / segmented / detail）。デフォルトは compact */
  variant?: UncapSelectorVariantType
  /** 追加のCSSクラス */
  className?: string
  /** 選択操作を無効にするか */
  disabled?: boolean
}

/** 凸数（0凸〜4凸）を選択するボタン群 */
export function UncapSelector({
  value,
  onChange,
  activeClass = 'bg-amber-400 text-amber-900',
  inactiveClass,
  showNotOwned = true,
  variant = enums.UncapSelectorVariantType.Compact,
  className = '',
  disabled = false,
}: UncapSelectorProps) {
  const { t } = useTranslation()
  const style = getUncapSelectorVariantStyle(variant)
  const uncapValues = showNotOwned
    ? Object.values(enums.UncapType)
    : Object.values(enums.UncapType).filter((u) => u !== enums.UncapType.NotOwned)
  // 読み取れなかった凸数は未選択のままにし、入力された値の位置にだけ背景を置く
  const segmented = variant === enums.UncapSelectorVariantType.Segmented && !disabled
  const selected = segmented ? uncapValues.indexOf(value) : -1
  const notOwned = value === enums.UncapType.NotOwned
  const selectedClass = notOwned ? 'bg-slate-500 text-white' : activeClass
  const labelClass = segmented ? (notOwned ? 'text-white' : 'text-amber-900') : selectedClass
  return (
    <div className={`flex ${style.gap} ${className}`}>
      {selected >= 0 && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 rounded-md transition-[left] duration-300 ease-out motion-reduce:transition-none ${selectedClass}`}
          style={{ left: `${(selected * 100) / uncapValues.length}%`, width: `${100 / uncapValues.length}%` }}
        />
      )}
      {/* 凸数のトグルボタンを並べる */}
      {uncapValues.map((u) => (
        <button
          key={u}
          type="button"
          onClick={() => onChange(u)}
          aria-pressed={value === u}
          disabled={disabled}
          className={`${style.button} transition-colors motion-reduce:transition-none ${disabled ? constant.BTN_DISABLED : value === u ? labelClass : inactiveClass}`}
        >
          {u === enums.UncapType.NotOwned ? t('ui.uncap.not_owned') : `${u}${t('ui.unit.uncap')}`}
        </button>
      ))}
    </div>
  )
}
