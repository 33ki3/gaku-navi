import { act, renderHook } from '@testing-library/react'
import { useCallback, useState } from 'react'
import { describe, expect, it } from 'vitest'

import { useCommandStatePort } from '../../hooks/useCommandStatePort'
import { ApplicationDomain } from '../../types/application'

describe('useCommandStatePort', () => {
  it('描画前に2件保存した場合も、更新前と途中の描画では最新の確定値を戻さない', async () => {
    const { result, rerender } = renderHook(
      (value: { count: number }) => useCommandStatePort(ApplicationDomain.Calculation, value, () => {}),
      { initialProps: { count: 0 } },
    )
    await result.current.commit({ count: 1 })
    await result.current.commit({ count: 2 })
    const latest = result.current.getSnapshot()
    const synchronized = result.current.waitForRevision?.(latest.revision, 100)
    for (const count of [0, 1, 2]) {
      rerender({ count })
      expect(result.current.getSnapshot()).toBe(latest)
    }
    expect(await synchronized).toBe(true)
    rerender({ count: 3 })
    expect(result.current.getSnapshot().value.count).toBe(3)
  })

  it.each([true, false])('描画前に元の値へ戻すときも確定値を優先する（公開失敗 %s）', async (fail) => {
    const { result, rerender } = renderHook(
      (value: { count: number }) =>
        useCommandStatePort(ApplicationDomain.Calculation, value, (next) => {
          if (fail && next.count === 0) throw new Error('公開失敗')
        }),
      { initialProps: { count: 0 } },
    )
    expect((await result.current.commit({ count: 1 })).ok).toBe(true)
    expect((await result.current.commit({ count: 0 })).ok).toBe(!fail)
    const latest = result.current.getSnapshot()
    const synchronized = result.current.waitForRevision?.(latest.revision, 100)
    expect(latest.value.count).toBe(fail ? 1 : 0)
    for (const count of fail ? [0, 1] : [1, 0]) {
      rerender({ count })
      expect(result.current.getSnapshot()).toBe(latest)
    }
    expect(await synchronized).toBe(true)
  })

  it('Reactへ反映されたrevisionだけを同期完了として返す', async () => {
    const { result } = renderHook(() => {
      const [value, setValue] = useState({ count: 0 })
      return { value, port: useCommandStatePort(ApplicationDomain.Calculation, value, setValue) }
    })
    const initialRevision = result.current.port.getSnapshot().revision
    let commandResult = await result.current.port.commit({ count: 0 })
    expect(commandResult).toMatchObject({ ok: true, changed: false, revision: initialRevision })

    await act(async () => {
      commandResult = await result.current.port.commit({ count: 1 }, { expectedRevision: initialRevision })
    })
    if (!commandResult.ok) throw new Error('command should succeed')

    expect(result.current.value).toEqual({ count: 1 })
    await expect(result.current.port.waitForRevision?.(commandResult.revision, 20)).resolves.toBe(true)
  })

  it('古いrevisionのcommitではReact stateを変更しない', async () => {
    const { result } = renderHook(() => {
      const [value, setValue] = useState({ count: 0 })
      return { value, port: useCommandStatePort(ApplicationDomain.Calculation, value, setValue) }
    })
    const staleRevision = result.current.port.getSnapshot().revision

    await act(async () => {
      await result.current.port.commit({ count: 1 })
    })
    await act(async () => {
      const stale = await result.current.port.commit({ count: 2 }, { expectedRevision: staleRevision })
      expect(stale).toMatchObject({ ok: false, error: { code: 'stale_revision' } })
    })

    expect(result.current.value).toEqual({ count: 1 })
  })

  it('公開した値より古いReact stateでcommand revisionを上書きしない', async () => {
    const { result } = renderHook(() => {
      const [value, setValue] = useState({ count: 0 })
      const publish = useCallback((nextValue: { count: number }) => {
        setValue({ count: 0 })
        window.setTimeout(() => setValue(nextValue), 20)
      }, [])
      return { value, port: useCommandStatePort(ApplicationDomain.Calculation, value, publish) }
    })
    let commandRevision: string | undefined
    await act(async () => {
      const commandResult = await result.current.port.commit({ count: 1 })
      if (!commandResult.ok) throw new Error('command should succeed')
      commandRevision = commandResult.revision
    })
    const stateAfterStaleRender = result.current.port.getSnapshot().value
    let synchronized = false
    const waiting = commandRevision ? result.current.port.waitForRevision?.(commandRevision, 100) : undefined

    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 40))
    })
    synchronized = (await waiting) === true

    expect(stateAfterStaleRender).toEqual({ count: 1 })
    expect(synchronized).toBe(true)
    expect(result.current.value).toEqual({ count: 1 })
  })
})
