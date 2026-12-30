/** 配信する特徴量と現在のカードマスター、画素からの検出と保留条件を一緒に確認する */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as data from '../../data'
import rawCards from '../../data/json/cards.json'
import * as enums from '../../types/enums'
import {
  MODEL_HEADER_BYTES,
  cardOrderHash,
  createFeatureBuffer,
  extractFeature,
  featureChecksum,
  partialAreas,
} from '../../utils/cardRecognition/features'
import { findCardRegions } from '../../utils/cardRecognition/grid'
import { hasUncapNotice, readMarks } from '../../utils/cardRecognition/marks'
import { rankCards, readModel } from '../../utils/cardRecognition/model'
import { recognizeCard, recognizeCards } from '../../utils/cardRecognition/recognize'
import { createReviewRow, looksLikeSupportList } from '../../utils/cardRecognition/review'

const bytes = new Uint8Array(readFileSync('src/data/card/supportFeatures.bin'))
const hash = createHash('sha256').update(JSON.stringify(rawCards)).digest().readUInt32BE()
const region = { x: 14, y: 15, width: 320, height: 180 }

/** 絵柄に依存しない試験用の枠。配信用・テスト用とも見本画像を含めない */
function illustration(): ImageData {
  const width = 350,
    height = 210
  const data = new Uint8ClampedArray(width * height * 4).fill(250)
  for (let y = 0; y < region.height; y++) {
    for (let x = 0; x < region.width; x++) {
      const px = x + region.x
      const py = y + region.y
      const border = x < 3 || x >= 317 || y < 3 || y >= 177
      data.set(border ? [51, 43, 45, 255] : [120 + (x % 91), 139 + (y % 94), 160, 255], (py * width + px) * 4)
    }
  }
  return { width, height, colorSpace: 'srgb', data }
}

function fillRegion(image: ImageData, x: number, y: number, w: number, h: number, color: number[]) {
  for (let j = y; j < y + h; j++)
    for (let i = x; i < x + w; i++) image.data.set(color, ((region.y + j) * image.width + region.x + i) * 4)
}

function withMarks(count: number, short: boolean, halfWidth = 11) {
  const image = illustration()
  const fill = fillRegion.bind(null, image)
  fill(50, 164, 245, 11, [92, 212, 249])
  fill(267, 117, 44, 41, [71, 159, 228])
  fill(3, 98, 43, 62, [64, 64, 64])
  fill(9, 100, 15, 16, [244, 244, 244])
  fill(44, 123, 193, 39, [82, 82, 82])
  for (let i = 0; i < count; i++) {
    const px = Math.round(region.width * ((short ? 0.202 : 0.286) + i * 0.116))
    // 蝶形の発光部だけを塗る。左右の境界にも光を広げる場合は両方の桁位置に重なる
    fill(px - halfWidth, 127, halfWidth * 2, 18, [255, 241, 215])
    fill(px - halfWidth, 145, halfWidth * 2, 17, [181, 230, 251])
  }
  return image
}

/** 一覧の列数や間隔を変えて試せるようにテスト用の画像と1種類の特徴表を作る */
function sheet(width: number, height: number) {
  const support = withMarks(4, false)
  const data = new Uint8ClampedArray(width * height * 4).fill(250)
  const image: ImageData = { width, height, data, colorSpace: 'srgb' }
  const model = [
    {
      card: { name: '照合用', rarity: enums.RarityType.SSR, type: enums.CardType.Dance },
      features: [extractFeature(support, region)],
    },
  ]
  const draw = (x: number, y: number, picture: ImageData) => {
    const row = picture.width * 4
    for (let j = 0; j < picture.height; j++)
      data.set(picture.data.subarray(j * row, (j + 1) * row), 4 * ((y + j) * width + x))
  }
  return { image, model, support, draw }
}

describe('スクショの特徴表', () => {
  it('マスターの全カードに照合できる。特徴が複数あっても同じ候補名は一つだけ', () => {
    const model = readModel(bytes.buffer, data.AllCards, hash)
    expect(model).toHaveLength(rawCards.length)
    for (const ref of model) {
      const { card, features } = ref
      for (const vector of features) {
        const result = rankCards(model, vector, card.rarity, card.type)
        expect(result.candidates[0]).toBe(card.name)
        expect(new Set(result.candidates).size).toBe(result.candidates.length)
      }
    }
  })

  it('複数位置の差分が4ビットの範囲をまたいでも正負を復元し、省略した上位ビットは0にする', () => {
    const cards = [data.AllCards[0]]
    // 先頭2要素を −7, 7 から 7, −7 へ入れ替え、ほかの62要素はすべて0とする
    const plane = (start: number, below = 0) => [start, below, 0, 0, 0, 0, 0, 0]
    // 最初の見本は2行目にも差分 7, −7 が入る
    const first = [...plane(1, 2), ...plane(2, 1), 3, 3, 3, 3, 3, 3]
    const delta = [...plane(1), ...plane(1), 1, 2, 0]
    const body = new Uint8Array([2, ...first, ...delta])
    const copy = new Uint8Array([...bytes.slice(0, MODEL_HEADER_BYTES), ...body])
    const header = new DataView(copy.buffer)
    header.setUint16(8, cards.length, true)
    header.setUint32(10, featureChecksum(body), true)
    header.setUint32(14, cardOrderHash(cards), true)
    const [{ features }] = readModel(copy.buffer, cards, hash)
    const value = Math.SQRT1_2
    expect(features).toEqual([
      new Float32Array([-value, value, ...Array(62).fill(0)]),
      new Float32Array([value, -value, ...Array(62).fill(0)]),
    ])
  })

  it('DBの版、件数、並び順、形式、本文が違えば判定を止める', () => {
    expect(() => readModel(bytes.buffer, data.AllCards, hash + 1)).toThrow()
    expect(() => readModel(bytes.buffer, data.AllCards.slice(1), hash)).toThrow()
    expect(() => readModel(bytes.buffer, [...data.AllCards].reverse(), hash)).toThrow()
    for (const index of [0, bytes.length - 1]) {
      const copy = bytes.slice()
      copy[index] ^= 1
      expect(() => readModel(copy.buffer, data.AllCards, hash)).toThrow()
    }
    expect(() => readModel(bytes.slice(0, 3).buffer, data.AllCards, hash)).toThrow()
  })

  it('絵柄だけがずれた場合は同じ範囲で再照合し、凸数や枠の位置を変えない', () => {
    const { model, support } = sheet(350, 210)
    const { card } = model[0]
    // 見本の絵柄を横に10%、縦に8%ずらす。判定するカードの枠と凸マークはそのまま
    const shifted = { ...region, x: region.x + region.width * 0.1, y: region.y - region.height * 0.08 }
    const ref = { card: { ...card, name: '位置が未確認' }, features: [extractFeature(support, shifted)] }
    const query = extractFeature(support, region)
    expect(rankCards([ref], query, card.rarity, card.type).matched).toBe(false)
    const result = recognizeCard(support, [ref], region)
    expect(result).toEqual({ candidates: [ref.card.name], matched: true, region, uncap: 4 })
    const second = { ...ref, card: { ...card, name: '同じ部分が見えるカード' } }
    expect(recognizeCard(support, [ref, second], region).matched).toBe(false)
    expect(recognizeCard(support, [ref, model[0]], region).candidates[0]).toBe(card.name)
    expect(rankCards([ref], query, undefined, card.type, { image: support, region }).matched).toBe(false)
  })

  it('上限解放可能の帯と右上の赤い点が揃うと、帯で隠れた絵柄を除いて照合する', () => {
    const { model, support } = sheet(350, 210)
    const fill = fillRegion.bind(null, support)
    fill(308, 2, 12, 11, [244, 20, 78, 255])
    expect(hasUncapNotice(support, region)).toBe(false)
    fill(42, 92, 235, 32, [249, 142, 49, 255])
    expect(hasUncapNotice(support, region)).toBe(true)
    expect(recognizeCard(support, model, region)).toEqual({ candidates: ['照合用'], matched: true, region, uncap: 4 })
    const other = { ...model[0], card: { ...model[0].card, name: '上部が同じカード' } }
    expect(recognizeCard(support, [...model, other], region).matched).toBe(false)
    fill(308, 2, 12, 11, [111, 142, 160, 255])
    expect(hasUncapNotice(support, region)).toBe(false)
    expect(recognizeCard(support, model, region).matched).toBe(false)
  })

  it('部分照合も枠からはみ出さず、無地の枠に候補や凸数を作らない', () => {
    const { model, support } = sheet(350, 210)
    const blank = illustration()
    blank.data.fill(255)
    expect(recognizeCard(blank, model, region)).toMatchObject({ candidates: [], matched: false, uncap: null })
    const cropped = illustration()
    cropped.data.fill(0)
    for (let y = region.y; y < region.y + region.height; y++) {
      const start = (y * support.width + region.x) * 4
      cropped.data.set(support.data.subarray(start, start + region.width * 4), start)
    }
    const buffer = createFeatureBuffer()
    for (const area of partialAreas()) {
      const query = extractFeature(support, region, area)
      expect(extractFeature(cropped, region, area, buffer)).toEqual(query)
      expect(area.lights).toBeGreaterThanOrEqual(18)
      expect(query.every(Number.isFinite)).toBe(true)
    }
  })

  it('同じ属性で絵柄が拮抗した場合や、候補なし・属性不明では確定しない', () => {
    const card = data.AllCards[0]
    const v = extractFeature(illustration(), region)
    const first = { card, features: [v] }
    const twin = { card: { ...card, name: '別のカード' }, features: [v] }
    expect(rankCards([first, twin], v, card.rarity, card.type).matched).toBe(false)
    expect(rankCards([first], v, undefined, card.type).matched).toBe(false)
    expect(rankCards([], v, card.rarity, card.type).matched).toBe(false)
  })
})

describe('枠と凸数', () => {
  it('タップで行全体の下辺が途切れた場合だけ補い、縁のない空行は追加しない', () => {
    const width = 710,
      height = 900
    const data = new Uint8ClampedArray(width * height * 4).fill(250)
    // 横線の各区間は最小検出幅より短い。隣の2行と上下の縁がある場合だけ拾える
    for (const y of [15, 207, 399]) {
      for (const x of [15, 350]) {
        for (let j = 0; j < 180; j++) {
          for (let k = 0; k < 320; k++) {
            const border = j < 3 || (j >= 177 && (y !== 399 || k % 56 < 47)) || k < 3 || k >= 317
            const index = 4 * ((y + j) * width + x + k)
            data.fill(border ? 40 : 234, index, index + 3)
          }
        }
      }
    }
    const image: ImageData = { width, height, data, colorSpace: 'srgb' }
    const regions = findCardRegions(image)
    expect(regions).toHaveLength(6)
    expect(regions.filter((r) => Math.abs(r.y - 399) <= 2)).toHaveLength(2)
    data.fill(250, width * 396 * 4)
    expect(findCardRegions(image)).toHaveLength(4)
  })

  it('同じ絵柄でも枠が離れている画像は手動確認に回し、通常の行間なら0凸を読み取る', () => {
    const { image, model, draw } = sheet(600, 650)
    const zero = withMarks(0, false)
    for (const [spacing, onList] of [
      [340, false],
      [200, true],
    ] as const) {
      image.data.fill(250)
      draw(125, 50, zero)
      draw(125, 50 + spacing, zero)
      const readings = recognizeCards(image, model)
      expect(readings).toHaveLength(2)
      const suspect = !looksLikeSupportList(readings)
      expect(suspect).toBe(!onList)
      const source = { url: 'blob:test', width: image.width, height: image.height, suspect }
      for (const reading of readings) {
        // 配置は絵柄の認識と独立しており、手動確認のときも読めた0凸を表示する
        expect(reading).toMatchObject({ candidates: ['照合用'], matched: true, uncap: 0 })
        expect(createReviewRow(source, reading)).toMatchObject({
          candidates: ['照合用'],
          name: onList ? '照合用' : '',
          uncap: 0,
          selected: onList,
        })
      }
    }
  })

  it('一覧内に未知の絵柄が混ざっても隣のカードの判定は残す', () => {
    const { image, model, support, draw } = sheet(720, 240)
    draw(0, 0, support)
    draw(350, 0, illustration())
    const readings = recognizeCards(image, model)
    expect(looksLikeSupportList(readings)).toBe(true)
    expect(readings).toMatchObject([
      { matched: true, uncap: 4 },
      { matched: false, uncap: null },
    ])
  })

  it('属性や帯が隠れた場合は点灯した凸数だけを候補として残し、自動では確定しない', () => {
    const { model } = sheet(350, 210)
    for (const count of [0, 1, 3, 4]) {
      const image = withMarks(count, count === 1)
      fillRegion(image, 50, 164, 245, 11, [80, 80, 80])
      fillRegion(image, 267, 117, 44, 41, [80, 80, 80])
      expect(recognizeCards(image, model)[0]).toMatchObject({
        matched: false,
        candidates: ['照合用'],
        uncap: count === 0 ? null : count,
      })
    }
  })

  it('絵柄や帯を判定できなくても枠と候補を手動確認に残す', () => {
    const image = illustration()
    const model = readModel(bytes.buffer, data.AllCards, hash)
    expect(findCardRegions(image)).toHaveLength(1)
    const [result] = recognizeCards(image, model)
    expect(result.matched).toBe(false)
    expect(result.candidates.length).toBeGreaterThan(0)
    expect(result.uncap).toBeNull()
  })

  it('読み込み中の白い絵柄は候補名を付けず手動登録できる枠として返す', () => {
    const image = withMarks(4, false)
    for (let y = 0; y < 117; y++) {
      for (let x = 3; x < 317; x++) {
        const start = 4 * ((region.y + y) * image.width + region.x + x)
        image.data.fill(251 + ((x + y) % 5), start, start + 3)
      }
    }
    const result = recognizeCard(image, readModel(bytes.buffer, data.AllCards, hash), region)
    expect(result.matched).toBe(false)
    expect(result.candidates).toEqual([])
  })

  it('消灯マーク直下の明るい帯を下辺と取り違えて上下の行をまたがない', () => {
    const width = 350,
      height = 410
    const data = new Uint8ClampedArray(width * height * 4).fill(250)
    const fill = (x: number, y: number, w: number, h: number, light: number) => {
      for (let j = y; j < y + h; j++) data.fill(light, 4 * (x + j * width), 4 * (x + w + j * width))
    }
    for (const y of [13, 207]) {
      fill(14, y, 320, 180, 40)
      fill(17, y + 3, 314, 174, 244)
    }
    // 上段の下枠と、下段の暗いマークの下端がちょうど16:9に近くなる配置
    fill(78, 333, 253, 41, 74)
    const rows = findCardRegions({ width, height, colorSpace: 'srgb', data })
    expect(rows).toHaveLength(2)
    expect(Math.abs(rows[1].y - 207)).toBeLessThanOrEqual(2)
    expect(Math.abs(rows[1].y + rows[1].height - 387)).toBeLessThanOrEqual(2)
  })

  it('白紙や画面端で欠けた枠をまとめて登録しない', () => {
    const image = illustration()
    image.data.fill(255, 0, 4 * image.width * 55)
    expect(findCardRegions(image)).toEqual([])
    image.data.fill(255)
    expect(findCardRegions(image)).toEqual([])
  })

  it.each([0, 1, 2, 3, 4])('レベルが1桁・2桁のいずれも%d凸を読む', (count) => {
    for (const short of [false, true])
      expect(readMarks(withMarks(count, short), region)).toEqual({
        rarity: enums.RarityType.SSR,
        type: enums.CardType.Dance,
        uncap: count,
      })
  })

  it('2桁目の白いレベル表示と右下の水色の絵柄だけでは1凸にしない', () => {
    const image = withMarks(0, false)
    // 1桁表示で最初の蝶が来る位置に、2桁目の数字と青い背景を置く
    for (let y = 127; y < 161; y++) {
      for (let x = 54; x < 76; x++) {
        const pixel = ((region.y + y) * image.width + region.x + x) * 4
        image.data.set(x > 64 && y >= 145 ? [179, 227, 251] : [242, 242, 242], pixel)
      }
    }
    expect(readMarks(image, region).uncap).toBe(0)
  })

  it('位置ずれで1桁用の判定が全消灯でも2桁用の発光が残るときは保留する', () => {
    const image = withMarks(0, false)
    // 中心は明るく、色の向きは確定できない状態。誤って0凸にはしない
    for (let y = 133; y < 156; y++) {
      const i = 4 * ((region.y + y) * image.width + region.x + 85)
      image.data.fill(240, i, i + 4 * 14)
    }
    expect(readMarks(image, region).uncap).toBeNull()
  })

  it('どちらの桁位置でも点灯と読めて凸数が食い違う場合は保留する', () => {
    expect(readMarks(withMarks(3, true, 15), region).uncap).toBeNull()
  })

  it('Lv表記や点灯順が欠けた画像を0凸にしない', () => {
    const image = withMarks(0, false)
    for (let y = 100; y < 130; y++) image.data.fill(255, 4 * ((y + 15) * 350 + 17), 4 * ((y + 15) * 350 + 65))
    expect(readMarks(image, region).uncap).toBeNull()
    const broken = withMarks(4, false)
    for (let y = 127; y < 162; y++) broken.data.fill(82, 4 * ((y + 15) * 350 + 128), 4 * ((y + 15) * 350 + 158))
    expect(readMarks(broken, region).uncap).toBeNull()
  })
})
