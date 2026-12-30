//! カード採点と編成探索のJSONをTypeScriptと受け渡す

use wasm_protocol::{read_request, write_response};

const MAX_ACTIONS: usize = 64;
const MAX_CANDIDATES: usize = 512;
const UNIT_SIZE: usize = 6;

mod action_id;
mod branch_bound;
mod candidate_selection;
mod card_scoring;
mod optimizer;
mod wasm_protocol;

/// 編成要求の読み込みや計算に失敗したときのJSON応答
#[derive(serde::Serialize)]
struct ErrorResponse {
    /// TypeScript側で計算エラーを報告するための理由
    error: String,
}

/// 一括採点したカードの点数・内訳・提供アクションを入力順に出力する
///
/// # Safety
/// `input_pointer..input_pointer + input_len` が読み取り可能なメモリ領域であること
///
/// # 戻り値
/// 成功時は1、入力不正・採点失敗・応答の変換失敗時は0
#[no_mangle]
pub unsafe extern "C" fn run_card_scoring_binary(input_pointer: usize, input_len: usize) -> u32 {
    let Some(Ok(request)) = (unsafe { read_request(input_pointer, input_len) }) else {
        return 0;
    };
    let Ok(results) = card_scoring::calculate_batch(request) else {
        return 0;
    };
    write_response(&results, 1)
}

/// 一覧の合計点または指定カードの内訳を入力順に返す
///
/// # Safety
/// `input_pointer..input_pointer + input_len` は呼び出し中に読み取り可能であること
///
/// # 戻り値
/// 成功時は1、入力・採点・出力の失敗時は0
#[no_mangle]
pub unsafe extern "C" fn run_card_list_binary(input_pointer: usize, input_len: usize) -> u32 {
    let Some(Ok(request)) = (unsafe { read_request(input_pointer, input_len) }) else {
        return 0;
    };
    let Some(result) = card_scoring::list::score(request) else {
        return 0;
    };
    write_response(&result, 1)
}

/// Pアイテム・イベント・カード情報から提供アクション回数を計算する
///
/// # Safety
/// `input_pointer..input_pointer + input_len` が読み取り可能なメモリ領域であること
///
/// # 戻り値
/// 成功時は1、入力不正や応答の変換失敗時は0
#[no_mangle]
pub unsafe extern "C" fn run_provided_actions_binary(
    input_pointer: usize,
    input_len: usize,
) -> u32 {
    let Some(Ok(request)) = (unsafe { read_request(input_pointer, input_len) }) else {
        return 0;
    };
    let result = card_scoring::calculate_provided_actions(request);
    write_response(&result, 1)
}

/// Pアイテムの発動回数と本文が提供するアクション回数を計算する
///
/// # Safety
/// `input_pointer..input_pointer + input_len` が読み取り可能なメモリ領域であること
///
/// # 戻り値
/// 成功時は1、入力不正や応答の変換失敗時は0
#[no_mangle]
pub unsafe extern "C" fn run_p_item_effect_binary(input_pointer: usize, input_len: usize) -> u32 {
    let Some(Ok(request)) = (unsafe { read_request(input_pointer, input_len) }) else {
        return 0;
    };
    let result = card_scoring::calculate_p_item_effect(request);
    write_response(&result, 1)
}

/// カードマスタと設定を一括で受け取り、候補作成から最終評価まで実行する
///
/// # Safety
/// `input_pointer..input_pointer + input_len` が読み取り可能なメモリ領域であること
///
/// # 戻り値
/// 成功時は1、要求の読み込みや計算に失敗して理由をJSONで返す場合は2、入力領域の不備や応答の変換失敗時は0
#[no_mangle]
pub unsafe extern "C" fn run_full_unit_optimizer_binary(
    input_pointer: usize,
    input_len: usize,
) -> u32 {
    let Some(request) = (unsafe { read_request(input_pointer, input_len) }) else {
        return 0;
    };
    match request
        .map_err(|error| format!("Invalid optimizer request: {error}"))
        .and_then(optimizer::run_optimizer)
    {
        Ok(result) => write_response(&result, 1),
        Err(error) => write_response(&ErrorResponse { error }, 2),
    }
}
