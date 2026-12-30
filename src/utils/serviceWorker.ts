/** アプリを制御するサービスワーカーの交代を監視し、更新後のHTMLから起動し直す */

/**
 * ダウンロードに失敗した後の再試行や、別タブからの更新でも実際に制御が切り替わった時だけ再読み込みする。
 * @returns 起動完了時に呼ぶ登録処理。利用できない環境では登録しない
 */
export function watchServiceWorkerUpdates() {
  try {
    const workers = navigator.serviceWorker
    if (!workers) return

    // 初回の制御開始では入力中の画面を維持する。既存の制御元が交代したらタブごとに一度だけ更新する
    let current = workers.controller
    function onChange() {
      const next = workers.controller
      if (!next || next === current) return
      if (current) {
        workers.removeEventListener('controllerchange', onChange)
        window.location.reload()
      }
      current = next
    }
    workers.addEventListener('controllerchange', onChange)

    return async () => {
      try {
        await workers.register(import.meta.env.BASE_URL + 'sw.js')
      } catch (error) {
        // オフラインなどで登録に失敗しても、読み込み済みのアプリはそのまま使える
        console.error('Service Worker registration failed:', error)
      }
    }
  } catch (error) {
    // ストレージへのアクセス自体が制限される環境でも起動を続ける
    console.error('Service Worker unavailable:', error)
  }
}
