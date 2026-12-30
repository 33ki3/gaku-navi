/** 複数スクショの読み込み、進捗、中断と確認中のローカル画像の寿命を管理する */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReviewRow, Screenshot } from '../../types/cardRecognition'
import * as enums from '../../types/enums'
import { createReader } from '../../utils/cardRecognition/reader'
import { createReviewRow, looksLikeSupportList, updateReview } from '../../utils/cardRecognition/review'

/**
 * 追加した画像の読み取りが完了した時点で結果をまとめ、処理中の中断や離脱時に不要なリソースを解放する
 *
 * @returns 確認中の画像と候補、解析状態、および追加・訂正・中断・取り消し・破棄の操作
 */
export function useScreenshotReader() {
  const [sources, setSources] = useState<Screenshot[]>([])
  const [rows, setRows] = useState<ReviewRow[]>([])
  const [progress, setProgress] = useState<{ done: number; total: number }>()
  const [failure, setFailure] = useState<enums.CardImportError | null>(null)
  const reader = useRef<ReturnType<typeof createReader> | null>(null)
  const job = useRef<AbortController | null>(null)
  const urls = useRef(new Set<string>())

  /** ページを閉じるときと反映後に、実行中の処理と画像の参照をまとめて破棄する */
  const release = useCallback(() => {
    job.current?.abort()
    job.current = null
    reader.current?.close()
    reader.current = null
    for (const url of urls.current) URL.revokeObjectURL(url)
    urls.current.clear()
  }, [])
  useEffect(() => {
    // 選択画面を開いている間にWorkerだけ起動する。特徴表の取得は画像の選択後
    try {
      reader.current ??= createReader()
    } catch {
      // 起動できなかった場合は最初の読み取り時にもう一度試し、失敗したら画面に表示する
    }
    return release
  }, [release])

  /** 取り消しは差分だけでできるため、反映後の画面には画像もWorkerも残さない */
  const discard = () => {
    release()
    setSources([])
    setRows([])
  }

  /** 読み取り中の追加分だけを中止し、すでに確認していた画像や修正内容を維持する */
  const cancel = () => {
    job.current?.abort()
    reader.current?.close()
    reader.current = null
    job.current = null
    setProgress(undefined)
  }

  /**
   * 取り消したスクショの枠だけを除き、同じカードを含むほかの画像は残す
   *
   * @param source 取り消す1枚のスクショ
   */
  function remove(source: Screenshot) {
    if (!urls.current.delete(source.url)) return
    URL.revokeObjectURL(source.url)
    setSources((previous) => previous.filter((item) => item !== source))
    setRows((previous) => previous.filter((item) => item.preview?.source !== source))
    setFailure(null)
  }

  /**
   * 画面またはWebMCPで確定した1行の修正を元の読み取り結果に反映する
   *
   * @param row 変更前の行
   * @param next 選択または訂正した行
   */
  const updateRow = useCallback((row: ReviewRow, next: ReviewRow) => {
    setRows((previous) => updateReview(previous, row, next))
  }, [])

  /**
   * 前回の確認結果を保持したまま今回選んだ画像を読み取る
   *
   * @param files 今回の追加分。読み取り中の重複した要求は受け付けない
   * @returns 読み取りの完了、中断、失敗のいずれかで完了するPromise
   */
  const scan = async (files: File[]) => {
    if (job.current || !files.length) return
    const controller = new AbortController()
    const { signal } = controller
    job.current = controller
    const batch: Screenshot[] = []
    const readings: ReviewRow[] = []
    let skipped = false
    setFailure(null)
    try {
      reader.current ??= createReader()
      const update = (done: number) => setProgress({ done, total: files.length })
      update(0)
      const results = await reader.current.read(files, update)
      if (signal.aborted) return
      // 完了した一括分だけプレビューURLを作成し、中断時に途中の画像を残さない
      for (const decoded of results) {
        if (!decoded) {
          skipped = true
          continue
        }
        const { width, height, thumbnail, rows: cards } = decoded
        const source = { width, height, url: URL.createObjectURL(thumbnail), suspect: !looksLikeSupportList(cards) }
        batch.push(source)
        for (const result of cards) readings.push(createReviewRow(source, result))
      }
      for (const source of batch) urls.current.add(source.url)
      setSources((previous) => [...previous, ...batch])
      // 重複は表示時にだけまとめる。どの画像を取り消しても、他の画像の判定を再利用できる
      setRows((previous) => [...previous, ...readings])
      if (skipped) setFailure(enums.CardImportError.Image)
    } catch {
      if (!signal.aborted) {
        reader.current?.close()
        reader.current = null
        setFailure(enums.CardImportError.Reader)
      }
    } finally {
      // キャンセル時や解析失敗時は、この一括処理のプレビューも解放する
      for (const source of batch) if (!urls.current.has(source.url)) URL.revokeObjectURL(source.url)
      if (job.current === controller) {
        job.current = null
        setProgress(undefined)
      }
    }
  }
  return { sources, rows, updateRow, progress, failure, scan, cancel, remove, discard }
}
