/** 起動時のデータ取得と、翻訳を初期化できなかった場合の再読み込み案内を検証する */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const startApp = vi.fn()
vi.mock('../appBootstrap', () => ({ startApp }))
vi.mock('../utils/wasm/scoringInstance', () => ({ initializeCardScoringWasm: () => Promise.resolve() }))

beforeEach(() => {
  vi.resetModules()
  document.head.innerHTML = `
    <meta name="json-cards" content="/assets/cards-new.json">
    <meta name="json-p-idol" content="/assets/p-idol-new.json">
    <meta name="json-ja" content="/assets/ja-new.json" data-load-failed="取得失敗" data-reload="再試行">
  `
  document.body.innerHTML = '<div id="root"></div>'
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  startApp.mockClear()
  document.head.replaceChildren()
  document.body.replaceChildren()
})

describe('アプリの起動', () => {
  it('HTMLが指定したカードの取得が完了してから初期化する', async () => {
    let finish: ((response: Response) => void) | undefined
    const pending = new Promise<Response>((resolve) => {
      finish = resolve
    })
    const fetchAsset = vi.fn((url: string) => (url === '/assets/cards-new.json' ? pending : Response.json({})))
    vi.stubGlobal('fetch', fetchAsset)
    await import('../main')
    await vi.dynamicImportSettled()
    expect(fetchAsset).toHaveBeenCalledTimes(3)
    expect(fetchAsset).toHaveBeenCalledWith('/assets/cards-new.json')
    expect(startApp).not.toHaveBeenCalled()

    const cards = [{ name: '新カード' }]
    finish?.(Response.json(cards))
    await vi.waitFor(() => expect(startApp).toHaveBeenCalledOnce())
    expect(startApp.mock.calls[0][0]).toEqual(cards)
  })

  it.each(['cards', 'ja'])('%s の取得に失敗してもHTMLの案内を表示し、計算を開始しない', async (name) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', (url: string) =>
      url === `/assets/${name}-new.json` ? new Response(null, { status: 503 }) : Response.json({}),
    )
    await import('../main')
    await vi.dynamicImportSettled()
    expect(startApp).not.toHaveBeenCalled()
    expect(document.querySelector('[role="alert"] p')?.textContent).toBe('取得失敗')
    expect(document.querySelector('[role="alert"] button')?.textContent).toBe('再試行')
  })
})
