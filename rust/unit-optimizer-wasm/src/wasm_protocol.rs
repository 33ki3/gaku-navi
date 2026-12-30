//! WASMで使う入出力領域を管理し、JSONを読み書きする

use std::alloc::{alloc as rust_alloc, dealloc as rust_dealloc, Layout};
use std::ptr;

// 出力は全処理で共有するため、次の応答で上書きされる前に読み取る
static mut BINARY_OUTPUT: Vec<u8> = Vec::new();

/// JavaScriptから要求のバイト列を書き込む領域を確保する
///
/// # Safety
/// 戻り値が0なら確保失敗。成功時は呼び出し元が使用後に同じサイズで `binary_dealloc` に渡す
#[no_mangle]
pub extern "C" fn binary_alloc(size: usize) -> usize {
    let layout = Layout::from_size_align(size.max(1), 1).expect("valid byte allocation layout");
    unsafe { rust_alloc(layout) as usize }
}

/// 要求の読み取りが終わった入力領域を解放する
///
/// # Safety
/// 未解放の `binary_alloc` の戻り値と、確保時と同じバイト数を指定すること
#[no_mangle]
pub unsafe extern "C" fn binary_dealloc(pointer: usize, size: usize) {
    let layout = Layout::from_size_align(size.max(1), 1).expect("valid byte allocation layout");
    unsafe { rust_dealloc(pointer as *mut u8, layout) };
}

/// バイト列の長さを検査し、入力領域を借用している間に必要なデータを読み取る
///
/// # Safety
/// 呼び出し元が確保した領域を、読み取りが終わるまで解放・変更しないこと
pub(crate) unsafe fn read_request<T: serde::de::DeserializeOwned>(
    pointer: usize,
    len: usize,
) -> Option<serde_json::Result<T>> {
    if pointer == 0 || len == 0 || len > 32 * 1024 * 1024 {
        return None;
    }
    let input = unsafe { std::slice::from_raw_parts(pointer as *const u8, len) };
    Some(serde_json::from_slice(input))
}

/// 直近の応答を置き換える。出力の変換に失敗した場合は0を返す
pub(crate) fn write_response(value: &impl serde::Serialize, status: u32) -> u32 {
    let Ok(output) = serde_json::to_vec(value) else {
        return 0;
    };
    unsafe { *ptr::addr_of_mut!(BINARY_OUTPUT) = output };
    status
}

/// 直近の応答の先頭アドレスを返す。次の応答を書き込むまで有効
#[no_mangle]
pub extern "C" fn binary_output_ptr() -> usize {
    unsafe { (*ptr::addr_of!(BINARY_OUTPUT)).as_ptr() as usize }
}

/// `binary_output_ptr` から読み取れる応答のバイト数を返す
#[no_mangle]
pub extern "C" fn binary_output_len() -> usize {
    unsafe { (*ptr::addr_of!(BINARY_OUTPUT)).len() }
}
