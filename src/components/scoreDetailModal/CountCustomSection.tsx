/**
 * サポート別カウント設定セクション
 *
 * 点数詳細モーダルで、サポートが提供するアクションとPアイテムの発動回数を
 * サポートごとに調整できるようにする
 * 発動回数に上限がある効果は、入力できる回数もその上限に合わせる
 */
import { useContext, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { EffectiveActionCountsContext } from '../../contexts/CardContext'
import type { SupportCard } from '../../types/card'
import type { ActionIdType } from '../../types/enums'
import { getSelfTriggerEntries } from '../../utils/calculator/cardScoringWasm'
import { getPItemCountEntry } from '../../utils/pItemResolver'
import { SpinnerInput } from '../ui/SpinnerInput'

/** サポート別の回数調整と表示データ */
interface CountCustomSectionProps {
  /** サポートカードデータ */
  card: SupportCard
  /** イベント提供アクションの回数調整値（スキルカード・Pアイテム獲得など） */
  selfTriggerCustom: Partial<Record<ActionIdType, number>>
  /** Pアイテム発動回数の回数調整値 */
  pItemCountCustom: Partial<Record<ActionIdType, number>>
  /** 自動カウント回数（回数調整なし。Pアイテムの自動値表示用） */
  autoCounts: Partial<Record<ActionIdType, number>>
  /** イベント提供アクション回数の回数調整を変更する関数 */
  onSelfTriggerChange: (actionId: ActionIdType, count: number) => void
  /** イベント提供アクション回数の回数調整を個別に削除する関数 */
  onRemoveSelfTrigger: (actionId: ActionIdType) => void
  /** Pアイテム発動回数の回数調整を変更する関数 */
  onPItemCountChange: (actionId: ActionIdType, count: number) => void
  /** Pアイテム発動回数の回数調整を個別に削除する関数 */
  onRemovePItemCount: (actionId: ActionIdType) => void
}

/** サポート別カウント設定セクション */
export function CountCustomSection({
  card,
  selfTriggerCustom,
  pItemCountCustom,
  autoCounts,
  onSelfTriggerChange,
  onRemoveSelfTrigger,
  onPItemCountChange,
  onRemovePItemCount,
}: CountCustomSectionProps) {
  const { t } = useTranslation()
  const actionCounts = useContext(EffectiveActionCountsContext)

  const providedEntries = useMemo(
    () => getSelfTriggerEntries(card, actionCounts, pItemCountCustom),
    [card, actionCounts, pItemCountCustom],
  )

  const pItemEntry = getPItemCountEntry(card.p_item, autoCounts, pItemCountCustom)

  // 表示する項目がなければ何も表示しない
  if (providedEntries.length === 0 && !pItemEntry) return null

  return (
    <div className="space-y-2.5">
      {/* イベント・Pアイテム提供回数セクション */}
      {providedEntries.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
            {t('ui.header.self_trigger_count')}
          </div>
          {providedEntries.map(({ actionId, label, autoCount, itemLimit, maxCount }) => {
            // 一時的に発動回数が減っても保存値は残し、回数が戻れば再び使う
            const currentValue = Math.min(selfTriggerCustom[actionId] ?? autoCount, itemLimit ?? Infinity)
            const isCustomized = actionId in selfTriggerCustom
            return (
              <div key={actionId} className="flex items-center justify-between gap-2">
                <span
                  className={`text-xs flex-1 min-w-0 truncate ${isCustomized ? 'font-bold text-slate-700' : 'text-slate-500'}`}
                >
                  {t(label)}
                </span>
                <SpinnerInput
                  aria-label={t(label)}
                  value={currentValue}
                  max={maxCount}
                  onChange={(v) => {
                    if (v === autoCount) onRemoveSelfTrigger(actionId)
                    else onSelfTriggerChange(actionId, v)
                  }}
                />
              </div>
            )
          })}
        </div>
      )}

      {/* Pアイテム発動回数セクション */}
      {pItemEntry && (
        <div className="space-y-1.5">
          <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
            {t('ui.header.p_item_count')}
          </div>
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-xs flex-1 min-w-0 truncate ${pItemEntry.actionId in pItemCountCustom ? 'font-bold text-slate-700' : 'text-slate-500'}`}
            >
              {pItemEntry.name}
            </span>
            <SpinnerInput
              aria-label={pItemEntry.name}
              value={pItemEntry.current}
              max={pItemEntry.maxCount}
              onChange={(v) => {
                if (v === pItemEntry.autoCount) onRemovePItemCount(pItemEntry.actionId)
                else onPItemCountChange(pItemEntry.actionId, v)
              }}
            />
          </div>
        </div>
      )}
    </div>
  )
}
