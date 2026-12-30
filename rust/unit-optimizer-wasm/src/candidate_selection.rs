//! 固定枠と属性・SP制約の両立を判定し、同点の編成を選ぶためのレンタル優先順を求める

use crate::branch_bound::{SearchAbility, SearchCard};
use crate::{MAX_ACTIONS, UNIT_SIZE};

#[cfg(test)]
mod tests;

// 提供回数と発動条件の共通部分を1回のビット演算で判定する
const _: () = assert!(MAX_ACTIONS <= u64::BITS as usize);

/// 固定枠や連携を試す仮編成の属性・SP枚数。次の1枚を試す間は元の集計を再利用する
#[derive(Clone, Copy, Default)]
pub(crate) struct LineupCounts {
    /// アシストを除いたVo・Da・Viの枚数
    pub(crate) types: [usize; 3],
    /// 全SPのカードは3属性すべての枚数に含める
    pub(crate) sp: [usize; 3],
}

impl LineupCounts {
    pub(crate) fn with(mut self, card_type: usize, sp: usize) -> Self {
        if card_type < 3 {
            self.types[card_type] += 1;
        }
        match sp {
            1..=3 => self.sp[sp - 1] += 1,
            4 => self.sp = self.sp.map(|n| n + 1),
            _ => {}
        }
        self
    }

    /// 残り枠で制約を満たせない組み合わせだけを除外する
    pub(crate) fn fits(
        self,
        slots: usize,
        minimums: [usize; 3],
        maximums: [usize; 3],
        sp: [usize; 3],
        has_all_sp: bool,
    ) -> bool {
        let mut missing_types = 0;
        let mut missing_sp = 0;
        for i in 0..3 {
            if self.types[i] > maximums[i] {
                return false;
            }
            missing_types += minimums[i].saturating_sub(self.types[i]);
            let deficit = sp[i].saturating_sub(self.sp[i]);
            // 全SP候補があれば1枚で複数属性の不足を補える
            missing_sp = if has_all_sp {
                missing_sp.max(deficit)
            } else {
                missing_sp + deficit
            };
        }
        missing_types <= slots && missing_sp <= slots
    }
}

impl SearchCard<'_> {
    pub(crate) fn provide(&mut self, action: usize, count: f64) {
        if count != 0.0 {
            self.sends |= 1 << action;
            self.provided[action] = count;
        }
    }

    /// 探索には負の効果も残し、順位の推定に使う正の効果だけをビットで記録する
    pub(crate) fn add_effect(&mut self, action: usize, value: f64, limit: Option<f64>, used: f64) {
        let remaining = match limit {
            Some(n) if n >= 0.0 => (n - used).max(0.0),
            _ => f64::INFINITY,
        };
        if value == 0.0 || remaining == 0.0 {
            return;
        }
        if value > 0.0 {
            self.receives |= 1 << action;
        }
        self.abilities.push(SearchAbility {
            action,
            value,
            remaining,
        });
    }
}

/// レンタル候補ごとに通常枠の組み合わせを試す間、入力と制約を共有する
pub(crate) struct Ranking<'a> {
    pub(crate) cards: &'a [SearchCard<'a>],
    /// 通常枠は単体点・名前順に並び、連携による加点が同じなら先の候補を使う
    pub(crate) normal: &'a [usize],
    pub(crate) minimums: [usize; 3],
    pub(crate) maximums: [usize; 3],
    pub(crate) required_sp: [usize; 3],
    pub(crate) has_all_sp: bool,
    pub(crate) size: usize,
}

impl Ranking<'_> {
    /// 同名カードを除き、追加後も残りの枠で条件を満たせる場合にだけ枚数を更新する
    fn add(&self, members: &[usize], counts: LineupCounts, id: usize) -> Option<LineupCounts> {
        let next = &self.cards[id];
        if members.len() >= self.size
            || members
                .iter()
                .any(|&i| self.cards[i].name_id == next.name_id)
        {
            return None;
        }
        let counts = counts.with(next.card_type, next.sp);
        counts
            .fits(
                self.size - members.len() - 1,
                self.minimums,
                self.maximums,
                self.required_sp,
                self.has_all_sp,
            )
            .then_some(counts)
    }

    /// レンタルの受け取り分と、レンタルがほかのメンバーに与える加点を別々に見積もる
    fn estimate(
        &self,
        fixed: &[usize],
        rental: usize,
        mut counts: LineupCounts,
        receiving: bool,
        integer_gains: bool,
    ) -> f64 {
        let target = &self.cards[rental];
        // 候補を1枚差し替えても、仮編成の各アクションの合計は変わらない
        let mut available = [(0.0, 0.0); MAX_ACTIONS];
        let mut members = [0; UNIT_SIZE];
        members[..fixed.len()].copy_from_slice(fixed);
        members[fixed.len()] = rental;
        let mut len = fixed.len() + 1;
        // 既存メンバーからの提供回数は、仮に追加するカードを入れ替える間は変わらない
        let mut current = Vec::new();
        // 提供回数も効果値も非負の整数なら、提供元を足すだけでレンタル分の加点は増えない。
        // 上限に達すると減るだけなので、受け取り先を兼ねないカードは端数などがある場合だけ調べる
        let send_to = if receiving { 0 } else { target.sends };
        let receive_from = if receiving {
            target.receives
        } else if integer_gains {
            0
        } else {
            target.sends
        };
        let partners: Vec<_> = self
            .normal
            .iter()
            .copied()
            .filter(|&id| {
                let card = &self.cards[id];
                card.sends & receive_from != 0 || card.receives & send_to != 0
            })
            .collect();
        let mut best_score = 0.0;
        loop {
            let mut actions = 0;
            current.clear();
            let totals = |receiver: usize, action: usize| {
                let mut total = 0.0;
                let mut without = 0.0;
                for &id in &members[..len] {
                    if id != receiver {
                        let n = self.cards[id].provided[action];
                        total += n;
                        if id != rental {
                            without += n;
                        }
                    }
                }
                (total, without)
            };
            for &receiver in &members[..len] {
                if (receiver == rental) != receiving {
                    continue;
                }
                for effect in &self.cards[receiver].abilities {
                    if effect.value <= 0.0 || (!receiving && target.provided[effect.action] == 0.0)
                    {
                        continue;
                    }
                    actions |= 1 << effect.action;
                    let (total, without) = totals(receiver, effect.action);
                    current.push((effect, total, without));
                }
            }
            // 追加候補が既存の発動回数を変えるときは、上限と切り捨てを適用してから差を取る
            let score = |extra: Option<&SearchCard<'_>>| {
                current
                    .iter()
                    .map(|&(effect, total, without)| {
                        let n = extra.map_or(0.0, |card| card.provided[effect.action]);
                        let points = effect.score((total + n).max(0.0));
                        if receiving {
                            points
                        } else {
                            points - effect.score((without + n).max(0.0))
                        }
                    })
                    .sum::<f64>()
            };
            if len == fixed.len() + 1 {
                best_score = score(None);
            }
            if len == self.size {
                break;
            }
            let current_score = best_score;
            let mut best = None;
            // 追加候補は仮編成と同名なら採用できないため、候補が受ける分は提供元ごとに一度でよい
            let mut pending = send_to;
            while pending != 0 {
                let action = pending.trailing_zeros() as usize;
                available[action] = totals(usize::MAX, action);
                pending &= pending - 1;
            }
            for &id in &partners {
                let partner = &self.cards[id];
                let affects = partner.sends & actions != 0;
                let receives = partner.receives & send_to != 0;
                if !affects && !receives {
                    continue;
                }
                let mut next_score = if affects {
                    score(Some(partner))
                } else {
                    current_score
                };
                if receives {
                    // 既存メンバーから新しい1枚が受ける分。自分の提供分は加算しない
                    for effect in &partner.abilities {
                        if effect.value > 0.0 && target.provided[effect.action] != 0.0 {
                            let (total, without) = available[effect.action];
                            next_score +=
                                effect.score(total.max(0.0)) - effect.score(without.max(0.0));
                        }
                    }
                }
                // 通常枠は単体点と名前で並んでいるため、同点時は先に見つけたカードを残す
                if next_score > best_score {
                    if let Some(next) = self.add(&members[..len], counts, id) {
                        best = Some((id, next));
                        best_score = next_score;
                    }
                }
            }
            let Some((id, next)) = best else {
                break;
            };
            counts = next;
            members[len] = id;
            len += 1;
        }
        best_score
    }

    /// 固定枠と両立する自動レンタル候補を連携込みの得点順に返す
    /// 推定点は同点時の優先順にだけ使い、点数の低い候補も探索する
    pub(crate) fn ordered_ids(
        &self,
        fixed: &[usize],
        fixed_counts: LineupCounts,
        targets: &[usize],
    ) -> Vec<usize> {
        // 端数の切り捨てをまたぐ場合や負数がある場合は、提供元を追加した前後の差を毎回比較する。
        // 1項目を8ビット整数で表せる範囲に絞り、全枠の乗算・加算でも整数の精度を保てるようにする
        let small_count = |value: f64| value == value as u8 as f64;
        let integer_gains = self.cards.iter().all(|card| {
            card.provided.iter().all(|&n| small_count(n))
                && card
                    .abilities
                    .iter()
                    .all(|effect| small_count(effect.value))
        });
        let mut ordered: Vec<(f64, usize)> = Vec::with_capacity(targets.len());
        for &id in targets {
            let Some(counts) = self.add(fixed, fixed_counts, id) else {
                continue;
            };
            let card = &self.cards[id];
            let mut score = card.single_score;
            if card.sends != 0 {
                score += self.estimate(fixed, id, counts, false, integer_gains);
            }
            if card.receives != 0 {
                score += self.estimate(fixed, id, counts, true, integer_gains);
            }
            // 推定点が同じカードは、単体点と名前で決まる順位を保つ
            let pos = ordered.partition_point(|&(prev, prev_id)| {
                score < prev || (score == prev && card.rank >= self.cards[prev_id].rank)
            });
            ordered.insert(pos, (score, id));
        }
        let mut seen = vec![false; self.cards.len()];
        let mut result = Vec::with_capacity(ordered.len());
        for (_, id) in ordered {
            let name = self.cards[id].name_id;
            if !seen[name] {
                seen[name] = true;
                result.push(id);
            }
        }
        result
    }
}
