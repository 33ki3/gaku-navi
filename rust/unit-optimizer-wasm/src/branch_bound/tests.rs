//! 枝刈り探索の制約と最適性を検証する

use super::*;

#[test]
fn bonus_cache_distinguishes_both_bounds_and_preserves_rounding() {
    // 上限割合が同じでも、負の上昇量を含む行には下限割合の違いが影響する
    let table = BonusTable::new(
        &[[15.0, 30.0, 0.0], [-10.0, 0.0, 0.0], [15.0, 0.0, 0.0]],
        100.0,
    );
    assert_eq!(table.points(0, 10.0, 0.0), 2.0);
    assert_eq!(table.points(0, 10.0, 10.0), 1.0);
    assert_eq!(table.points(1, 10.0, 10.0), 3.0);
    assert_eq!(table.points(0, 10.0, 10.0), 1.0);
    assert_eq!(table.points(0, 20.0, 10.0), 5.0);
    // 10%と26%は同じ場所を使う。入れ替え後も古い値は使わない
    assert_eq!(table.points(0, 26.0, 10.0), 5.0);
    assert_eq!(table.points(0, 10.0, 10.0), 1.0);
}

/// 採点を通さず、制約と候補の組み合わせだけを調べる
fn search_with_constraints(
    candidates: &[(usize, usize)],
    total_slots: usize,
    needed_sp: [usize; 3],
    type_min: [usize; 3],
    type_max: [usize; 3],
) -> SearchResult {
    let input = make_input(candidates, total_slots, needed_sp, type_min, type_max, &[]);
    search(&input, 10_000, &[])
}

fn make_input(
    candidates: &[(usize, usize)],
    total_slots: usize,
    needed_sp: [usize; 3],
    type_min: [usize; 3],
    type_max: [usize; 3],
    rows: &[[f64; 3]],
) -> SearchInput<'static> {
    let cards = candidates
        .iter()
        .enumerate()
        .map(|(id, &(card_type, pool))| SearchCard {
            name: "通常",
            sp: if pool < 4 { pool + 1 } else { 0 },
            card_type,
            parameter: if card_type < 3 { card_type } else { 0 },
            base: (100 - id) as f64,
            ..Default::default()
        })
        .collect();
    let mut normal: Vec<_> = (0..candidates.len()).collect();
    normal.sort_by_key(|&id| candidates[id].1);
    SearchInput {
        cards,
        normal,
        branches: vec![SearchBranch {
            fixed_ids: Vec::new(),
            rental_name: "レンタル",
            total_slots,
            needed: needed_sp,
            type_min,
            type_max,
        }],
        rows: rows.to_vec(),
        divisor: 100.0,
        non_support: [0.0; 3],
        param_cap: -1.0,
        outside_bonus: [0.0; 3],
    }
}

#[test]
fn suffix_bound_keeps_the_optimum_under_sp_rounding_and_caps() {
    // 各属性のSP、全SP、通常カードを混ぜ、探索側の上界・制約判定を使わずに全組み合わせを採点する
    let candidates = [
        (0, 0),
        (1, 1),
        (2, 2),
        (0, 3),
        (1, 3),
        (2, 4),
        (1, 5),
        (0, 6),
        (0, 0),
    ];
    let rows = [[113.0, 90.0, 81.0], [-17.0, 36.0, 210.0]];
    // 最低枚数で全枠が埋まる場合と、自由に選べる枠がある場合を両方調べる
    let minimums = [[0, 1, 0], [2, 1, 0], [0, 2, 1], [1, 1, 1]];
    for seed in 0..128 * minimums.len() {
        let slots = 3 + seed % 2;
        let minimum = minimums[seed / 128];
        let needed = [(seed / 2) % 3, (seed / 6) % 3, (seed / 18) % 3];
        let cap = if seed % 4 < 2 { 95.0 } else { -1.0 };
        let mut input = make_input(&candidates, slots, needed, minimum, [2; 3], &rows);
        input.param_cap = cap;
        input.outside_bonus = [1.25, 2.5, 3.75];
        for (id, card) in input.cards.iter_mut().enumerate() {
            card.base = ((id * 73 + seed * 13) % 77) as f64;
            card.percent = ((seed + id * 29) % 80) as f64 / 4.0;
        }
        let mut expected = f64::NEG_INFINITY;
        for subset in 0usize..1 << candidates.len() {
            if subset.count_ones() as usize != slots {
                continue;
            }
            let mut counts = [0; 3];
            let mut sp = [0; 3];
            let mut points = [0.0; 3];
            let mut percent = [1.25, 2.5, 3.75];
            for (id, &(attribute, pool)) in candidates.iter().enumerate() {
                if subset & (1 << id) == 0 {
                    continue;
                }

                counts[attribute] += 1;
                points[attribute] += input.cards[id].base;
                percent[attribute] += input.cards[id].percent;
                for (p, count) in sp.iter_mut().enumerate() {
                    if pool == p || pool == 3 {
                        *count += 1;
                    }
                }
            }
            if (0..3).any(|p| counts[p] < minimum[p] || counts[p] > 2 || sp[p] < needed[p]) {
                continue;
            }
            for p in 0..3 {
                for row in rows {
                    points[p] += (row[p] * percent[p] / 100.0).floor();
                }
                if cap >= 0.0 {
                    points[p] = points[p].min(cap);
                }
            }
            expected = expected.max(points.iter().sum());
        }
        let result = search(&input, 10_000, &[]);
        assert!(!result.aborted);
        assert_eq!(result.best_score, expected, "seed={seed}");
    }
}

#[test]
fn stops_at_the_cap_when_all_six_slots_are_vocal() {
    // Voが上限に届くと、DaとViは編成外の倍率だけ。小数分を行ごとに切り捨てて上限を確定する
    let mut input = make_input(
        &[(0, 4); 80],
        6,
        [0; 3],
        [6, 0, 0],
        [6; 3],
        &[[0.0, 9.0, 12.0], [0.0, 4.0, 7.0]],
    );
    input.non_support = [0.0, 40.0, 30.0];
    input.param_cap = 300.0;
    input.outside_bonus = [0.0, 20.0, 20.0];
    // 先頭6枚を評価した時点で残りの同点編成を省略できる
    let result = search(&input, 7, &[]);
    assert!(!result.aborted);
    assert_eq!(result.best_score, 374.0);
    assert_eq!(result.evaluated, 1);
}

#[test]
fn one_remaining_slot_cannot_combine_two_different_cards() {
    let mut input = make_input(
        &[(0, 4), (0, 4), (0, 4)],
        1,
        [0; 3],
        [0; 3],
        [6; 3],
        &[[100.0, 0.0, 0.0]],
    );
    for (id, (base, percent)) in [(125.0, 0.0), (100.0, 10.0), (80.0, 40.0)]
        .into_iter()
        .enumerate()
    {
        input.cards[id].base = base;
        input.cards[id].percent = percent;
    }
    // 先頭の125点が確定したあとは、残り2枚の上界が120点なので追加探索は不要
    let result = search(&input, 2, &[]);
    assert!(!result.aborted);
    assert_eq!(result.best_score, 125.0);
    assert_eq!(result.visited_nodes, 2);
}

#[test]
fn rejects_a_completed_unit_that_is_still_missing_sp_requirements() {
    // 1枠しかないのにVo SPとDa SPを各1枚要求しても、余っている候補で補った扱いにしない
    let result = search_with_constraints(&[(0, 0), (1, 1)], 1, [1, 1, 0], [0, 0, 0], [6, 6, 6]);

    assert_eq!(result.best_count, 0);
}

#[test]
fn last_slot_must_cover_the_missing_type_and_sp_on_the_same_card() {
    // Daの通常カードとVoのSPカードしかないので、最後の1枠では両立しない
    let result = search_with_constraints(&[(1, 5), (0, 0)], 1, [1, 0, 0], [0, 1, 0], [1; 3]);
    assert_eq!(result.best_count, 0);
    assert_eq!(result.visited_nodes, 1);
}

#[test]
fn keeps_an_all_sp_card_of_the_required_type() {
    // 先頭の3枚はいずれも属性かSPの片方しか満たさない。Daの全SPだけが両方を満たす
    let candidates = [(1, 5), (0, 0), (2, 3), (1, 3)];
    let result = search_with_constraints(&candidates, 1, [1, 0, 1], [0, 1, 0], [1; 3]);
    assert_eq!(result.best_score, 97.0);
    assert_eq!(result.best_ids[0], 3);
    assert_eq!(result.visited_nodes, 2);
}

#[test]
fn every_remaining_slot_must_cover_saturated_requirements() {
    // 2枠ともDaかつVo SPが必要。上位のVo SPとDa通常は再帰前に除外できる
    let candidates = [(0, 0), (1, 5), (1, 3), (1, 3)];
    let result = search_with_constraints(&candidates, 2, [2, 0, 0], [0, 2, 0], [2; 3]);
    assert_eq!(result.best_score, 195.0);
    assert_eq!(result.visited_nodes, 3);
}

#[test]
fn rejects_missing_sp_only_available_outside_the_required_types() {
    // Vo SPが必要なのは1枚だけでも、残り2枠をDaで埋めるとVoのカードは選べない
    let candidates = [(1, 5), (1, 1), (0, 0)];
    let result = search_with_constraints(&candidates, 2, [1, 0, 0], [0, 2, 0], [2; 3]);
    assert_eq!(result.best_count, 0);
    assert_eq!(result.visited_nodes, 1);
}

#[test]
fn all_sp_assist_can_use_a_free_slot_when_the_scored_type_is_at_its_limit() {
    // Voに加点するアシストはVoの枚数上限には含まれず、全属性のSPを満たせる
    let mut input = make_input(&[(1, 5), (3, 3)], 2, [1; 3], [0, 1, 0], [0, 1, 0], &[]);
    input.cards[1].parameter = 0;
    let result = search(&input, 10_000, &[]);
    assert_eq!(result.best_count, 2);
    assert_eq!(result.best_score, 199.0);
}

#[test]
fn enforces_type_minimums_and_maximums() {
    let below_minimum = search_with_constraints(&[(1, 4)], 1, [0, 0, 0], [1, 0, 0], [6, 6, 6]);
    let above_maximum = search_with_constraints(&[(0, 4)], 1, [0, 0, 0], [0, 0, 0], [0, 6, 6]);

    assert_eq!(below_minimum.best_count, 0);
    assert_eq!(above_maximum.best_count, 0);
}

#[test]
fn accepts_a_unit_that_satisfies_sp_and_type_ranges() {
    let result = search_with_constraints(&[(0, 0), (1, 1)], 2, [1, 1, 0], [1, 1, 0], [1, 1, 6]);

    assert_eq!(result.best_count, 2);
}
