/** 生成した特徴表をマスターに照合し、同じカードの複数候補を1件へまとめる */
import * as constant from '../../constant/common.ts'
import type { CardRegion, RecognitionCard } from '../../types/cardRecognition'
import type { CardType, RarityType } from '../../types/enums'
import {
  FEATURE_COUNT,
  type FeatureArea,
  LEVELS,
  MODEL_HEADER_BYTES,
  cardOrderHash,
  createFeatureBuffer,
  extractFeature,
  featureChecksum,
  featurePrediction,
  modelVersion,
  normalizeFeature,
  partialAreas,
  wrapFeature,
} from './features.ts'
import { hasUncapNotice } from './marks.ts'

interface Reference {
  card: RecognitionCard
  features: Float32Array[]
}

/**
 * マスター更新後の再生成漏れ、未知のID、破損を検出したら取り込みを中止する
 *
 * @param bytes 配信用の特徴表のバイト列
 * @param cards 照合先のマスターと同じ順序のカード情報
 * @param dbHash カードJSONの配信名から取得した識別値
 * @returns カードごとにまとめた照合用の特徴量
 * @throws 形式、カードの対応、検査値、復元結果に矛盾がある場合
 */
export function readModel(bytes: ArrayBuffer, cards: RecognitionCard[], dbHash: number): Reference[] {
  const view = new DataView(bytes)
  /** 破損したデータの内容はエラーに含めず、読み込み側に失敗だけを知らせる */
  const invalid = () => new Error('Invalid card recognition model')
  if (
    bytes.byteLength < MODEL_HEADER_BYTES + Math.ceil(cards.length / 2) ||
    view.getUint32(0, true) !== modelVersion ||
    view.getUint32(4, true) !== dbHash ||
    view.getUint16(8, true) !== cards.length ||
    view.getUint32(14, true) !== cardOrderHash(cards) ||
    view.getUint32(10, true) !== featureChecksum(new Uint8Array(bytes, MODEL_HEADER_BYTES))
  )
    throw invalid()

  // 1枚につき4ビットの見本数の後に、カード順で各見本の64個の数値が並ぶ
  const entries: Reference[] = []
  let offset = MODEL_HEADER_BYTES + Math.ceil(cards.length / 2)
  for (const [index, card] of cards.entries()) {
    const count = (view.getUint8(MODEL_HEADER_BYTES + (index >> 1)) >> ((index & 1) * 4)) & 15
    if (!count) throw invalid()
    const bits = count === 1 ? 3 : 4
    const features: Float32Array[] = []
    for (let i = 0; i < count; i++) {
      const vector = new Float32Array(FEATURE_COUNT)
      // 下位2桁は全て格納し、上位桁はマスクが立っている8要素の組だけ読み込む
      for (let bit = 0; bit < bits; bit++) {
        const mask = bit < 2 ? 255 : view.getUint8(offset++)
        for (let group = 0; group < FEATURE_COUNT / 8; group++) {
          if (!(mask & (1 << group))) continue
          const byte = view.getUint8(offset++)
          for (let j = 0; j < 8; j++) vector[group * 8 + j] |= ((byte >> j) & 1) << bit
        }
      }
      // 上の行を参照するため、全列の差分を戻し終えてから8段階の値に置き換える
      const previous = i ? features[i - 1] : undefined
      for (let j = 0; j < FEATURE_COUNT; j++) {
        const code = vector[j]
        const delta = (code >> 1) ^ -(code & 1)
        vector[j] = wrapFeature(delta + featurePrediction(vector, previous, j), bits)
      }
      if (bits === 3) {
        for (let j = 0; j < FEATURE_COUNT; j++) vector[j] = LEVELS[vector[j] + 4]
      } else if (vector.includes(-8) || !(vector.includes(-7) || vector.includes(7))) throw invalid()
      features.push(vector)
    }
    entries.push({ card, features: features.map(normalizeFeature) })
  }
  if (offset !== bytes.byteLength || !entries.length) throw invalid()
  return entries
}

interface Rank {
  ref: Reference
  score: number
}

let areas: FeatureArea[] | undefined
// 上限解放の帯に重なる最下段を除き、上3段の輝度24個と色差24個を同じ位置で比較する
const aboveNotice: FeatureArea = {
  scale: 1,
  dx: 0,
  dy: 0,
  lights: 24,
  cells: Array.from({ length: FEATURE_COUNT }, (_, i) => i).filter((i) => (i < 32 ? i < 24 : i % 16 < 12)),
}

/**
 * 同じ位置・倍率の共通部分で照合し、全体照合を上回ったカードの一致度を更新する
 *
 * @param image 解析中のスクショ
 * @param region 全体での照合が難しかった枠
 * @param ranks 更新対象のカード別の一致度
 */
function compareParts(image: ImageData, region: CardRegion, ranks: Rank[]) {
  areas ??= Array.from(partialAreas())
  const buffer = createFeatureBuffer()
  const targets = hasUncapNotice(image, region) ? [aboveNotice, ...areas] : areas
  for (const area of targets) {
    const query = extractFeature(image, region, area, buffer)
    const { cells, lights } = area
    for (const rank of ranks) {
      for (const vector of rank.ref.features) {
        let dot = 0
        let energy = 0
        let sum = 0
        for (let j = 0; j < cells.length; j++) {
          const k = cells[j]
          const v = vector[k]
          dot += query[k] * v
          energy += v * v
          if (j < lights) sum += v
        }
        // 読み取り側と同じ範囲で平均輝度を引き直す。部分一致には通常より0.06高い一致度を要求する
        const norm = energy - (sum * sum) / lights
        // ほぼ無地の一部だけが残ると、わずかな色の違いが誇張される
        if (norm >= 0.2) rank.score = Math.max(rank.score, dot / Math.sqrt(norm) - 0.06)
      }
    }
  }
}

/**
 * 同じレアリティと属性の中で比較する。点差が小さい組み合わせは手動確認へ回す
 *
 * @param refs カード別の照合用特徴量
 * @param query 検出した枠から取り出した特徴量
 * @param rarity 下部の帯から判定したレアリティ。不明なら絞り込まない
 * @param type アイコンから判定した属性。不明なら絞り込まない
 * @param source 部分照合に使う元の画素と枠。省略時は全体だけを比較する
 * @returns 一致度順の候補名を最大3件と、第一候補を確定できるかどうか
 */
export function rankCards(
  refs: Reference[],
  query: Float32Array,
  rarity: RarityType | undefined,
  type: CardType | undefined,
  source?: { image: ImageData; region: CardRegion },
): { candidates: string[]; matched: boolean } {
  if (!query.some(Boolean)) return { candidates: [], matched: false }
  const ranks: Rank[] = []
  for (const ref of refs) {
    const { card, features } = ref
    if ((rarity && rarity !== card.rarity) || (type && type !== card.type)) continue
    let score = -1
    for (const vector of features) {
      let dot = 0
      for (let i = 0; i < FEATURE_COUNT; i++) dot += vector[i] * query[i]
      score = Math.max(score, dot)
    }
    ranks.push({ ref, score })
  }
  if (source && rarity && type && ranks.length && !ranks.some((r) => r.score >= constant.CARD_MATCH_THRESHOLD))
    compareParts(source.image, source.region, ranks)
  ranks.sort((a, b) => b.score - a.score)
  const top = ranks[0]?.score ?? -1
  const margin = top - (ranks[1]?.score ?? -1)
  // タップの光などで帯の色を取り違えたときも、絵柄だけの候補から本人が選べるようにする
  if (rarity && type && top < 0.7) return rankCards(refs, query, undefined, type)
  return {
    candidates: ranks.slice(0, 3).map((row) => row.ref.card.name),
    matched: !!(rarity && type && top >= constant.CARD_MATCH_THRESHOLD && margin >= constant.CARD_MATCH_MARGIN),
  }
}
