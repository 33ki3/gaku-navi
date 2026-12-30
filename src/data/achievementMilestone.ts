/** アチーブの段階ごとに、達成条件とその段階の報酬をひと組で定義する */
import type { AchievementMilestone } from '../types/achievementCalculator'

/**
 * 累計の条件値と、この段階だけで受け取るEXPを組み合わせる。
 * @param threshold 達成に必要な累計値
 * @param exp その段階で加算するプロデューサーEXP
 * @returns 計算機とデータ管理で共有する段階報酬
 */
export function milestone(threshold: number, exp: number): AchievementMilestone {
  return { threshold, exp }
}
