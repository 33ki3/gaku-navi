/** 編成結果のサポート1枚の概要を表示し、固定・除外と内訳の開閉を扱う */
import { memo } from 'react'
import { useTranslation } from 'react-i18next'

import * as data from '../../data'
import * as enums from '../../types/enums'
import { hasSPAbility } from '../../utils/cardQuery'
import { Badge } from '../ui/Badge'
import { AdjustedIcon, ChevronDownIcon, CloseIcon, LockIcon } from '../ui/icons'
import { UnitCardDetails, type UnitCardDetailsProps } from './UnitCardDetails'

/** 編成結果のサポート表示と操作 */
interface UnitCardItemProps extends UnitCardDetailsProps {
  /** このサポートが固定されているか */
  isLocked: boolean
  /** 固定状態を切り替える操作 */
  onToggleLock: (cardName: string) => void
  /** 編成からサポートを外す操作 */
  onRemove: (cardName: string) => void
  /** 詳細が展開中かどうか */
  expanded: boolean
  /** 詳細の表示を切り替える操作（サポート名を受け取る） */
  onToggleExpand: (cardName: string) => void
}

/**
 * 編成結果のサポート1枚を表示する
 *
 * @param props - サポート情報、固定・削除・展開・回数調整の操作
 * @returns サポート要素
 */
export default memo(function UnitCardItem(props: UnitCardItemProps) {
  const { member, isLocked, hasCustom, onToggleLock, onRemove, expanded, onToggleExpand } = props
  const { t } = useTranslation()
  const { card, isRental, result, supportSynergy } = member
  const typeEntry = data.getTypeEntry(card.type)
  const rarityEntry = data.getRarityEntry(card.rarity)
  const planEntry = data.getPlanBadge(card.plan)
  const hasSP = hasSPAbility(card)

  // 実質点数（サポート自身のパラメータボーナスを含む）
  const effectiveScore = result.totalIncrease + supportSynergy

  return (
    <div className={`border-l-4 ${typeEntry.stripe} bg-white rounded-lg border border-slate-200`}>
      <div className="flex items-center gap-3 px-3 py-2.5 cursor-pointer" onClick={() => onToggleExpand(card.name)}>
        {/* 固定・削除ボタン（縦並び） */}
        <div className="shrink-0 flex flex-col gap-1">
          <button
            onClick={(e) => {
              e.stopPropagation()
              onToggleLock(card.name)
            }}
            className={`w-5 h-5 flex items-center justify-center rounded transition-colors ${
              isLocked ? 'text-blue-600' : 'text-slate-300 hover:text-slate-400'
            }`}
            title={isLocked ? t('unit.result.locked_label') : ''}
          >
            <LockIcon className="w-3.5 h-3.5" filled={isLocked} />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation()
              onRemove(card.name)
            }}
            className="w-5 h-5 flex items-center justify-center rounded text-slate-300 hover:text-red-400 transition-colors"
          >
            <CloseIcon className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* サポート情報 */}
        <div className="flex-1 min-w-0">
          {/* サポート名 */}
          <div className="mb-1 overflow-x-auto scrollbar-none">
            <span className="text-[13px] font-black text-slate-800 whitespace-nowrap">{card.name}</span>
          </div>
          {/* バッジ行 */}
          <div className="flex flex-nowrap gap-1 overflow-x-auto scrollbar-none">
            <Badge size={enums.BadgeSizeType.Sm} weight={enums.BadgeWeightType.Black} color={rarityEntry.color}>
              {t(rarityEntry.label)}
            </Badge>
            <Badge size={enums.BadgeSizeType.Sm} color={typeEntry.badge}>
              {t(typeEntry.label)}
            </Badge>
            <Badge size={enums.BadgeSizeType.Sm} color={planEntry.badge}>
              {t(planEntry.label)}
            </Badge>
            {isRental && (
              <Badge
                size={enums.BadgeSizeType.Sm}
                weight={enums.BadgeWeightType.Black}
                color="bg-emerald-500 text-white"
              >
                {t('unit.result.rental_label')}
              </Badge>
            )}
          </div>
        </div>

        {/* スコア表示 + マーク */}
        <div className="shrink-0 text-right flex items-center gap-1">
          {/* SP発生率マーク（上固定）+ 点数調整済みマーク（下固定）を縦並び */}
          <div className="w-5 flex flex-col items-center justify-start gap-0.5 shrink-0">
            {/* SPバッジ（常に上） */}
            {hasSP ? (
              <Badge
                size={enums.BadgeSizeType.Sm}
                weight={enums.BadgeWeightType.Black}
                color="bg-amber-400 text-amber-900"
              >
                {t('card.sp_badge')}
              </Badge>
            ) : (
              <span className="w-5 h-5" />
            )}
            {/* 調整済みマーク（常に下） */}
            {hasCustom ? (
              <span className="w-5 h-5 flex items-center justify-center rounded-full bg-violet-100 shrink-0">
                <AdjustedIcon className="w-3 h-3 text-violet-500" title={t('card.count_adjusted')} />
              </span>
            ) : (
              <span className="w-5 h-5" />
            )}
          </div>
          <div className={`text-sm font-black ${typeEntry.text}`}>
            {effectiveScore.toLocaleString()}
            <span className="text-[10px] font-bold text-slate-500 ml-0.5">{t('ui.unit.score')}</span>
          </div>
        </div>

        {/* 展開インジケーター */}
        <ChevronDownIcon
          className={`shrink-0 w-3.5 h-3.5 text-slate-300 transition-transform ${expanded ? 'rotate-180' : ''}`}
        />
      </div>

      {expanded && <UnitCardDetails {...props} />}
    </div>
  )
})
