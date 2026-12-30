/** 一括反映や別タブの通知を、遅延保存された古い凸数で巻き戻さないことを検証する */
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as constant from '../../constant'
import { useCardUncaps } from '../../hooks/useCardUncaps'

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
