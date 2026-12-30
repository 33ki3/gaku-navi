/** 一覧の白い余白とカードの細い縁を使い、列数や端末固有の座標に依存せず枠を求める */
import * as constant from '../../constant/common.ts'
import type { CardRegion } from '../../types/cardRecognition'

/**
 * 全画面の濃淡画像を複製せず、境界の検査に必要な画素だけ読む
 *
 * @param pixels 画像のRGBA画素列
 * @param p 先頭からの画素位置
 * @returns 緑を重くした簡易輝度
 */
function light(pixels: Uint8ClampedArray, p: number) {
  const i = p * 4
  return (pixels[i] + 2 * pixels[i + 1] + pixels[i + 2]) >> 2
}

/**
 * 縁の内側から明るい余白に切り替わる位置を下辺の候補にする
 *
 * @param pixels 画像のRGBA画素列
 * @param p 検査する画素の位置
 * @param offset 上側の比較点までの画素数
 * @returns 明るさと上下の輝度差が条件を満たせばtrue
 */
function isBottom(pixels: Uint8ClampedArray, p: number, offset: number) {
  const value = light(pixels, p)
  return value >= 175 && value - light(pixels, p - offset) > 42
}

/**
 * 下辺は2点の途切れまで許容するため、連続する3点を調べる
 *
 * @param data 画像のRGBA画素列
 * @param end 検査する区間の右端
 * @param offset 上側の比較点までの画素数
 * @param step 横方向の標本間隔
 * @returns 3点とも下辺の条件を満たさなければtrue
 */
function hasGap(data: Uint8ClampedArray, end: number, offset: number, step: number) {
  return !isBottom(data, end, offset) && !isBottom(data, end - step, offset) && !isBottom(data, end - 2 * step, offset)
}

/**
 * 同じ縁が数ピクセル続くときは、最も外側の境界を使う
 *
 * @param data 画像のRGBA画素列
 * @param offset 探索範囲の基準となる画素位置
 * @param start 探索開始座標
 * @param end 探索終了座標
 * @param inward 枠の内側へ1点移動するときの符号付きの画素数
 * @param step 辺に沿って1点移動するときの画素数
 * @param span 検査する辺の長さ
 * @returns 枠の内側の座標。縁が見つからなければ-1
 */
function edge(
  data: Uint8ClampedArray,
  offset: number,
  start: number,
  end: number,
  inward: number,
  step: number,
  span: number,
): number {
  const direction = Math.sign(end - start) || 1
  const jump = Math.abs(inward)
  for (let pos = start; pos * direction <= end * direction; pos += direction) {
    let count = 0
    for (let k = 0; k < constant.CARD_EDGE_SAMPLES; k++) {
      const at = offset + pos * jump + Math.floor(((k + 0.5) * span) / constant.CARD_EDGE_SAMPLES) * step
      const outside = Math.min(light(data, at - inward), light(data, at - 2 * inward))
      if (
        outside > 172 &&
        outside - Math.min(light(data, at), light(data, at + inward), light(data, at + 2 * inward)) > 37
      ) {
        if (++count >= constant.CARD_EDGE_MIN_MATCHES) return pos + Math.sign(inward)
      } else if (count + constant.CARD_EDGE_SAMPLES - k - 1 < constant.CARD_EDGE_MIN_MATCHES) break
    }
  }
  return -1
}

/**
 * 下辺の候補を起点に左右と上の縁を探し、カード全体が見えるか確かめる
 *
 * @param data 画像のRGBA画素列
 * @param width 画像全体の幅
 * @param left 下辺の左端
 * @param right 下辺の右端の次の座標
 * @param bottom 下辺の下にある余白の開始位置
 * @returns 確認できたカード枠。上端が隠れるなどして範囲が決まらなければnull
 */
function locate(
  data: Uint8ClampedArray,
  width: number,
  left: number,
  right: number,
  bottom: number,
): CardRegion | null {
  const length = right - left
  const y = bottom - Math.floor(length * 0.4)
  // NEW表示で下辺の左側が欠けても、両側の白い余白から横幅を復元する
  if (y < 2) return null
  const depth = Math.floor(length * 0.25)
  let x = edge(data, y * width, left + 1, Math.max(2, left - Math.ceil(length * 0.32)), 1, width, depth)
  let last = edge(data, y * width, right - 1, Math.min(width - 3, right + Math.ceil(length * 0.23)), -1, width, depth)
  if (x < 0 && last < 0) return null
  // 片側だけ枠線が薄いときは下辺の端を使い、上辺が同じ幅に収まるか後で確認する
  if (x < 0) x = left
  if (last < 0) last = right - 1
  if (last - x < length * 0.94) return null
  const w = last - x + 1
  const top = Math.round(bottom - w / constant.CARD_FRAME_RATIO)
  const tolerance = Math.max(4, Math.round(w * 0.017))
  if (top < 2) return null
  // 上辺が隠れたスクロール途中の行は切り出さない
  const first = edge(data, x + Math.floor(0.26 * w), Math.max(2, top - tolerance), top + tolerance, width, 1, w * 0.54)
  if (first < 0) return null
  // 隣の列まで含んだ場合、縦横比に合う下辺の長さで余白を除く
  const height = bottom - first
  const expected = height * constant.CARD_FRAME_RATIO
  if (w > expected * 1.02 && Math.abs(length - expected) < length * 0.028)
    return { x: left, y: first, width: length, height }
  return { x, y: first, width: w, height }
}

/**
 * 「詳細を見る」の横長の橙色ボタンがあるときは、ボーナスや絞り込みの操作領域を除く
 *
 * @param image 操作ボタンを含むスクショ全体
 * @param size 下辺から推定した標準のカード幅
 * @returns カード一覧の下端。操作領域が見つからなければ画像の高さ
 */
function listBottom({ data, width, height }: ImageData, size: number): number {
  let start = 0
  let solid = 0
  for (let y = Math.floor(height / 2); y < height; y += 2) {
    let orange = 0
    for (let k = -6; k <= 6; k++) {
      const x = Math.round(width / 2 + size * k * 0.079)
      const i = (y * width + x) * 4
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2]
      if (r > 200 && g > 65 && g < 182 && b < 102 && r > g + 44) orange++
    }
    if (orange >= 5) {
      if (!start) start = y
      if (orange >= 11) solid += 2
    } else if (start) {
      const h = y - start
      if (h > size * 0.3 && h < size * 0.45 && solid > size * 0.13) return (start + y) / 2 - size * 0.889
      start = 0
      solid = 0
    }
  }
  return height
}

/**
 * 別の行で見えた列を手掛かりに、NEWやタップの光で境界の一部が隠れた枠を確認する
 *
 * @param data 画像のRGBA画素列
 * @param stride 画素列の1行分の幅
 * @param regions 検出済みの枠。補完した枠はこの配列へ追加する
 */
function completeRows(data: Uint8ClampedArray, stride: number, regions: CardRegion[]): void {
  const rows: CardRegion[] = []
  const columns: CardRegion[] = []
  for (const region of regions) {
    if (
      !rows.some(
        (r) =>
          Math.abs(region.y - r.y) < region.height * 0.05 && Math.abs(region.width - r.width) < region.width * 0.025,
      )
    )
      rows.push(region)
    if (
      !columns.some(
        (r) =>
          Math.abs(region.x - r.x) < region.width * 0.025 && Math.abs(region.width - r.width) < region.width * 0.025,
      )
    )
      columns.push(region)
  }
  // タップの光やNEWで1行分の下辺が途切れた場合は、隣り合う行の間隔から探索位置を補う。
  // 推定位置だけでは採用せず、下の処理で各枠の上下両方の縁を検査する
  if (columns.length > 1) {
    const ordered = rows.slice().sort((a, b) => a.y - b.y)
    for (let i = 1; i < ordered.length; i++) {
      const prev = ordered[i - 1]
      const row = ordered[i]
      const pitch = row.y - prev.y
      if (pitch < row.height || pitch > row.height * 1.14 || Math.abs(prev.width - row.width) > row.width * 0.025)
        continue
      for (const y of [prev.y - pitch, row.y + pitch]) {
        if (
          y >= 2 &&
          (y + row.height) * stride < data.length / 4 &&
          !rows.some((r) => Math.abs(r.y - y) < row.height / 2)
        ) {
          rows.push({ ...row, y })
        }
      }
    }
  }
  for (const { y, width, height } of rows) {
    for (const column of columns) {
      const { x } = column
      if (
        Math.abs(width - column.width) > width * 0.025 ||
        regions.some((r) => Math.abs(r.y - y) < height / 2 && Math.abs(r.x - x) < width / 2)
      )
        continue
      const tolerance = Math.max(3, Math.ceil(width * 0.012))
      // 押下中の枠は中心を保って約1割小さくなる
      for (const scale of [1, 0.9]) {
        const left = x + Math.round((column.width * (1 - scale)) / 2)
        const w = Math.round(column.width * scale)
        const dy = Math.round((height * (1 - scale)) / 2)
        const top = edge(
          data,
          left + Math.floor(0.23 * w),
          Math.max(2, y + dy - tolerance),
          y + dy + tolerance,
          stride,
          1,
          w * 0.6,
        )
        if (top < 0 || (y + height - dy + tolerance + 2) * stride >= data.length / 4) continue
        const bottom = edge(
          data,
          left + Math.floor(0.18 * w),
          y + height - dy + tolerance,
          y + height - dy - tolerance,
          -stride,
          1,
          w * 0.67,
        )
        if (bottom < 0) continue
        regions.push({ x: left, y: top, width: w, height: bottom - top + 1 })
        break
      }
    }
  }
}

/**
 * 横長の下辺を先に検出し、上辺と側面を確認した枠を画面の上から順に返す
 *
 * @param image スクショ全体の画素
 * @returns 操作領域や欠けた枠を除いたカードの位置と大きさ
 */
export function findCardRegions(image: ImageData): CardRegion[] {
  const { data, width, height } = image
  const hits: { region: CardRegion; length: number }[] = []
  const step = Math.max(1, Math.floor(width / 525))
  const gap = Math.max(2, Math.round(width / 395))
  const minLength = Math.max(52, Math.floor(width * 0.1))
  const lookAhead = step * (Math.ceil(minLength / step) - 1)
  const middle = Math.max(2, Math.floor(lookAhead / (3 * step))) * step
  const offset = width * gap
  for (let y = Math.floor(minLength / constant.CARD_FRAME_RATIO); y < height; y++) {
    let left = -1
    let last = -1
    for (let x = 0; x <= width + step * 3; x += step) {
      const index = y * width + x
      if (left < 0) {
        if (x + lookAhead >= width) break
        // 最小幅の末尾が絵柄内の線に重なる場合も、途中で3点途切れていればそこまで飛ばせる
        if (hasGap(data, index + lookAhead, offset, step)) {
          x += lookAhead
          continue
        }
        if (hasGap(data, index + middle, offset, step)) {
          x += middle
          continue
        }
      }
      if (x < width && isBottom(data, index, offset)) {
        if (left < 0) left = x
        last = x
      } else if (left >= 0 && x - last >= step * 3) {
        const length = last + step - left
        if (length >= minLength && length <= width * 0.99) {
          const region = locate(data, width, left, last + step, y)
          if (region) {
            const same = hits.find(
              ({ region: r }) =>
                r.width > region.width * 0.8 &&
                Math.abs(r.y - region.y) < region.height / 2 &&
                Math.abs(r.x - region.x) < region.width / 2,
            )
            // 消灯マーク直下の明るい帯と上の行の下枠が1組に見える場合は、長く続く本来の下辺を優先する
            if (!same) hits.push({ region, length })
            else if (region.y - same.region.y > region.height * 0.04 && length > same.length) {
              same.region = region
              same.length = length
            }
          }
        }
        left = -1
      }
    }
  }
  if (!hits.length) return []
  const regions = hits.map(({ region }) => region)
  // 絵柄内の直線が小さな枠に見えても、一覧の標準幅から外れた候補は列に使わない
  const widths = regions.map((r) => r.width).sort((a, b) => a - b)
  const size = widths[Math.floor(widths.length / 2)]
  const bottom = listBottom(image, size)
  const grid = regions.filter((r) => r.width > size * 0.82 && r.width < size * 1.22 && r.y + r.height <= bottom)
  // 端が絵柄と同化したときは、同じ列・同じ高さで標準幅の枠だけを参考にする。
  // タップで縮小したカードは高さも変わるので広げない
  const standard = grid.filter((r) => Math.abs(r.width - size) < size * 0.014)
  for (const region of grid) {
    const diff = Math.abs(region.width - size)
    if (diff < size * 0.018 || diff > size * 0.08) continue
    const column = standard.find(
      (r) => Math.abs(r.x - region.x) < size * 0.08 && Math.abs(r.height - region.height) < size * 0.018,
    )
    if (column) {
      region.x = column.x
      region.width = column.width
    }
  }
  completeRows(data, width, grid)
  return grid
    .filter((region) => region.y + region.height <= bottom)
    .sort((a, b) => (Math.abs(a.y - b.y) < Math.min(a.height, b.height) / 2 ? a.x - b.x : a.y - b.y))
}
