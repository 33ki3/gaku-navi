//! レンタルごとに編成を探索し、属性・SP条件を満たせない枝や最高点を更新できない枝を除く

use super::{MAX_ACTIONS, MAX_CANDIDATES, UNIT_SIZE};
use crate::candidate_selection::LineupCounts;

mod bounds;
mod scoring;
use scoring::BonusTable;

// 各ビットはVo・Da・Viの順に、残りの枠で少なくとも1枚必要なSP属性を表す
const SP_MASK_COUNT: usize = 1 << 3;
const BOUND_MARGIN: f64 = 1e-6;

fn sp_mask(sp: usize) -> usize {
    match sp {
        1..=3 => 1 << (sp - 1),
        4 => SP_MASK_COUNT - 1,
        _ => 0,
    }
}

fn missing_sp(needed: [usize; 3], counts: [usize; 3]) -> usize {
    let mut mask = 0;
    for parameter in 0..3 {
        if counts[parameter] < needed[parameter] {
            mask |= 1 << parameter;
        }
    }
    mask
}

/// 残りの各枠に共通する制約。カードの属性は許可されたもののいずれかに該当し、必須のSPはすべて満たす必要がある
struct SlotRequirements {
    allowed_types: u8,
    required_sp: usize,
}

impl SlotRequirements {
    fn accepts(&self, card_type: usize, sp: usize) -> bool {
        self.allowed_types & (1 << card_type.min(3)) != 0 && self.required_sp & !sp_mask(sp) == 0
    }
}

#[derive(Clone, Copy)]
/// 枝刈り探索の最良解と、探索量を呼び出し元へ返す内部結果
pub(super) struct SearchResult {
    /// これまでに見つかった最良編成の点数
    pub(super) best_score: f64,
    /// 全枠を埋めて合計点を計算した編成数
    pub(super) evaluated: u64,
    /// 編成途中の状態も含めて訪問した探索ノード数
    pub(super) visited_nodes: u64,
    /// 上界または制約判定で探索を省いたノード数
    pub(super) pruned_nodes: u64,
    /// ノード上限に達して探索を中断したか
    pub(super) aborted: bool,
    /// 最良編成を構成する候補ID
    pub(super) best_ids: [usize; UNIT_SIZE],
    /// `best_ids`のうち実際に使う候補数
    pub(super) best_count: usize,
    /// 最良編成が見つかったレンタル分岐
    pub(super) best_branch: usize,
}

impl SearchResult {
    fn new() -> Self {
        Self {
            best_score: f64::NEG_INFINITY,
            evaluated: 0,
            visited_nodes: 0,
            pruned_nodes: 0,
            aborted: false,
            best_ids: [0; UNIT_SIZE],
            best_count: 0,
            best_branch: 0,
        }
    }
}

/// 残り候補から選べるパラメータ割合の上位・下位値を保持する
#[derive(Clone, Copy)]
struct SuffixPercentExtremes {
    highest: [[f64; UNIT_SIZE]; 3],
    lowest: [[f64; UNIT_SIZE]; 3],
}

impl SuffixPercentExtremes {
    const fn new() -> Self {
        Self {
            highest: [[f64::NEG_INFINITY; UNIT_SIZE]; 3],
            lowest: [[f64::INFINITY; UNIT_SIZE]; 3],
        }
    }
}

/// 1つのレンタルを前提に、固定メンバーの分を差し引いた残り枠と条件
pub(super) struct SearchBranch<'a> {
    pub fixed_ids: Vec<usize>,
    pub rental_name: &'a str,
    pub total_slots: usize,
    pub needed: [usize; 3],
    pub type_min: [usize; 3],
    pub type_max: [usize; 3],
}

/// 連動先を配列の添字に変換した能力。発動可能な残り回数は探索に入る前に確定する
pub(super) struct SearchAbility {
    pub action: usize,
    pub value: f64,
    pub remaining: f64,
}

impl SearchAbility {
    pub(super) fn score(&self, provided: f64) -> f64 {
        (self.value * provided.min(self.remaining)).floor()
    }
}

/// 全レンタルで共有する探索用の採点結果。SP4区分、通常4属性の順に候補を並べる
#[derive(Default)]
pub(super) struct SearchCard<'a> {
    /// 凸数が違う同名のカードにも同じIDを割り当てる
    pub name_id: usize,
    /// 優先順位は単体点、本探索は割合ボーナスを除いた基礎点を使う
    pub single_score: f64,
    pub rank: usize,
    pub sends: u64,
    pub receives: u64,
    pub name: &'a str,
    pub sp: usize,
    pub card_type: usize,
    /// アシストも加点先は常に1属性。枚数制約のcard_typeと分けて持つ
    pub parameter: usize,
    pub base: f64,
    pub percent: f64,
    pub provided: Vec<f64>,
    pub abilities: Vec<SearchAbility>,
}

/// 1回の探索に必要な候補と得点条件。通常枠と固定枠には同じ候補IDを使う
pub(super) struct SearchInput<'a> {
    pub cards: Vec<SearchCard<'a>>,
    pub normal: Vec<usize>,
    pub branches: Vec<SearchBranch<'a>>,
    pub rows: Vec<[f64; 3]>,
    pub divisor: f64,
    pub non_support: [f64; 3],
    pub param_cap: f64,
    pub outside_bonus: [f64; 3],
}

/// 1つの探索分岐で使う入力、制約、候補順、上界計算用の事前集計
struct BranchBoundContext<'a> {
    cards: &'a [SearchCard<'a>],
    bonus: BonusTable<'a>,
    non_support: [f64; 3],
    param_cap: f64,
    outside_bonus: [f64; 3],
    fixed_ids: &'a [usize],
    excluded_id: Option<usize>,
    fixed_actions: u64,
    fixed_provided: [f64; MAX_ACTIONS],
    providers: Vec<Vec<(usize, f64)>>,
    fixed_base_score: [f64; 3],
    fixed_percent: [f64; 3],
    fixed_score_upper: f64,
    fixed_upper_by_parameter: [f64; 3],
    suffix_parameter_gains: Vec<[[f64; UNIT_SIZE + 1]; 3]>,
    total_slots: usize,
    needed: [usize; 3],
    type_min: [usize; 3],
    type_max: [usize; 3],
    candidate_ids: [usize; MAX_CANDIDATES],
    candidate_count: usize,
    candidate_weights: [f64; MAX_CANDIDATES],
    // [末尾からの候補数][残り枠数][不足しているSP属性] ごとの最大加点
    suffix_scores: Vec<[f64; UNIT_SIZE + 1]>,
    sp_states: usize,
    prefix_weights: [f64; MAX_CANDIDATES + 1],
    suffix_counts: [LineupCounts; MAX_CANDIDATES + 1],
    // 残り候補のうち、指定のSPを1枚で満たせるカードの属性ビット集合
    suffix_types_by_sp: [[u8; SP_MASK_COUNT]; MAX_CANDIDATES + 1],
    // 末尾から含める候補数ごとに、残り枠で選べる割合の上下限を保持する
    suffix_percent_extremes: Vec<SuffixPercentExtremes>,
}

impl<'a> BranchBoundContext<'a> {
    /// 全レンタルの分岐で同じ上界テーブルの領域と、アクションごとの提供順位を使う
    fn new(input: &'a SearchInput<'a>) -> Self {
        let mut providers = vec![Vec::new(); input.cards.first().map_or(0, |c| c.provided.len())];
        for &id in &input.normal {
            for (action, &count) in input.cards[id].provided.iter().enumerate() {
                if count <= 0.0 {
                    continue;
                }
                let list = &mut providers[action];
                let position = list.partition_point(|&(_, c)| c >= count);
                // 同名レンタルを外しても上位6枚を参照できるよう、1枚余分に残す
                if position <= UNIT_SIZE {
                    list.insert(position, (id, count));
                    list.truncate(UNIT_SIZE + 1);
                }
            }
        }
        Self {
            cards: &input.cards,
            bonus: BonusTable::new(&input.rows, input.divisor),
            non_support: input.non_support,
            param_cap: input.param_cap,
            outside_bonus: input.outside_bonus,
            fixed_ids: &[],
            excluded_id: None,
            fixed_actions: 0,
            fixed_provided: [0.0; MAX_ACTIONS],
            providers,
            fixed_base_score: [0.0; 3],
            fixed_percent: [0.0; 3],
            fixed_score_upper: 0.0,
            fixed_upper_by_parameter: [0.0; 3],
            suffix_parameter_gains: Vec::new(),
            total_slots: 0,
            needed: [0; 3],
            type_min: [0; 3],
            type_max: [0; 3],
            candidate_ids: [0; MAX_CANDIDATES],
            candidate_count: 0,
            candidate_weights: [0.0; MAX_CANDIDATES],
            suffix_scores: Vec::with_capacity(input.normal.len() + 1),
            sp_states: 1,
            prefix_weights: [0.0; MAX_CANDIDATES + 1],
            suffix_counts: [LineupCounts::default(); MAX_CANDIDATES + 1],
            suffix_types_by_sp: [[0; SP_MASK_COUNT]; MAX_CANDIDATES + 1],
            suffix_percent_extremes: Vec::with_capacity(input.normal.len() + 1),
        }
    }

    /// レンタルごとに固定枠を集計し直し、同名カードと既に試した交換だけを除く
    fn prepare_branch(
        &mut self,
        branch: &'a SearchBranch<'a>,
        normal: &[usize],
        interchangeable: &[bool],
        tried: &mut [bool],
    ) {
        self.fixed_ids = &branch.fixed_ids;
        self.excluded_id = None;
        self.total_slots = branch.total_slots;
        self.needed = branch.needed;
        self.type_min = branch.type_min;
        self.type_max = branch.type_max;
        self.fixed_actions = 0;
        self.fixed_provided.fill(0.0);
        self.fixed_base_score = [0.0; 3];
        self.fixed_percent = [0.0; 3];
        self.fixed_score_upper = 0.0;
        self.fixed_upper_by_parameter = [0.0; 3];
        for &id in self.fixed_ids {
            let card = &self.cards[id];
            self.fixed_actions |= card.sends;
            card.add_score(&mut self.fixed_base_score, &mut self.fixed_percent);
            for (action, &count) in card.provided.iter().enumerate() {
                self.fixed_provided[action] += count;
            }
        }

        // 自動レンタルは固定枠の末尾。凸数や得点の加算順が変わらない交換だけ先の分岐を優先する
        let rental = self
            .fixed_ids
            .last()
            .copied()
            .filter(|&id| interchangeable.get(id) == Some(&true));
        self.candidate_count = 0;
        for &id in normal {
            // 通常枠の同名候補は1枚だけ。凸が違っても上界の提供元から除くため、IDを記録する
            if self.cards[id].name == branch.rental_name {
                self.excluded_id = Some(id);
                continue;
            }
            if rental.is_some() && tried[id] {
                continue;
            }
            self.candidate_ids[self.candidate_count] = id;
            self.candidate_count += 1;
        }
        if let Some(id) = rental {
            tried[id] = true;
        }
    }

    /// 完成できない枝を除外し、残り枠のすべてに共通する属性・SP条件を求める
    fn slot_requirements(
        &self,
        start: usize,
        chosen_count: usize,
        type_counts: [usize; 3],
        sp_counts: [usize; 3],
    ) -> Option<SlotRequirements> {
        if chosen_count > self.total_slots || start > self.candidate_count {
            return None;
        }
        // 残り枠数を埋められる候補が足りない場合は、この枝を探索しない
        let slots_needed = self.total_slots - chosen_count;
        if self.candidate_count - start < slots_needed {
            return None;
        }

        // 最後の1枠は親が不足属性とSPを同時に確認済み。固定枠だけの編成ではここで判定する
        if slots_needed == 0 && chosen_count != 0 {
            return Some(SlotRequirements {
                allowed_types: 0,
                required_sp: 0,
            });
        }
        // アシスト（ビット3）はVo・Da・Viの上限に含めない
        let mut allowed_types = 1 << 3;
        let mut missing_types = 0;
        let mut type_deficits = 0;
        let mut required_sp = 0;
        for parameter in 0..3 {
            if type_counts[parameter] > self.type_max[parameter] {
                return None;
            }
            if type_counts[parameter] < self.type_max[parameter] {
                allowed_types |= 1 << parameter;
            }
            let deficit = self.type_min[parameter].saturating_sub(type_counts[parameter]);
            if deficit > self.suffix_counts[start].types[parameter] {
                return None;
            }
            if deficit > 0 {
                missing_types |= 1 << parameter;
            }
            type_deficits += deficit;
            let sp_deficit = self.needed[parameter].saturating_sub(sp_counts[parameter]);
            if sp_deficit > self.suffix_counts[start].sp[parameter].min(slots_needed) {
                return None;
            }
            // 不足枚数が残り枠数と同じSPは、次の1枚でも必ず満たす必要がある
            if sp_deficit > 0 && sp_deficit == slots_needed {
                required_sp |= 1 << parameter;
            }
        }
        if type_deficits > slots_needed {
            return None;
        }
        // 属性の最低枚数で残り枠がすべて埋まる場合、ほかの属性を選ぶ余裕はない
        if type_deficits == slots_needed {
            allowed_types &= missing_types;
        }
        // 不足する各SPを、残り枠に入るカードで補えるか確認する。例えば残り2枠が両方Daなら、VoのカードでしかVo SPを補えない枝は除外できる
        for parameter in 0..3 {
            if sp_counts[parameter] < self.needed[parameter] {
                let mask = required_sp | (1 << parameter);
                if self.suffix_types_by_sp[start][mask] & allowed_types == 0 {
                    return None;
                }
            }
        }
        Some(SlotRequirements {
            allowed_types,
            required_sp,
        })
    }
}

/// 先の分岐と同じ編成になる交換だけを省き、全レンタルの中で最良の編成を探す
pub(super) fn search(
    input: &SearchInput<'_>,
    max_nodes: u64,
    interchangeable: &[bool],
) -> SearchResult {
    let mut context = BranchBoundContext::new(input);
    let mut result = SearchResult::new();
    let mut tried = [false; MAX_CANDIDATES];
    for (branch_index, branch) in input.branches.iter().enumerate() {
        if branch.fixed_ids.len() > UNIT_SIZE
            || branch.total_slots > UNIT_SIZE - branch.fixed_ids.len()
        {
            return SearchResult::new();
        }
        context.prepare_branch(branch, &input.normal, interchangeable, &mut tried);
        context.prepare_bounds(result.best_score);
        let mut chosen = [0; UNIT_SIZE];
        search_node(
            &context,
            max_nodes,
            0,
            0,
            &mut chosen,
            LineupCounts::default(),
            0.0,
            [0.0; 3],
            context.fixed_upper_by_parameter,
            branch_index,
            &mut result,
        );
        if result.aborted {
            break;
        }
    }
    result
}

/// 1つの探索ノードを評価し、可能性のない枝を除外しながら候補を追加する
#[allow(clippy::too_many_arguments)]
fn search_node(
    context: &BranchBoundContext<'_>,
    max_nodes: u64,
    start: usize,
    chosen_count: usize,
    chosen: &mut [usize; UNIT_SIZE],
    counts: LineupCounts,
    chosen_score_upper: f64,
    chosen_percent: [f64; 3],
    scores_by_parameter: [f64; 3],
    branch_index: usize,
    result: &mut SearchResult,
) {
    // 上限に達したら、残りの探索を打ち切ったことを結果に記録する
    if result.visited_nodes >= max_nodes {
        result.aborted = true;
        return;
    }
    result.visited_nodes += 1;
    // 制約を満たせない枝、または現在の最良点を超えない枝は再帰探索しない
    let Some(requirements) =
        context.slot_requirements(start, chosen_count, counts.types, counts.sp)
    else {
        result.pruned_nodes += 1;
        return;
    };
    if context.optimistic_score(start, chosen_count, chosen_score_upper, chosen_percent)
        <= result.best_score + 1e-7
    {
        result.pruned_nodes += 1;
        return;
    }

    if chosen_count == context.total_slots {
        // 枠が埋まった編成を本計算で採点し、得点が上がった場合だけ最良結果を更新する
        result.evaluated += 1;
        let mut chosen_ids = *chosen;
        chosen_ids[..chosen_count].sort_unstable();
        let chosen_ids = &chosen_ids[..chosen_count];
        let score = context.evaluate_score(chosen_ids);
        if score > result.best_score {
            result.best_score = score;
            result.best_count = context.fixed_ids.len() + chosen_count;
            result.best_ids[..context.fixed_ids.len()].copy_from_slice(context.fixed_ids);
            result.best_ids[context.fixed_ids.len()..result.best_count].copy_from_slice(chosen_ids);
            result.best_branch = branch_index;
        }
        return;
    }

    // 候補順を保ったまま次のカードを選び、同じ組み合わせの重複探索を防ぐ
    let slots_needed = context.total_slots - chosen_count;
    let last_start = context.candidate_count - slots_needed;
    let missing = missing_sp(context.needed, counts.sp);
    let selected_upper = context.selected_upper(chosen_score_upper, chosen_percent);
    let bounds = context.parameter_bounds(scores_by_parameter, chosen_percent, counts.types);
    for index in start..=last_start {
        if result.aborted {
            return;
        }
        if context.cannot_improve(
            index,
            slots_needed,
            missing,
            selected_upper,
            result.best_score,
        ) {
            result.pruned_nodes += 1;
            break;
        }
        let candidate_id = context.candidate_ids[index];
        let candidate = &context.cards[candidate_id];
        let card_type = candidate.card_type;
        // 最後の1枠なら、不足している属性とSPを同じカードで満たせる場合だけ再帰する
        if !requirements.accepts(card_type, candidate.sp) {
            result.pruned_nodes += 1;
            continue;
        }
        if bounds
            .as_ref()
            .is_some_and(|b| context.capped_out(index, slots_needed, b, result.best_score))
        {
            result.pruned_nodes += 1;
            break;
        }
        // 次段の上界用に、選択候補の割合と事前計算済み点数も引き継ぐ
        chosen[chosen_count] = candidate_id;
        let mut next_percent = chosen_percent;
        next_percent[candidate.parameter] += candidate.percent;
        let mut next_scores = scores_by_parameter;
        next_scores[candidate.parameter] += context.candidate_weights[index];
        search_node(
            context,
            max_nodes,
            index + 1,
            chosen_count + 1,
            chosen,
            counts.with(card_type, candidate.sp),
            chosen_score_upper + context.candidate_weights[index],
            next_percent,
            next_scores,
            branch_index,
            result,
        );
    }
}

#[cfg(test)]
mod tests;
