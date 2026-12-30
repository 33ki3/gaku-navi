/** 一括反映や別タブの通知を、遅延保存された古い凸数で巻き戻さないことを検証する */
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as constant from '../../constant'
import { useCardUncaps } from '../../hooks/useCardUncaps'
import { getUserDataJson } from '../../utils/exportImport'

const key = constant.UNCAP_STORAGE_KEY
const flush = () =>
  act(() => {
    vi.advanceTimersByTime(constant.FILTER_SAVE_DEBOUNCE_MS + 1)
  })
beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.useRealTimers()
})

describe('凸数の保存', () => {
  it('初回起動後は未編集でも空の凸数設定を保存し、データ管理のJSONに含める', () => {
    renderHook(useCardUncaps)
    expect(localStorage.getItem(key)).toBeNull()
    flush()
    expect(localStorage.getItem(key)).toBe('{}')
    expect(JSON.parse(getUserDataJson()).data).toHaveProperty(key, {})
  })

  it('初回保存の待機中に別タブで登録された凸数は通知が届く前でも上書きしない', () => {
    renderHook(useCardUncaps)
    localStorage.setItem(key, '{"既存":2}')
    flush()
    expect(localStorage.getItem(key)).toBe('{"既存":2}')
  })

  it('別タブからの削除通知で初回保存を取り消し、空の設定を作り直さない', () => {
    renderHook(useCardUncaps)
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key, newValue: null }))
    })
    flush()
    expect(localStorage.getItem(key)).toBeNull()
  })

  it('既存値の読み込みや保存済みのデータ反映だけでは書き込まない', () => {
    localStorage.setItem(key, '破損')
    const { result } = renderHook(useCardUncaps)
    flush()
    expect(localStorage.getItem(key)).toBe('破損')
    act(() => {
      result.current.applyCardUncaps({ 既存: 1 })
    })
    flush()
    expect(localStorage.getItem(key)).toBe('破損')
  })

  it('手入力はまとめて保存し、一括反映はすぐ保存して以前のタイマーを止める', () => {
    const { result } = renderHook(useCardUncaps)
    act(() => {
      result.current.setCardUncap('既存', 1)
      result.current.setCardUncap('既存', 2)
    })
    expect(localStorage.getItem(key)).toBeNull()
    flush()
    expect(JSON.parse(localStorage.getItem(key) ?? '{}')).toEqual({ 既存: 2 })
    act(() => {
      result.current.setCardUncap('既存', 3)
    })
    act(() => {
      result.current.setCardUncaps({ 既存: 0 })
    })
    expect(localStorage.getItem(key)).toBe('{"既存":0}')
    localStorage.setItem(key, '{"既存":1}')
    flush()
    expect(localStorage.getItem(key)).toBe('{"既存":1}')
  })
})
