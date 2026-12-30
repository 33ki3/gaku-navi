/** 専用Workerを使い回し、画像ファイルの参照と結果だけをやり取りする */
import * as data from '../../data'
import type { RecognitionInit, RecognitionRequest, RecognitionResult } from '../../types/cardRecognition'
import * as enums from '../../types/enums'

/**
 * 既存のカードJSONの配信名から特徴表の照合に使う識別値を取得し、専用Workerを起動する
 *
 * @returns スクショの読み取りとWorkerの終了を行う操作
 * @throws カードJSONの識別値を取得できない場合やWorkerを起動できない場合
 */
export function createReader() {
  const url = document.querySelector<HTMLMetaElement>('meta[name="json-cards"]')?.content
  const hash = url?.match(/\/cards-([a-f\d]{8})\.json$/)?.[1]
  if (!hash) throw new Error('Unknown card database')
  let init: RecognitionInit | undefined = {
    cards: data.AllCards.map(({ name, type, rarity }) => ({ name, type, rarity })),
    hash: Number.parseInt(hash, 16),
  }
  const worker = new Worker(new URL('../../workers/cardRecognitionWorker.ts', import.meta.url), { type: 'module' })
  let rejectPending: (() => void) | undefined
  let failed = false
  /** ファイル選択前に起動が失敗していても、応答を待ち続けないようにする */
  function fail() {
    failed = true
    worker.onmessage = null
    rejectPending?.()
    rejectPending = undefined
  }
  worker.onerror = worker.onmessageerror = fail
  return {
    /**
     * 初回に限りカードの並びと識別値を渡し、同じWorkerで選択順に画像を照合する
     *
     * @param files 今回追加するスクショ
     * @param onProgress 最後の1枚を除く各画像の完了時に、処理済みの枚数を通知する関数
     * @returns 入力順の判定結果。読み取れなかった位置にはnullが入る
     */
    read(files: File[], onProgress: (done: number) => void) {
      return new Promise<RecognitionResult[]>((resolve, reject) => {
        if (!files.length) return resolve([])
        const results: RecognitionResult[] = []
        rejectPending = () => reject(new Error('Recognition failed'))
        if (failed) return rejectPending()
        worker.onmessage = ({
          data: result,
        }: MessageEvent<RecognitionResult | typeof enums.CardImportError.Reader>) => {
          if (result === enums.CardImportError.Reader) return fail()
          results.push(result)
          if (results.length < files.length) return onProgress(results.length)
          resolve(results)
          rejectPending = undefined
          worker.onmessage = null
        }
        const request: RecognitionRequest = { files, init }
        worker.postMessage(request)
        init = undefined
      })
    },
    /** Workerを停止し、処理中の読み取りがあれば待機を解除する */
    close() {
      worker.terminate()
      fail()
    },
  }
}
