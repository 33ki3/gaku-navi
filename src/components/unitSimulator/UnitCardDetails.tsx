/** 編成結果の展開中だけ、カードごとの点数内訳と回数調整を表示する */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import * as constant from '../../constant'
import * as data from '../../data'
import type { CardCustomData } from '../../types/card'
import type { ActionIdType } from '../../types/enums'
import type { UnitMember } from '../../types/unit'
import { getScoreStyles } from '../../utils/display/scoreStyles'
import { AbilityRow } from '../scoreDetailModal/AbilityRow'
import { CountCustomSection } from '../scoreDetailModal/CountCustomSection'
import { EventBoostSection } from '../scoreDetailModal/EventBoostSection'

/** 内訳と回数調整に必要な情報。固定や展開の操作はカード行で扱う */
export interface UnitCardDetailsProps {
  /** 編成メンバー情報 */
  member: UnitMember
  /** 回数調整が設定されているか */
  hasCustom: boolean
  /** このサポートの回数調整データ */
  cardCustom?: CardCustomData
  /** サポート自身の提供回数を変更する操作（カード名を受け取る） */
  onSelfTriggerChange: (cardName: string, actionId: ActionIdType, count: number) => void
  /** サポート自身の提供回数設定を削除する操作（カード名を受け取る） */
  onRemoveSelfTrigger: (cardName: string, actionId: ActionIdType) => void
  /** Pアイテムの発動回数を変更する操作（サポート名を受け取る） */
  onPItemCountChange: (cardName: string, actionId: ActionIdType, count: number) => void
  /** Pアイテムの発動回数設定を削除する操作（サポート名を受け取る） */
  onRemovePItemCount: (cardName: string, actionId: ActionIdType) => void
  /** サポートの回数設定をすべて戻す操作（サポート名を受け取る） */
  onClearCustom: (cardName: string) => void
}

export function UnitCardDetails({
  member,
  hasCustom,
  cardCustom = {},
  onSelfTriggerChange,
  onRemoveSelfTrigger,
  onPItemCountChange,
  onRemovePItemCount,
  onClearCustom,
}: UnitCardDetailsProps) {
  const { t } = useTranslation()
  const { card, result, supportSynergyDetail, synergyProviders } = member
  // このサポートにパラメータボーナスがあるか
  const hasParamBonus =
    member.paramBonusPercent.vocal > 0 || member.paramBonusPercent.dance > 0 || member.paramBonusPercent.visual > 0

  // アビリティとPアイテムを分け、点数詳細と同じく全件を表示する
  const { abilities, pItems } = useMemo(
    () => ({
      abilities: result.allAbilityDetails.filter((ab) => ab.nameKey != null),
      pItems: result.allAbilityDetails.filter((ab) => ab.displayName != null),
    }),
    [result.allAbilityDetails],
  )

  // 提供元をサポート名ごとにグループ化する
  const providerGroups = useMemo(() => {
    if (synergyProviders.length === 0) return []
    const grouped = new Map<string, { actionId: ActionIdType; label: string; count: number }[]>()
    for (const p of synergyProviders) {
      if (!grouped.has(p.providerName)) grouped.set(p.providerName, [])
      const category = data.getActionCategory(p.actionId)
      const label = category ? t(category.label) : p.actionId
      grouped.get(p.providerName)!.push({ actionId: p.actionId, label, count: p.count })
    }
    return [...grouped.entries()]
  }, [synergyProviders, t])

  return (
    <div className="px-3 pb-2.5 space-y-0.5">
      <div className="border-t border-slate-100 pt-2 space-y-2">
        {/* サポートイベント（基礎値 + ボーナス率% + 最終値） */}
        {(result.eventBoost > 0 || result.eventBoostBase > 0) && <EventBoostSection result={result} />}
        {/* サポートアビリティ（パラメータボーナス + 各アビリティ） */}
        {(abilities.length > 0 || hasParamBonus) && (
          <div>
            <h4 className={constant.SECTION_HEADING_SM_PX}>{t('ui.header.support_abilities')}</h4>
            <div className="space-y-0.5">
              {/* パラメータボーナス（基礎値 × ボーナス率%） */}
              {hasParamBonus &&
                (() => {
                  const paramStyles = getScoreStyles(result.parameterBonus)
                  return (
                    <div className={`flex items-end text-xs px-2 py-1 rounded ${paramStyles.rowBackground}`}>
                      <span className={`flex-1 mr-2 leading-snug break-words ${paramStyles.textColor}`}>
                        {t('ui.settings.param_bonus_label')}
                      </span>
                      <span
                        className={`text-[10px] shrink-0 text-right mr-2 min-w-[3.5rem] pb-0.5 ${paramStyles.subTextColor}`}
                      >
                        {result.paramBonusBase} {t('ui.symbol.multiply')} {result.paramBonusPercent}
                        {t('ui.symbol.percent')}
                      </span>
                      <span className={`shrink-0 text-right min-w-[3rem] pb-0.5 ${paramStyles.scoreColor}`}>
                        {t('ui.symbol.plus')}
                        {result.parameterBonus}
                      </span>
                    </div>
                  )
                })()}
              {/* 各アビリティ行（サポート間連携込み） */}
              {abilities.map((ab) => (
                <AbilityRow key={ab.trigger} ab={ab} extraCount={supportSynergyDetail[ab.trigger] ?? 0} />
              ))}
            </div>
          </div>
        )}
        {/* Pアイテム（効果説明付き・サポート間連携込み） */}
        {pItems.length > 0 && (
          <div>
            <h4 className={constant.SECTION_HEADING_SM_PX}>{t('ui.header.produce_item')}</h4>
            <div className="space-y-0.5">
              {pItems.map((ab) => (
                <AbilityRow key={ab.trigger} ab={ab} extraCount={supportSynergyDetail[ab.trigger] ?? 0} />
              ))}
            </div>
          </div>
        )}
        {/* 提供元詳細 */}
        {providerGroups.length > 0 && (
          <div className="border-t border-slate-100 pt-1 mt-1 space-y-0.5">
            {providerGroups.map(([providerName, actions]) => (
              <div key={providerName} className="flex items-end text-xs rounded px-2 py-0.5">
                <span className="flex-1 mr-2 leading-snug break-words text-emerald-700 font-bold">{providerName}</span>
                <span className="shrink-0 text-right text-[10px] text-emerald-600">
                  {actions.map((a, i) => (
                    <span key={a.actionId}>
                      {i > 0 && ', '}
                      {a.label}
                      {t('ui.symbol.plus')}
                      {a.count}
                    </span>
                  ))}
                </span>
              </div>
            ))}
          </div>
        )}
        {/* インライン回数設定 */}
        <div className="relative">
          {hasCustom && (
            <button
              type="button"
              className="absolute top-0 right-0 z-[1] text-[10px] text-blue-600 hover:text-blue-700 font-bold"
              onClick={() => onClearCustom(card.name)}
            >
              {t('ui.button.reset')}
            </button>
          )}
          <CountCustomSection
            card={card}
            selfTriggerCustom={cardCustom.selfTrigger ?? {}}
            pItemCountCustom={cardCustom.pItemCount ?? {}}
            autoCounts={member.result.autoCounts}
            onSelfTriggerChange={(actionId, count) => onSelfTriggerChange(card.name, actionId, count)}
            onRemoveSelfTrigger={(actionId) => onRemoveSelfTrigger(card.name, actionId)}
            onPItemCountChange={(actionId, count) => onPItemCountChange(card.name, actionId, count)}
            onRemovePItemCount={(actionId) => onRemovePItemCount(card.name, actionId)}
          />
        </div>
      </div>
    </div>
  )
}
