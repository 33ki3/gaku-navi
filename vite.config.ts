/// <reference types="vitest" />
import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { type Plugin, defineConfig, loadEnv } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import type ja from './src/i18n/locales/ja.json'

// GA4 gtagスニペットを<head>に挿入するプラグイン
// ページ読み込み後に遅延ロードしてメインスレッドのブロックを回避する
function gtagPlugin(gaId: string): Plugin {
  return {
    name: 'gtag',
    transformIndexHtml(html) {
      if (!gaId) return html
      const snippet = [
        '    <script>',
        '      window.addEventListener("load", function() {',
        '        setTimeout(function() {',
        `          var s = document.createElement("script");`,
        `          s.src = "https://www.googletagmanager.com/gtag/js?id=${gaId}";`,
        '          s.async = true;',
        '          document.head.appendChild(s);',
        '          window.dataLayer = window.dataLayer || [];',
        '          function gtag(){dataLayer.push(arguments);}',
        "          gtag('js', new Date());",
        `          gtag('config', '${gaId}');`,
        '        }, 0);',
        '      });',
        '    </script>',
      ].join('\n')
      return html.replace('</head>', `${snippet}\n    </head>`)
    },
  }
}

/**
 * cards.json・pIdol.json・ja.jsonをJavaScriptへ結合せず、ハッシュ付きJSON assetとして出力する
 * データ更新時もアプリ本体のJS・vendor・一覧画面用JSを再取得しない
 *
 * @param basePath - asset URLの基準パス
 * @returns JSON assetを提供するVite plugin
 */
function jsonAssetPlugin(basePath: string): Plugin {
  // ハッシュ付きURLと配信内容を常に同じ読み込み結果から作る
  function createAsset(name: string, file: string) {
    const data = JSON.parse(readFileSync(file, 'utf8'))
    const source = JSON.stringify(data)
    const hash = createHash('sha256').update(source).digest('hex').slice(0, 8)
    const fileName = `assets/${name}-${hash}.json`
    const attrs: Record<string, string> = { name: 'json-' + name, content: basePath + fileName }
    // 翻訳JSON自体を取得できない場合も再試行できるよう、起動エラーの2項目だけはHTMLにも持たせる
    if (name === 'ja') {
      const messages: typeof ja.ui.message = data.ui.message
      attrs['data-load-failed'] = messages.startup_load_failed
      attrs['data-reload'] = messages.error_boundary_reload
    }
    return { name, file, source, fileName, attrs }
  }
  const assets = [
    createAsset('cards', resolve(process.cwd(), 'src/data/json/cards.json')),
    createAsset('p-idol', resolve(process.cwd(), 'src/data/json/pIdol.json')),
    createAsset('ja', resolve(process.cwd(), 'src/i18n/locales/ja.json')),
  ]

  return {
    name: 'json-assets',
    configureServer(server) {
      server.watcher.add(assets.map(({ file }) => file))
      server.middlewares.use((request, response, next) => {
        const pathname = request.url?.split('?')[0]
        if (request.method !== 'GET') {
          next()
          return
        }

        const asset = assets.find(
          ({ name, fileName }) => pathname?.endsWith(fileName) || pathname?.endsWith('/' + name + '.json'),
        )
        if (asset === undefined) {
          next()
          return
        }

        response.statusCode = 200
        response.setHeader('Content-Type', 'application/json; charset=utf-8')
        response.setHeader('Cache-Control', 'no-store')
        response.end(asset.source)
      })
    },
    hotUpdate({ file }) {
      const index = assets.findIndex((asset) => asset.file === file)
      if (index < 0) return
      if (this.environment.name !== 'client') return []

      // 保存途中の不完全なJSONでは、直前のURLと内容を維持する
      try {
        assets[index] = createAsset(assets[index].name, file)
      } catch {
        return []
      }
      this.environment.hot.send({ type: 'full-reload' })
      return []
    },
    transformIndexHtml(_html, { bundle, chunk }) {
      // WebKitでfetch用の先読みと本取得が重複するため、JSONはURLだけを渡す。
      // UIは起動処理を待たず並行して読み込めるよう、一覧とその依存モジュールを先読みする
      const app = Object.values(bundle ?? {}).find((file) => file.type === 'chunk' && file.name === 'app-list')
      const scripts =
        app?.type === 'chunk' ? [app.fileName, ...app.imports.filter((file) => file !== chunk?.fileName)] : []
      return [
        ...assets.map(({ attrs }) => ({
          tag: 'meta',
          injectTo: 'head' as const,
          attrs,
        })),
        ...scripts.map((fileName) => ({
          tag: 'link',
          injectTo: 'head' as const,
          attrs: { rel: 'modulepreload', crossorigin: true, href: basePath + fileName },
        })),
      ]
    },
    generateBundle() {
      for (const { fileName, source } of assets) this.emitFile({ type: 'asset', fileName, source })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd())
  const basePath = env.VITE_BASE_PATH || '/gaku-navi/'

  return {
    base: basePath,
    plugins: [
      react(),
      jsonAssetPlugin(basePath),
      gtagPlugin(env.VITE_GA_ID || ''),
      VitePWA({
        manifest: false,
        scope: basePath,
        registerType: 'autoUpdate',
        injectRegister: null,
        workbox: {
          skipWaiting: true,
          clientsClaim: true,
          globPatterns: ['**/*.{js,css,html,wasm}', 'assets/*.json'],
          navigateFallbackDenylist: [/\/(sitemap\.xml|robots\.txt)$/],
          // WebMCPとスクショ認識は、使うときだけ取得する。特徴表はglobPatternsの対象外
          globIgnores: ['**/webmcp-*.js', '**/cardRecognition-*.js', '**/cardRecognitionWorker-*.js'],
        },
      }),
    ],
    build: {
      // 共通CSSは一覧のJSから動的に取得せず、HTMLから直接読み込む
      cssCodeSplit: false,
      rollupOptions: {
        output: {
          codeSplitting: {
            // UIとvendorの評価を待たずに採点用WASMを準備できるよう、起動時の処理を分ける
            includeDependenciesRecursively: false,
            groups: [
              {
                name: 'cardRecognition',
                priority: 3,
                test: (id) => id.includes('/src/') && id.includes('/cardRecognition/'),
              },
              {
                name: 'vendor',
                test: /[\\/]node_modules[\\/]/,
                priority: 1,
              },
              {
                // 計算機の表示と集計表示用フックを分離し、共通の状態管理は初期画面でも使う
                name: 'app-achievement',
                priority: 2,
                test: (id) =>
                  id.includes('/src/components/achievementCalculator/') ||
                  id.endsWith('/src/hooks/useLoopingHorizontalScroll.ts') ||
                  id.endsWith('/src/hooks/useAchievementCalculatorSummary.ts'),
              },
              {
                name: 'app-list',
                test: (id) =>
                  !id.endsWith('/src/main.tsx') &&
                  !id.endsWith('/src/utils/serviceWorker.ts') &&
                  !id.endsWith('/src/utils/wasm/scoringInstance.ts') &&
                  id.includes('/src/') &&
                  !id.includes('/src/webmcp/'),
              },
            ],
          },
        },
      },
    },
    test: {
      environment: 'jsdom',
      include: ['src/__tests__/**/*.test.{ts,tsx}'],
      setupFiles: ['./src/__tests__/setup.ts'],
    },
  }
})
