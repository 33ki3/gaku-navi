/** アプリケーションのエントリーポイント */
import { watchServiceWorkerUpdates } from './utils/serviceWorker'
import { initializeCardScoringWasm } from './utils/wasm/scoringInstance'
import { beginWebMcpLoading, finishWebMcpLoading } from './webmcp/readiness'

// ビルド済みのHTMLではハッシュ付きURL、タグがない場合は開発用の固定URLから取得する
async function fetchJsonAsset(name: string): Promise<unknown> {
  const url =
    document.querySelector<HTMLMetaElement>(`meta[name="json-${name}"]`)?.content ??
    `${import.meta.env.BASE_URL}assets/${name}.json`
  const response = await fetch(url)
  if (!response.ok) throw new Error(name + '.json request failed: ' + response.status)
  return response.json()
}

function renderStartupError(rootElement: HTMLElement, message: string, reloadLabel: string): void {
  rootElement.setAttribute('role', 'alert')
  rootElement.className = 'flex min-h-[120px] flex-col items-center justify-center gap-3 p-4 text-center'

  const description = document.createElement('p')
  description.textContent = message

  const reloadButton = document.createElement('button')
  reloadButton.type = 'button'
  reloadButton.className =
    'rounded border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-200'
  reloadButton.textContent = reloadLabel
  reloadButton.addEventListener('click', () => window.location.reload())

  rootElement.replaceChildren(description, reloadButton)
}

// 起動中に別タブが更新した場合も検知する。自分のタブでの登録は初期データの読み込み後に行う
const registerServiceWorker = import.meta.env.PROD ? watchServiceWorkerUpdates() : undefined
beginWebMcpLoading()

// UIの読み込みと並行して、カード・翻訳・WASMをそれぞれ1回だけ取得する
const applicationBootstrapPromise = import('./appBootstrap').catch(async (error: unknown) => {
  // WebKitで先読みの失敗が再読み込み後も残るため、転送量と本文サイズがともに0のJSだけを
  // キャッシュに問い合わせる。ここでは通信せず、リロード時に再取得できるようにする
  const failed = performance
    .getEntriesByType('resource')
    .filter(
      (entry) =>
        entry instanceof PerformanceResourceTiming &&
        entry.initiatorType === 'link' &&
        entry.name.endsWith('.js') &&
        entry.encodedBodySize === 0 &&
        entry.transferSize === 0,
    )
  await Promise.allSettled(failed.map(({ name }) => fetch(name, { cache: 'only-if-cached', mode: 'same-origin' })))
  throw error
})
void Promise.all([
  applicationBootstrapPromise,
  fetchJsonAsset('cards'),
  fetchJsonAsset('p-idol'),
  fetchJsonAsset('ja'),
  // 失敗時も翻訳の準備後に再読み込みを案内できるよう、初期化の結果を渡す
  Promise.allSettled([initializeCardScoringWasm()]),
])
  .then(async ([{ startApp }, rawCards, rawPIdols, rawLocale, [wasm]]) => {
    await startApp(rawCards, rawPIdols, rawLocale, wasm)
    void registerServiceWorker?.()
  })
  .catch((error: unknown) => {
    finishWebMcpLoading()
    console.error('Application entry failed:', error)
    const rootElement = document.getElementById('root')
    // 翻訳の初期化や追加のJS取得を待たず、読み込み済みのHTMLだけで案内を表示する
    const labels = document.querySelector<HTMLMetaElement>('meta[name="json-ja"]')?.dataset
    if (rootElement && labels?.loadFailed && labels.reload) {
      renderStartupError(rootElement, labels.loadFailed, labels.reload)
    }
  })
