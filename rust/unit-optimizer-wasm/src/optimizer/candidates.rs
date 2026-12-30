//! 通常枠とレンタル枠の採用条件を確認し、カードの採点結果を共有する

use super::*;

/// 通常枠に使える全候補のIDを単体点の高い順に返す
pub(super) fn prepare_normal_candidates<'a>(
    request: &'a OptimizerRequest,
    settings: &OptimizerSettings,
    score_cache: &mut ScoredCardCache<'a>,
) -> Result<Vec<usize>, String> {
    let locked_names = settings.locked_cards.iter().collect::<HashSet<_>>();
    let excluded_names = request.excluded_card_names.iter().collect::<HashSet<_>>();
    let mut output = Vec::new();
    for card in &request.cards {
        // プランに合う固定カードは、通常の除外設定より優先する
        let is_locked = locked_names.contains(&card.name);
        if !is_locked && (excluded_names.contains(&card.name) || is_excluded(settings, card)) {
            continue;
        }

        let mut uncap = if request.use_fixed_uncap {
            request.four_uncap
        } else {
            request
                .card_uncaps
                .get(&card.name)
                .copied()
                .unwrap_or(request.default_uncap)
        };
        // 未所持でも固定されたカードは4凸として扱い、編成から外さない
        if is_locked && uncap == request.not_owned_uncap {
            uncap = request.four_uncap;
        }
        if uncap == request.not_owned_uncap {
            continue;
        }
        output.push(score_cache.candidate_id(request, card, uncap)?);
    }
    // 候補IDを変えず、通常枠で使う順序だけを並べ替える
    sort_by_score(&mut output, &score_cache.candidates);
    output.dedup();
    Ok(output)
}

/// レンタル枠では所持状況にかかわらず4凸の採点結果を使う
pub(super) fn prepare_rental_candidates<'a>(
    request: &'a OptimizerRequest,
    settings: &OptimizerSettings,
    locked_rental_name: Option<&str>,
    locked_type_counts: &[usize; 3],
    score_cache: &mut ScoredCardCache<'a>,
) -> Result<Vec<usize>, String> {
    if let Some(name) = locked_rental_name {
        // 利用可能なマスタに固定レンタルがなければ、別のカードで置き換えない
        let Some(card) = request.cards.iter().find(|card| card.name == name) else {
            return Ok(Vec::new());
        };
        return Ok(vec![score_cache.candidate_id(
            request,
            card,
            request.four_uncap,
        )?]);
    }
    let all_excluded = request
        .excluded_card_names
        .iter()
        .chain(&settings.locked_cards)
        .collect::<HashSet<_>>();
    let type_max = settings.type_count_max.values();

    let mut ids = Vec::new();
    for card in &request.cards {
        if all_excluded.contains(&card.name) || is_excluded(settings, card) {
            continue;
        }
        let index = card_type_index(&card.card_type);
        if index < 3 && locked_type_counts[index] >= type_max[index] {
            continue;
        }
        ids.push(score_cache.candidate_id(request, card, request.four_uncap)?);
    }
    Ok(ids)
}

impl<'a> ScoredCardCache<'a> {
    /// 回数調整とスケジュールは1リクエスト内で共通なので、カード名と凸数で採点結果を識別できる
    fn candidate_id(
        &mut self,
        request: &'a OptimizerRequest,
        card: &'a CardInput,
        uncap: i32,
    ) -> Result<usize, String> {
        let key = (card.name.as_str(), uncap);
        if let Some(id) = self.ids.get(&key) {
            return Ok(*id);
        }
        let id = self.candidates.len();
        self.candidates
            .push(prepare_candidate(request, card, uncap, false)?);
        self.ids.insert(key, id);
        Ok(id)
    }
}

/// カード単体の採点結果から、探索用の点数とシナジー情報をまとめる
pub(super) fn score_candidate<'a>(
    request: &'a OptimizerRequest,
    card: &'a CardInput,
    uncap: i32,
) -> Result<Candidate<'a>, String> {
    prepare_candidate(request, card, uncap, true)
}

/// 提供回数と連携に関わる能力を採点と同時に集め、探索だけに使う候補の表示用データを省く
fn prepare_candidate<'a>(
    request: &'a OptimizerRequest,
    card: &'a CardInput,
    uncap: i32,
    details: bool,
) -> Result<Candidate<'a>, String> {
    let mut synergy_abilities = Vec::new();
    let mut record = |ability: &card_scoring::AbilityInput, count, value| {
        let Some((key, action)) = request
            .score_context
            .rules
            .trigger_action_map
            .get_key_value(&ability.trigger_key)
        else {
            return;
        };
        if action != "nothing" && request.score_context.rules.action_ids.contains(action) {
            synergy_abilities.push(SynergyAbility {
                action_id: action,
                trigger_key: key,
                parsed_value: value,
                max_count: ability.max_count,
                used_count: count,
            });
        }
    };
    let custom = request.card_count_custom.get(&card.name);
    let empty = HashMap::new();
    let scored = card_scoring::score_card(
        card,
        uncap,
        &empty,
        custom.map_or(&empty, |value| &value.self_trigger),
        custom.map_or(&empty, |value| &value.p_item_count),
        &request.score_context,
        card_scoring::ScoreTarget::Unit {
            details,
            record: &mut record,
        },
    )?;
    let base_result = scored.result;
    let provided_actions = scored.provided_actions;
    // 枝刈り探索ではカード点と割合加点を分け、割合の合算後に正確な点数を計算する
    let param_index =
        card_scoring::parameter_index(&card.parameter_type).ok_or("Invalid card parameter")?;
    let sp_category = card
        .abilities
        .iter()
        .find_map(|ability| match ability.trigger_key.as_str() {
            "vo_sp_lesson_rate" => Some(1),
            "da_sp_lesson_rate" => Some(2),
            "vi_sp_lesson_rate" => Some(3),
            "sp_lesson_rate_all" => Some(4),
            _ => None,
        })
        .unwrap_or(0);
    let base_score_without_param_bonus = base_result.total_increase - base_result.parameter_bonus;
    Ok(Candidate {
        card,
        uncap,
        card_type: card_type_index(&card.card_type),
        result: base_result,
        base_score_without_param_bonus,
        param_index,
        provided_actions,
        sp_category,
        synergy_abilities,
    })
}

/// 固定されていないカードには、通常枠とレンタル枠で同じ属性・コンテスト設定を適用する
fn is_excluded(settings: &OptimizerSettings, card: &CardInput) -> bool {
    (!settings.allowed_types.is_empty() && !settings.allowed_types.contains(&card.card_type))
        || (settings.exclude_contest_skill_cards.unwrap_or(false) && card.skill_card_type.is_some())
        || (settings.exclude_contest_p_items.unwrap_or(false)
            && card
                .p_item
                .as_ref()
                .is_some_and(|item| item.memory == "memorizable"))
}

/// 同点時は名前順に並べ、入力順に依存しない順位を使う
fn sort_by_score(ids: &mut [usize], candidates: &[Candidate]) {
    // 二分探索で挿入先を決め、採点済みカードは動かさずIDだけを移動する
    for i in 1..ids.len() {
        let id = ids[i];
        let candidate = &candidates[id];
        let pos = ids[..i].partition_point(|&prev| {
            let other = &candidates[prev];
            other
                .result
                .total_increase
                .total_cmp(&candidate.result.total_increase)
                .then_with(|| candidate.card.name.cmp(&other.card.name))
                .is_ge()
        });
        ids.copy_within(pos..i, pos + 1);
        ids[pos] = id;
    }
}

/// 既知のカード属性をVocal/Dance/Visual/その他の添字へ変換する
pub(super) fn card_type_index(card_type: &str) -> usize {
    card_scoring::parameter_index(card_type).unwrap_or(3)
}

/// 自動レンタルの探索順を決める。通常枠はシナジーを見積もる相手としてだけ使う
pub(super) fn rank_rentals(
    request: &OptimizerRequest,
    settings: &OptimizerSettings,
    (fixed, fixed_counts): (&[usize], LineupCounts),
    normal: &[usize],
    rental: &[usize],
    candidates: &[Candidate],
    cards: &mut [branch_bound::SearchCard<'_>],
) -> Result<Vec<usize>, String> {
    use crate::candidate_selection::Ranking;
    use crate::{MAX_CANDIDATES, UNIT_SIZE};

    // 固定枠・通常枠・レンタル枠で同じ候補を共有する場合も、単体点と名前で一意に順位を付ける
    let mut ids = Vec::new();
    for &id in fixed.iter().chain(normal).chain(rental) {
        if cards[id].rank == usize::MAX {
            cards[id].rank = 0;
            ids.push(id);
        }
    }
    if ids.len() > MAX_CANDIDATES
        || fixed.len() > UNIT_SIZE
        || rental.len() > MAX_CANDIDATES
        || normal.len() > MAX_CANDIDATES
    {
        return Err("Rust candidate selection input exceeded its supported size".to_owned());
    }
    sort_by_score(&mut ids, candidates);
    // 通常枠とレンタル枠で凸数が違っても、同名のカードは同時に使えない
    let mut names = HashMap::with_capacity(ids.len());
    for (r, &id) in ids.iter().enumerate() {
        let next = names.len();
        cards[id].name_id = *names.entry(cards[id].name).or_insert(next);
        cards[id].rank = r;
    }

    let ranking = Ranking {
        has_all_sp: normal
            .iter()
            .chain(rental)
            .any(|&id| candidates[id].sp_category == 4),
        cards,
        normal,
        minimums: settings.type_count_min.values(),
        maximums: settings.type_count_max.values(),
        required_sp: settings.sp_constraint.values(),
        size: request.unit_size.min(UNIT_SIZE),
    };
    Ok(ranking.ordered_ids(fixed, fixed_counts, rental))
}
