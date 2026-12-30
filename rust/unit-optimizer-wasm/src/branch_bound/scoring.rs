//! 完成した編成のシナジー・割合加点・上限を評価する

use super::{BranchBoundContext, SearchCard};
use std::cell::Cell;

const BONUS_CACHE_SIZE: usize = 32;

/// 1回の探索で共通の上昇機会と、各属性で繰り返し現れる割合から求めた加点
pub(super) struct BonusTable<'a> {
    rows: &'a [[f64; 3]],
    divisor: f64,
    // 切り捨て前の1%あたりの加点。複数枚を選ぶときの上界にだけ使う
    pub(super) per_percent: [f64; 3],
    // 上限割合・下限割合・各行を切り捨てた合計点の組を、属性間で混ぜずに保持する
    entries: [[Cell<(f64, f64, f64)>; BONUS_CACHE_SIZE]; 3],
}

impl<'a> BonusTable<'a> {
    pub(super) fn new(rows: &'a [[f64; 3]], divisor: f64) -> Self {
        let mut per_percent = [0.0; 3];
        for row in rows {
            for p in 0..3 {
                per_percent[p] += row[p] / divisor;
            }
        }
        Self {
            rows,
            divisor,
            per_percent,
            entries: Default::default(),
        }
    }

    /// 上界では負の係数だけ下限割合を使うため、上下とも一致した場合だけ再利用する。本採点では上下に同じ割合を渡す
    pub(super) fn points(&self, p: usize, high: f64, low: f64) -> f64 {
        // 0.5%刻みの割合を別の場所に置く。索引が同じでも実際の上下限が異なれば再計算する
        let index = (high * 2.0) as usize % BONUS_CACHE_SIZE;
        let entry = &self.entries[p][index];
        let (last_high, last_low, score) = entry.get();
        if last_high == high && last_low == low {
            return score;
        }
        let mut score = 0.0;
        for row in self.rows {
            let percent = if row[p] < 0.0 { low } else { high };
            score += (row[p] * percent / self.divisor).floor();
        }
        entry.set((high, low, score));
        score
    }
}

impl SearchCard<'_> {
    /// 固定枠と選択枠で同じ順序で基礎点・割合を集計する
    pub(super) fn add_score(&self, scores: &mut [f64; 3], percents: &mut [f64; 3]) {
        percents[self.parameter] += self.percent;
        scores[self.parameter] += self.base;
    }
}

impl BranchBoundContext<'_> {
    /// 探索中は表示用の内訳を作らず、最良編成の比較に使う合計点だけを求める
    pub(super) fn evaluate_score(&self, variable: &[usize]) -> f64 {
        // 固定メンバーの集計に選択分の基礎点と割合を加える
        let mut score_by_type = self.fixed_base_score;
        let mut percent_by_type = self.fixed_percent;

        let mut actions = self.fixed_actions;
        for &id in variable {
            actions |= self.cards[id].sends;
            self.cards[id].add_score(&mut score_by_type, &mut percent_by_type);
        }

        // シナジーの加算順による丸め誤差を避けるため、選択したカード、固定カードの順を保つ
        for &id in variable.iter().chain(self.fixed_ids) {
            let card = &self.cards[id];
            score_by_type[card.parameter] += self.synergy_score(card, variable, actions);
        }

        for parameter in 0..3 {
            // 割合を先に合算し、上昇機会ごとに端数を切り捨てる
            let percent = percent_by_type[parameter] + self.outside_bonus[parameter];
            score_by_type[parameter] += self.bonus.points(parameter, percent, percent);
        }

        if self.param_cap >= 0.0 {
            (self.non_support[0] + score_by_type[0]).min(self.param_cap)
                + (self.non_support[1] + score_by_type[1]).min(self.param_cap)
                + (self.non_support[2] + score_by_type[2]).min(self.param_cap)
        } else {
            self.non_support[0]
                + score_by_type[0]
                + self.non_support[1]
                + score_by_type[1]
                + self.non_support[2]
                + score_by_type[2]
        }
    }

    /// 1候補の能力について、他メンバーから受けるシナジー点を合計する
    fn synergy_score(&self, card: &SearchCard<'_>, variable: &[usize], actions: u64) -> f64 {
        let mut score = 0.0;
        for ability in &card.abilities {
            let action = ability.action;
            // 編成内に提供元がいない条件では、メンバー全員の回数を足し合わせる必要がない
            if actions & (1 << action) == 0 {
                continue;
            }
            let mut total = self.fixed_provided[action];
            for &id in variable {
                total += self.cards[id].provided[action];
            }
            // 自己提供分だけは最後に引き、端数処理の順序を保つ
            let provided = total - card.provided[action];
            if provided > 0.0 {
                score += ability.score(provided);
            }
        }
        score
    }
}
