/** 次の画像を少数ずつ先に展開し、枠検出と照合は選択した順に1枚ずつ行う */
import featureUrl from '../data/card/supportFeatures.bin?url'
import type { RecognitionRequest, RecognitionResult } from '../types/cardRecognition'
import * as enums from '../types/enums'
import { readModel } from '../utils/cardRecognition/model'
import { recognizeCards } from '../utils/cardRecognition/recognize'

let references: ReturnType<typeof readModel> | undefined

/**
 * 読めない画像も1件として扱い、次の画像と確認用の表示がずれないようにする
 *
 * @param file 端末内で選択した1枚のスクショ
 * @returns 展開済みの画像。未対応の形式や読み取り失敗時はnull
 */
async function decode(file: File) {
  if (!/^image\/(png|jpe?g|webp|avif|heic|heif)$/i.test(file.type)) return null
  try {
    return await createImageBitmap(file, { colorSpaceConversion: 'none' })
  } catch {
    return null
  }
}

/**
 * 照合に使う画素と確認用の縮小画像を作り、処理後に原寸の画像とCanvasを解放する
 *
 * @param img 展開済みの画像。展開に失敗した場合はnull
 * @returns サイズ、各枠の判定と縮小画像。解析できない画像はnull
 * @throws 特徴表が未初期化の場合や画像の処理に失敗した場合
 */
async function scan(img: ImageBitmap | null): Promise<RecognitionResult> {
  if (!img) return null
  const scale = Math.min(1, 1800 / img.width, 2600 / img.height)
  const width = Math.round(img.width * scale)
  const height = Math.round(img.height * scale)
  const canvas = new OffscreenCanvas(width, height)
  try {
    if (!references) throw new Error('Missing model')
    const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true })
    if (!ctx || width < 48 || height < 27) return null
    ctx.drawImage(img, 0, 0, width, height)
    const pixels = ctx.getImageData(0, 0, width, height)

    // 縮小後は原寸画像を解放し、プレビューの圧縮中に同じ画像のカードを照合する
    const ratio = Math.min(1, 512 / width, 1024 / height)
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    img.close()
    const preview = canvas.convertToBlob({ type: 'image/jpeg', quality: 0.84 })
    const rows = recognizeCards(pixels, references)
    return { width, height, rows, thumbnail: await preview }
  } finally {
    if (img.width) img.close()
    canvas.width = canvas.height = 0
  }
}

/**
 * 初回の画像選択時だけ特徴表を取得し、画像ごとに選択順で結果を通知する
 *
 * @param event 選択されたファイルと初回のマスター情報を持つメッセージ
 */
self.onmessage = async ({ data }: MessageEvent<RecognitionRequest>) => {
  // 容量が不明な端末では処理中の画像を含む2枚まで。余裕がある場合だけ先読みを増やす
  const { files } = data
  const limit =
    navigator.hardwareConcurrency >= 6 && 'deviceMemory' in navigator && Number(navigator.deviceMemory) >= 8 ? 4 : 2
  const pending = files.slice(0, limit).map(decode)
  try {
    if (data.init) {
      const response = await fetch(featureUrl, { mode: 'same-origin' })
      if (!response.ok) throw new Error('Model unavailable')
      references = readModel(await response.arrayBuffer(), data.init.cards, data.init.hash)
    }
    for (let i = 0; i < files.length; i++) {
      // scan が元画像を閉じてプレビューを圧縮している間に、空いた枠で次の画像を展開する
      const result = scan((await pending.shift()) ?? null)
      if (files[i + limit]) pending.push(decode(files[i + limit]))
      self.postMessage(await result)
    }
  } catch {
    self.postMessage(enums.CardImportError.Reader)
  }
}
