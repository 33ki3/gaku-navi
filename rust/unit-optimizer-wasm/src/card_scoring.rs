//! 一覧・個別表示・編成探索に共通の規則でカードの点数、内訳、提供アクションを計算する

use crate::action_id::ActionId;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::cell::OnceCell;
use std::collections::HashMap;
use std::rc::Rc;

/// 一括採点エンドポイントの入力。カード間で共通する計算条件を持つ
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CardScoreBatchRequest {
    /// 採点するカードと各カードの上限解放段階
    pub cards: Vec<CardScoreRequest>,
    /// 全カードに適用するアクション数やイベント設定
    pub context: CardScoreContext,
}

/// カード採点と提供アクション計算で共有するコンテキスト
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CardScoreContext {
    /// シミュレーション開始時点で編成全体が持つアクション回数
    #[serde(default)]
    pub action_counts: HashMap<String, f64>,
    /// パラメータボーナスの計算元となる各行
    #[serde(default)]
    pub parameter_bonus_rows: Vec<ParameterValues>,
    /// カード自身の獲得イベントを提供アクションへ含めるか
    #[serde(default = "default_true")]
    pub include_self_trigger: bool,
    /// Pアイテム由来のアクション・効果を含めるか
    #[serde(default = "default_true")]
    pub include_p_item: bool,
    /// インスタンスの初回だけ受け取る固定の対応表。回数と計算設定は毎回受け取る
    #[serde(deserialize_with = "read_rules")]
    pub rules: Rc<ScoreRules>,
    /// パーセント値を実数へ換算する除数。通常は100
    #[serde(default = "default_percent_divisor")]
    pub percent_divisor: f64,
}

#[derive(Default, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ScoreRules {
    /// シナジーの内訳を表示するアクションの順序。採点ごとに渡さず、対応表と一緒に共有する
    #[serde(default)]
    pub action_ids: Vec<String>,
    /// トリガー識別子からシミュレーション上のアクションIDへの対応表
    pub trigger_action_map: HashMap<String, String>,
    /// Pアイテム効果に含まれるトリガーの対応表
    #[serde(default)]
    pub p_item_trigger_action_map: HashMap<String, Value>,
    /// Pアイテム効果本文から提供アクションを展開する対応表
    #[serde(default)]
    pub p_item_body_action_map: HashMap<String, Vec<String>>,
    /// Pアイテムの登録効果を汎用の初期値へ合算するためのアクションIDのグループ
    #[serde(default)]
    pub linked_action_groups: Vec<Vec<String>>,
}

thread_local! {
    static RULES: OnceCell<Rc<ScoreRules>> = const { OnceCell::new() };
}

/// 初回が採点エラーだった場合は同じ表が再送される。別の表で初期化済みの計算を上書きしない
fn read_rules<'de, D: serde::Deserializer<'de>>(input: D) -> Result<Rc<ScoreRules>, D::Error> {
    let received = Option::<ScoreRules>::deserialize(input)?;
    RULES.with(|saved| {
        if let Some(rules) = received {
            if saved.get().is_some_and(|current| **current != rules) {
                return Err(serde::de::Error::custom("Score rules changed"));
            }
            return Ok(Rc::clone(saved.get_or_init(|| Rc::new(rules))));
        }
        saved
            .get()
            .cloned()
            .ok_or_else(|| serde::de::Error::custom("Missing score rules"))
    })
}

/// カードごとの自己トリガーとPアイテム発動回数の上書き
#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CardCountCustomInput {
    /// アクションIDごとの自己トリガー回数上書き
    #[serde(default)]
    pub self_trigger: HashMap<String, f64>,
    /// アクションIDごとのPアイテム発動回数上書き
    #[serde(default)]
    pub p_item_count: HashMap<String, f64>,
}

/// 1枚のカードを指定した上限解放段階で採点する入力
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CardScoreRequest {
    /// 採点するカード本体
    pub card: CardInput,
    /// 採点に使う上限解放段階
    pub uncap: i32,
    /// シミュレーション入力で追加されたイベント回数
    #[serde(default)]
    pub extra_event_counts: HashMap<String, f64>,
    /// カード自身が提供するアクション数の上書き
    #[serde(default)]
    pub self_bonus_custom: HashMap<String, f64>,
    /// Pアイテムの発動回数の上書き
    #[serde(default)]
    pub p_item_count_custom: HashMap<String, f64>,
}

/// 自己発動やPアイテムの適用指定を省略した場合は、その効果を含める
fn default_true() -> bool {
    true
}

/// 既定の百分率換算（100%を1倍にする）
fn default_percent_divisor() -> f64 {
    100.0
}

// 一覧・編成・単体で共通のマスタ行は、TypeScriptが送る配列だけを読む。
// フィールド型は構造体から推論し、使わないオブジェクト形式の読み取り処理をWASMに含めない
macro_rules! deserialize_row {
    ($row:ident, $($field:ident),+ $(,)?) => {
        impl<'de> Deserialize<'de> for $row {
            fn deserialize<D: serde::Deserializer<'de>>(input: D) -> Result<Self, D::Error> {
                let ($($field,)+) = Deserialize::deserialize(input)?;
                Ok(Self { $($field,)+ })
            }
        }
    };
}

/// 採点に必要なサポートカードのマスターデータ
pub struct CardInput {
    /// カード表示名
    pub name: String,
    /// カード自身がボーナスを加算する属性
    pub parameter_type: String,
    /// レアリティ。SSR獲得イベントの判定にも使う
    pub rarity: String,
    /// サポートカードの属性
    pub card_type: String,
    /// スキルカードの種別。メンタル/アクティブ獲得判定に使う
    pub skill_card_type: Option<String>,
    /// カード能力一覧
    pub abilities: Vec<AbilityInput>,
    /// イベント効果一覧
    pub events: Vec<EventInput>,
    /// カードに付属するPアイテム
    pub p_item: Option<PItemInput>,
}

deserialize_row!(
    CardInput,
    name,
    parameter_type,
    rarity,
    card_type,
    skill_card_type,
    abilities,
    events,
    p_item
);

/// カード能力の採点用データ。効果値はカードの登録時に数値へ変換して受け取る
pub struct AbilityInput {
    /// UI翻訳に使う能力名キー
    pub name_key: String,
    /// 未所持、0凸、1凸の順に並んだ効果値。未設定の段階はnullで位置を維持する
    pub values: Vec<Option<f64>>,
    /// TypeScriptの `TriggerKeyType` に対応する発動条件の識別子
    pub trigger_key: String,
    /// 効果値を適用する属性。パラメータ上昇能力で使用する
    pub parameter_type: Option<String>,
    /// トリガーから加点する回数の上限
    pub max_count: Option<f64>,
    /// アビリティごとに繰り返す真偽値をまとめた指定。ビット位置はTypeScriptのAbilityFlagと共通
    flags: u8,
}

deserialize_row!(
    AbilityInput,
    name_key,
    values,
    trigger_key,
    parameter_type,
    max_count,
    flags
);

impl AbilityInput {
    pub(super) const PERCENTAGE: u8 = 1 << 0;
    pub(super) const EVENT_BOOST: u8 = 1 << 1;
    pub(super) const PARAMETER_BONUS: u8 = 1 << 2;
    pub(super) const INITIAL_STAT: u8 = 1 << 3;
    pub(super) const SKIP: u8 = 1 << 4;

    // 指定した性質のいずれかに当てはまるか
    pub(super) fn has(&self, flags: u8) -> bool {
        self.flags & flags != 0
    }

    // 未所持の-1から並ぶ配列で凸数に対応する値を引き、空なら0凸の値を使う
    fn value(&self, uncap: i32) -> f64 {
        self.values
            .get(uncap.saturating_add(1) as usize)
            .copied()
            .flatten()
            .or_else(|| self.values.get(1).copied().flatten())
            .unwrap_or(0.0)
    }
}

/// カードイベントの効果種別と、任意のパラメータ値
pub struct EventInput {
    /// イベント効果の種別
    pub effect_type: String,
    /// パラメータ上昇イベントで使う上昇値
    pub param_value: Option<f64>,
}

deserialize_row!(EventInput, effect_type, param_value);

/// Pアイテムの発動条件、提供アクション、パラメータ効果
pub struct PItemInput {
    /// Pアイテム表示名
    pub name: String,
    /// コンテストでの扱いを示すメモリ種別
    pub memory: String,
    /// 発動条件と効果本文を含むマスターデータ
    pub effect: Option<Rc<Value>>,
    /// Pアイテムのパラメータ上昇効果
    pub boost: Option<PItemBoostInput>,
    /// 提供回数の指定がない場合に効果を判定するためのアクション一覧
    pub actions: Vec<String>,
    /// 効果発動時に提供するアクション数の明示値
    pub provided_action_ids: Option<HashMap<String, f64>>,
}

deserialize_row!(
    PItemInput,
    name,
    memory,
    effect,
    boost,
    actions,
    provided_action_ids
);

/// Pアイテムが特定トリガーで与えるパラメータ上昇
pub struct PItemBoostInput {
    /// 効果を発動するトリガーのシリアライズ済み識別子
    pub trigger_key: String,
    /// 効果を加算するパラメータ属性
    pub parameter_type: String,
    /// 1回の発動で得る上昇値
    pub value: f64,
    /// 効果の発動回数上限
    pub max_count: Option<f64>,
}

deserialize_row!(
    PItemBoostInput,
    trigger_key,
    parameter_type,
    value,
    max_count
);

/// ボーカル・ダンス・ビジュアルの値をまとめたシリアライズ形式
#[derive(Deserialize, Clone, Copy, Serialize)]
pub struct ParameterValues {
    /// Vocalの値または割合
    pub vocal: f64,
    /// Danceの値または割合
    pub dance: f64,
    /// Visualの値または割合
    pub visual: f64,
}

/// 1枚のカードについて表示・合算に使う採点結果
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct CardCalculationResult {
    /// 採点対象カード名
    pub card_name: String,
    /// カードのパラメータ属性
    pub parameter_type: String,
    /// イベント補正を適用したパラメータ上昇点
    pub event_boost: f64,
    /// 点数へ加算する正の能力効果
    pub ability_boosts: Vec<AbilityDetail>,
    /// UIやシナジー計算で使う能力詳細
    pub all_ability_details: Vec<AbilityDetail>,
    /// パラメータボーナス行から得た点数
    pub parameter_bonus: f64,
    /// カード能力によるパラメータボーナス割合
    pub param_bonus_percent: f64,
    /// パラメータボーナスを適用した基礎値
    pub param_bonus_base: f64,
    /// イベント上昇の補正前値と割合
    pub event_boost_base: f64,
    pub event_boost_percent: f64,
    /// イベント・能力・パラメータボーナスの合計
    pub total_increase: f64,
    /// 能力計算で参照したアクション回数
    pub auto_counts: HashMap<String, f64>,
}

/// カード採点結果と、そのカードが編成へ提供するアクション回数
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct CardScoringOutput {
    /// 点数や能力の表示用詳細
    pub result: CardCalculationResult,
    /// 編成のシナジー計算に使うアクション回数
    pub provided_actions: HashMap<String, f64>,
}

/// UI表示や編成シナジー計算に使う能力の詳細
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct AbilityDetail {
    /// 通常のカード能力に対応する翻訳キー。Pアイテム由来なら未設定
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name_key: Option<String>,
    /// 効果を加算する属性
    #[serde(skip_serializing_if = "Option::is_none")]
    pub parameter_type: Option<String>,
    /// 効果回数の上限
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max_count: Option<f64>,
    /// Pアイテムなど、翻訳キー以外で表示名を持つ場合の名称
    #[serde(skip_serializing_if = "Option::is_none")]
    pub display_name: Option<String>,
    /// 発動条件に対応するトリガー識別子
    pub trigger: String,
    /// 上限適用後の発動回数
    pub count: f64,
    /// 1回あたりの効果値
    pub value_per_trigger: f64,
    /// 切り捨て後の効果合計
    pub total: f64,
    /// 元の効果本文をマスタと共有し、一覧や編成の内訳ごとの複製を避ける。通常の能力では未設定
    #[serde(skip_serializing_if = "Option::is_none")]
    pub effect_data: Option<Rc<Value>>,
}

/// 共通コンテキストで複数カードを採点し、最初に失敗したカードのエラーを返す
pub fn calculate_batch(request: CardScoreBatchRequest) -> Result<Vec<CardScoringOutput>, String> {
    request
        .cards
        .into_iter()
        .map(|card| calculate_card(card, &request.context))
        .collect()
}

/// カード1枚が提供するアクション数を調べる入力
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProvidedActionsRequest {
    /// アクション数を集計するカード
    pub card: CardInput,
    /// 一括採点と共通の発動条件とアクション対応表
    pub context: CardScoreContext,
    #[serde(default)]
    pub p_item_count_custom: HashMap<String, f64>,
}

#[derive(Serialize)]
pub struct ProvidedActions {
    pub provided: HashMap<String, f64>,
    pub limits: HashMap<String, f64>,
}

/// サポート別の回数調整に表示する、上書き前の初期値を求める
pub fn calculate_provided_actions(request: ProvidedActionsRequest) -> ProvidedActions {
    let count = request.card.p_item.as_ref().map_or(0.0, |item| {
        item.provided_fire_count(&request.context, &request.p_item_count_custom)
    });
    provided_actions(&request.card, &request.context, count, true)
}

/// Pアイテム効果単体の発動回数と本文アクションを調べる入力
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PItemEffectRequest {
    /// 発動回数と本文を評価するPアイテム効果
    pub effect: Value,
    /// カード採点と共通の発動条件とアクション対応表
    pub context: CardScoreContext,
    /// 効果データにトリガーがない場合の代替トリガー
    pub fallback_trigger_key: Option<String>,
}

/// Pアイテム発動回数と効果本文が提供するアクション回数
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PItemEffectResult {
    /// 条件と回数上限を適用した発動回数
    pub fire_count: f64,
    /// 効果本文が提供するアクション回数
    pub body_action_counts: HashMap<String, f64>,
}

/// 1つのPアイテム効果を、共通のアクション対応表で評価する
pub fn calculate_p_item_effect(request: PItemEffectRequest) -> PItemEffectResult {
    let context = &request.context;
    PItemEffectResult {
        fire_count: resolve_p_item_fire_count(
            &request.effect,
            context,
            request.fallback_trigger_key.as_deref(),
            &HashMap::new(),
        ),
        body_action_counts: p_item_body_action_counts(&request.effect, context),
    }
}

/// 単体採点・編成探索は他カードへの提供回数も返し、一覧は指定した凸数の点数を同時に求める
pub(super) enum ScoreTarget<'a> {
    WithActions,
    /// 編成では連携に使う発動回数を直接渡す。表示用の詳細は確定したメンバーだけに必要
    Unit {
        details: bool,
        record: &'a mut dyn FnMut(&AbilityInput, f64, f64),
    },
    List(&'a mut [(i32, f64)]),
    /// 凸別の比較列では各段階の合計点だけを返し、表示や回数調整用の内訳は作らない
    TotalsOnly(&'a mut [(i32, f64)]),
}

/// カード本体を含む単体の採点要求を、一覧・編成探索と共通の計算へ渡す
pub fn calculate_card(
    request: CardScoreRequest,
    context: &CardScoreContext,
) -> Result<CardScoringOutput, String> {
    request.score(context, ScoreTarget::WithActions)
}

impl CardScoreRequest {
    fn score(
        &self,
        context: &CardScoreContext,
        target: ScoreTarget<'_>,
    ) -> Result<CardScoringOutput, String> {
        score_card(
            &self.card,
            self.uncap,
            &self.extra_event_counts,
            &self.self_bonus_custom,
            &self.p_item_count_custom,
            context,
            target,
        )
    }
}

/// 各呼び出し元のカードと回数調整を借用し、同じ計算で点数と内訳を求める
/// 比較列では発動回数を共有し、他の凸数は内訳を作らずに合計点だけを返す
pub(super) fn score_card(
    card: &CardInput,
    uncap: i32,
    extra_event_counts: &HashMap<String, f64>,
    self_bonus_custom: &HashMap<String, f64>,
    p_item_count_custom: &HashMap<String, f64>,
    context: &CardScoreContext,
    target: ScoreTarget<'_>,
) -> Result<CardScoringOutput, String> {
    let parameter_type = &card.parameter_type;
    let parameter_index = parameter_index(parameter_type)
        .ok_or_else(|| format!("unknown parameter type: {parameter_type}"))?;
    // 自己発動の加点と他のカードへの提供回数では適用する調整が異なるため、別々に集計する
    let fire_count = card.p_item.as_ref().map_or(0.0, |item| {
        item.provided_fire_count(context, p_item_count_custom)
    });
    let self_bonus = self_acquisition_bonus(card, fire_count, context);
    let p_item_boost = card.p_item.as_ref().and_then(|item| {
        let boost = item.boost.as_ref()?;
        (context.include_p_item && boost.value > 0.0).then_some((item, boost))
    });
    // 一覧ではPアイテムのパラメータ効果または回数調整があるときに提供回数を参照する
    let (with_actions, comparison, details, mut capture) = match target {
        ScoreTarget::Unit { details, record } => (true, &mut [][..], details, Some(record)),
        ScoreTarget::WithActions => (true, &mut [][..], true, None),
        ScoreTarget::List(levels) => (false, levels, true, None),
        ScoreTarget::TotalsOnly(levels) => (false, levels, false, None),
    };
    let resolved_provided_actions =
        if with_actions || p_item_boost.is_some() || !self_bonus_custom.is_empty() {
            let ProvidedActions {
                mut provided,
                limits,
            } = provided_actions(card, context, fire_count, !self_bonus_custom.is_empty());
            // 保存値は維持し、自己発動と編成内連携に使う回数だけを制限する
            for (action, count) in self_bonus_custom {
                provided.insert(
                    action.clone(),
                    count
                        .max(0.0)
                        .min(limits.get(action).copied().unwrap_or(f64::INFINITY)),
                );
            }
            provided
        } else {
            HashMap::new()
        };

    let event = card
        .abilities
        .iter()
        .find(|ability| ability.has(AbilityInput::EVENT_BOOST));
    let bonus = card
        .abilities
        .iter()
        .find(|ability| ability.has(AbilityInput::PARAMETER_BONUS));
    let event_percent = |level| event.map_or(0.0, |ability| ability.value(level));
    let bonus_percent = |level| bonus.map_or(0.0, |ability| ability.value(level));
    let event_boost_base = card
        .events
        .iter()
        .find(|event| event.effect_type == "param_boost" && event.param_value.unwrap_or(0.0) != 0.0)
        .and_then(|event| event.param_value)
        .unwrap_or(0.0);
    let event_score =
        |percent: f64| floor(event_boost_base * (1.0 + percent / context.percent_divisor));
    // 上昇機会ごとに端数を切り捨てる。基礎値を合算してから倍率を掛けると点数がずれる
    let bonus_score = |percent: f64| {
        context
            .parameter_bonus_rows
            .iter()
            .map(|row| floor(row.values()[parameter_index] * percent / context.percent_divisor))
            .sum::<f64>()
    };
    let event_boost_percent = event_percent(uncap);
    let param_bonus_percent = bonus_percent(uncap);
    let event_boost = event_score(event_boost_percent);
    let parameter_bonus = bonus_score(param_bonus_percent);
    for (level, total) in comparison.iter_mut() {
        *total = event_score(event_percent(*level)) + bonus_score(bonus_percent(*level));
    }

    // 表示用の能力詳細と合算用の加点を同じループで作る
    let mut ability_boosts = Vec::new();
    let mut all_ability_details = Vec::new();
    let mut auto_counts = HashMap::new();
    // 比較列のために内訳を複製せず、加点欄と同じ順序で合計する
    let mut ability_total = 0.0;
    let mut record_ability = |ability: &AbilityInput, count: f64, value: f64, total: f64| {
        if count > 0.0 {
            ability_total += total;
        }
        if let Some(record) = &mut capture {
            record(ability, count, value);
        }
        if details {
            let detail = ability_detail(ability, count, value, total);
            if count > 0.0 {
                ability_boosts.push(detail.clone());
            }
            all_ability_details.push(detail);
        }
    };
    for ability in &card.abilities {
        if ability
            .has(AbilityInput::EVENT_BOOST | AbilityInput::PARAMETER_BONUS | AbilityInput::SKIP)
        {
            continue;
        }

        let value = ability.value(uncap);
        let mut contribution = |count: f64| {
            for (level, total) in comparison.iter_mut() {
                *total += floor(ability.value(*level) * count);
            }
            floor(value * count)
        };
        if ability.has(AbilityInput::INITIAL_STAT) {
            let total = contribution(1.0);
            record_ability(ability, 1.0, value, total);
            continue;
        }

        let action_id =
            resolve_trigger_action(&context.rules.trigger_action_map, &ability.trigger_key);
        let base_count = context.action_counts.get(action_id).copied().unwrap_or(0.0);
        let extra_count = extra_event_counts.get(action_id).copied().unwrap_or(0.0);
        let base_self_bonus = self_bonus.get(action_id).copied().unwrap_or(0.0);
        let effective_self_bonus = self_bonus_custom
            .get(action_id)
            .map(|_| resolved_provided_actions[action_id])
            .unwrap_or(base_self_bonus);
        let mut total_count = base_count + extra_count + effective_self_bonus;

        // 回数調整画面で元の値を参照できるよう、個別指定と発動上限を適用する前の回数を記録する
        if details {
            auto_counts
                .entry(action_id.to_owned())
                .or_insert(base_count + extra_count + base_self_bonus);
        }

        if let Some(max_count) = ability.max_count {
            if total_count > max_count {
                total_count = max_count;
            }
        }

        if !ability.has(AbilityInput::PERCENTAGE) {
            let total = if total_count > 0.0 {
                contribution(total_count)
            } else {
                0.0
            };
            record_ability(ability, total_count, value, total);
        }
    }

    // Pアイテムのパラメータ効果は、カード能力とは別に上限回数を適用する
    if let Some((p_item, boost)) = p_item_boost {
        let action_id =
            resolve_trigger_action(&context.rules.trigger_action_map, &boost.trigger_key);
        let base_count = context.action_counts.get(action_id).copied().unwrap_or(0.0);
        let extra_count = extra_event_counts.get(action_id).copied().unwrap_or(0.0);
        let self_bonus_count = resolved_provided_actions
            .get(action_id)
            .copied()
            .unwrap_or(0.0);
        let raw_count = base_count + extra_count + self_bonus_count;
        if details {
            auto_counts.entry(action_id.to_owned()).or_insert(raw_count);
        }

        let mut total_count = p_item_count_custom
            .get(action_id)
            .copied()
            .unwrap_or(raw_count);
        if let Some(max_count) = boost.max_count {
            if total_count > max_count {
                total_count = max_count;
            }
        }

        let total = if total_count > 0.0 {
            floor(boost.value * total_count)
        } else {
            0.0
        };
        if details {
            all_ability_details.push(AbilityDetail {
                name_key: None,
                parameter_type: Some(boost.parameter_type.clone()),
                max_count: boost.max_count,
                display_name: Some(p_item.name.clone()),
                trigger: boost.trigger_key.clone(),
                count: total_count,
                value_per_trigger: boost.value,
                total,
                effect_data: p_item.effect.clone(),
            });
        }
        if total > 0.0 {
            ability_total += total;
            // Pアイテムの加点は凸数によらず共通
            for (_, score) in comparison.iter_mut() {
                *score += total;
            }
            // 加点欄では効果本文や上限を省き、詳細側だけに残す
            if details {
                ability_boosts.push(AbilityDetail {
                    effect_data: None,
                    name_key: None,
                    parameter_type: None,
                    max_count: None,
                    display_name: Some(p_item.name.clone()),
                    trigger: boost.trigger_key.clone(),
                    count: total_count,
                    value_per_trigger: boost.value,
                    total,
                });
            }
        }
    }

    // 一覧・凸別・探索の合計点には表示用の名前や基礎値を含めない
    let (card_name, parameter_type, param_bonus_base) = if details {
        let base = context
            .parameter_bonus_rows
            .iter()
            .fold(0.0, |base, row| base + row.values()[parameter_index]);
        (card.name.clone(), parameter_type.clone(), base)
    } else {
        Default::default()
    };
    let result = CardCalculationResult {
        card_name,
        parameter_type,
        event_boost,
        ability_boosts,
        all_ability_details,
        parameter_bonus,
        param_bonus_percent,
        param_bonus_base,
        event_boost_base,
        event_boost_percent,
        total_increase: event_boost + ability_total + parameter_bonus,
        auto_counts,
    };
    Ok(CardScoringOutput {
        result,
        provided_actions: resolved_provided_actions,
    })
}

impl ParameterValues {
    /// 属性別の値をVocal/Dance/Visualの固定順で取り出す
    pub(super) fn values(&self) -> [f64; 3] {
        [self.vocal, self.dance, self.visual]
    }
}

/// パラメータの属性をVo・Da・Viの順に並べた配列の添字に変換する
pub(super) fn parameter_index(parameter_type: &str) -> Option<usize> {
    match parameter_type {
        "vocal" => Some(0),
        "dance" => Some(1),
        "visual" => Some(2),
        _ => None,
    }
}

/// トリガーに対応するアクションを返し、未登録のときは未解決値を返す
fn resolve_trigger_action<'a>(mapping: &'a HashMap<String, String>, trigger_key: &str) -> &'a str {
    mapping
        .get(trigger_key)
        .map(String::as_str)
        .unwrap_or("undefined")
}

fn floor(value: f64) -> f64 {
    value.floor()
}

/// シナジー計算と詳細表示に使う能力データを組み立てる
fn ability_detail(ability: &AbilityInput, count: f64, value: f64, total: f64) -> AbilityDetail {
    AbilityDetail {
        name_key: Some(ability.name_key.clone()),
        parameter_type: ability.parameter_type.clone(),
        max_count: ability.max_count,
        display_name: None,
        trigger: ability.trigger_key.clone(),
        count,
        value_per_trigger: value,
        total,
        effect_data: None,
    }
}

mod actions;
pub(super) mod list;
use actions::{
    p_item_body_action_counts, provided_actions, resolve_p_item_fire_count, self_acquisition_bonus,
};

#[cfg(test)]
mod tests;
