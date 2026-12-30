//! 手動編成と探索結果を共通の編成採点へ渡し、表示用のメンバーと内訳を組み立てる

use super::*;
use crate::card_scoring::AbilityInput;

/// UIで指定された編成を候補探索せずに採点する
pub(super) fn evaluate_manual_unit(
    request: &OptimizerRequest,
    card_names: &[String],
    rental_name: Option<&str>,
) -> Result<OptimizerResponse, String> {
    // 画面で指定した順序を保ち、マスタに見つからないカードは読み飛ばす
    let mut members = Vec::with_capacity(card_names.len());
    for card_name in card_names {
        let Some(card) = request.cards.iter().find(|card| card.name == *card_name) else {
            continue;
        };
        let is_rental = rental_name == Some(card_name.as_str());
        let uncap = if request.use_fixed_uncap || is_rental {
            request.four_uncap
        } else {
            request
                .card_uncaps
                .get(card_name)
                .copied()
                .unwrap_or(request.default_uncap)
        };
        members.push(candidates::score_candidate(request, card, uncap)?);
    }
    if members.is_empty() {
        return Ok(OptimizerResponse {
            result: None,
            stats: OptimizerStats {
                complete: true,
                ..OptimizerStats::default()
            },
        });
    }
    Ok(OptimizerResponse {
        result: Some(score_unit(request, &members, rental_name)),
        stats: OptimizerStats {
            complete: true,
            ..OptimizerStats::default()
        },
    })
}

/// 手動編成と探索結果の採点済み候補から、編成全体の合計点とカードごとの内訳を作る
pub(super) fn score_unit(
    request: &OptimizerRequest,
    members: &[Candidate],
    rental_name: Option<&str>,
) -> OptimizerUnitResult {
    // 単体点と割合を先に合計し、同じ提供回数を各カードのシナジー計算で参照する
    let mut total_provided = HashMap::<&str, f64>::new();
    let mut support_score = [0.0; 3];
    let mut support_percent = [0.0; 3];
    for member in members {
        for (action, count) in &member.provided_actions {
            *total_provided.entry(action).or_default() += count;
        }
        support_score[member.param_index] += member.base_score_without_param_bonus;
        support_percent[member.param_index] += member.result.param_bonus_percent;
    }

    // 単体採点で使った回数を引いた後の上限まで、他メンバーによる追加発動を反映する
    let member_results = members
        .iter()
        .map(|member| {
            let mut support_synergy = 0.0;
            let mut detail = HashMap::new();
            for ability in &member.synergy_abilities {
                let action = ability.action_id;
                let provided = total_provided.get(action).copied().unwrap_or(0.0)
                    - member.provided_actions.get(action).copied().unwrap_or(0.0);
                let extra = match ability.max_count {
                    Some(limit) => provided.min(limit - ability.used_count),
                    None => provided,
                };
                if extra > 0.0 {
                    *detail.entry(ability.trigger_key.to_owned()).or_insert(0.0) += extra;
                    support_synergy += (ability.parsed_value * extra).floor();
                }
            }
            support_score[member.param_index] += support_synergy;
            // 表示用の3属性の内訳は、選ばれたメンバーだけに用意する
            let mut percent = [0.0; 3];
            percent[member.param_index] = member.result.param_bonus_percent;
            let [vocal, dance, visual] = percent;
            OptimizerUnitMember {
                card_name: member.card.name.clone(),
                uncap: member.uncap,
                is_rental: rental_name == Some(member.card.name.as_str()),
                result: member.result.clone(),
                support_synergy,
                support_synergy_detail: detail,
                synergy_providers: synergy_providers(request, members, member),
                param_bonus_percent: ParameterValues {
                    vocal,
                    dance,
                    visual,
                },
            }
        })
        .collect();

    // カード由来と外部設定の割合を合算してから、各パラメータ行へ適用する
    let total_param_bonus_percent = ParameterValues {
        vocal: support_percent[0] + request.outside_param_bonus_percent.vocal,
        dance: support_percent[1] + request.outside_param_bonus_percent.dance,
        visual: support_percent[2] + request.outside_param_bonus_percent.visual,
    };
    let mut parameter_bonus = [0.0; 3];
    for row in &request.score_context.parameter_bonus_rows {
        parameter_bonus[0] += (row.vocal * total_param_bonus_percent.vocal
            / request.score_context.percent_divisor)
            .floor();
        parameter_bonus[1] += (row.dance * total_param_bonus_percent.dance
            / request.score_context.percent_divisor)
            .floor();
        parameter_bonus[2] += (row.visual * total_param_bonus_percent.visual
            / request.score_context.percent_divisor)
            .floor();
    }
    support_score[0] += parameter_bonus[0];
    support_score[1] += parameter_bonus[1];
    support_score[2] += parameter_bonus[2];

    let scores = [
        request.non_support_params.vocal + support_score[0],
        request.non_support_params.dance + support_score[1],
        request.non_support_params.visual + support_score[2],
    ];
    // 上限が設定されている場合は、各パラメータへ個別に適用して合計する
    let total_score = request
        .param_cap
        .map(|cap| scores.into_iter().map(|score| score.min(cap)).sum())
        .unwrap_or_else(|| scores.into_iter().sum());

    OptimizerUnitResult {
        members: member_results,
        total_score,
        total_param_bonus_percent,
        parameter_bonus: ParameterValues {
            vocal: parameter_bonus[0],
            dance: parameter_bonus[1],
            visual: parameter_bonus[2],
        },
        parameter_bonus_base: request.parameter_bonus_base,
        outside_param_bonus_percent: request.outside_param_bonus_percent,
    }
}

/// 表示対象の能力に対応する提供元を、メンバー順、同じ提供元の中ではアクションの定義順に並べる
fn synergy_providers(
    request: &OptimizerRequest,
    members: &[Candidate],
    member: &Candidate,
) -> Vec<SynergyProvider> {
    let required = member
        .card
        .abilities
        .iter()
        .filter(|ability| !ability.has(AbilityInput::SKIP | AbilityInput::PERCENTAGE))
        .filter_map(|ability| {
            request
                .score_context
                .rules
                .trigger_action_map
                .get(&ability.trigger_key)
        })
        .filter(|id| !matches!(id.as_str(), "nothing" | "undefined"))
        .collect::<Vec<_>>();
    let actions = request
        .score_context
        .rules
        .action_ids
        .iter()
        .filter(|id| required.contains(id))
        .collect::<Vec<_>>();
    let mut providers = Vec::new();
    for provider in members {
        if provider.card.name == member.card.name {
            continue;
        }
        for &id in &actions {
            if let Some(&count) = provider.provided_actions.get(id) {
                providers.push(SynergyProvider {
                    provider_name: provider.card.name.clone(),
                    action_id: id.clone(),
                    count,
                });
            }
        }
    }
    providers
}

#[cfg(test)]
mod tests;
