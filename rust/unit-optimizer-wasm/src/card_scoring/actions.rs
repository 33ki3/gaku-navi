//! イベント、Pアイテム、自己獲得効果から提供アクション数を集計する

use super::*;

impl PItemInput {
    // 自己発動、連携、調整欄で同じ発動条件と手動指定を使う
    pub(super) fn provided_fire_count(
        &self,
        context: &CardScoreContext,
        custom: &HashMap<String, f64>,
    ) -> f64 {
        let trigger = self.boost.as_ref().map(|boost| boost.trigger_key.as_str());
        self.effect.as_ref().map_or(1.0, |effect| {
            resolve_p_item_fire_count(effect, context, trigger, custom)
        })
    }

    // キー指定時は最初に一致する効果、指定なしは本文の先頭を使う
    fn body_count(&self, key: Option<&str>) -> f64 {
        self.effect
            .as_ref()
            .and_then(|effect| effect.get("body"))
            .and_then(Value::as_array)
            .and_then(|parts| {
                parts
                    .iter()
                    .find(|part| key.is_none() || value_string(part, "key") == key)
            })
            .and_then(|part| part.get("count"))
            .and_then(Value::as_f64)
            .unwrap_or(1.0)
    }
}

/// イベントとPアイテムの合計を、調整欄と採点で共通の上限として使う
pub(super) fn provided_actions(
    card: &CardInput,
    context: &CardScoreContext,
    fire_count: f64,
    with_limits: bool,
) -> ProvidedActions {
    let mut provided = HashMap::new();
    let mut limits = HashMap::new();
    if let Some(item) = card.p_item.as_ref().filter(|_| context.include_p_item) {
        add_item_actions(item, context, fire_count, &mut provided);
        if with_limits
            && item
                .effect
                .as_ref()
                .is_some_and(|effect| match effect.get("limit") {
                    Some(limit) => value_string(limit, "key") == Some("per_produce"),
                    None => trigger_action_id(
                        effect,
                        context,
                        item.boost.as_ref().map(|b| b.trigger_key.as_str()),
                    )
                    .is_some(),
                })
        {
            limits.clone_from(&provided);
        }
    }
    add_event_actions(card, context.include_self_trigger, &mut provided);
    if with_limits {
        // ユーザー定義では合計だけがPアイテム由来で、種類別の欄はイベント由来の場合がある
        for (key, limit) in &mut limits {
            *limit = provided[key];
        }
        for group in &context.rules.linked_action_groups {
            let Some((parent, children)) = group.split_first() else {
                continue;
            };
            let Some(&count) = provided.get(parent) else {
                continue;
            };
            for child in children {
                if provided.contains_key(child)
                    && (limits.contains_key(parent) || limits.contains_key(child))
                {
                    limits.insert(child.clone(), count);
                }
            }
        }
        if let Some(&count) = provided.get(ActionId::Change.as_str()) {
            limits.insert(ActionId::BasicCardChange.as_str().to_owned(), count);
        }
    }
    ProvidedActions { provided, limits }
}

fn add_item_actions(
    item: &PItemInput,
    context: &CardScoreContext,
    fire_count: f64,
    provided: &mut HashMap<String, f64>,
) {
    // ユーザー定義の提供回数は本文から重ねて加算しない
    if let Some(ids) = &item.provided_action_ids {
        for (action_id, count) in ids {
            *provided.entry(action_id.clone()).or_insert(0.0) += count * fire_count;
        }
        roll_up_linked_actions(provided, context);
        if provided.contains_key(ActionId::Change.as_str()) {
            provided
                .entry(ActionId::BasicCardChange.as_str().to_owned())
                .or_default();
        }
        return;
    }
    let actions = &item.actions;
    let p_drink_count = item.body_count(Some("random_pdrink_count"));
    let item_body_count = item.body_count(Some("select_cards_enhance"));
    let body_actions = item
        .effect
        .as_ref()
        .map(|effect| p_item_body_action_counts(effect, context))
        .unwrap_or_default();
    let has = |key: &str| actions.iter().any(|action| action == key);
    let delete_item = has("delete");
    let trouble_item = has("trouble_delete");
    let enhance_item = has("enhance");
    let change_item = has("change");
    // 同じトラブル削除に両方のタグが付いていても、削除枚数は1枚
    let item_actions = [
        (
            has("p_drink_acquire"),
            ActionId::PDrinkAcquire,
            p_drink_count,
        ),
        (enhance_item, ActionId::SkillEnhance, item_body_count),
        (enhance_item, ActionId::MSkillEnhance, 0.0),
        (enhance_item, ActionId::ASkillEnhance, 0.0),
        (
            delete_item || trouble_item,
            ActionId::Delete,
            item_body_count,
        ),
        (delete_item, ActionId::MSkillDelete, 0.0),
        (delete_item, ActionId::ASkillDelete, 0.0),
        // 選択削除では種類別の初期値は0回。トラブルを必ず削除する効果だけ最初から枚数を付ける
        (
            delete_item || trouble_item,
            ActionId::TroubleDelete,
            if trouble_item { item_body_count } else { 0.0 },
        ),
        (change_item, ActionId::Change, item_body_count),
        (change_item, ActionId::BasicCardChange, 0.0),
    ];
    for (enabled, action, count) in item_actions {
        if enabled {
            *provided.entry(action.as_str().to_owned()).or_insert(0.0) += count * fire_count;
        }
    }

    for (action_id, count) in body_actions {
        if action_id == "delete" && delete_item {
            continue;
        }
        *provided.entry(action_id).or_insert(0.0) += count * fire_count;
    }
    // 選択獲得だけ種類別に指定できる。ランダム獲得では内訳を作らない
    if item
        .effect
        .as_ref()
        .and_then(|e| e.get("body"))
        .and_then(Value::as_array)
        .is_some_and(|parts| {
            parts
                .iter()
                .any(|p| value_string(p, "key") == Some("select_skill_card_r_acquire"))
        })
    {
        for action in [ActionId::MSkillAcquire, ActionId::ASkillAcquire] {
            provided.entry(action.as_str().to_owned()).or_default();
        }
    }
}

/// 能力トリガーとカード自身のイベント/Pアイテムから自己獲得回数を作る
pub(super) fn self_acquisition_bonus(
    card: &CardInput,
    fire_count: f64,
    context: &CardScoreContext,
) -> HashMap<String, f64> {
    let mut bonus = HashMap::new();
    if !context.include_self_trigger {
        return bonus;
    }
    let has_event = |types: &[&str]| {
        card.events
            .iter()
            .any(|event| types.contains(&event.effect_type.as_str()))
    };
    let gives_skill = has_event(&["skill_card"]);
    let gives_item = has_event(&["p_item"]);
    let enhance_event = has_event(&["card_enhance", "select_enhance"]);
    let delete_event = has_event(&["card_delete", "select_delete"]);
    let trouble_event = has_event(&["trouble_delete"]);
    let change_event = has_event(&["card_change"]);
    let Some(item) = card.p_item.as_ref() else {
        // Pアイテムがないカードはイベントだけを根拠に自己獲得トリガーを判定する
        for ability in &card.abilities {
            if ability.has(AbilityInput::SKIP) {
                continue;
            }
            let (action, count) = match ability.trigger_key.as_str() {
                "skill_acquire" if gives_skill => (ActionId::SkillAcquire, 1.0),
                "m_skill_acquire"
                    if gives_skill && card.skill_card_type.as_deref() == Some("mental") =>
                {
                    (ActionId::MSkillAcquire, 1.0)
                }
                "a_skill_acquire"
                    if gives_skill && card.skill_card_type.as_deref() == Some("active") =>
                {
                    (ActionId::ASkillAcquire, 1.0)
                }
                "ssr_card_acquire" if gives_skill && card.rarity == "ssr" => {
                    (ActionId::SsrCardAcquire, 1.0)
                }
                "p_item_acquire" if gives_item => (ActionId::PItemAcquire, 1.0),
                "skill_enhance" if enhance_event => (ActionId::SkillEnhance, 1.0),
                "m_skill_enhance" if enhance_event => (ActionId::MSkillEnhance, 1.0),
                "a_skill_enhance" if enhance_event => (ActionId::ASkillEnhance, 1.0),
                "delete" | "delete_count" if delete_event || trouble_event => {
                    // 上限付きと上限なしのアビリティが同居しても、同じ削除回数を参照する
                    bonus.insert(
                        ActionId::Delete.as_str().to_owned(),
                        f64::from(delete_event) + f64::from(trouble_event),
                    );
                    continue;
                }
                "m_skill_delete" if delete_event => (ActionId::MSkillDelete, 1.0),
                "a_skill_delete" if delete_event => (ActionId::ASkillDelete, 1.0),
                "trouble_delete" if trouble_event => (ActionId::TroubleDelete, 1.0),
                "change" if change_event => (ActionId::Change, 1.0),
                _ => continue,
            };
            *bonus.entry(action.as_str().to_owned()).or_insert(0.0) += count;
        }
        return bonus;
    };
    // Pアイテム付きカードではイベント、本文、明示提供IDを順に照合する
    let actions = &item.actions;
    let item_body_count = item.body_count(None);
    // 取得条件が成立したものだけを参照し、発動条件ごとに一度だけ加算する
    let triggered = |trigger: &str| {
        card.abilities
            .iter()
            .any(|ability| ability.trigger_key == trigger && !ability.has(AbilityInput::SKIP))
    };
    let skill_type = card.skill_card_type.as_deref();
    let drink_item = actions.iter().any(|action| action == "p_drink_acquire");
    let acquisition_rules = [
        (gives_skill, ActionId::SkillAcquire),
        (
            gives_skill && skill_type == Some("mental"),
            ActionId::MSkillAcquire,
        ),
        (
            gives_skill && skill_type == Some("active"),
            ActionId::ASkillAcquire,
        ),
        (
            gives_skill && card.rarity == "ssr",
            ActionId::SsrCardAcquire,
        ),
        (gives_item, ActionId::PItemAcquire),
    ];
    for (active, action) in acquisition_rules {
        if active && triggered(action.as_str()) {
            bonus.insert(action.as_str().to_owned(), 1.0);
        }
    }
    if drink_item {
        let drink_count = fire_count * item.body_count(Some("random_pdrink_count"));
        for trigger in ["p_drink_acquire", "p_drink_acquire_count"] {
            if triggered(trigger) {
                *bonus
                    .entry(ActionId::PDrinkAcquire.as_str().to_owned())
                    .or_insert(0.0) += drink_count;
            }
        }
    }

    let enhance_item = actions.iter().any(|action| action == "enhance");
    let delete_item = actions.iter().any(|action| action == "delete");
    let trouble_item = actions.iter().any(|action| action == "trouble_delete");
    let change_item = actions.iter().any(|action| action == "change");
    if (delete_event || trouble_event || delete_item || trouble_item)
        && (triggered("delete") || triggered("delete_count"))
    {
        let item_count = if delete_item || trouble_item {
            fire_count * item_body_count
        } else {
            0.0
        };
        bonus.insert(
            ActionId::Delete.as_str().to_owned(),
            f64::from(delete_event) + f64::from(trouble_event) + item_count,
        );
    }
    let dual_rules = [
        (enhance_event, enhance_item, ActionId::SkillEnhance),
        (enhance_event, enhance_item, ActionId::MSkillEnhance),
        (enhance_event, enhance_item, ActionId::ASkillEnhance),
        (delete_event, delete_item, ActionId::MSkillDelete),
        (delete_event, delete_item, ActionId::ASkillDelete),
        (trouble_event, trouble_item, ActionId::TroubleDelete),
        (change_event, change_item, ActionId::Change),
    ];
    for (from_event, from_item, action) in dual_rules {
        if (from_event || from_item) && triggered(action.as_str()) {
            let count = f64::from(from_event)
                + if from_item {
                    fire_count * item_body_count
                } else {
                    0.0
                };
            *bonus.entry(action.as_str().to_owned()).or_insert(0.0) += count;
        }
    }
    // 提供IDを持つ場合は汎用の合計を含む正の回数を使い、本文からの二重加算を防ぐ
    let (counts, multiplier) = if let Some(ids) = &item.provided_action_ids {
        let mut counts = ids.clone();
        roll_up_linked_actions(&mut counts, context);
        counts.retain(|_, count| *count > 0.0);
        (counts, fire_count)
    } else if let Some(effect) = &item.effect {
        let mut counts = p_item_body_action_counts(effect, context);
        if delete_item {
            counts.remove(ActionId::Delete.as_str());
        }
        (counts, fire_count)
    } else {
        return bonus;
    };
    if counts.is_empty() {
        return bonus;
    }
    for ability in &card.abilities {
        if ability.has(AbilityInput::SKIP) {
            continue;
        }
        let Some(action) = context.rules.trigger_action_map.get(&ability.trigger_key) else {
            continue;
        };
        if let Some(count) = counts.get(action) {
            *bonus.entry(action.clone()).or_default() += count * multiplier;
        }
    }
    bonus
}

fn trigger_action_id<'a>(
    effect: &Value,
    context: &'a CardScoreContext,
    fallback_trigger: Option<&str>,
) -> Option<&'a str> {
    // 明示マッピング、能力側の代替トリガー、既定値の順で発動条件を解決する
    let trigger = effect.get("trigger");
    let trigger_key = trigger.and_then(|part| value_string(part, "key"));
    trigger_key
        .and_then(|key| context.rules.p_item_trigger_action_map.get(key))
        .and_then(|mapping| {
            resolve_p_item_trigger_action(
                mapping,
                trigger
                    .and_then(|part| value_string(part, "param"))
                    .or_else(|| trigger.and_then(|part| value_string(part, "keyword"))),
            )
        })
        .or_else(|| {
            fallback_trigger
                .and_then(|key| context.rules.trigger_action_map.get(key))
                .map(String::as_str)
        })
        .filter(|action| *action != "nothing")
}

/// 回数の未指定と明示的な0回を区別し、プロデュース中の上限は発動可能回数に適用する
pub(super) fn resolve_p_item_fire_count(
    effect: &Value,
    context: &CardScoreContext,
    fallback_trigger: Option<&str>,
    custom: &HashMap<String, f64>,
) -> f64 {
    let trigger = trigger_action_id(effect, context, fallback_trigger);
    let scheduled = trigger.and_then(|key| context.action_counts.get(key).copied());
    let count = trigger
        .and_then(|key| custom.get(key).copied())
        .or(scheduled);
    let limit = effect.get("limit");
    let maximum = limit
        .and_then(|part| part.get("count"))
        .and_then(Value::as_f64);
    match (limit.and_then(|part| value_string(part, "key")), maximum) {
        (Some("per_lesson"), _) => scheduled.unwrap_or(1.0) * maximum.unwrap_or(1.0),
        (Some("per_produce"), Some(max)) => count.unwrap_or(max).min(max),
        (_, Some(max)) => max,
        _ => count.unwrap_or(1.0),
    }
}

/// 発動条件の種類と `param` から、回数を参照するアクションIDを求める
fn resolve_p_item_trigger_action<'a>(
    mapping: &'a Value,
    trigger_value: Option<&str>,
) -> Option<&'a str> {
    // マスタの対応表には、直接IDを指定する形式と `param` ごとにIDを指定する形式がある
    if let Some(action) = mapping.as_str() {
        return Some(action);
    }
    let trigger_value = trigger_value?;
    mapping.get(trigger_value).and_then(Value::as_str)
}

/// Pアイテムが1回の発動で提供するアクションとその回数を効果本文から求める
pub(super) fn p_item_body_action_counts(
    effect: &Value,
    context: &CardScoreContext,
) -> HashMap<String, f64> {
    let mut counts = HashMap::new();
    let Some(body) = effect.get("body").and_then(Value::as_array) else {
        return counts;
    };
    for part in body {
        let Some(key) = value_string(part, "key") else {
            continue;
        };
        // 効果に回数の指定がなければ1回とし、同じアクションを提供する効果は合算する
        let count = part.get("count").and_then(Value::as_f64).unwrap_or(1.0);
        if let Some(actions) = context.rules.p_item_body_action_map.get(key) {
            for action in actions {
                *counts.entry(action.clone()).or_insert(0.0) += count;
            }
        }
    }
    counts
}

/// Pアイテムに個別の効果として登録した種類別回数を、汎用の初期値へ一度だけ加算する
fn roll_up_linked_actions(provided: &mut HashMap<String, f64>, context: &CardScoreContext) {
    for group in &context.rules.linked_action_groups {
        let Some((parent, children)) = group.split_first() else {
            continue;
        };
        // 種類別の効果しか登録されていない場合も、汎用の調整欄に合計を表示する
        if let Some(total) = children
            .iter()
            .filter_map(|child| provided.get(child).copied())
            .reduce(|sum, count| sum + count)
        {
            *provided.entry(parent.clone()).or_default() += total;
        }
    }
}

/// イベント種別に対応する獲得・強化・削除などの自己発生アクションを加算する
fn add_event_actions(
    card: &CardInput,
    include_self_trigger: bool,
    provided: &mut HashMap<String, f64>,
) {
    if !include_self_trigger {
        return;
    }
    // 同種のイベントは1回だけ数え、選択削除とトラブル削除は別の機会として扱う
    let mut skill = false;
    let mut item = false;
    let mut enhance = false;
    let mut delete = false;
    let mut trouble = false;
    let mut change = false;
    for event in &card.events {
        match event.effect_type.as_str() {
            "skill_card" => skill = true,
            "p_item" => item = true,
            "card_enhance" | "select_enhance" => enhance = true,
            "card_delete" | "select_delete" => delete = true,
            "trouble_delete" => trouble = true,
            "card_change" => change = true,
            _ => {}
        }
    }
    let basic = change || provided.contains_key(ActionId::Change.as_str());
    // 種類別の調整欄は0回でも残し、Pアイテムですでに提供する回数に加算する
    let mut add = |action: ActionId, count: f64| {
        *provided.entry(action.as_str().to_owned()).or_default() += count;
    };
    if skill {
        add(ActionId::SkillAcquire, 1.0);
        match card.skill_card_type.as_deref() {
            Some("mental") => add(ActionId::MSkillAcquire, 1.0),
            Some("active") => add(ActionId::ASkillAcquire, 1.0),
            _ => {}
        }
        if card.rarity == "ssr" {
            add(ActionId::SsrCardAcquire, 1.0);
        }
    }
    if item {
        add(ActionId::PItemAcquire, 1.0);
    }
    if enhance {
        add(ActionId::SkillEnhance, 1.0);
        add(ActionId::MSkillEnhance, 0.0);
        add(ActionId::ASkillEnhance, 0.0);
    }
    if delete {
        add(ActionId::Delete, 1.0);
        add(ActionId::MSkillDelete, 0.0);
        add(ActionId::ASkillDelete, 0.0);
        add(ActionId::TroubleDelete, 0.0);
    }
    if trouble {
        add(ActionId::TroubleDelete, 1.0);
        add(ActionId::Delete, 1.0);
    }
    if change {
        add(ActionId::Change, 1.0);
    }
    if basic {
        add(ActionId::BasicCardChange, 0.0);
    }
}

fn value_string<'a>(value: &'a Value, key: &str) -> Option<&'a str> {
    // マスタの数値や真偽値を識別子として誤認しないよう、文字列だけを読む
    value.get(key).and_then(Value::as_str)
}
