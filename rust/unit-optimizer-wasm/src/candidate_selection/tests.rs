//! レンタルの優先順位と、同名カード・発動上限・端数を含む連携の扱いを検証する

use super::*;

fn card(
    name_id: usize,
    card_type: usize,
    sp: usize,
    single_score: f64,
    rank: usize,
) -> SearchCard<'static> {
    SearchCard {
        name_id,
        card_type,
        sp,
        single_score,
        rank,
        provided: vec![0.0; MAX_ACTIONS],
        ..Default::default()
    }
}

fn ranking<'a>(cards: &'a [SearchCard<'a>], normal: &'a [usize]) -> Ranking<'a> {
    Ranking {
        cards,
        normal,
        minimums: [0; 3],
        maximums: [UNIT_SIZE; 3],
        required_sp: [0; 3],
        has_all_sp: false,
        size: UNIT_SIZE,
    }
}

#[test]
fn shared_providers_can_cross_a_rounding_threshold() {
    // どちらの提供元も単独では加点できず、固定カードが2回発動して初めて1点になる
    let mut fixed = card(0, 0, 0, 0.0, 0);
    let action = MAX_ACTIONS - 1;
    fixed.add_effect(action, 0.6, None, 0.0);
    let mut partner = card(1, 1, 0, 0.0, 1);
    partner.provide(action, 1.0);
    let mut rental = card(2, 2, 0, 5.0, 3);
    rental.provide(action, 1.0);
    let other = card(3, 2, 0, 5.0, 2);
    let cards = [fixed, partner, rental, other];
    let ranking = ranking(&cards, &[1]);
    let counts = LineupCounts::default().with(0, 0);
    assert_eq!(ranking.ordered_ids(&[0], counts, &[3, 2]), [2, 3]);
}

#[test]
fn rental_gain_respects_names_and_remaining_uses() {
    let mut rental = card(0, 0, 0, 4.0, 0);
    rental.add_effect(0, 2.0, Some(3.0), 2.0);
    rental.add_effect(1, 10.0, Some(1.0), 1.0);
    let mut provider = card(1, 1, 0, 0.0, 1);
    provider.provide(0, 3.0);
    provider.provide(1, 2.0);
    // レンタルと同じカードの別凸は通常枠でシナジーを提供できない
    let mut duplicate = card(0, 0, 0, 3.0, 2);
    duplicate.provide(2, 1.0);
    rental.add_effect(2, 20.0, None, 0.0);
    let cards = [rental, provider, duplicate];
    let ranking = ranking(&cards, &[1, 2]);
    let counts = LineupCounts::default().with(0, 0);
    assert_eq!(ranking.estimate(&[], 0, counts, true, true), 2.0);
}

#[test]
fn integer_gains_match_all_partners_with_caps_and_self_providers() {
    // 端数のある残り回数、提供元を兼ねる受け手、同名の別凸を含め、絞り込みの有無で比べる
    let mut cards: Vec<_> = (0..16)
        .map(|id| card(id % 13, id % 3, 0, 0.0, id))
        .collect();
    for (id, c) in cards.iter_mut().enumerate() {
        c.provide(id % 3, (id % 4 + 1) as f64);
        if id % 5 != 0 {
            c.add_effect((id % 2 + 1) % 3, 3.0, Some(4.5), (id % 4) as f64);
        }
    }
    let normal: Vec<_> = (1..13).collect();
    let ranking = ranking(&cards, &normal);
    let counts = LineupCounts::default().with(0, 0);
    for (id, candidate) in cards.iter().enumerate().skip(1) {
        let counts = counts.with(candidate.card_type, 0);
        assert_eq!(
            ranking.estimate(&[0], id, counts, false, true),
            ranking.estimate(&[0], id, counts, false, false)
        );
    }
}

#[test]
fn ties_follow_base_rank_and_keep_all_distinct_names() {
    let cards: Vec<_> = (0..4).map(|id| card(id.min(2), 0, 0, 5.0, id)).collect();
    let ranking = ranking(&cards, &[]);
    assert_eq!(
        ranking.ordered_ids(&[], LineupCounts::default(), &[3, 2, 1, 0]),
        [0, 1, 2]
    );
}
