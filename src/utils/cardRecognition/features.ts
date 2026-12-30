/** 詳細画面の見本と一覧の枠を同じ座標で標本化する。生成時と Worker で同じ式を使う */
import type { CardRegion, RecognitionCard } from '../../types/cardRecognition'

/** 形式と標本化の仕様が変わるときに更新する識別子 */
export const modelVersion = 0x47534305
export const MODEL_HEADER_BYTES = 18

/**
 * 特徴の部分的な読み込みや破損を検出する
 *
 * @param bytes 検査するバイト列
 * @returns 生成時と読み込み時に比較する符号なし32ビットの値
 */
export function featureChecksum(bytes: Uint8Array): number {
  let hash = 2166136261
  for (let i = 0; i < bytes.length; i++) hash = Math.imul(hash ^ bytes[i], 16777619)
  return hash >>> 0
}

/** 一覧で位置が確定したカードは小さな色差を残す8段階で表す */
export const LEVELS = [-13, -7, -3, -1, 1, 3, 7, 13] as const

/** 輝度8×4、色差2種を各4×4 */
export const FEATURE_COUNT = 64

/**
 * 最初の見本は同じ色成分の真上の値、次からは直前の見本の同じ位置との差を記録する
 *
 * @param row 現在の見本の量子化済みの値
 * @param previous 同じカードの直前の見本。最初の見本ではundefined
 * @param i 差分を求める成分の添字
 * @returns 差分の基準値。参照できる成分がなければ0
 */
export function featurePrediction(row: ArrayLike<number>, previous: ArrayLike<number> | undefined, i: number): number {
  if (previous) return previous[i]
  const stride = i < 32 ? 8 : 4
  return (i < 32 ? i : i % 16) < stride ? 0 : row[i - stride]
}

/**
 * 差分と復元後の値を同じビット幅の符号付き整数に揃える
 *
 * @param value 差分または復元途中の値
 * @param bits 見本の量子化に割り当てたビット数
 * @returns 指定したビット幅で表した符号付き整数
 */
export function wrapFeature(value: number, bits: number): number {
  const shift = 32 - bits
  return (value << shift) >> shift
}

/**
 * 表の添字をカードIDとして使うため、名前・レアリティ・属性の順序も照合する
 *
 * @param cards 特徴表に対応するカードの配列
 * @returns カードの内容と並び順を照合する識別値
 */
export function cardOrderHash(cards: RecognitionCard[]): number {
  const identities = cards.map(({ name, rarity, type }) => [name, rarity, type])
  return featureChecksum(new TextEncoder().encode(JSON.stringify(identities)))
}

/**
 * コサイン類似度を内積で求められるよう、長さを揃える
 *
 * @param values 上書きして正規化する成分の配列
 * @returns 長さを1に揃えた入力配列。全成分が0ならそのまま返す
 */
export function normalizeFeature(values: Float32Array): Float32Array {
  let sum = 0
  for (let i = 0; i < values.length; i++) sum += values[i] * values[i]
  if (sum > 0) {
    const factor = 1 / Math.sqrt(sum)
    for (let i = 0; i < values.length; i++) values[i] *= factor
  }
  return values
}

/** 絵柄の比較範囲。枠から外れる標本と、Lvや凸数に重なる標本は両方の特徴から除く */
export interface FeatureArea {
  scale: number
  dx: number
  dy: number
  cells: number[]
  lights: number
}

/**
 * 全体で判別できないときだけ、絵の位置と拡大率を変えて共通部分を探す
 *
 * @returns 倍率と位置ごとに比較可能な標本を順に返すジェネレーター
 */
export function* partialAreas(): Generator<FeatureArea> {
  // 倍率、横・縦の刻み、左右・上下それぞれの最大移動数。わずかな拡大のときは中心付近を細かく調べる
  const ranges = [
    [0.82, 0.05, 0.08, 2, 1],
    [1, 0.05, 0.08, 3, 1],
    [1.16, 0.025, 0.025, 2, 2],
    [1.34, 0.05, 0.05, 2, 2],
  ]
  for (const [scale, stepX, stepY, maxX, maxY] of ranges) {
    for (let x = -maxX; x <= maxX; x++) {
      for (let y = -maxY; y <= maxY; y++) {
        if (scale === 1 && !x && !y) continue
        const dx = x * stepX
        const dy = y * stepY
        const cells: number[] = []
        for (let i = 0; i < 32; i++) {
          const cx = 0.5 + dx + ((i % 8) - 3.5) * scale * (0.852 / 8)
          const cy = 0.3835 + dy + ((i >> 3) - 1.5) * scale * (0.439 / 4)
          if (cx > 0.05 && cx < 0.95 && cy > 0.115 && cy < 0.66) cells.push(i)
        }
        const lights = cells.length
        // 横に並ぶ2セルが両方見えている組だけ色差も使う
        for (let i = 1; i < lights; i++) {
          const v = cells[i]
          if (v & 1 && cells[i - 1] === v - 1) cells.push(32 + (v >> 1), 48 + (v >> 1))
        }
        yield { scale, dx, dy, cells, lights }
      }
    }
  }
}

/**
 * 位置を変えて読み直すときだけ、1枠で座標・集計用の配列を使い回す
 *
 * @returns 標本の座標、行の集計値、計算結果を保持する作業領域
 */
export function createFeatureBuffer() {
  return { xs: new Int32Array(48), lines: new Int32Array(32), result: new Float32Array(FEATURE_COUNT) }
}

/**
 * タイトル、属性、レベル、凸マークの重ならない絵柄を使う。部分照合でも隣の枠は読まない
 *
 * @param image 対象の絵柄を含む画素
 * @param region 絵柄を読み取る枠の位置と大きさ
 * @param area 位置と倍率を調整した比較範囲。省略時は標準の範囲を使う
 * @param buffer 同じ枠で再利用する作業領域。次の呼び出しで結果を上書きする
 * @returns 輝度と色差を正規化した64成分の配列
 */
export function extractFeature(
  image: ImageData,
  region: CardRegion,
  area?: FeatureArea,
  buffer = createFeatureBuffer(),
): Float32Array {
  const { x, y, width, height } = region
  const { data, width: stride } = image
  const { xs, lines, result } = buffer
  result.fill(0)
  // 同じ列の横座標を32回計算せず、最初にまとめる
  for (let i = 0; i < 48; i++) {
    const t = 0.074 + ((i + 0.5) * 0.852) / 48
    const u = area ? Math.max(0.027, Math.min(0.973, 0.5 + area.dx + (t - 0.5) * area.scale)) : t
    xs[i] = Math.floor(x + width * u)
  }
  for (let i = 0; i < 32; i++) {
    const t = 0.164 + ((i + 0.5) * 0.439) / 32
    const v = area ? Math.max(0.095, Math.min(0.685, 0.3835 + area.dy + (t - 0.3835) * area.scale)) : t
    lines[i] = Math.floor(y + height * v) * stride
  }
  let mean = 0
  const lights = area?.lights ?? 32
  for (let k = 0; k < lights; k++) {
    const cell = area ? area.cells[k] : k
    let r = 0
    let g = 0
    let b = 0
    const start = (cell % 8) * 6
    for (let j = 0; j < 8; j++) {
      const line = lines[(cell >> 3) * 8 + j]
      for (let i = start; i < start + 6; i++) {
        const offset = (line + xs[i]) * 4
        r += data[offset]
        g += data[offset + 1]
        b += data[offset + 2]
      }
    }
    const value = (r + g + b) / 3
    result[cell] = value
    result[32 + (cell >> 1)] += (r - b) * 0.48
    result[48 + (cell >> 1)] += (g - (r + b) / 2) * 0.48
    mean += value
  }
  // 白い読み込み画面や平坦な背景を、圧縮ノイズだけで候補にしない
  let energy = 0
  for (let k = 0; k < lights; k++) {
    const cell = area ? area.cells[k] : k
    result[cell] -= mean / lights
    energy += result[cell] ** 2
  }
  if (energy < lights * (48 * 4) ** 2) return result.fill(0)
  // 部分照合では比較する色差の組だけを使って正規化する
  if (area) {
    for (let k = lights; k < area.cells.length; k++) energy += result[area.cells[k]] ** 2
    const factor = 1 / Math.sqrt(energy)
    for (const cell of area.cells) result[cell] *= factor
    return result
  }
  return normalizeFeature(result)
}
