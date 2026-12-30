//! 最適編成の候補作成、レンタル順の決定、探索と結果評価を行う

use super::branch_bound::{self, SearchBranch};
use super::candidate_selection::LineupCounts;
use super::card_scoring::{
    self, CardCalculationResult, CardCountCustomInput, CardInput, CardScoreContext, ParameterValues,
};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

mod branches;
mod candidates;
mod evaluation;
mod payload;
mod rental_symmetry;

/// 1回の枝刈り探索で訪問できるノード数の上限
const MAX_SEARCH_NODES: u64 = 500_000_000;

/// 同じWorkerの中でだけ前回のカード一覧を使う。通常の呼び出しは保持しない
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
enum WorkerCardMode {
    Replace,
    Reuse,
}

thread_local! {
    static WORKER_CARDS: std::cell::Cell<Option<Vec<CardInput>>> = const { std::cell::Cell::new(None) };
}

/// カード一覧とシミュレーション設定を受け取る最適編成要求
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OptimizerRequest {
    /// 自動探索では指定プランとフリーの全カード、手動編成では選択済みのカード
    pub cards: Vec<CardInput>,
    /// 画面からの手動計算やWorkerなしの実行では指定しない
    worker_cards: Option<WorkerCardMode>,
    /// 属性制約、固定枠などの検索条件
    pub settings: OptimizerSettings,
    /// カード名ごとの上限解放段階。未指定カードには `default_uncap` を使う
    #[serde(default)]
    pub card_uncaps: HashMap<String, i32>,
    /// カード名ごとに上書きする自己トリガー/Pアイテム回数
    #[serde(default)]
    pub card_count_custom: HashMap<String, CardCountCustomInput>,
    /// 候補から除外するカード名
    #[serde(default)]
    pub excluded_card_names: Vec<String>,
    /// カード採点に使う共有アクション・イベント設定
    pub score_context: CardScoreContext,
    /// サポートカード以外ですでに得ている3属性のパラメータ
    pub non_support_params: ParameterValues,
    /// サポートカード以外から加算するパラメータボーナス割合
    pub outside_param_bonus_percent: ParameterValues,
    /// パラメータボーナス割合を掛ける基礎値
    pub parameter_bonus_base: ParameterValues,
    /// 属性ごとの最終パラメータ上限。`None`なら上限を適用しない
    pub param_cap: Option<f64>,
    /// カード別指定がない場合に使う上限解放段階
    pub default_uncap: i32,
    /// レンタルや一律4凸の設定で使う上限解放段階
    pub four_uncap: i32,
    /// 所持していないカードを表す上限解放段階
    pub not_owned_uncap: i32,
    /// 所持状況にかかわらず全カードを4凸で採点するか
    #[serde(default)]
    pub use_fixed_uncap: bool,
    /// 指定時は候補探索を行わず、指定カードだけを採点する
    #[serde(default)]
    pub manual_card_names: Option<Vec<String>>,
    /// 手動編成のうちレンタル枠として扱うカード名
    #[serde(default)]
    pub manual_rental_name: Option<String>,
    /// 編成に含めるカード枚数
    pub unit_size: usize,
}

/// 属性、SP、レンタル、除外・固定カードに関する検索条件
#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct OptimizerSettings {
    /// 通常候補・レンタル候補で許可するカード属性
    pub allowed_types: Vec<String>,
    /// 属性ごとのSPレッスン必要数
    pub sp_constraint: TypeCounts,
    /// 属性ごとの編成枚数の下限
    pub type_count_min: TypeCounts,
    /// 属性ごとの編成枚数の上限
    pub type_count_max: TypeCounts,
    /// 指定されているレンタルカード名
    pub rental_card_name: Option<String>,
    /// 編成から外さず、通常枠またはレンタル枠に固定するカード名
    pub locked_cards: Vec<String>,
    /// コンテストスキルカードを候補から除外する設定
    pub exclude_contest_skill_cards: Option<bool>,
    /// 記憶可能なPアイテムを候補から除外する設定
    pub exclude_contest_p_items: Option<bool>,
    /// 固定したカードのどれをレンタル枠に置くかも探索するか
    #[serde(default)]
    pub unify_rental_lock: bool,
}

/// 3属性それぞれの最小数・最大数・SP必要数
#[derive(Deserialize, Clone, Copy)]
pub struct TypeCounts {
    /// Vocal属性の数
    pub vocal: usize,
    /// Dance属性の数
    pub dance: usize,
    /// Visual属性の数
    pub visual: usize,
}

impl TypeCounts {
    /// 探索で使うVo・Da・Viの順に並べる
    fn values(self) -> [usize; 3] {
        [self.vocal, self.dance, self.visual]
    }

    fn get(self, index: usize) -> usize {
        // 呼び出し元で添字をVo・Da・Viの範囲に限定する
        self.values()[index]
    }
}

/// 最適化結果と探索統計
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OptimizerResponse {
    /// 条件を満たす編成がない場合は `None`
    pub result: Option<OptimizerUnitResult>,
    /// 探索量と完了状態
    pub stats: OptimizerStats,
}

/// 探索中に評価した組み合わせ、枝、枝刈り数
#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct OptimizerStats {
    /// 全枠が埋まり、実際に点数を計算した編成数
    pub evaluated_combos: u64,
    /// 編成途中の状態も含めて訪問した探索ノード数
    pub visited_nodes: u64,
    /// 枝刈りしたノード数
    pub pruned_nodes: u64,
    /// 自動レンタルの探索分岐数。レンタル固定時は0
    pub rental_branches_visited: u64,
    /// ノード上限に達せず探索を完了したか
    pub complete: bool,
}

/// 最適化で得た編成とパラメータ点数の内訳
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OptimizerUnitResult {
    /// 最終編成のメンバーと各カードの計算結果
    pub members: Vec<OptimizerUnitMember>,
    /// 上限を適用した編成全体の合計点
    pub total_score: f64,
    /// サポートカードと外部設定を合算したパラメータボーナス割合
    pub total_param_bonus_percent: ParameterValues,
    /// 各パラメータ行から得た点数
    pub parameter_bonus: ParameterValues,
    /// パラメータボーナス計算の基礎値
    pub parameter_bonus_base: ParameterValues,
    /// サポートカード以外から加算した割合
    pub outside_param_bonus_percent: ParameterValues,
}

/// 編成メンバー1枚分のカード点数、シナジー、レンタル情報
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OptimizerUnitMember {
    /// カード名
    pub card_name: String,
    /// 適用した上限解放段階
    pub uncap: i32,
    /// レンタル枠として編成されたカードか
    pub is_rental: bool,
    /// カード単体の採点結果
    pub result: CardCalculationResult,
    /// 他メンバーのアクションで得たシナジー点
    pub support_synergy: f64,
    /// トリガー識別子ごとに集計したシナジー発動回数
    pub support_synergy_detail: HashMap<String, f64>,
    /// シナジー条件を満たすアクションを提供したメンバー
    pub synergy_providers: Vec<SynergyProvider>,
    /// カードが属性へ加算するパラメータボーナス割合
    pub param_bonus_percent: ParameterValues,
}

/// あるカードの能力を満たすためにアクションを提供したメンバー
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SynergyProvider {
    /// アクションを提供したカード名
    pub provider_name: String,
    /// 提供したアクションID
    pub action_id: String,
    /// 提供した回数
    pub count: f64,
}

/// 1回の採点で解決したシナジーの発動条件。レンタル順位・探索・最終採点で同じアクションを使う
struct SynergyAbility<'a> {
    /// 表示用の内訳で発動回数をまとめるキー
    trigger_key: &'a str,
    /// 発動条件に対応するアクションの識別子
    action_id: &'a str,
    /// 追加発動1回あたりの点数
    parsed_value: f64,
    /// 自己発動分を含む発動回数の上限
    max_count: Option<f64>,
    /// 単体採点ですでに発動した回数
    used_count: f64,
}

/// 通常枠とレンタル枠の両方で参照できる採点済みの候補
struct Candidate<'a> {
    /// 同一リクエスト内のマスターカードを参照する
    card: &'a CardInput,
    /// 適用した上限解放段階
    uncap: i32,
    /// UI表示に使うカード単体の結果
    result: CardCalculationResult,
    /// パラメータボーナスを除いた点。探索時に割合分を再計算する
    base_score_without_param_bonus: f64,
    /// 枚数制約に使う属性。アシストは加点先とは区別して扱う
    card_type: usize,
    /// 採点したVo・Da・Viの添字
    param_index: usize,
    /// シナジー計算に使うアクション提供数
    provided_actions: HashMap<String, f64>,
    /// SP能力カテゴリ。0はなし、1〜3は属性別、4は全属性
    sp_category: usize,
    /// 他メンバーから受けるシナジー能力
    synergy_abilities: Vec<SynergyAbility<'a>>,
}

/// リクエスト内で採点済みの候補を共有する。通常枠とレンタル枠の区別は候補IDのリストで保持する
#[derive(Default)]
struct ScoredCardCache<'a> {
    ids: HashMap<(&'a str, i32), usize>,
    candidates: Vec<Candidate<'a>>,
}

/// 手動編成は指定されたメンバーを採点し、自動編成はレンタル条件ごとの最良結果を比較する
pub fn run_optimizer(mut request: OptimizerRequest) -> Result<OptimizerResponse, String> {
    let Some(mode) = request.worker_cards.take() else {
        return optimize(&request);
    };
    // エラー時には一覧を残さず、次に別のカードを受け取るまで再利用を拒否する
    let previous = WORKER_CARDS.take();
    if let WorkerCardMode::Reuse = mode {
        if !request.cards.is_empty() {
            return Err("Unexpected cards during worker reuse".to_owned());
        }
        request.cards = previous.ok_or("Missing cards for optimizer worker")?;
    }
    let result = optimize(&request);
    if result.is_ok() {
        WORKER_CARDS.set(Some(request.cards));
    }
    result
}

/// 採点条件や凸数は前の探索から引き継がない
fn optimize(request: &OptimizerRequest) -> Result<OptimizerResponse, String> {
    if let Some(card_names) = request.manual_card_names.as_deref() {
        return evaluation::evaluate_manual_unit(
            request,
            card_names,
            request.manual_rental_name.as_deref(),
        );
    }

    // レンタルロック統合が有効なら、固定カードをレンタル枠に置く設定も比較する
    let mut score_cache = ScoredCardCache::default();
    // 固定レンタルが入れ替わっても、通常候補の採点・除外・単体点順は変わらない
    let normal =
        candidates::prepare_normal_candidates(request, &request.settings, &mut score_cache)?;
    let mut best_result: Option<OptimizerUnitResult> = None;
    let mut stats = OptimizerStats {
        complete: true,
        ..OptimizerStats::default()
    };
    for rental in rental_choices(request) {
        let response = run_optimizer_for_rental(request, &normal, rental, &mut score_cache)?;
        stats.evaluated_combos += response.stats.evaluated_combos;
        stats.visited_nodes += response.stats.visited_nodes;
        stats.pruned_nodes += response.stats.pruned_nodes;
        stats.rental_branches_visited += response.stats.rental_branches_visited;
        stats.complete &= response.stats.complete;
        // 同点なら先に見つけた編成を残し、レンタル条件の優先順を保つ
        if let Some(result) = response.result {
            if best_result
                .as_ref()
                .is_none_or(|current| result.total_score > current.total_score)
            {
                best_result = Some(result);
            }
        }
    }
    Ok(OptimizerResponse {
        result: best_result,
        stats,
    })
}

/// 固定カードの指定を保ったまま、所持カードを通常枠とレンタル枠のどちらに置くかを比較する
fn rental_choices(request: &OptimizerRequest) -> Vec<Option<&str>> {
    let settings = &request.settings;
    let locked_rental_name = settings
        .rental_card_name
        .as_deref()
        .filter(|name| settings.locked_cards.iter().any(|locked| locked == *name));
    let is_owned = |name: &str| {
        request.use_fixed_uncap
            || request
                .card_uncaps
                .get(name)
                .copied()
                .unwrap_or(request.default_uncap)
                != request.not_owned_uncap
    };
    // 元の指定を先に試す。未所持の固定レンタルは通常枠に移せない
    let mut choices = vec![locked_rental_name];
    if !settings.unify_rental_lock || locked_rental_name.is_some_and(|name| !is_owned(name)) {
        return choices;
    }
    for name in &settings.locked_cards {
        if Some(name.as_str()) != locked_rental_name && is_owned(name) {
            choices.push(Some(name));
        }
    }
    if locked_rental_name.is_some() {
        choices.push(None);
    }
    choices
}

/// 1つのレンタル指定について、残りの枠の探索と最終採点を行う
fn run_optimizer_for_rental<'a>(
    request: &'a OptimizerRequest,
    normal_ids: &[usize],
    locked_rental_name: Option<&'a str>,
    scored_card_cache: &mut ScoredCardCache<'a>,
) -> Result<OptimizerResponse, String> {
    let settings = &request.settings;
    let candidates = &scored_card_cache.candidates;
    let (mut fixed_ids, mut free_pool): (Vec<_>, Vec<_>) = normal_ids
        .iter()
        .copied()
        .filter(|id| locked_rental_name != Some(candidates[*id].card.name.as_str()))
        .partition(|id| settings.locked_cards.contains(&candidates[*id].card.name));

    let mut fixed_counts = LineupCounts::default();
    for &id in &fixed_ids {
        let card = &candidates[id];
        fixed_counts = fixed_counts.with(card.card_type, card.sp_category);
    }
    let rental_ids = candidates::prepare_rental_candidates(
        request,
        settings,
        locked_rental_name,
        &fixed_counts.types,
        scored_card_cache,
    )?;
    let candidates = &scored_card_cache.candidates;
    if locked_rental_name.is_some() {
        for &id in &rental_ids {
            let card = &candidates[id];
            fixed_counts = fixed_counts.with(card.card_type, card.sp_category);
            fixed_ids.push(id);
        }
    }
    // 固定カードがすでに上限を超えている属性は、その枚数まで許可する
    let mut adjusted_settings = settings.clone();
    adjusted_settings.type_count_max = TypeCounts {
        vocal: settings.type_count_max.vocal.max(fixed_counts.types[0]),
        dance: settings.type_count_max.dance.max(fixed_counts.types[1]),
        visual: settings.type_count_max.visual.max(fixed_counts.types[2]),
    };

    // 提供元のないアクションはシナジーを生まないため、探索用の候補からだけ外す
    let mut actions = Vec::new();
    for candidate in candidates {
        for (action, &count) in &candidate.provided_actions {
            if count != 0.0
                && !actions.contains(&action.as_str())
                && request.score_context.rules.action_ids.contains(action)
            {
                actions.push(action.as_str());
            }
        }
    }
    let mut cards = payload::search_cards(candidates, &actions)?;
    // 同点時は先に探索したレンタルが残るため、自動レンタルのみシナジー込みで並べる
    let rental_pool = if locked_rental_name.is_some() {
        rental_ids
    } else {
        candidates::rank_rentals(
            request,
            &adjusted_settings,
            (&fixed_ids, fixed_counts),
            &free_pool,
            &rental_ids,
            candidates,
            &mut cards,
        )?
    };

    // 通常枠は順位で絞らず、固定枠と一緒に採用できる候補をすべて探索へ渡す
    let has_all_sp = free_pool
        .iter()
        .chain(&rental_pool)
        .any(|&id| candidates[id].sp_category == 4);
    let slots = request.unit_size.saturating_sub(fixed_ids.len());
    free_pool.retain(|&id| {
        let card = &candidates[id];
        slots > 0
            && fixed_counts.with(card.card_type, card.sp_category).fits(
                slots - 1,
                adjusted_settings.type_count_min.values(),
                adjusted_settings.type_count_max.values(),
                adjusted_settings.sp_constraint.values(),
                has_all_sp,
            )
    });

    // レンタル候補ごとに探索条件を固定した分岐を作る
    let branches = branches::create_search_branches(
        (&fixed_ids, fixed_counts),
        &rental_pool,
        locked_rental_name,
        &adjusted_settings,
        candidates,
        request.unit_size,
    );
    if branches.is_empty() {
        return Ok(OptimizerResponse {
            result: None,
            stats: OptimizerStats {
                complete: true,
                ..OptimizerStats::default()
            },
        });
    }

    // 複数の分岐で候補を共有するため、探索用の連番と元の候補IDを対応付ける
    let (search_candidates, search_payload) =
        payload::build_search_payload(request, branches, &free_pool, cards)?;
    let branches = &search_payload.branches;
    // 同じ候補IDを通常枠とレンタルのどちらにも使えるとき、加算順で点数が変わらない場合だけ重複を除く
    let interchangeable = if branches.len() > 1 {
        rental_symmetry::interchangeable(
            request,
            &adjusted_settings,
            candidates,
            &search_candidates,
            &free_pool,
        )
    } else {
        Vec::new()
    };
    let search = branch_bound::search(&search_payload, MAX_SEARCH_NODES, &interchangeable);
    let stats = OptimizerStats {
        evaluated_combos: search.evaluated,
        visited_nodes: search.visited_nodes,
        pruned_nodes: search.pruned_nodes,
        rental_branches_visited: if locked_rental_name.is_some() {
            0
        } else {
            branches.len() as u64
        },
        complete: !search.aborted,
    };
    if search.aborted {
        return Err(format!(
            "Rust optimizer reached its {MAX_SEARCH_NODES} node budget"
        ));
    }
    if search.best_count == 0 || search.best_branch >= branches.len() {
        return Ok(OptimizerResponse {
            result: None,
            stats,
        });
    }

    // 決定した編成だけ、探索に使った凸数と同じ条件で表示用の内訳を作る
    let mut selected = Vec::with_capacity(search.best_count);
    for &id in &search.best_ids[..search.best_count] {
        let chosen = &candidates[search_candidates[id]];
        selected.push(candidates::score_candidate(
            request,
            chosen.card,
            chosen.uncap,
        )?);
    }
    let rental_name = branches[search.best_branch].rental_name;
    let result = evaluation::score_unit(request, &selected, Some(rental_name));
    if (result.total_score - search.best_score).abs() > 0.000_001 {
        return Err("Rust optimizer result did not match the final unit score".to_owned());
    }
    Ok(OptimizerResponse {
        result: Some(result),
        stats,
    })
}
