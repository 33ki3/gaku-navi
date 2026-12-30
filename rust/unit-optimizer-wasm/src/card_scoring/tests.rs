//! カード採点とアクション集計の単体テスト

use super::*;

// 各テストの差分を見やすくするため、空の共有コンテキストと最小カードを使い回す
fn test_context() -> CardScoreContext {
    CardScoreContext {
        action_counts: HashMap::new(),
        parameter_bonus_rows: Vec::new(),
        include_self_trigger: true,
        include_p_item: true,
        rules: Rc::default(),
        percent_divisor: 100.0,
    }
}

impl CardScoreContext {
    fn rules_mut(&mut self) -> &mut ScoreRules {
        Rc::get_mut(&mut self.rules).unwrap()
    }
}

#[test]
fn shares_only_the_rules_and_rejects_replacement() {
    let parse = serde_json::from_str::<CardScoreContext>;
    let first = r#"{"rules":{"triggerActionMap":{"lesson_end":"lesson"}}}"#;
    let reuse = r#"{"rules":null,"actionCounts":{"lesson":2},"includePItem":false}"#;
    assert!(parse(reuse).is_err());
    let saved = parse(first).unwrap();
    assert!(parse(first).is_ok());
    assert!(parse(r#"{"rules":{"triggerActionMap":{}}}"#).is_err());
    let next = parse(reuse).unwrap();
    assert!(Rc::ptr_eq(&saved.rules, &next.rules));
    assert!(saved.action_counts.is_empty() && saved.include_p_item);
    assert_eq!(next.action_counts["lesson"], 2.0);
    assert!(!next.include_p_item);
}

fn test_ability(trigger_key: &str, value: f64) -> AbilityInput {
    AbilityInput {
        name_key: "test_ability".to_owned(),
        values: vec![None, Some(value)],
        trigger_key: trigger_key.to_owned(),
        parameter_type: None,
        max_count: None,
        flags: 0,
    }
}

fn test_card() -> CardInput {
    CardInput {
        name: "test_card".to_owned(),
        parameter_type: "vocal".to_owned(),
        rarity: "sr".to_owned(),
        card_type: "vocal".to_owned(),
        skill_card_type: None,
        abilities: Vec::new(),
        events: Vec::new(),
        p_item: None,
    }
}

fn test_request(card: CardInput, uncap: i32) -> CardScoreRequest {
    CardScoreRequest {
        card,
        uncap,
        extra_event_counts: HashMap::new(),
        self_bonus_custom: HashMap::new(),
        p_item_count_custom: HashMap::new(),
    }
}

fn test_event(effect_type: &str, param_value: Option<f64>) -> EventInput {
    EventInput {
        effect_type: effect_type.to_owned(),
        param_value,
    }
}

fn test_p_item(boost: Option<PItemBoostInput>, actions: Vec<&str>) -> PItemInput {
    PItemInput {
        name: "test_item".to_owned(),
        memory: String::new(),
        effect: None,
        boost,
        actions: actions.into_iter().map(str::to_owned).collect(),
        provided_action_ids: None,
    }
}

#[test]
fn missing_ability_value_falls_back_to_zero_uncap() {
    let mut card = test_card();
    let mut ability = test_ability("", 0.0);
    ability.values = vec![None, Some(6.0), None, None];
    ability.flags |= AbilityInput::INITIAL_STAT;
    card.abilities.push(ability);

    let result = calculate_card(test_request(card, 2), &test_context()).unwrap();

    assert_eq!(result.result.ability_boosts[0].value_per_trigger, 6.0);
    assert_eq!(result.result.ability_boosts[0].total, 6.0);

    let mut empty_values_card = test_card();
    let mut empty_values_ability = test_ability("", 0.0);
    empty_values_ability.values.clear();
    empty_values_ability.flags |= AbilityInput::INITIAL_STAT;
    empty_values_card.abilities.push(empty_values_ability);
    let empty_values_result =
        calculate_card(test_request(empty_values_card, 0), &test_context()).unwrap();

    assert_eq!(
        empty_values_result.result.ability_boosts[0].value_per_trigger,
        0.0
    );
    assert_eq!(empty_values_result.result.ability_boosts[0].total, 0.0);
}

#[test]
fn uses_fractional_ability_value_at_the_requested_uncap() {
    let mut card = test_card();
    let mut ability = test_ability("", 0.0);
    ability.values = vec![None; 6];
    ability.values[5] = Some(8.5);
    ability.flags |= AbilityInput::INITIAL_STAT;
    card.abilities.push(ability);

    let result = calculate_card(test_request(card, 4), &test_context()).unwrap();

    assert_eq!(result.result.ability_boosts[0].value_per_trigger, 8.5);
    assert_eq!(result.result.ability_boosts[0].total, 8.0);
}

#[test]
fn applies_event_boost_flags_max_count_and_ability_metadata() {
    let mut context = test_context();
    context.action_counts.insert("lesson".to_owned(), 3.0);
    context
        .rules_mut()
        .trigger_action_map
        .insert("lesson_end".to_owned(), "lesson".to_owned());
    context.parameter_bonus_rows.push(ParameterValues {
        vocal: 100.0,
        dance: 0.0,
        visual: 0.0,
    });

    let mut card = test_card();
    card.events = vec![
        test_event("param_boost", Some(0.0)),
        test_event("param_boost", Some(20.0)),
        test_event("param_boost", Some(30.0)),
    ];

    let mut event_boost = test_ability("", 10.0);
    event_boost.flags |= AbilityInput::EVENT_BOOST;
    let mut parameter_bonus = test_ability("", 5.0);
    parameter_bonus.flags |= AbilityInput::PARAMETER_BONUS;
    let mut initial_stat = test_ability("", 7.0);
    initial_stat.flags |= AbilityInput::INITIAL_STAT;
    let mut capped = test_ability("lesson_end", 4.0);
    capped.parameter_type = Some("dance".to_owned());
    capped.max_count = Some(2.0);
    let mut percentage_only = test_ability("lesson_end", 50.0);
    percentage_only.flags |= AbilityInput::PERCENTAGE;
    let mut skipped = test_ability("lesson_end", 99.0);
    skipped.flags |= AbilityInput::SKIP;
    card.abilities = vec![
        event_boost,
        parameter_bonus,
        initial_stat,
        capped,
        percentage_only,
        skipped,
    ];

    let result = calculate_card(test_request(card, 0), &context)
        .unwrap()
        .result;

    assert_eq!(result.event_boost_base, 20.0);
    assert_eq!(result.event_boost_percent, 10.0);
    assert_eq!(result.event_boost, 22.0);
    assert_eq!(result.param_bonus_percent, 5.0);
    assert_eq!(result.parameter_bonus, 5.0);
    assert_eq!(result.ability_boosts.len(), 2);
    assert_eq!(result.ability_boosts[0].total, 7.0);
    assert_eq!(result.ability_boosts[1].count, 2.0);
    assert_eq!(result.ability_boosts[1].total, 8.0);
    assert_eq!(
        result.ability_boosts[1].parameter_type.as_deref(),
        Some("dance")
    );
    assert_eq!(result.ability_boosts[1].max_count, Some(2.0));
    assert_eq!(result.all_ability_details.len(), 2);
    assert_eq!(
        result.all_ability_details[1].name_key.as_deref(),
        Some("test_ability")
    );
    assert_eq!(result.all_ability_details[1].trigger, "lesson_end");
    assert_eq!(
        result.all_ability_details[1].parameter_type.as_deref(),
        Some("dance")
    );
    assert_eq!(result.all_ability_details[1].max_count, Some(2.0));
}

#[test]
fn comparison_reuses_counts_and_rounds_each_bonus_before_summing() {
    let mut context = test_context();
    context.action_counts.insert("lesson".to_owned(), 5.0);
    context
        .rules_mut()
        .trigger_action_map
        .insert("lesson_end".to_owned(), "lesson".to_owned());
    for _ in 0..2 {
        context.parameter_bonus_rows.push(ParameterValues {
            vocal: 19.0,
            dance: 0.0,
            visual: 0.0,
        });
    }
    let mut card = test_card();
    card.events.push(test_event("param_boost", Some(19.0)));
    let mut event = test_ability("", 10.0);
    event.flags |= AbilityInput::EVENT_BOOST;
    event.values.push(Some(20.0));
    let mut bonus = test_ability("", 5.0);
    bonus.flags |= AbilityInput::PARAMETER_BONUS;
    bonus.values.push(Some(10.0));
    let mut capped = test_ability("lesson_end", 2.0);
    capped.max_count = Some(2.0);
    capped.values.push(Some(3.0));
    card.abilities = vec![event, bonus, capped];
    let row = test_request(card, 1);
    // 合計の格納先はカード間で再利用する。前の行の値を足さず、空の段階は0凸に戻す
    let mut others = [(0, 100.0), (1, 200.0), (3, 300.0)];
    let scored = row.score(&context, ScoreTarget::List(&mut others)).unwrap();
    assert_eq!(others, [(0, 24.0), (1, 30.0), (3, 24.0)]);
    assert_eq!(scored.result.total_increase, 30.0);
}

#[test]
fn returns_zero_event_boost_when_no_parameter_boost_event_exists() {
    let result = calculate_card(test_request(test_card(), 0), &test_context()).unwrap();

    assert_eq!(result.result.event_boost_base, 0.0);
    assert_eq!(result.result.event_boost, 0.0);
}

#[test]
fn calculates_p_item_parameter_boost_and_respects_its_max_count() {
    let mut context = test_context();
    context.action_counts.insert("lesson".to_owned(), 3.0);
    context
        .rules_mut()
        .trigger_action_map
        .insert("lesson_end".to_owned(), "lesson".to_owned());

    let mut card = test_card();
    card.p_item = Some(test_p_item(
        Some(PItemBoostInput {
            trigger_key: "lesson_end".to_owned(),
            parameter_type: "vocal".to_owned(),
            value: 5.0,
            max_count: Some(2.0),
        }),
        Vec::new(),
    ));

    let result = calculate_card(test_request(card, 0), &context)
        .unwrap()
        .result;

    assert_eq!(result.all_ability_details.len(), 1);
    assert_eq!(
        result.all_ability_details[0].display_name.as_deref(),
        Some("test_item")
    );
    assert_eq!(result.all_ability_details[0].trigger, "lesson_end");
    assert_eq!(result.all_ability_details[0].count, 2.0);
    assert_eq!(result.all_ability_details[0].value_per_trigger, 5.0);
    assert_eq!(result.all_ability_details[0].total, 10.0);
}

#[test]
fn omits_p_item_parameter_boost_when_missing_or_nonpositive() {
    for boost in [
        None,
        Some(PItemBoostInput {
            trigger_key: "lesson_end".to_owned(),
            parameter_type: "vocal".to_owned(),
            value: 0.0,
            max_count: None,
        }),
    ] {
        let mut card = test_card();
        card.p_item = Some(test_p_item(boost, Vec::new()));

        let result = calculate_card(test_request(card, 0), &test_context()).unwrap();

        assert!(result.result.all_ability_details.is_empty());
        assert!(result.result.ability_boosts.is_empty());
    }
}

#[test]
fn missing_trigger_does_not_match_an_event_by_ability_name() {
    let mut card = test_card();
    card.events.push(test_event("skill_card", None));
    let mut ability = test_ability("", 0.0);
    ability.name_key = "skill_acquire".to_owned();
    card.abilities.push(ability);

    assert!(self_acquisition_bonus(&card, 1.0, &test_context()).is_empty());
}

#[test]
fn adds_self_acquisition_for_matching_event_triggers() {
    let mut card = test_card();
    card.rarity = "ssr".to_owned();
    card.skill_card_type = Some("mental".to_owned());
    card.events = vec![
        test_event("skill_card", None),
        test_event("p_item", None),
        test_event("select_enhance", None),
        test_event("select_delete", None),
        test_event("trouble_delete", None),
        test_event("card_change", None),
    ];
    // TypeScriptの `TriggerKeyType` に対応するJSONの文字列を使い、発動条件の解決を確認する
    card.abilities = [
        "skill_acquire",
        "m_skill_acquire",
        "a_skill_acquire",
        "ssr_card_acquire",
        "p_item_acquire",
        "skill_enhance",
        "m_skill_enhance",
        "a_skill_enhance",
        "delete",
        "delete_count",
        "m_skill_delete",
        "a_skill_delete",
        "trouble_delete",
        "change",
        "basic_card_change",
    ]
    .into_iter()
    .map(|trigger| test_ability(trigger, 1.0))
    .collect();

    let bonus = self_acquisition_bonus(&card, 1.0, &test_context());

    assert_eq!(bonus.get("skill_acquire"), Some(&1.0));
    assert_eq!(bonus.get("m_skill_acquire"), Some(&1.0));
    assert!(!bonus.contains_key("a_skill_acquire"));
    assert_eq!(bonus.get("ssr_card_acquire"), Some(&1.0));
    assert_eq!(bonus.get("p_item_acquire"), Some(&1.0));
    assert_eq!(bonus.get("skill_enhance"), Some(&1.0));
    assert_eq!(bonus.get("m_skill_enhance"), Some(&1.0));
    assert_eq!(bonus.get("a_skill_enhance"), Some(&1.0));
    assert_eq!(bonus.get("delete"), Some(&2.0));
    assert_eq!(bonus.get("m_skill_delete"), Some(&1.0));
    assert_eq!(bonus.get("a_skill_delete"), Some(&1.0));
    assert_eq!(bonus.get("trouble_delete"), Some(&1.0));
    assert_eq!(bonus.get("change"), Some(&1.0));
    assert_eq!(bonus.get("basic_card_change"), None);
}

#[test]
fn adds_self_acquisition_for_p_item_actions_and_honors_skip_and_settings() {
    let mut card = test_card();
    card.p_item = Some(test_p_item(None, vec!["p_drink_acquire", "enhance"]));
    let p_drink = test_ability("p_drink_acquire", 1.0);
    let p_drink_count = test_ability("p_drink_acquire_count", 1.0);
    let enhancement = test_ability("skill_enhance", 1.0);
    let mut skipped = test_ability("change", 1.0);
    skipped.flags |= AbilityInput::SKIP;
    card.abilities = vec![p_drink, p_drink_count, enhancement, skipped];

    let bonus = self_acquisition_bonus(&card, 1.0, &test_context());

    assert_eq!(bonus.get("p_drink_acquire"), Some(&2.0));
    assert_eq!(bonus.get("skill_enhance"), Some(&1.0));
    assert!(!bonus.contains_key("change"));

    let mut context = test_context();
    context.include_self_trigger = false;
    assert!(self_acquisition_bonus(&card, 1.0, &context).is_empty());
    let mut event_card = test_card();
    event_card.events.push(test_event("skill_card", None));
    event_card
        .abilities
        .push(test_ability("skill_acquire", 1.0));

    assert!(self_acquisition_bonus(&event_card, 1.0, &context).is_empty());
}

#[test]
fn list_counts_actions_provided_to_its_own_p_item() {
    let mut context = test_context();
    context
        .rules_mut()
        .trigger_action_map
        .insert("skill_enhance".to_owned(), "skill_enhance".to_owned());
    let mut card = test_card();
    card.events.push(test_event("select_enhance", None));
    card.p_item = Some(test_p_item(
        Some(PItemBoostInput {
            trigger_key: "skill_enhance".to_owned(),
            parameter_type: "vocal".to_owned(),
            value: 5.0,
            max_count: None,
        }),
        Vec::new(),
    ));
    let row = test_request(card, 0);
    let mut comparison = [(0, 0.0)];
    let list = row
        .score(&context, ScoreTarget::List(&mut comparison))
        .unwrap();
    assert_eq!(list.result.auto_counts.get("skill_enhance"), Some(&1.0));
    assert_eq!(list.result.total_increase, 5.0);
    assert_eq!(comparison[0].1, 5.0);
}

#[test]
fn trouble_override_leaves_generic_deletions_unchanged_in_list_and_unit() {
    let mut context = test_context();
    context
        .rules_mut()
        .trigger_action_map
        .insert("delete".to_owned(), "delete".to_owned());
    let mut card = test_card();
    card.events = vec![
        test_event("select_delete", None),
        test_event("trouble_delete", None),
    ];
    card.abilities = vec![test_ability("delete", 3.0)];
    let mut row = test_request(card, 0);
    let list = row.score(&context, ScoreTarget::List(&mut [])).unwrap();
    assert_eq!(list.result.total_increase, 6.0);
    assert!(list.provided_actions.is_empty());
    row.self_bonus_custom = serde_json::from_str(r#"{"trouble_delete":0}"#).unwrap();
    let mut comparison = [(0, 0.0)];
    let list = row
        .score(&context, ScoreTarget::List(&mut comparison))
        .unwrap();
    let full = calculate_card(row, &context).unwrap();
    assert_eq!(full.provided_actions.get("trouble_delete"), Some(&0.0));
    assert_eq!(full.provided_actions.get("delete"), Some(&2.0));
    assert_eq!(full.result.total_increase, 6.0);
    assert_eq!(list.result.total_increase, full.result.total_increase);
    assert_eq!(comparison[0].1, full.result.total_increase);
}

#[test]
fn item_override_controls_parameter_delete_and_acquisition_without_double_counting() {
    let mut context = test_context();
    context.action_counts.insert("sp_lesson_da".into(), 3.0);
    context
        .rules_mut()
        .trigger_action_map
        .insert("da_sp_lesson_end".into(), "sp_lesson_da".into());
    context
        .rules_mut()
        .trigger_action_map
        .insert("delete_count".into(), "delete".into());
    context
        .rules_mut()
        .p_item_body_action_map
        .insert("select_delete".into(), vec!["delete".into()]);
    context.rules_mut().p_item_body_action_map.insert(
        "select_skill_card_r_acquire".into(),
        vec!["skill_acquire".into()],
    );
    context
        .rules_mut()
        .linked_action_groups
        .push(vec!["skill_acquire".into(), "m_skill_acquire".into()]);
    let mut card = test_card();
    card.abilities.push(test_ability("delete_count", 20.0));
    let mut item = test_p_item(
        Some(PItemBoostInput {
            trigger_key: "da_sp_lesson_end".into(),
            parameter_type: "dance".into(),
            value: 35.0,
            max_count: Some(2.0),
        }),
        vec!["delete"],
    );
    item.effect = Some(Rc::new(serde_json::json!({
        "trigger": {"key":"param_sp_lesson_end","param":"dance"},
        "body":[{"key":"select_delete"},{"key":"select_skill_card_r_acquire"}],
        "limit":{"key":"per_produce","count":2}
    })));
    card.p_item = Some(item);
    let mut request = test_request(card, 1);
    request
        .self_bonus_custom
        .insert("m_skill_acquire".into(), 2.0);
    for count in [2.0, 1.0, 0.0, 2.0] {
        request
            .p_item_count_custom
            .insert("sp_lesson_da".into(), count);
        let result = score_card(
            &request.card,
            1,
            &request.extra_event_counts,
            &request.self_bonus_custom,
            &request.p_item_count_custom,
            &context,
            ScoreTarget::WithActions,
        )
        .unwrap();
        assert_eq!(result.provided_actions["delete"], count);
        assert_eq!(result.provided_actions["skill_acquire"], count);
        assert_eq!(result.provided_actions["m_skill_acquire"], count);
        assert_eq!(result.result.total_increase, 55.0 * count);
    }
}

#[test]
fn comparison_omits_details_but_retains_limits_item_and_rounding() {
    let mut context = test_context();
    context.action_counts.insert("lesson".to_owned(), 3.0);
    context
        .rules_mut()
        .trigger_action_map
        .insert("end".to_owned(), "lesson".to_owned());
    let mut card = test_card();
    let mut ability = test_ability("end", 2.5);
    ability.max_count = Some(2.0);
    ability.values.push(Some(1.5));
    let mut event = test_ability("", 10.0);
    event.flags |= AbilityInput::EVENT_BOOST;
    card.events.push(test_event("param_boost", Some(19.0)));
    card.abilities = vec![ability, event];
    card.p_item = Some(test_p_item(
        Some(PItemBoostInput {
            trigger_key: "end".to_owned(),
            parameter_type: "vocal".to_owned(),
            value: 5.0,
            max_count: Some(1.0),
        }),
        Vec::new(),
    ));
    let row = test_request(card, 1);
    let mut others = [(0, 0.0), (3, 0.0)];
    let totals = row
        .score(&context, ScoreTarget::TotalsOnly(&mut others))
        .unwrap()
        .result;
    let full = row
        .score(&context, ScoreTarget::List(&mut []))
        .unwrap()
        .result;
    assert_eq!(others, [(0, 30.0), (3, 30.0)]);
    assert_eq!(totals.total_increase, 28.0);
    assert_eq!(totals.total_increase, full.total_increase);
    assert!(
        totals.all_ability_details.is_empty()
            && totals.ability_boosts.is_empty()
            && totals.auto_counts.is_empty()
    );
    assert_eq!(full.all_ability_details.len(), 2);
    assert_eq!(full.auto_counts["lesson"], 3.0);
}
