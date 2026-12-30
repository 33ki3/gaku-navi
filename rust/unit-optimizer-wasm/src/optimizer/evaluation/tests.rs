//! 手動編成と探索後の採点で共有する、提供元の表示順と追加発動回数・割合加点・上限を検証する

use super::*;
use serde_json::json;

#[test]
fn evaluates_provider_synergy_parameter_bonus_and_cap() {
    // 単体採点で1回発動済みの能力に、ほかのカードが3回分のアクションを提供する
    let counts = json!({"vocal":0,"dance":0,"visual":0});
    let request: OptimizerRequest = serde_json::from_value(json!({
        "cards": [
            ["provider", "vocal", "", "", null, [], [], null],
            ["receiver", "dance", "", "", null, [
                ["test", [null, 2.5], "lesson_end", null, 2, 0]
            ], [], null]
        ],
        "settings": {
            "allowedTypes": [], "spConstraint": counts, "typeCountMin": counts,
            "typeCountMax": counts, "lockedCards": []
        },
        "scoreContext": {
            "rules":{"actionIds":["lesson"],"triggerActionMap": {"lesson_end": "lesson"}}, "actionCounts": {"lesson": 1},
            "parameterBonusRows": [{"vocal": 11, "dance": 20, "visual": 0}]
        },
        "outsideParamBonusPercent": {"vocal": 5, "dance": 0, "visual": 0},
        "parameterBonusBase": {"vocal": 100, "dance": 100, "visual": 100},
        "nonSupportParams": {"vocal": 90, "dance": 80, "visual": 0},
        "paramCap": 100, "defaultUncap": 0, "fourUncap": 4, "notOwnedUncap": -1, "unitSize": 6
    })).unwrap();
    let mut provider = candidates::score_candidate(&request, &request.cards[0], 4).unwrap();
    provider.base_score_without_param_bonus = 10.0;
    provider.result.param_bonus_percent = 5.0;
    provider.provided_actions.insert("lesson".into(), 3.0);
    let mut receiver = candidates::score_candidate(&request, &request.cards[1], 4).unwrap();
    receiver.base_score_without_param_bonus = 20.0;

    // 2回の上限まで残り1回だけ加点され、両属性ともパラメータ上限で止まる
    let result = score_unit(&request, &[provider, receiver], Some("provider"));
    assert_eq!(result.members[1].support_synergy, 2.0);
    assert_eq!(result.members[1].support_synergy_detail["lesson_end"], 1.0);
    assert_eq!(result.members[1].synergy_providers.len(), 1);
    assert_eq!(
        result.members[1].synergy_providers[0].provider_name,
        "provider"
    );
    assert_eq!(result.parameter_bonus.vocal, 1.0);
    assert_eq!(result.parameter_bonus.dance, 0.0);
    assert_eq!(result.total_score, 200.0);
}
