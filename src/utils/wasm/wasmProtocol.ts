/** TypeScriptとRust/WASMの入出力形式をそろえる共通処理 */

const encoder = new TextEncoder()
const decoder = new TextDecoder()

/**
 * JSONメッセージをUTF-8に変換し、WASMの線形メモリへ渡すバイト列を作る
 *
 * @param value - WASMへ送るJSON値
 * @returns UTF-8で符号化したJSON
 * @throws JSON.stringifyで表現できない値が渡された場合
 */
export function encodeWasmMessage(value: unknown): Uint8Array<ArrayBuffer> {
  const json = JSON.stringify(value)
  if (json === undefined) throw new Error('WASM input is not JSON-serializable')
  return encoder.encode(json)
}

/**
 * Rustから返されたUTF-8のJSONメッセージを値へ戻す
 *
 * @param bytes - WASMメモリ上のJSONバイト列
 * @returns JSONとして復号した値
 * @throws 復号後の文字列がJSONとして不正な場合
 */
export function decodeWasmMessage(bytes: Uint8Array): unknown {
  return JSON.parse(decoder.decode(bytes)) as unknown
}
