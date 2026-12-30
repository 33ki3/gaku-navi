/** 枠の帯、属性アイコン、4つの凸マークを座標の比率で読み取る */
import type { CardRegion, OwnedUncap } from '../../types/cardRecognition'
import * as enums from '../../types/enums.ts'

type Color = [number, number, number]

/**
 * 色を近傍で平均し、動画圧縮や1ピクセル程度の境界のぶれを抑える
 *
 * @param image スクショ全体の画素
 * @param region 判定するカード枠
 * @param x 中心の横位置を枠の幅で割った値
 * @param y 中心の縦位置を枠の高さで割った値
 * @param dx 横方向の標本範囲の半幅の比率
 * @param dy 縦方向の標本範囲の半高の比率
 * @returns 5×5点から求めたRGBの平均値
 */
function average(image: ImageData, region: CardRegion, x: number, y: number, dx: number, dy: number): Color {
  let r = 0,
    g = 0,
    b = 0
  for (let v = -2; v <= 2; v++) {
    const py = Math.floor(region.y + region.height * (y + (dy * v) / 2))
    for (let u = -2; u <= 2; u++) {
      const px = Math.floor(region.x + region.width * (x + (dx * u) / 2))
      const i = (py * image.width + px) * 4
      r += image.data[i]
      g += image.data[i + 1]
      b += image.data[i + 2]
    }
  }
  return [r / 25, g / 25, b / 25]
}

/**
 * 退色した枠や操作ボタンの下から読んだ色を確定値にしない
 *
 * @param color 枠内から読み取った平均色
 * @param reference 属性またはレアリティごとの基準色
 * @returns 許容範囲で最も近い色のキー。該当しなければundefined
 */
function nearest<T extends string>(color: Color, reference: Record<T, Color>): T | undefined {
  let best: T | undefined
  let min = 70 * 70
  for (const id in reference) {
    const target = reference[id]
    const distance = (color[0] - target[0]) ** 2 + (color[1] - target[1]) ** 2 + (color[2] - target[2]) ** 2
    if (distance < min) {
      min = distance
      best = id
    }
  }
  return best
}

const BANDS: Record<enums.RarityType, Color> = {
  [enums.RarityType.SSR]: [92, 212, 249],
  [enums.RarityType.SR]: [249, 207, 111],
  [enums.RarityType.R]: [200, 227, 234],
}
const ICONS: Record<enums.CardType, Color> = {
  [enums.CardType.Vocal]: [226, 56, 149],
  [enums.CardType.Dance]: [71, 159, 228],
  [enums.CardType.Visual]: [238, 197, 99],
  [enums.CardType.Assist]: [111, 223, 110],
}
const COUNTS = [
  enums.UncapType.Zero,
  enums.UncapType.One,
  enums.UncapType.Two,
  enums.UncapType.Three,
  enums.UncapType.Four,
]

/**
 * 4個が左から順に点灯することを検証する。読めないマークを無凸に補完しない
 *
 * @param image スクショ全体の画素
 * @param region 判定するカード枠
 * @param start 左端のマークの中心位置を枠の幅で割った値
 * @returns 左から連続して点灯している数。配列や発光色が不自然ならnull
 */
function countMarks(image: ImageData, region: CardRegion, start: number): OwnedUncap | null {
  let count = 0
  for (let mark = 0; mark < 4; mark++) {
    const x = start + mark * 0.119
    const [r, g, b] = average(image, region, x, 0.807, 0.023, 0.042)
    const light = (r + g + b) / 3
    if (light < 158) continue
    if (mark !== count || light < 190 || Math.min(r, g, b) < 170) return null
    // 2桁目の白い数字と水色の背景を点灯と誤認しないよう、蝶の右上の暖色と右下の青を両方見る
    const [upperRed, , upperBlue] = average(image, region, x + 0.019, 0.767, 0.011, 0.018)
    const [lowerRed, , lowerBlue] = average(image, region, x + 0.019, 0.844, 0.011, 0.018)
    const warm = upperRed - upperBlue
    const cool = lowerBlue - lowerRed
    if (warm < 5 || cool < 18 || warm + cool < 29 || lowerBlue < 200) return null
    count++
  }
  return COUNTS[count]
}

/**
 * レベルが1桁だと4つのマークが左へ寄る。どちらの並びか確かめてから無凸を判定する
 *
 * @param image スクショ全体の画素
 * @param region 判定するカード枠
 * @returns マークの点灯数。読み方によって異なる凸数になればnull
 */
function readUncap(image: ImageData, region: CardRegion): OwnedUncap | null {
  const short = countMarks(image, region, 0.202)
  const long = countMarks(image, region, 0.286)
  if (short && long && short !== long) return null
  if (short || long) return short || long
  if (short === null && long === null) return null
  // 枠のずれで片方が全消灯に見えても、両方の並びでマークが重なる位置が明るければ保留する
  const [r, g, b] = average(image, region, 0.29, 0.807, 0.016, 0.03)
  return r + g + b > 185 * 3 ? null : enums.UncapType.Zero
}

/**
 * 未所持や帯だけの一覧では、左下のLv表示の白い文字と縁取りが揃わない
 *
 * @param image スクショ全体の画素
 * @param region 判定するカード枠
 * @returns 枠の左下にレベル表示の特徴があればtrue
 */
function hasLevel(image: ImageData, region: CardRegion): boolean {
  let white = 0
  let dark = 0
  for (let y = 0; y < 14; y++) {
    const py = Math.floor(region.y + region.height * (0.57 + y * 0.011))
    for (let x = 0; x < 16; x++) {
      const px = Math.floor(region.x + region.width * (0.018 + x * 0.007))
      const index = (py * image.width + px) * 4
      const value = (image.data[index] + image.data[index + 1] + image.data[index + 2]) / 3
      if (value > 205) white++
      if (value < 182) dark++
    }
  }
  return white >= 10 && dark >= 4
}

/**
 * 「上限解放可能」の右上の赤い点と、文字の左右に残るオレンジの帯を確認する
 *
 * @param image スクショ全体の画素
 * @param region 判定するカード枠
 * @returns 上限解放の表示が絵柄に重なっていればtrue
 */
export function hasUncapNotice(image: ImageData, region: CardRegion): boolean {
  const [r, g, b] = average(image, region, 0.98, 0.04, 0.012, 0.02)
  if (r < 190 || g > 85 || b > 145) return false
  return [0.2, 0.8].every((x) => {
    const [red, green, blue] = average(image, region, x, 0.64, 0.025, 0.025)
    return red > 205 && green > 80 && red - green > 45 && green - blue > 35
  })
}

/**
 * 属性や帯が隠れていても、Lv表示と点灯したマークが読めた場合は要確認の初期値に使える
 *
 * @param image スクショ全体の画素
 * @param region 判定するカード枠
 * @returns 確認用の1〜4凸。点灯を確認できなければnull
 */
export function readLitMarks(image: ImageData, region: CardRegion): OwnedUncap | null {
  if (!hasLevel(image, region)) return null
  const count = readUncap(image, region)
  // 画面下の暗い操作パネルと全消灯は区別できないため、0凸には補完しない
  return count === enums.UncapType.Zero ? null : count
}

/**
 * 枠の下部にある帯とアイコンの色から候補を絞り、レベル表示が確認できた枠だけ凸数を読む
 *
 * @param image スクショ全体の画素
 * @param region 判定するカード枠
 * @returns レアリティ、属性と凸数。色が読めない場合はundefined、凸数が不明ならnull
 */
export function readMarks(image: ImageData, region: CardRegion) {
  // タップの白い輪が帯の一部を横切っても、離れた3か所の多数決で色を読む
  const bands = [0.64, 0.73, 0.82].map((x) => nearest(average(image, region, x, 0.944, 0.032, 0.012), BANDS))
  const rarity =
    bands[0] === bands[1] || bands[0] === bands[2] ? bands[0] : bands[1] === bands[2] ? bands[1] : undefined
  const type = nearest(average(image, region, 0.906, 0.768, 0.038, 0.064), ICONS)
  return { rarity, type, uncap: rarity && type && hasLevel(image, region) ? readUncap(image, region) : null }
}
