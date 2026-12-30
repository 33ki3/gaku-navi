/**
 * 同じイベントやPアイテムから提供される複数のアクションをひとまとめにする定義
 *
 * 先頭が汎用、以降が種類別のアクション。Pアイテムの発動時効果は汎用の初期値へ合算し、
 * 回数調整では種類別の入力上限に使う。各欄の調整値は独立して扱う
 */
import { ActionIdType } from '../../types/enums'

/** 強化・削除・獲得の汎用アクションと種類別アクション */
export const LinkedActionGroups: ActionIdType[][] = [
  [ActionIdType.SkillEnhance, ActionIdType.MSkillEnhance, ActionIdType.ASkillEnhance],
  [ActionIdType.Delete, ActionIdType.MSkillDelete, ActionIdType.ASkillDelete, ActionIdType.TroubleDelete],
  [ActionIdType.SkillAcquire, ActionIdType.MSkillAcquire, ActionIdType.ASkillAcquire],
]
