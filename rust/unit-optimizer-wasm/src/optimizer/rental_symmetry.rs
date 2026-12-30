//! 通常枠とレンタルを交換しても同じ点数になる候補を判定する

use super::{Candidate, OptimizerRequest, OptimizerSettings};
use crate::UNIT_SIZE;
use std::collections::HashMap;

// 6枚の和が整数として正確に表現できる範囲に収まるよう、各カードの絶対値を制限する
const EXACT_PER_CARD: f64 = ((1_u64 << f64::MANTISSA_DIGITS) / UNIT_SIZE as u64) as f64;
// ユーザー定義の割合が多い場合は、順序の検証自体を増やさず通常の探索へ戻す
const MAX_RATES: usize = 4;

pub(super) fn interchangeable(
    request: &OptimizerRequest,
    settings: &OptimizerSettings,
    candidates: &[Candidate],
    ids: &[usize],
    normal: &[usize],
) -> Vec<bool> {
    let cards = || ids.iter().map(|&id| &candidates[id]);
    let mut max_provided = 0.0_f64;
    for count in cards().flat_map(|card| card.provided_actions.values()) {
        if count.fract() != 0.0 || count.abs() > EXACT_PER_CARD {
            return Vec::new();
        }
        max_provided = max_provided.max(count.abs());
    }
    // 能力ごとに切り捨てた点数と単体点をどの順序でも正確に加算できるか確認する
    let max_total = max_provided * UNIT_SIZE as f64;
    for card in cards() {
        let base = card.base_score_without_param_bonus;
        let upper = card
            .synergy_abilities
            .iter()
            .fold(base.abs(), |sum, ability| {
                sum + (max_total * ability.parsed_value.abs()).ceil()
            });
        if base.fract() != 0.0 || !upper.is_finite() || upper > EXACT_PER_CARD {
            return Vec::new();
        }
    }

    let outside = request.outside_param_bonus_percent;
    let stable = [0, 1, 2].map(|p| {
        let mut rates = Vec::new();
        let mut limit = settings.type_count_max.get(p);
        for card in cards().filter(|c| c.param_index == p) {
            let rate = card.result.param_bonus_percent;
            if rate == 0.0 {
                continue;
            }
            // アシストなど属性別の枚数制約に含まれない加点先も考慮する
            if card.card_type != p {
                limit = limit.saturating_add(1);
            }
            if !rates.contains(&rate) {
                if rates.len() == MAX_RATES || !rate.is_finite() {
                    return false;
                }
                rates.push(rate);
            }
        }
        let context = &request.score_context;
        let outside = [outside.vocal, outside.dance, outside.visual][p];
        stable_rounding(&rates, limit.min(UNIT_SIZE), |low, high| {
            context.parameter_bonus_rows.iter().all(|row| {
                let gain = [row.vocal, row.dance, row.visual][p];
                let points =
                    |percent: f64| (gain * (percent + outside) / context.percent_divisor).floor();
                points(low) == points(high)
            })
        })
    });

    let mut free = vec![false; candidates.len()];
    for &id in normal {
        let card = &candidates[id];
        free[id] = card.result.param_bonus_percent == 0.0 || stable[card.param_index];
    }
    ids.iter().map(|&id| free[id]).collect()
}

/// 同じ割合の組み合わせを全順序で加算したときの最小・最大を求める
/// 加算と各行の切り捨ては単調なので、両端で点数が一致すれば途中の順序でも変わらない
fn stable_rounding(rates: &[f64], limit: usize, same: impl Fn(f64, f64) -> bool) -> bool {
    let mut ranges = HashMap::from([([0_u8; MAX_RATES], (0.0_f64, 0.0_f64))]);
    for _ in 0..limit {
        let mut next = HashMap::new();
        for (counts, (low, high)) in ranges {
            for (i, rate) in rates.iter().enumerate() {
                let mut key = counts;
                key[i] += 1;
                let (min, max) = next.entry(key).or_insert((low + rate, high + rate));
                *min = min.min(low + rate);
                *max = max.max(high + rate);
            }
        }
        if next.values().any(|&(lo, hi)| lo != hi && !same(lo, hi)) {
            return false;
        }
        ranges = next;
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::branch_bound;
    use crate::optimizer::{branches, candidates, payload};
    use serde_json::json;

    #[test]
    fn keeps_orders_that_can_cross_a_rounding_boundary() {
        // 4.3を4回、6.4を2回足すと加算順によって30の直下になる
        let equal_points =
            |low: f64, high: f64| (low * 10.0 / 100.0).floor() == (high * 10.0 / 100.0).floor();
        assert!(stable_rounding(&[4.3, 6.4], 4, equal_points));
        assert!(!stable_rounding(&[4.3, 6.4], 6, equal_points));
        assert!(stable_rounding(&[0.5, 2.75, 8.5], 6, equal_points));
    }

    fn request() -> OptimizerRequest {
        let zero = json!({"vocal":0,"dance":0,"visual":0});
        // 同点のVoを先に並べ、Daを1枚必須にして点数の上界だけでは落ちない重複を作る
        let cards: Vec<_> = (0..9)
            .map(|id| {
                let kind = if id < 7 { "vocal" } else { "dance" };
                let value = if id < 7 { 10 } else { 1 };
                json!([
                    id.to_string(),
                    kind,
                    "",
                    kind,
                    null,
                    [],
                    [["param_boost", value]],
                    null
                ])
            })
            .collect();
        serde_json::from_value(json!({
            "cards":cards, "settings": {
                "allowedTypes":["vocal","dance"], "spConstraint":zero, "typeCountMin":{"vocal":0,"dance":1,"visual":0},
                "typeCountMax":{"vocal":6,"dance":2,"visual":0},"lockedCards":[]
            },
            "scoreContext":{"rules":{"triggerActionMap":{}}, "parameterBonusRows":[{"vocal":10,"dance":0,"visual":0}]},
            "outsideParamBonusPercent":zero, "parameterBonusBase":zero, "nonSupportParams":zero,
            "defaultUncap":4, "fourUncap":4, "notOwnedUncap":-1, "unitSize":6
        })).unwrap()
    }

    #[test]
    fn keeps_the_first_rental_and_member_order_on_ties() {
        let r = request();
        let cards: Vec<_> = r
            .cards
            .iter()
            .map(|c| candidates::score_candidate(&r, c, 4).unwrap())
            .collect();
        let normal: Vec<_> = (0..cards.len()).collect();
        let branches = branches::create_search_branches(
            (&[], Default::default()),
            &normal,
            None,
            &r.settings,
            &cards,
            r.unit_size,
        );
        let (ids, input) = payload::build_search_payload(
            &r,
            branches,
            &normal,
            payload::search_cards(&cards, &[]).unwrap(),
        )
        .unwrap();
        let shared = interchangeable(&r, &r.settings, &cards, &ids, &normal);
        assert_eq!(shared, vec![true; cards.len()]);
        let old = branch_bound::search(&input, 10_000, &[]);
        let new = branch_bound::search(&input, 10_000, &shared);
        assert!(!old.aborted && !new.aborted);
        assert_eq!(new.best_count, 6);
        assert_eq!(new.best_score, 51.0);
        assert_eq!(new.best_score, old.best_score);
        assert_eq!(new.best_branch, old.best_branch);
        assert_eq!(new.best_ids, old.best_ids);
        assert!(new.visited_nodes < old.visited_nodes);
    }

    #[test]
    fn excludes_mismatched_uncaps_and_unsafe_additions() {
        let r = request();
        let mut cards: Vec<_> = [0, 4]
            .map(|level| candidates::score_candidate(&r, &r.cards[0], level).unwrap())
            .into();
        let flags = |cards: &[Candidate]| interchangeable(&r, &r.settings, cards, &[1, 0], &[0]);
        assert_eq!(flags(&cards), [false, true]);
        cards[0].provided_actions.insert("test".to_string(), 0.5);
        assert!(flags(&cards).is_empty());
        cards[0].provided_actions.clear();
        cards[0].base_score_without_param_bonus = EXACT_PER_CARD + 1.0;
        assert!(flags(&cards).is_empty());
    }
}
