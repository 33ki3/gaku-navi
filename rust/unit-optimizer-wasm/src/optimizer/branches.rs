//! 固定済みの属性・SP枚数を使って、レンタルごとに残りの条件を求める

use super::*;

/// 固定レンタルならその1枚だけ、自動選択なら順位を保ったまま各候補を試す
pub(super) fn create_search_branches<'a>(
    (fixed, counts): (&[usize], LineupCounts),
    rentals: &[usize],
    locked_name: Option<&'a str>,
    settings: &OptimizerSettings,
    candidates: &[Candidate<'a>],
    unit_size: usize,
) -> Vec<SearchBranch<'a>> {
    let remaining = |target: TypeCounts, fixed: [usize; 3]| {
        [0, 1, 2].map(|p| target.get(p).saturating_sub(fixed[p]))
    };
    let branch = |fixed_ids: Vec<usize>, rental_name, counts: LineupCounts| SearchBranch {
        total_slots: unit_size.saturating_sub(fixed_ids.len()),
        needed: remaining(settings.sp_constraint, counts.sp),
        type_min: remaining(settings.type_count_min, counts.types),
        type_max: remaining(settings.type_count_max, counts.types),
        fixed_ids,
        rental_name,
    };
    if let Some(name) = locked_name {
        // 指定カードを採用できないときは別のレンタルに置き換えない
        if !fixed.iter().any(|&id| candidates[id].card.name == name) {
            return Vec::new();
        }
        return vec![branch(fixed.to_vec(), name, counts)];
    }

    rentals
        .iter()
        .filter_map(|&id| {
            let card = &candidates[id];
            let kind = card.card_type;
            if kind < 3 && counts.types[kind] >= settings.type_count_max.get(kind) {
                return None;
            }
            let mut members = Vec::with_capacity(fixed.len() + 1);
            members.extend_from_slice(fixed);
            members.push(id);
            Some(branch(
                members,
                &card.card.name,
                counts.with(kind, card.sp_category),
            ))
        })
        .collect()
}
