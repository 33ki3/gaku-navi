/** アイドル共通の条件・報酬を管理し、個別マスタにある要求値や表記の上書きと組み合わせる */
import type { IdolAchievementRule } from '../types/achievementCalculator'
import * as enums from '../types/enums'
import { milestone } from './achievementMilestone'

/** 達成項目の識別子ごとに条件・報酬・True End区分をまとめる */
export const IDOL_ACHIEVEMENT_RULES: Record<enums.IdolAchievementMetric, IdolAchievementRule> = {
  // スキルカード使用回数
  [enums.IdolAchievementMetric.SkillCardsUsed]: {
    metricKey: 'achievement_calculator.metric.idol.skill_cards_used',
    milestones: [
      milestone(250, 300),
      milestone(1500, 700),
      milestone(6000, 1300),
      milestone(20000, 2000),
      milestone(40000, 2600),
    ],
    isTrueEnd: false,
  },
  // レッスンクリア回数
  [enums.IdolAchievementMetric.LessonsCleared]: {
    metricKey: 'achievement_calculator.metric.idol.lessons_cleared',
    milestones: [
      milestone(10, 300),
      milestone(100, 700),
      milestone(300, 1000),
      milestone(1200, 2000),
      milestone(2500, 2600),
    ],
    isTrueEnd: false,
  },
  // SPレッスンクリア回数
  [enums.IdolAchievementMetric.SpLessonsCleared]: {
    metricKey: 'achievement_calculator.metric.idol.sp_lessons_cleared',
    milestones: [
      milestone(15, 300),
      milestone(50, 700),
      milestone(200, 1300),
      milestone(700, 2000),
      milestone(1250, 2600),
    ],
    isTrueEnd: false,
  },
  // プロデュース回数
  [enums.IdolAchievementMetric.Productions]: {
    metricKey: 'achievement_calculator.metric.idol.productions',
    milestones: [
      milestone(1, 250),
      milestone(10, 400),
      milestone(50, 1000),
      milestone(100, 1600),
      milestone(200, 2000),
    ],
    isTrueEnd: false,
  },
  // 最終試験合格回数
  [enums.IdolAchievementMetric.FinalExamsPassed]: {
    metricKey: 'achievement_calculator.metric.idol.final_exams_passed',
    milestones: [
      milestone(5, 300),
      milestone(40, 1000),
      milestone(100, 1600),
      milestone(200, 2000),
      milestone(400, 2600),
    ],
    isTrueEnd: false,
  },
  // ファン人数
  [enums.IdolAchievementMetric.Fans]: {
    metricKey: 'achievement_calculator.metric.idol.fans',
    milestones: [
      milestone(70000, 400),
      milestone(300000, 1000),
      milestone(600000, 1300),
      milestone(1000000, 1600),
      milestone(3000000, 2600),
    ],
    isTrueEnd: false,
  },
  // プロデュース評価合計
  [enums.IdolAchievementMetric.Evaluation]: {
    metricKey: 'achievement_calculator.metric.idol.evaluation',
    milestones: [
      milestone(50000, 300),
      milestone(500000, 1300),
      milestone(1000000, 1600),
      milestone(2000000, 2000),
      milestone(4000000, 2600),
    ],
    isTrueEnd: false,
  },
  // スキルカード強化回数
  [enums.IdolAchievementMetric.SkillCardsEnhanced]: {
    metricKey: 'achievement_calculator.metric.idol.skill_cards_enhanced',
    milestones: [
      milestone(20, 300),
      milestone(250, 1300),
      milestone(500, 1600),
      milestone(1000, 2000),
      milestone(2000, 2600),
    ],
    isTrueEnd: false,
  },
  // 相談での交換回数
  [enums.IdolAchievementMetric.ConsultExchanges]: {
    metricKey: 'achievement_calculator.metric.idol.consult_exchanges',
    milestones: [
      milestone(15, 300),
      milestone(250, 1300),
      milestone(500, 1600),
      milestone(1000, 2000),
      milestone(2000, 2600),
    ],
    isTrueEnd: false,
  },
  // Pドリンク使用数
  [enums.IdolAchievementMetric.DrinksUsed]: {
    metricKey: 'achievement_calculator.metric.idol.drinks_used',
    milestones: [
      milestone(30, 300),
      milestone(300, 1300),
      milestone(500, 1600),
      milestone(1000, 2000),
      milestone(2000, 2600),
    ],
    isTrueEnd: false,
  },
  // 元気獲得数
  [enums.IdolAchievementMetric.PowerGained]: {
    metricKey: 'achievement_calculator.metric.idol.power_gained',
    milestones: [
      milestone(1000, 300),
      milestone(15000, 1300),
      milestone(30000, 1600),
      milestone(50000, 2000),
      milestone(100000, 2600),
    ],
    isTrueEnd: false,
  },
  // 合計体力消費数
  [enums.IdolAchievementMetric.StaminaSpent]: {
    metricKey: 'achievement_calculator.metric.idol.stamina_spent',
    milestones: [
      milestone(500, 300),
      milestone(15000, 1300),
      milestone(30000, 1600),
      milestone(45000, 2000),
      milestone(90000, 2600),
    ],
    isTrueEnd: false,
  },
  // 特別指導回数
  [enums.IdolAchievementMetric.SpecialTraining]: {
    metricKey: 'achievement_calculator.metric.idol.special_training',
    milestones: [milestone(20, 1400), milestone(60, 1700)],
    isTrueEnd: false,
  },
  // ファン投票数
  [enums.IdolAchievementMetric.FanVotes]: {
    metricKey: 'achievement_calculator.metric.idol.fan_votes',
    milestones: [milestone(300000, 1400), milestone(1000000, 1700)],
    isTrueEnd: false,
  },
  // 親愛度
  [enums.IdolAchievementMetric.Affection]: {
    metricKey: 'achievement_calculator.metric.idol.affection',
    milestones: [milestone(9, 400), milestone(20, 1000), milestone(27, 1300), milestone(37, 1600)],
    isTrueEnd: false,
  },
  // ステータス
  [enums.IdolAchievementMetric.Status]: {
    metricKey: 'achievement_calculator.metric.idol.status',
    milestones: [milestone(1, 300)],
    isTrueEnd: false,
  },
  // 『初』マスター最終試験1位
  [enums.IdolAchievementMetric.MasterFinalExam]: {
    metricKey: 'achievement_calculator.metric.idol.master_final_exam',
    milestones: [milestone(1, 1600)],
    isTrueEnd: false,
  },
  // H.I.F最終試験合格回数
  [enums.IdolAchievementMetric.HifFinalExams]: {
    metricKey: 'achievement_calculator.metric.idol.hif_final_exams',
    milestones: [milestone(120, 0)],
    isTrueEnd: false,
  },
  // 定期公演『初』True End
  [enums.IdolAchievementMetric.TrueEndHatsu]: {
    metricKey: 'achievement_calculator.metric.idol.true_end_hatsu',
    milestones: [milestone(1, 1300)],
    isTrueEnd: true,
  },
  // N.I.A True End
  [enums.IdolAchievementMetric.TrueEndNia]: {
    metricKey: 'achievement_calculator.metric.idol.true_end_nia',
    milestones: [milestone(1, 1700)],
    isTrueEnd: true,
  },
  // H.I.F True End
  [enums.IdolAchievementMetric.TrueEndHif]: {
    metricKey: 'achievement_calculator.metric.idol.true_end_hif',
    milestones: [milestone(1, 2000)],
    isTrueEnd: true,
  },
  // 特訓段階1〜6
  [enums.IdolAchievementMetric.SpecialTrainingStages1To6]: {
    metricKey: 'achievement_calculator.metric.idol.special_training_stages_1_to_6',
    milestones: [milestone(1, 300), milestone(3, 700), milestone(5, 1000), milestone(6, 1600)],
    isTrueEnd: false,
  },
  // 特訓段階7
  [enums.IdolAchievementMetric.SpecialTrainingStage7]: {
    metricKey: 'achievement_calculator.metric.idol.special_training_stage_7',
    milestones: [milestone(1, 2600)],
    isTrueEnd: false,
  },
  // クリア時評価B以上
  [enums.IdolAchievementMetric.RankB]: {
    metricKey: 'achievement_calculator.metric.production.rank_b',
    milestones: [milestone(1, 400)],
    isTrueEnd: false,
  },
  // クリア時評価A以上
  [enums.IdolAchievementMetric.RankA]: {
    metricKey: 'achievement_calculator.metric.production.rank_a',
    milestones: [milestone(1, 700)],
    isTrueEnd: false,
  },
  // クリア時評価S以上
  [enums.IdolAchievementMetric.RankS]: {
    metricKey: 'achievement_calculator.metric.production.rank_s',
    milestones: [milestone(1, 1300)],
    isTrueEnd: false,
  },
  // クリア時評価S+以上
  [enums.IdolAchievementMetric.RankSPlus]: {
    metricKey: 'achievement_calculator.metric.production.rank_s_plus',
    milestones: [milestone(1, 1600)],
    isTrueEnd: false,
  },
  // クリア時評価SS以上
  [enums.IdolAchievementMetric.RankSs]: {
    metricKey: 'achievement_calculator.metric.production.rank_ss',
    milestones: [milestone(1, 1800)],
    isTrueEnd: false,
  },
  // クリア時評価SS+以上
  [enums.IdolAchievementMetric.RankSsPlus]: {
    metricKey: 'achievement_calculator.metric.production.rank_ss_plus',
    milestones: [milestone(1, 2600)],
    isTrueEnd: false,
  },
  // クリア時評価SSS以上
  [enums.IdolAchievementMetric.RankSss]: {
    metricKey: 'achievement_calculator.metric.production.rank_sss',
    milestones: [milestone(1, 2600)],
    isTrueEnd: false,
  },
  // クリア時評価SSS+以上
  [enums.IdolAchievementMetric.RankSssPlus]: {
    metricKey: 'achievement_calculator.metric.production.rank_sss_plus',
    milestones: [milestone(1, 2600)],
    isTrueEnd: false,
  },
  // クリア時評価S4以上
  [enums.IdolAchievementMetric.RankS4]: {
    metricKey: 'achievement_calculator.metric.production.rank_s4',
    milestones: [milestone(1, 2600)],
    isTrueEnd: false,
  },
  // クリア時評価S4+以上
  [enums.IdolAchievementMetric.RankS4Plus]: {
    metricKey: 'achievement_calculator.metric.production.rank_s4_plus',
    milestones: [milestone(1, 0)],
    isTrueEnd: false,
  },
  // Pアイドルの所持種類数
  [enums.IdolAchievementMetric.PIdolTypesOwned]: {
    metricKey: 'achievement_calculator.metric.idol.p_idol_types_owned',
    milestones: [milestone(2, 100), milestone(5, 300), milestone(10, 500)],
    isTrueEnd: false,
  },
  // 衣装の所持種類数
  [enums.IdolAchievementMetric.CostumesOwned]: {
    metricKey: 'achievement_calculator.metric.idol.costumes_owned',
    milestones: [milestone(2, 50), milestone(5, 100), milestone(10, 300), milestone(20, 500)],
    isTrueEnd: false,
  },
  // 髪型の所持種類数
  [enums.IdolAchievementMetric.HairstylesOwned]: {
    metricKey: 'achievement_calculator.metric.idol.hairstyles_owned',
    milestones: [milestone(2, 50), milestone(5, 100), milestone(10, 300), milestone(20, 500)],
    isTrueEnd: false,
  },
  // 楽曲の解放種類数
  [enums.IdolAchievementMetric.MusicUnlocked]: {
    metricKey: 'achievement_calculator.metric.idol.music_unlocked',
    milestones: [milestone(2, 50), milestone(5, 100), milestone(10, 300), milestone(20, 500)],
    isTrueEnd: false,
  },
  // Trueライブの視聴種類数
  [enums.IdolAchievementMetric.TrueLivesViewed]: {
    metricKey: 'achievement_calculator.metric.idol.true_lives_viewed',
    milestones: [milestone(2, 500), milestone(5, 500), milestone(10, 500), milestone(20, 500)],
    isTrueEnd: false,
  },
  // 写真の撮影数
  [enums.IdolAchievementMetric.PhotosTaken]: {
    metricKey: 'achievement_calculator.metric.idol.photos_taken',
    milestones: [milestone(1, 50), milestone(5, 100), milestone(10, 300)],
    isTrueEnd: false,
  },
  // お仕事の累計時間
  [enums.IdolAchievementMetric.WorkHours]: {
    metricKey: 'achievement_calculator.metric.idol.work_hours',
    milestones: [milestone(5, 250), milestone(20, 250), milestone(100, 250), milestone(300, 250), milestone(500, 250)],
    isTrueEnd: false,
  },
  // コンテストへの挑戦回数
  [enums.IdolAchievementMetric.ContestAttempts]: {
    metricKey: 'achievement_calculator.metric.idol.contest_attempts',
    milestones: [
      milestone(10, 250),
      milestone(30, 250),
      milestone(150, 250),
      milestone(450, 250),
      milestone(1000, 250),
    ],
    isTrueEnd: false,
  },
  // プロデューサーランキング2000位以内の入賞シーズン数
  [enums.IdolAchievementMetric.ProducerRankingTop2000Seasons]: {
    metricKey: 'achievement_calculator.metric.idol.producer_ranking_top_2000_seasons',
    milestones: [milestone(1, 1000)],
    isTrueEnd: false,
  },
}
