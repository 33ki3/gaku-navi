/** アイドルごとの固有条件を共通の表示順に当てはめ、アチーブの定義を作る */
import { keyFromSelector } from 'i18next'
import type { TranslationKey } from '../i18n'
import type {
  AchievementMilestone,
  IdolAchievementDefinition,
  IdolAchievementTrackerDefinition,
} from '../types/achievementCalculator'
import { IdolAchievementMetric, IdolId } from '../types/enums'
import { milestone } from './achievementMilestone'

const Status = {
  Vocal: 'achievement_calculator.metric.idol.status_vocal',
  Dance: 'achievement_calculator.metric.idol.status_dance',
  Visual: 'achievement_calculator.metric.idol.status_visual',
} as const

/** 親愛度の次に並ぶ2項目とクリア時パラメータはアイドルごとに異なる */
interface IdolProfile {
  specialties: readonly [IdolAchievementMetric, IdolAchievementMetric]
  status: (typeof Status)[keyof typeof Status]
  threshold?: number
  affection?: readonly AchievementMilestone[]
  unavailable?: readonly IdolAchievementMetric[]
}

const profiles: Record<IdolId, IdolProfile> = {
  [IdolId.Saki]: {
    specialties: [IdolAchievementMetric.Evaluation, IdolAchievementMetric.SkillCardsEnhanced],
    status: Status.Visual,
    threshold: 900,
  },
  [IdolId.Temari]: {
    specialties: [IdolAchievementMetric.SkillCardsEnhanced, IdolAchievementMetric.ConsultExchanges],
    status: Status.Vocal,
  },
  [IdolId.Kotone]: {
    specialties: [IdolAchievementMetric.Evaluation, IdolAchievementMetric.ConsultExchanges],
    status: Status.Dance,
  },
  [IdolId.Tsubame]: {
    specialties: [IdolAchievementMetric.PowerGained, IdolAchievementMetric.DrinksUsed],
    status: Status.Dance,
    unavailable: [IdolAchievementMetric.TrueEndHif, IdolAchievementMetric.SpecialTrainingStage7],
  },
  [IdolId.Mao]: {
    specialties: [IdolAchievementMetric.DrinksUsed, IdolAchievementMetric.StaminaSpent],
    status: Status.Visual,
  },
  [IdolId.Lilja]: {
    specialties: [IdolAchievementMetric.PowerGained, IdolAchievementMetric.SkillCardsEnhanced],
    status: Status.Visual,
  },
  [IdolId.China]: {
    specialties: [IdolAchievementMetric.PowerGained, IdolAchievementMetric.ConsultExchanges],
    status: Status.Dance,
  },
  [IdolId.Sumika]: {
    specialties: [IdolAchievementMetric.DrinksUsed, IdolAchievementMetric.StaminaSpent],
    status: Status.Dance,
  },
  [IdolId.Hiro]: {
    specialties: [IdolAchievementMetric.Evaluation, IdolAchievementMetric.PowerGained],
    status: Status.Vocal,
  },
  [IdolId.Sena]: {
    specialties: [IdolAchievementMetric.ConsultExchanges, IdolAchievementMetric.StaminaSpent],
    status: Status.Visual,
    threshold: 900,
  },
  [IdolId.Misuzu]: {
    specialties: [IdolAchievementMetric.Evaluation, IdolAchievementMetric.SkillCardsEnhanced],
    status: Status.Vocal,
    unavailable: [IdolAchievementMetric.SpecialTrainingStage7],
  },
  [IdolId.Ume]: {
    specialties: [IdolAchievementMetric.DrinksUsed, IdolAchievementMetric.PowerGained],
    status: Status.Dance,
  },
  [IdolId.Rinami]: {
    specialties: [IdolAchievementMetric.DrinksUsed, IdolAchievementMetric.StaminaSpent],
    status: Status.Visual,
  },
  [IdolId.Hiwatari]: {
    specialties: [IdolAchievementMetric.Evaluation, IdolAchievementMetric.SkillCardsEnhanced],
    status: Status.Visual,
    affection: [milestone(9, 400)],
    unavailable: [
      IdolAchievementMetric.TrueEndNia,
      IdolAchievementMetric.TrueEndHif,
      IdolAchievementMetric.RankS4Plus,
      IdolAchievementMetric.HifFinalExams,
      IdolAchievementMetric.SpecialTrainingStage7,
      IdolAchievementMetric.FanVotes,
    ],
  },
}

/** 評価ランクだけは翻訳の produce_rank 配下にある。ゲームの表示順で参照する */
const ranks = new Map<IdolAchievementMetric, string>([
  [IdolAchievementMetric.RankB, 'b'],
  [IdolAchievementMetric.RankA, 'a'],
  [IdolAchievementMetric.RankS, 's'],
  [IdolAchievementMetric.RankSPlus, 's_plus'],
  [IdolAchievementMetric.RankSs, 'ss'],
  [IdolAchievementMetric.RankSsPlus, 'ss_plus'],
  [IdolAchievementMetric.RankSss, 'sss'],
  [IdolAchievementMetric.RankSssPlus, 'sss_plus'],
  [IdolAchievementMetric.RankS4, 's4'],
  [IdolAchievementMetric.RankS4Plus, 's4_plus'],
])

/** 未実装の項目を除外した後で、そのアイドルの正式名称を参照する */
function titleKey(id: IdolId, metric: IdolAchievementMetric): TranslationKey {
  const key: string = keyFromSelector(($) => {
    const titles = $.achievement_calculator.achievement_name.idol[id]
    const rank = ranks.get(metric)
    if (rank) {
      const names: Record<string, string> = titles.produce_rank
      return names[rank]
    }
    // 特訓は報酬が異なる2項目に同じ名称を使う
    if (
      metric === IdolAchievementMetric.SpecialTrainingStages1To6 ||
      metric === IdolAchievementMetric.SpecialTrainingStage7
    )
      return titles.special_training_stage
    const names: Partial<Record<IdolAchievementMetric, string>> = titles
    return names[metric]
  })
  return key as TranslationKey
}

/** 共通の達成条件・報酬を使う項目には上書き値を持たせない */
function defineIdol(id: IdolId): IdolAchievementDefinition {
  const { specialties, status, threshold = 1000, affection, unavailable } = profiles[id]
  const metrics = [
    IdolAchievementMetric.TrueEndHatsu,
    IdolAchievementMetric.TrueEndNia,
    IdolAchievementMetric.TrueEndHif,
    IdolAchievementMetric.SkillCardsUsed,
    IdolAchievementMetric.LessonsCleared,
    IdolAchievementMetric.SpLessonsCleared,
    ...ranks.keys(),
    IdolAchievementMetric.Productions,
    IdolAchievementMetric.HifFinalExams,
    IdolAchievementMetric.SpecialTrainingStages1To6,
    IdolAchievementMetric.SpecialTrainingStage7,
    IdolAchievementMetric.FinalExamsPassed,
    IdolAchievementMetric.Fans,
    IdolAchievementMetric.Affection,
    ...specialties,
    IdolAchievementMetric.Status,
    IdolAchievementMetric.MasterFinalExam,
    IdolAchievementMetric.SpecialTraining,
    IdolAchievementMetric.FanVotes,
    IdolAchievementMetric.PIdolTypesOwned,
    IdolAchievementMetric.CostumesOwned,
    IdolAchievementMetric.HairstylesOwned,
    IdolAchievementMetric.MusicUnlocked,
    IdolAchievementMetric.TrueLivesViewed,
    IdolAchievementMetric.PhotosTaken,
    IdolAchievementMetric.WorkHours,
    IdolAchievementMetric.ContestAttempts,
    IdolAchievementMetric.ProducerRankingTop2000Seasons,
  ]
  const trackers: IdolAchievementTrackerDefinition[] = []
  for (const metric of metrics) {
    if (unavailable?.includes(metric)) continue
    const tracker: IdolAchievementTrackerDefinition = { metric, titleKey: titleKey(id, metric) }
    if (metric === IdolAchievementMetric.Affection && affection) tracker.milestones = affection
    if (metric === IdolAchievementMetric.Status) {
      tracker.metricKey = status
      tracker.milestones = [milestone(threshold, 300)]
    }
    trackers.push(tracker)
  }
  const nameKey: string = keyFromSelector(($) => $.idol_names[id])
  return { id, nameKey: nameKey as TranslationKey, trackers }
}

/** アイドルの並び順は一覧と共通の識別子順 */
export const IDOL_ACHIEVEMENTS: readonly IdolAchievementDefinition[] = Object.values(IdolId).map(defineIdol)
