/** ツール本体を読み込む前に、アプリの起動から登録完了までの待機をブラウザへ伝える */
let finishLoading: (() => void) | undefined

/** 初回は起動時、開発中の再登録ではフックから呼び、同じ登録を二重に通知しない */
export function beginWebMcpLoading(): void {
  const context = document.modelContext
  if (finishLoading || !context?.waitForToolsUntil) return
  try {
    context.waitForToolsUntil(
      new Promise<void>((resolve) => {
        finishLoading = resolve
      }),
    )
  } catch {
    // 補助APIを使えない環境でも、画面の起動とツール登録を続ける
    finishWebMcpLoading()
  }
}

/** 起動失敗や登録中断の場合もブラウザを待たせ続けない */
export function finishWebMcpLoading(): void {
  finishLoading?.()
  finishLoading = undefined
}
