//! 採点結果を探索用にまとめ、探索順を維持しながら全レンタルで共有する

use super::*;
use crate::branch_bound::{SearchCard, SearchInput};
use crate::{MAX_ACTIONS, MAX_CANDIDATES};

/// レンタルの順位付けと本探索に必要な情報を候補ごとに一度だけ作る
pub(super) fn search_cards<'a>(
    candidates: &[Candidate<'a>],
    actions: &[&str],
) -> Result<Vec<SearchCard<'a>>, String> {
    if actions.len() > MAX_ACTIONS {
        return Err(format!(
            "Rust optimizer received more than {MAX_ACTIONS} action types"
        ));
    }
    let mut cards = Vec::with_capacity(candidates.len());
    for candidate in candidates {
        let mut card = SearchCard {
            name: &candidate.card.name,
            rank: usize::MAX,
            sp: candidate.sp_category,
            card_type: candidate.card_type,
            parameter: candidate.param_index,
            base: candidate.base_score_without_param_bonus,
            single_score: candidate.result.total_increase,
            percent: candidate.result.param_bonus_percent,
            provided: vec![0.0; actions.len()],
            ..Default::default()
        };
        for (index, &action) in actions.iter().enumerate() {
            if let Some(&count) = candidate.provided_actions.get(action) {
                card.provide(index, count);
            }
        }
        for ability in &candidate.synergy_abilities {
            if let Some(action) = actions.iter().position(|&known| known == ability.action_id) {
                card.add_effect(
                    action,
                    ability.parsed_value,
                    ability.max_count,
                    ability.used_count,
                );
            }
        }
        cards.push(card);
    }

    Ok(cards)
}

/// 通常枠に使える候補を一度だけ分類し、分岐ごとの固定枠に対応する連番を返す
pub(super) fn build_search_payload<'a>(
    request: &OptimizerRequest,
    mut branches: Vec<SearchBranch<'a>>,
    normal: &[usize],
    mut cards: Vec<SearchCard<'a>>,
) -> Result<(Vec<usize>, SearchInput<'a>), String> {
    // SP順（Vo・Da・Vi・全）に続いて通常のVo・Da・Vi・アシストを並べる
    let mut pools: [Vec<usize>; 8] = Default::default();
    for &id in normal {
        let card = &cards[id];
        let pool = if card.sp == 0 {
            4 + card.card_type
        } else {
            card.sp - 1
        };
        pools[pool].push(id);
    }
    let ordered: Vec<_> = pools.into_iter().flatten().collect();
    let mut global = Vec::with_capacity(cards.len());
    let mut local = vec![usize::MAX; cards.len()];
    let mut include = |id: usize| {
        if local[id] == usize::MAX {
            local[id] = global.len();
            global.push(id);
        }
        local[id]
    };
    // 同点時の表示順と加算順を守るため、各分岐で「通常枠→固定枠」の初出順に採番する。
    // 初回にレンタルと同名で除いた通常候補だけ、別のレンタルになってから追加する
    let mut pending = ordered.clone();
    for branch in &mut branches {
        pending.retain(|&id| {
            if cards[id].name == branch.rental_name {
                return true;
            }
            include(id);
            false
        });
        for id in &mut branch.fixed_ids {
            *id = include(*id);
        }
    }
    if global.len() > MAX_CANDIDATES {
        return Err(format!(
            "Rust optimizer received more than {MAX_CANDIDATES} search candidates"
        ));
    }
    let input = SearchInput {
        cards: global
            .iter()
            .map(|&id| std::mem::take(&mut cards[id]))
            .collect(),
        normal: ordered
            .into_iter()
            .map(|id| local[id])
            .filter(|&id| id != usize::MAX)
            .collect(),
        branches,
        rows: request
            .score_context
            .parameter_bonus_rows
            .iter()
            .map(ParameterValues::values)
            .collect(),
        divisor: request.score_context.percent_divisor,
        non_support: request.non_support_params.values(),
        param_cap: request.param_cap.unwrap_or(-1.0),
        outside_bonus: request.outside_param_bonus_percent.values(),
    };
    Ok((global, input))
}
