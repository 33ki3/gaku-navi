import { renderHook, waitFor } from '@testing-library/react'
import { type PropsWithChildren, StrictMode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useWebMcp } from '../../hooks/useWebMcp'
import { WEB_MCP_TOOL_MANIFEST_NAMES } from '../../webmcp/manifest'
import { beginWebMcpLoading, finishWebMcpLoading } from '../../webmcp/readiness'
import type { WebMcpRuntime } from '../../webmcp/types'

import { createTestAchievementBindings } from '../fixtures/application'

const runtime: WebMcpRuntime = {
  ...createTestAchievementBindings(),
  getCards: () => [],
  getCardResult: () => undefined,
  effectiveCounts: {},
  getCardByName: () => new Map(),
  getCalculationSnapshot: () => {
    throw new Error('テストでは計算snapshotを使わない')
  },
  getFilterState: () => {
    throw new Error('テストではフィルター状態を使わない')
  },
  getPreferences: () => {
    throw new Error('テストでは表示設定を使わない')
  },
  getUserSupports: () => [],
  refreshFromStorage: () => Promise.resolve(),
  getUiState: () => {
    throw new Error('テストではUI状態を使わない')
  },
  controlUi: () => undefined,
}

function StrictModeWrapper({ children }: PropsWithChildren) {
  return <StrictMode>{children}</StrictMode>
}

afterEach(() => {
  finishWebMcpLoading()
  Reflect.deleteProperty(document, 'modelContext')
})

describe('useWebMcp', () => {
  it('非対応ブラウザではツール登録を開始しない', async () => {
    const { unmount } = renderHook(() => useWebMcp(runtime))
    await Promise.resolve()
    unmount()
    expect(document.modelContext).toBeUndefined()
  })

  it('起動時に待機を知らせ、ツールがすべて登録されてから解除する', async () => {
    const ready = vi.fn()
    let complete: (() => void) | undefined
    const last = new Promise<void>((resolve) => {
      complete = resolve
    })
    const registerTool = vi.fn().mockResolvedValue(undefined).mockReturnValueOnce(last)
    const waitForToolsUntil = vi.fn((pending: Promise<void>) => pending.then(ready))
    Object.defineProperty(document, 'modelContext', { configurable: true, value: { registerTool, waitForToolsUntil } })
    beginWebMcpLoading()
    expect(waitForToolsUntil).toHaveBeenCalledOnce()
    const { unmount, rerender } = renderHook(() => useWebMcp(runtime))
    // 初回のモジュール変換時間に依存せず、登録先が返す未完了のPromiseとは分けて待つ
    await vi.dynamicImportSettled()
    expect(registerTool).toHaveBeenCalledTimes(WEB_MCP_TOOL_MANIFEST_NAMES.length)
    rerender()
    expect(ready).not.toHaveBeenCalled()
    complete?.()
    await waitFor(() => expect(ready).toHaveBeenCalledOnce())
    expect(waitForToolsUntil).toHaveBeenCalledOnce()
    unmount()
  })

  it('待機通知が失敗しても登録し、起動中の中断で待機を残さない', async () => {
    const ready = vi.fn()
    const waitForToolsUntil = vi
      .fn((pending: Promise<void>) => pending.then(ready))
      .mockImplementationOnce(() => {
        throw new Error('利用不可')
      })
    const registerTool = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(document, 'modelContext', { configurable: true, value: { registerTool, waitForToolsUntil } })
    const first = renderHook(() => useWebMcp(runtime))
    await vi.dynamicImportSettled()
    expect(registerTool).toHaveBeenCalledTimes(WEB_MCP_TOOL_MANIFEST_NAMES.length)
    first.unmount()
    const next = renderHook(() => useWebMcp(runtime))
    next.unmount()
    await waitFor(() => expect(ready).toHaveBeenCalledOnce())
    expect(registerTool).toHaveBeenCalledTimes(WEB_MCP_TOOL_MANIFEST_NAMES.length)
  })

  it('同期・非同期の登録失敗が混じっても成功分をまとめて解除する', async () => {
    const { registerWebMcpTools } = await import('../../webmcp')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const syncFailure = new Error('同期登録失敗')
    const asyncFailure = new Error('非同期登録失敗')
    const registerTool = vi
      .fn()
      .mockImplementationOnce(() => {
        throw syncFailure
      })
      .mockRejectedValueOnce(asyncFailure)
      .mockResolvedValue(undefined)
    Object.defineProperty(document, 'modelContext', { configurable: true, value: { registerTool } })
    const controller = new AbortController()
    try {
      await registerWebMcpTools(() => runtime, controller.signal)
      expect(registerTool).toHaveBeenCalledTimes(WEB_MCP_TOOL_MANIFEST_NAMES.length)
      const signals = new Set(registerTool.mock.calls.map(([, options]) => options.signal))
      expect(signals.size).toBe(1)
      expect([...signals][0].aborted).toBe(true)
      expect(controller.signal.aborted).toBe(false)
      expect(warn.mock.calls.map(([, error]) => error)).toEqual([syncFailure, asyncFailure])
    } finally {
      controller.abort()
      warn.mockRestore()
    }
  })

  it('StrictModeでも現行世代だけを登録し、unmount時に全登録を解除する', async () => {
    const registerTool = vi.fn((tool: unknown, options?: { signal?: AbortSignal }): Promise<void> => {
      void tool
      void options
      return Promise.resolve()
    })
    Object.defineProperty(document, 'modelContext', {
      configurable: true,
      value: { registerTool },
    })

    const { unmount } = renderHook(() => useWebMcp(runtime), { wrapper: StrictModeWrapper })

    await vi.dynamicImportSettled()
    expect(registerTool).toHaveBeenCalledTimes(WEB_MCP_TOOL_MANIFEST_NAMES.length)
    const signals = registerTool.mock.calls
      .map((call) => call[1]?.signal)
      .filter((signal): signal is AbortSignal => signal !== undefined)
    expect(new Set(signals).size).toBe(1)
    const [signal] = signals
    if (!signal) throw new Error('登録signalが見つからない')
    expect(signal.aborted).toBe(false)

    unmount()
    expect(signal.aborted).toBe(true)
  })
})
