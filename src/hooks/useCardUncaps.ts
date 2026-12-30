/**
 * サポート凸数管理フック
 *
 * 各サポートの「凸数（上限解放レベル）」を管理する
 * 0凸〜4凸まであり、凸数に応じてアビリティの効果量が変わる
 * 変更はブラウザの保存領域へ自動保存される
 */
import { useCallback, useEffect, useState } from 'react'
import * as constant from '../constant'
import * as enums from '../types/enums'
import { isUncapRecord } from '../utils/storageCollectionValidation'
import { loadCardUncaps, saveCardUncaps } from '../utils/uncapStorage'
import { useStorageEvent } from './useStorageEvent'

/** 初回の空データと手入力だけを遅延保存し、復元や一括反映では保存を予約しない */
interface UncapState {
  cardUncaps: Record<string, enums.UncapType>
  pending?: enums.UncapSaveReason
}

/** useCardUncaps の返却型 */
interface CardUncapsState {
  /** サポート名→凸数のマッピング（例: { "サポート名": 4 }） */
  cardUncaps: Record<string, enums.UncapType>
  /** サポートの凸数を取得する。未設定なら4凸を返す */
  getCardUncap: (cardName: string) => enums.UncapType
  /** 特定のサポートの凸数を変更する */
  setCardUncap: (cardName: string, uncap: enums.UncapType) => void
  /** 複数サポートの凸数をまとめて変更する */
  setCardUncaps: (uncaps: Record<string, enums.UncapType>) => boolean
  /** 保存を行わず、確定済みの凸数だけを画面へ反映する */
  applyCardUncaps: (uncaps: Record<string, enums.UncapType>) => boolean
}

/**
 * サポートの凸数を管理するフック
 *
 * ページを読み込んだときブラウザの保存領域から復元し、
 * 変更があるたびに自動で保存する
 *
 * @returns 凸数データと、取得・更新のための関数
 */
export function useCardUncaps(): CardUncapsState {
  // 初回のデータ管理でも、未編集の凸数設定を空の対応表として書き出せるようにする
  const [{ cardUncaps, pending }, setCardUncapsState] = useState<UncapState>(() => {
    const saved = loadCardUncaps()
    return saved === null ? { cardUncaps: {}, pending: enums.UncapSaveReason.Initialize } : { cardUncaps: saved }
  })

  useEffect(() => {
    if (!pending) return
    const timer = setTimeout(() => {
      // 待機中に別タブが保存していれば、通知が届く前でも空の対応表で上書きしない
      if (pending === enums.UncapSaveReason.Initialize && loadCardUncaps() !== null) return
      saveCardUncaps(cardUncaps)
    }, constant.FILTER_SAVE_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [cardUncaps, pending])

  // 別タブで変更された凸数を、リロードせずに現在の画面へ反映する
  useStorageEvent(constant.UNCAP_STORAGE_KEY, () => setCardUncapsState({ cardUncaps: loadCardUncaps() ?? {} }))

  // 特定サポートの凸数を更新する
  const setCardUncap = useCallback((cardName: string, uncap: enums.UncapType) => {
    // カード名が空、または凸数の選択肢外なら画面へ入れない
    if (cardName.trim() === '' || !isUncapRecord({ [cardName]: uncap })) return
    setCardUncapsState((prev) => ({
      cardUncaps: { ...prev.cardUncaps, [cardName]: uncap },
      pending: enums.UncapSaveReason.Edit,
    }))
  }, [])

  /** 複数サポートの凸数を置き換える */
  const setCardUncaps = useCallback((uncaps: Record<string, enums.UncapType>): boolean => {
    // 一括置換は全カード名と凸数を検証し、受け取った内容へ一覧全体を置き換える
    if (!isUncapRecord(uncaps)) return false
    const nextUncaps = { ...uncaps }
    // 保存成功を確認してから画面を更新し、保存内容と表示の不一致を作らない
    if (!saveCardUncaps(nextUncaps)) return false
    setCardUncapsState({ cardUncaps: nextUncaps })
    return true
  }, [])

  // 保存を行わず、インポートやcommandで確定した凸数だけを画面へ反映する
  const applyCardUncaps = useCallback((uncaps: Record<string, enums.UncapType>): boolean => {
    if (!isUncapRecord(uncaps)) return false
    setCardUncapsState({ cardUncaps: { ...uncaps } })
    return true
  }, [])

  // サポートの凸数を取得し、未設定なら既定値を返す
  const getCardUncap = useCallback(
    (cardName: string): enums.UncapType => {
      return cardUncaps[cardName] ?? constant.DEFAULT_UNCAP
    },
    [cardUncaps],
  )

  return { cardUncaps, getCardUncap, setCardUncap, setCardUncaps, applyCardUncaps }
}
