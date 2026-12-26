/**
 * 同じイベントやPアイテムから提供される複数のアクションをひとまとめにする定義
 *
 * 提供回数の初期値の集計と、種類別の回数調整の上限に使う
 * 各グループの先頭が全体の回数、以降が属性別の回数
 */
import { ActionIdType } from '../../types/enums'

/** アクションの合計と内訳の対応 */
export const LinkedActionGroups: ActionIdType[][] = [
  [ActionIdType.SkillEnhance, ActionIdType.MSkillEnhance, ActionIdType.ASkillEnhance],
  [ActionIdType.Delete, ActionIdType.MSkillDelete, ActionIdType.ASkillDelete, ActionIdType.TroubleDelete],
  [ActionIdType.SkillAcquire, ActionIdType.MSkillAcquire, ActionIdType.ASkillAcquire],
]
