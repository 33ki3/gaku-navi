//! 候補ごとの最大シナジーと残り枠の得点上界を求め、最適点を更新できない枝を判定する
use super::*;

/// 1つの探索ノードで、残り候補の開始位置が変わっても共有できる値
pub(super) struct ParameterBounds {
    base: [f64; 3],
    no_more_cards: [f64; 3],
    minimum: [usize; 3],
}

impl BranchBoundContext<'_> {
    /// 残りの候補を最も有利に組み合わせても最高点を更新できない場合は、その先を探索しない
    pub(super) fn cannot_improve(
        &self,
        start: usize,
        slots: usize,
        missing: usize,
        selected: f64,
        best: f64,
    ) -> bool {
        let remaining =
            self.suffix_scores[(self.candidate_count - start) * self.sp_states + missing][slots];
        remaining == f64::NEG_INFINITY || selected + remaining < best - BOUND_MARGIN
    }

    pub(super) fn selected_upper(&self, chosen_score_upper: f64, chosen_percent: [f64; 3]) -> f64 {
        let mut selected_upper =
            self.non_support.iter().sum::<f64>() + self.fixed_score_upper + chosen_score_upper;
        for parameter in 0..3 {
            selected_upper += self.bonus.per_percent[parameter]
                * (self.fixed_percent[parameter]
                    + chosen_percent[parameter]
                    + self.outside_bonus[parameter]);
        }
        selected_upper
    }

    pub(super) fn prepare_bounds(&mut self, best: f64) {
        // 固定カードの上界と、各候補の基礎点・シナジー上界を事前計算する
        for &candidate_id in self.fixed_ids {
            let score_upper = self.candidate_score_upper(candidate_id, true);
            self.fixed_score_upper += score_upper;
            self.fixed_upper_by_parameter[self.cards[candidate_id].parameter] += score_upper;
        }
        // SP条件をいったん外し、基礎点と割合を同じカードから取る。上位だけでも届かない枝は並べ替えと表作成を省く
        let mut highest = [f64::NEG_INFINITY; UNIT_SIZE];
        for index in 0..self.candidate_count {
            let candidate_id = self.candidate_ids[index];
            let weight = self.candidate_score_upper(candidate_id, false);
            self.candidate_weights[index] = weight;
            let total = self.with_bonus(candidate_id, weight);
            if total > highest[UNIT_SIZE - 1] {
                insert_extreme(&mut highest, total, true);
            }
        }
        let selected = self.selected_upper(0.0, [0.0; 3]);
        if self.total_slots > 0
            && selected + highest[..self.total_slots].iter().sum::<f64>() < best - BOUND_MARGIN
        {
            self.candidate_count = 0;
            return;
        }

        // 上界の高い候補から探索し、早く見つけた高得点で後続の枝を刈りやすくする
        for index in 1..self.candidate_count {
            let candidate_id = self.candidate_ids[index];
            let weight = self.candidate_weights[index];
            let mut position = index;
            while position > 0 && weight > self.candidate_weights[position - 1] {
                self.candidate_ids[position] = self.candidate_ids[position - 1];
                self.candidate_weights[position] = self.candidate_weights[position - 1];
                position -= 1;
            }
            self.candidate_ids[position] = candidate_id;
            self.candidate_weights[position] = weight;
        }

        self.build_suffix_scores();
        // レンタルを決めた時点で上界が最高点を下回る枝は、候補なしとして根の1回だけ数える
        if self.total_slots > 0
            && self.cannot_improve(
                0,
                self.total_slots,
                missing_sp(self.needed, [0; 3]),
                selected,
                best,
            )
        {
            self.candidate_count = 0;
            return;
        }

        // 残り枠に入る上位候補の合計点を定数時間で得るため、点数の累積和を作る
        for index in 0..self.candidate_count {
            self.prefix_weights[index + 1] =
                self.prefix_weights[index] + self.candidate_weights[index];
        }

        // 末尾から集計するため、先頭に残り候補0枚の状態を置く
        self.suffix_counts[self.candidate_count] = LineupCounts::default();
        self.suffix_types_by_sp[self.candidate_count] = [0; SP_MASK_COUNT];
        self.suffix_percent_extremes.clear();
        let mut extremes = SuffixPercentExtremes::new();
        self.suffix_percent_extremes.push(extremes);
        // 探索の開始位置ごとに残る候補の属性・SP枚数と割合の最大値・最小値を、末尾から集計する
        for index in (0..self.candidate_count).rev() {
            let candidate = &self.cards[self.candidate_ids[index]];
            let card_type = candidate.card_type;
            let coverage = sp_mask(candidate.sp);
            self.suffix_types_by_sp[index] = self.suffix_types_by_sp[index + 1];
            for (mask, types) in self.suffix_types_by_sp[index].iter_mut().enumerate() {
                if mask & !coverage == 0 {
                    *types |= 1 << card_type.min(3);
                }
            }
            self.suffix_counts[index] = self.suffix_counts[index + 1].with(card_type, candidate.sp);
            for parameter in 0..3 {
                let value = if parameter == candidate.parameter {
                    candidate.percent
                } else {
                    0.0
                };
                insert_extreme(&mut extremes.highest[parameter], value, true);
                insert_extreme(&mut extremes.lowest[parameter], value, false);
            }
            self.suffix_percent_extremes.push(extremes);
        }

        self.build_parameter_bounds();
    }

    fn with_bonus(&self, id: usize, weight: f64) -> f64 {
        let card = &self.cards[id];
        weight + self.bonus.per_percent[card.parameter] * card.percent
    }

    /// 同じ1枠に別々のカードの最大基礎点と最大割合を割り当てないよう、1枚ごとの上界を組み合わせる
    fn build_suffix_scores(&mut self) {
        // 残り0枠でSPも充足した状態だけを0点とし、選択できない状態には負の無限大を使う
        let count = self.candidate_count;
        let mut scores = [[f64::NEG_INFINITY; UNIT_SIZE + 1]; SP_MASK_COUNT];
        scores[0][0] = 0.0;
        // 不足SPの組み合わせは初期マスク以下。SP条件がない枝は候補ごとに1行だけ保存する
        self.sp_states = missing_sp(self.needed, [0; 3]) + 1;
        self.suffix_scores.clear();
        self.suffix_scores.reserve((count + 1) * self.sp_states);
        self.suffix_scores
            .extend_from_slice(&scores[..self.sp_states]);
        for index in (0..count).rev() {
            let candidate = &self.cards[self.candidate_ids[index]];
            let coverage = sp_mask(candidate.sp);
            let weight = self.with_bonus(self.candidate_ids[index], self.candidate_weights[index]);
            // 同じSP属性が複数枚必要でも上界では1枚に緩和し、正確な枚数はslot_requirementsで判定する
            // SPを満たした後のマスクは元の値以下。マスクと枠数の大きい方から更新し同じ候補の二重使用を防ぐ
            for mask in (0..self.sp_states).rev() {
                for slots in (1..=self.total_slots.min(count - index)).rev() {
                    let take = weight + scores[mask & !coverage][slots - 1];
                    scores[mask][slots] = scores[mask][slots].max(take);
                }
            }
            self.suffix_scores
                .extend_from_slice(&scores[..self.sp_states]);
        }
    }

    /// 固定または選択候補1枚について、基礎点と最大シナジーを足した安全な上界を求める
    fn candidate_score_upper(&self, candidate_id: usize, is_fixed: bool) -> f64 {
        let card = &self.cards[candidate_id];
        let variable_slots = self.total_slots.saturating_sub(usize::from(!is_fixed));
        let mut score = 0.0;
        for ability in &card.abilities {
            // 負のシナジーは発動しない場合の加点0を上界として使う
            if ability.value <= 0.0 {
                continue;
            }
            let action = ability.action;
            // 固定枠の提供数を基準にし、候補自身を含めない上界では自己提供分を外す
            let mut provided = self.fixed_provided[action];
            if is_fixed {
                provided = (provided - card.provided[action]).max(0.0);
            }
            // アクションごとに提供回数の多い候補から、残り枠数まで提供回数を加える
            let mut included = 0;
            // 交換による枝刈り前の順位を保ち、同名レンタルと自己提供だけを除く
            for &(id, count) in &self.providers[action] {
                if Some(id) == self.excluded_id || (!is_fixed && id == candidate_id) {
                    continue;
                }
                provided += count;
                included += 1;
                if included >= variable_slots {
                    break;
                }
            }
            score += ability.score(provided);
        }
        card.base + score
    }

    /// 各候補が上げる1属性ごとに、残りから最大k枚選んだときの加点上界を保持する
    fn build_parameter_bounds(&mut self) {
        if self.param_cap < 0.0 {
            return;
        }
        let gains = &mut self.suffix_parameter_gains;
        gains.clear();
        gains.reserve(self.candidate_count + 1);
        let mut best = [[0.0_f64; UNIT_SIZE + 1]; 3];
        gains.push(best);
        for index in (0..self.candidate_count).rev() {
            let card = &self.cards[self.candidate_ids[index]];
            // 属性と加点先を対応付けられないときは上界の過小評価を避けるため、この枝刈りを省く
            let parameter = card.parameter;
            if card.card_type < 3 && card.card_type != parameter {
                gains.clear();
                return;
            }
            let gain =
                self.candidate_weights[index] + self.bonus.per_percent[parameter] * card.percent;
            // ほかの属性を引き継ぎ、このカードで上がる属性だけを残り枠の多い順に更新する
            let scores = &mut best[parameter];
            for slots in (1..=self.total_slots).rev() {
                scores[slots] = scores[slots].max(gain + scores[slots - 1]);
            }
            gains.push(best);
        }
    }

    /// 残り枠の配分に先立ち、固定・選択済みカードによる属性ごとの上界を求める
    pub(super) fn parameter_bounds(
        &self,
        scores: [f64; 3],
        chosen_percent: [f64; 3],
        type_counts: [usize; 3],
    ) -> Option<ParameterBounds> {
        if self.suffix_parameter_gains.is_empty() {
            return None;
        }
        let mut base = [0.0; 3];
        let mut no_more_cards = [0.0; 3];
        for p in 0..3 {
            let percent = self.fixed_percent[p] + chosen_percent[p] + self.outside_bonus[p];
            base[p] = self.non_support[p] + scores[p] + self.bonus.per_percent[p] * percent;
            // この属性をもう選ばない場合は倍率が確定する。行ごとの切り捨てで同点の大量探索を避ける
            let score = scores[p] + self.bonus.points(p, percent, percent);
            no_more_cards[p] = (self.non_support[p] + score).min(self.param_cap);
        }
        Some(ParameterBounds {
            base,
            no_more_cards,
            minimum: std::array::from_fn(|p| self.type_min[p].saturating_sub(type_counts[p])),
        })
    }

    /// 残り枠をVo・Da・Viへどう配分してもパラメータ上限で最良点を超えられない枝を除く
    pub(super) fn capped_out(
        &self,
        start: usize,
        slots: usize,
        bounds: &ParameterBounds,
        best: f64,
    ) -> bool {
        let gains = &self.suffix_parameter_gains[self.candidate_count - start];
        let upper = |p: usize, count: usize| {
            if count == 0 {
                bounds.no_more_cards[p]
            } else {
                // 割合ボーナスの過小評価を避ける余裕は、ゲーム上の上限を適用する前に加える
                (bounds.base[p] + gains[p][count] + BOUND_MARGIN).min(self.param_cap)
            }
        };
        // slot_requirementsで最低枚数の合計が残り枠以下と確認済み。アシストは加点先の枠に含めて緩和する
        let [min_vo, min_da, min_vi] = bounds.minimum;
        for vo in min_vo..=slots - min_da - min_vi {
            let vo_upper = upper(0, vo);
            for da in min_da..=slots - vo - min_vi {
                if vo_upper + upper(1, da) + upper(2, slots - vo - da) > best {
                    return false;
                }
            }
        }
        true
    }

    /// 残り枠を最も有利に埋めた場合の点数上界を計算し、枝刈りに使う
    pub(super) fn optimistic_score(
        &self,
        start: usize,
        chosen_count: usize,
        chosen_score_upper: f64,
        chosen_percent: [f64; 3],
    ) -> f64 {
        // 上位候補の点数上界を使い、残り枠の基礎点とシナジー点を過大評価する
        let slots_needed = self.total_slots - chosen_count;
        let future_score_upper =
            self.prefix_weights[start + slots_needed] - self.prefix_weights[start];
        let mut upper = self.non_support.iter().sum::<f64>()
            + self.fixed_score_upper
            + chosen_score_upper
            + future_score_upper;

        // 割合ボーナスは係数の符号に合わせて最大値または最小値を選ぶ
        let extremes = &self.suffix_percent_extremes[self.candidate_count - start];
        for parameter in 0..3 {
            let current_percent = self.fixed_percent[parameter] + chosen_percent[parameter];
            let mut highest_percent = current_percent;
            let mut lowest_percent = current_percent;
            for index in 0..slots_needed {
                highest_percent += extremes.highest[parameter][index];
                lowest_percent += extremes.lowest[parameter][index];
            }
            upper += self.bonus.points(
                parameter,
                highest_percent + self.outside_bonus[parameter],
                lowest_percent + self.outside_bonus[parameter],
            );
        }

        // 上界の浮動小数点加算誤差で同点の最適解を枝刈りしない
        upper + 1e-7
    }
}

/// 最大値または最小値の上位 `UNIT_SIZE` 件を、順序を保った固定配列へ挿入する
fn insert_extreme(values: &mut [f64; UNIT_SIZE], value: f64, descending: bool) {
    for index in 0..UNIT_SIZE {
        let insert_before = if descending {
            value > values[index]
        } else {
            value < values[index]
        };
        if insert_before {
            for shift in (index + 1..UNIT_SIZE).rev() {
                values[shift] = values[shift - 1];
            }
            values[index] = value;
            return;
        }
    }
}
