/** サービスワーカーの初回登録・更新の再試行・登録できない環境での動作を検証する */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { watchServiceWorkerUpdates } from '../../utils/serviceWorker'

function setup(installed: boolean) {
  const workers = Object.assign(new EventTarget(), {
    controller: installed ? {} : null,
    register: vi.fn(),
  })
  const reload = vi.fn()
  vi.stubGlobal('navigator', { serviceWorker: workers })
  vi.stubGlobal('window', { location: { reload } })
  const start = watchServiceWorkerUpdates()
  function change(controller: object | null) {
    workers.controller = controller
    workers.dispatchEvent(new Event('controllerchange'))
  }
  return { workers, start, reload, change }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('サービスワーカーの更新', () => {
  it('登録は起動後まで待ち、初回の制御開始と同じ制御元の通知では再読み込みしない', async () => {
    const { workers, start, change, reload } = setup(false)
    expect(workers.register).not.toHaveBeenCalled()
    await start?.()
    expect(workers.register).toHaveBeenCalledWith(import.meta.env.BASE_URL + 'sw.js')
    const first = {}
    change(first)
    change(first)
    expect(reload).not.toHaveBeenCalled()
    change({})
    change({})
    expect(reload).toHaveBeenCalledOnce()
  })

  it('自タブの登録前に別タブで更新しても、制御元の交代を見落とさない', () => {
    const { change, reload } = setup(true)
    change(null)
    expect(reload).not.toHaveBeenCalled()
    change({})
    expect(reload).toHaveBeenCalledOnce()
  })

  it('登録に失敗しても起動を止めず、その後の交代を検知する', async () => {
    const { workers, start, change, reload } = setup(true)
    const error = new Error('offline')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    workers.register.mockRejectedValue(error)
    await start?.()
    expect(reload).not.toHaveBeenCalled()
    change({})
    expect(reload).toHaveBeenCalledOnce()
  })

  it('サービスワーカーを使えない環境でも起動を妨げない', () => {
    vi.stubGlobal('navigator', {})
    expect(watchServiceWorkerUpdates()).toBeUndefined()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('navigator', {
      get serviceWorker() {
        throw new Error('blocked')
      },
    })
    expect(watchServiceWorkerUpdates()).toBeUndefined()
  })
})
