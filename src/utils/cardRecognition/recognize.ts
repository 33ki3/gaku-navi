/** スクショからカード枠を検出し、絵柄と凸数をそれぞれ照合する */
import type { CardReading, CardRegion } from '../../types/cardRecognition'
import { extractFeature } from './features.ts'
import { findCardRegions } from './grid.ts'
import { readLitMarks, readMarks } from './marks.ts'
import { rankCards, type readModel } from './model.ts'

/**
 * 属性や帯が隠れた枠も、候補を手で確認できるように残す
 *
 * @param image スクショ全体の画素
 * @param model カードごとに復元した特徴表
 * @param region 照合する1枠の範囲
 * @returns カード名の候補、名前の確定可否、独立して読み取った凸数
 */
export function recognizeCard(image: ImageData, model: ReturnType<typeof readModel>, region: CardRegion): CardReading {
  const { rarity, type, uncap } = readMarks(image, region)
  const ranking = rankCards(model, extractFeature(image, region), rarity, type, { image, region })
  // 絵柄や帯が不鮮明な場合も、明確に点灯したマークは本人が確認するための初期値に残す
  const fallback = !ranking.matched && uncap === null && ranking.candidates.length ? readLitMarks(image, region) : null
  return { region, ...ranking, uncap: uncap ?? fallback }
}

/**
 * 画面の種類や列数で絵柄を除外せず、検出した全枠を1枚ずつ照合する
 *
 * @param image スクショ1枚分の画素
 * @param model 現在のカードマスターに対応する特徴表
 * @returns 画面順の候補。枠を検出できなかった場合は空配列
 */
export function recognizeCards(image: ImageData, model: ReturnType<typeof readModel>): CardReading[] {
  return findCardRegions(image).map((region) => recognizeCard(image, model, region))
}
