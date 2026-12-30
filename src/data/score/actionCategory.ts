/**
 * 点数設定で選べるアクション一覧とグループ
 *
 * 点数設定の「アクション回数設定」に表示する項目と、
 * グループごとの見出しを定義する
 */
import type { TranslationKey } from '../../i18n'
import { ActionGroupType, ActionIdType } from '../../types/enums'

/** アクション回数カテゴリの型 */
interface ActionCountCategory {
  id: ActionIdType
  label: TranslationKey
  summaryLabel?: TranslationKey
}

/** グループエントリの型 */
interface ActionGroupEntry {
  id: ActionGroupType
  label: TranslationKey
  categories: ActionCountCategory[]
}

const data: ActionGroupEntry[] = [
  {
    id: ActionGroupType.Activity,
    label: 'score.action_group.activity',
    categories: [
      { id: ActionIdType.SpLessonVo, label: 'score.action.sp_lesson_vo' },
      { id: ActionIdType.SpLessonDa, label: 'score.action.sp_lesson_da' },
      { id: ActionIdType.SpLessonVi, label: 'score.action.sp_lesson_vi' },
      { id: ActionIdType.ClassWork, label: 'score.action.class_work' },
      { id: ActionIdType.Outing, label: 'score.action.outing', summaryLabel: 'score.summary.outing' },
      { id: ActionIdType.Rest, label: 'score.action.rest', summaryLabel: 'score.summary.rest' },
      { id: ActionIdType.Consult, label: 'score.action.consult', summaryLabel: 'score.summary.consult' },
      { id: ActionIdType.ActivitySupplyGift, label: 'score.action.supply', summaryLabel: 'score.summary.supply' },
      { id: ActionIdType.SpecialTraining, label: 'score.action.special', summaryLabel: 'score.summary.special' },
      { id: ActionIdType.ExamEnd, label: 'score.action.exam', summaryLabel: 'score.summary.exam' },
      {
        id: ActionIdType.ExamPItemAcquire,
        label: 'score.action.exam_p_item',
        summaryLabel: 'score.summary.exam_p_item',
      },
      { id: ActionIdType.NormalLessonVo, label: 'score.action.normal_lesson_vo' },
      { id: ActionIdType.NormalLessonDa, label: 'score.action.normal_lesson_da' },
      { id: ActionIdType.NormalLessonVi, label: 'score.action.normal_lesson_vi' },
      { id: ActionIdType.SpLesson20, label: 'score.action.sp_lesson_20' },
      { id: ActionIdType.Exam15, label: 'score.action.exam_15' },
    ],
  },
  {
    id: ActionGroupType.SkillAcquire,
    label: 'score.action_group.skill_acquire',
    categories: [
      { id: ActionIdType.SkillAcquire, label: 'score.action.skill_acquire' },
      { id: ActionIdType.ASkillAcquire, label: 'score.action.active_acquire' },
      { id: ActionIdType.MSkillAcquire, label: 'score.action.mental_acquire' },
      { id: ActionIdType.SsrCardAcquire, label: 'score.action.ssr_acquire' },
      { id: ActionIdType.DrowsyAcquire, label: 'score.action.drowsy_acquire' },
      { id: ActionIdType.VitalityCardAcquire, label: 'score.action.vitality_acquire' },
      { id: ActionIdType.VitalityCardAcquire8, label: 'score.action.vitality_acquire_8' },
      { id: ActionIdType.GoodConditionCardAcquire, label: 'score.action.good_condition_acquire' },
      { id: ActionIdType.GoodConditionCardAcquire8, label: 'score.action.good_condition_acquire_8' },
      { id: ActionIdType.ConcentrationCardAcquire, label: 'score.action.concentration_acquire' },
      { id: ActionIdType.ConcentrationCardAcquire8, label: 'score.action.concentration_acquire_8' },
      { id: ActionIdType.GoodImpressionCardAcquire, label: 'score.action.good_impression_acquire' },
      { id: ActionIdType.GoodImpressionCardAcquire8, label: 'score.action.good_impression_acquire_8' },
      { id: ActionIdType.MotivationCardAcquire, label: 'score.action.motivation_acquire' },
      { id: ActionIdType.MotivationCardAcquire8, label: 'score.action.motivation_acquire_8' },
      { id: ActionIdType.AggressiveCardAcquire, label: 'score.action.aggressive_acquire' },
      { id: ActionIdType.AggressiveCardAcquire8, label: 'score.action.aggressive_acquire_8' },
      { id: ActionIdType.ReserveCardAcquire, label: 'score.action.reserve_acquire' },
      { id: ActionIdType.ReserveCardAcquire8, label: 'score.action.reserve_acquire_8' },
      { id: ActionIdType.FullPowerCardAcquire, label: 'score.action.full_power_acquire' },
      { id: ActionIdType.FullPowerCardAcquire8, label: 'score.action.full_power_acquire_8' },
      { id: ActionIdType.ConsultSkillCardAcquire, label: 'score.action.consult_skill_card_acquire' },
      { id: ActionIdType.SenseSkillAcquire, label: 'score.action.sense_acquire' },
      { id: ActionIdType.LogicSkillAcquire, label: 'score.action.logic_acquire' },
      { id: ActionIdType.AnomalySkillAcquire, label: 'score.action.anomaly_acquire' },
    ],
  },
  {
    id: ActionGroupType.SkillEnhance,
    label: 'score.action_group.skill_enhance',
    categories: [
      { id: ActionIdType.SkillEnhance, label: 'score.action.skill_enhance' },
      { id: ActionIdType.ASkillEnhance, label: 'score.action.active_enhance' },
      { id: ActionIdType.MSkillEnhance, label: 'score.action.mental_enhance' },
      { id: ActionIdType.TSkillEnhance, label: 'score.action.trouble_enhance' },
    ],
  },
  {
    id: ActionGroupType.SkillDelete,
    label: 'score.action_group.skill_delete',
    categories: [
      { id: ActionIdType.Delete, label: 'score.action.skill_delete' },
      { id: ActionIdType.ASkillDelete, label: 'score.action.active_delete' },
      { id: ActionIdType.MSkillDelete, label: 'score.action.mental_delete' },
      { id: ActionIdType.TroubleDelete, label: 'score.action.trouble_delete' },
    ],
  },
  {
    id: ActionGroupType.PDrink,
    label: 'score.action_group.p_drink',
    categories: [
      { id: ActionIdType.PDrinkAcquire, label: 'score.action.p_drink_acquire' },
      { id: ActionIdType.PDrinkExchange, label: 'score.action.p_drink_exchange' },
    ],
  },
  {
    id: ActionGroupType.Other,
    label: 'score.action_group.other',
    categories: [
      { id: ActionIdType.Change, label: 'score.action.change' },
      { id: ActionIdType.BasicCardChange, label: 'score.action.basic_card_change' },
      { id: ActionIdType.Customize, label: 'score.action.customize' },
      { id: ActionIdType.PItemAcquire, label: 'score.action.p_item' },
    ],
  },
]

/** 全カテゴリのフラット配列（表示順を保持） */
export const ActionCategoryList: readonly ActionCountCategory[] = data.flatMap((g) => g.categories)

/** アクションIDから入力欄のカテゴリを探す表 */
const categoryMap: ReadonlyMap<string, ActionCountCategory> = new Map<ActionIdType, ActionCountCategory>(
  ActionCategoryList.map((c) => [c.id, c]),
)

/**
 * 点数設定フォームで入力できるアクションか、既存のカテゴリ表で確認する
 *
 * @param actionId - 保存値や外部入力から受け取ったアクションID
 * @returns フォームに表示されるIDならtrue
 */
export function isVisibleScoreActionId(actionId: string): actionId is ActionIdType {
  return categoryMap.has(actionId)
}

/**
 * アクションIDに対応するカテゴリを返す
 *
 * @param actionId - アクションID
 * @returns 見つからなければ undefined
 */
export function getActionCategory(actionId: ActionIdType): ActionCountCategory | undefined {
  return categoryMap.get(actionId)
}

/** グループ別に分類された辞書 */
export const ActionGroups: Record<ActionGroupType, ActionCountCategory[]> = Object.fromEntries(
  data.map((g) => [g.id, g.categories]),
) as Record<ActionGroupType, ActionCountCategory[]>

/**
 * アクショングループの表示ラベル（翻訳キー）を返す
 *
 * @param group - アクショングループ
 * @returns 翻訳キー
 */
export function getActionGroupLabel(group: ActionGroupType): TranslationKey {
  return data.find((g) => g.id === group)!.label
}

/** サマリ表示用のアクション一覧（summaryLabel を持つカテゴリのみ抽出） */
export const ActionSummaryList = ActionCategoryList.filter(
  (c): c is ActionCountCategory & { summaryLabel: TranslationKey } => c.summaryLabel != null,
)
