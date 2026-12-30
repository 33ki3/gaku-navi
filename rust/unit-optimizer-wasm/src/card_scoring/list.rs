//! 一覧用にカードマスタを保持し、一覧の合計点と指定カードの内訳を同じ条件で採点する

use super::{
    score_card, CardCalculationResult, CardCountCustomInput, CardInput, CardScoreContext,
    ScoreTarget,
};
use serde::{Deserialize, Serialize};
use std::cell::RefCell;

/// 先頭2項目はマスタの位置と凸数。調整したカードだけ3項目目を受け取り、全行に空の回数表を持たせない
#[derive(Deserialize)]
struct ListEntry(
    usize,
    i32,
    #[serde(default)] Option<Box<CardCountCustomInput>>,
);

#[derive(Deserialize)]
pub(crate) struct ListRequest {
    /// マスタを入れ替えるときだけ、インデックス順に全カードを受け取る
    catalog: Option<Vec<CardInput>>,
    /// カード本体の代わりにマスタの位置を指定する。凸数と回数調整は要求ごとに変わる
    cards: Vec<ListEntry>,
    /// 凸別の比較時だけ指定する。各カードの合計点をこの順で返し、表示中の一覧の内訳は変更しない
    uncaps: Option<Vec<i32>>,
    /// 選択したカードの内訳または一括計算の内訳を返す場合だけ指定する
    #[serde(default)]
    details: bool,
    /// 登録済みのマスタとは独立して一覧ごとに指定する採点条件
    context: Option<CardScoreContext>,
}

/// 計算後の内訳は保存せず、呼び出し元が必要な情報だけを返す
#[derive(Serialize)]
#[serde(untagged)]
pub(crate) enum ListOutput {
    Totals(Vec<f64>),
    Details(Vec<CardCalculationResult>),
}

#[derive(Default)]
struct CardList {
    catalog: Vec<CardInput>,
    context: Option<CardScoreContext>,
}

thread_local! {
    static LIST: RefCell<CardList> = RefCell::new(CardList::default());
}

pub(crate) fn score(request: ListRequest) -> Option<ListOutput> {
    LIST.with_borrow_mut(|saved| {
        let catalog = request.catalog.as_deref().unwrap_or(&saved.catalog);
        let context = request.context.as_ref().or(saved.context.as_ref())?;
        // 凸別の比較では最後の凸数だけを本採点に使い、手前の凸数も同じループで集計する
        let (last, mut comparison) = match request.uncaps.filter(|_| !request.details) {
            Some(levels) => {
                let (&last, others) = levels.split_last()?;
                (
                    Some(last),
                    others.iter().map(|&level| (level, 0.0)).collect::<Vec<_>>(),
                )
            }
            None => (None, Vec::new()),
        };
        let mut output = if request.details {
            ListOutput::Details(Vec::with_capacity(request.cards.len()))
        } else {
            ListOutput::Totals(Vec::with_capacity(
                request.cards.len() * (comparison.len() + 1),
            ))
        };
        let empty = CardCountCustomInput::default();
        let extra = Default::default();
        for ListEntry(index, uncap, custom) in request.cards {
            let custom = custom.as_deref().unwrap_or(&empty);
            let target = if request.details {
                ScoreTarget::List(&mut [])
            } else {
                ScoreTarget::TotalsOnly(&mut comparison)
            };
            let scored = score_card(
                catalog.get(index)?,
                last.unwrap_or(uncap),
                &extra,
                &custom.self_trigger,
                &custom.p_item_count,
                context,
                target,
            )
            .ok()?;
            match &mut output {
                ListOutput::Details(results) => results.push(scored.result),
                ListOutput::Totals(totals) => {
                    totals.extend(comparison.iter().map(|(_, total)| total));
                    totals.push(scored.result.total_increase);
                }
            }
        }

        // 途中で不正な入力が見つかった場合に、前のマスタを壊さない
        if let Some(cards) = request.catalog {
            saved.catalog = cards;
        }
        if request.context.is_some() {
            saved.context = request.context;
        }
        Some(output)
    })
}
