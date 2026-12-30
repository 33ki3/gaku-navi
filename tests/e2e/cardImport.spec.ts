/** 手元のスクショや見本画像をリポジトリに置かず、Workerと所持状況の保存までを検証する */
import { type Page, expect, test } from '@playwright/test'
import { isRecord } from '../../src/utils/valueValidation'
import type { WebMcpToolDefinition } from '../../src/webmcp/types'
import { readAppStorageKeys } from '../fixtures/readAppStorageKeys'

declare global {
  interface Window {
    cardImportTools: Map<string, WebMcpToolDefinition>
  }
}

const keys = readAppStorageKeys()
const name = '我々に不可能はないッ！'
const initial = { [name]: -1, 選択外: 3 }

/** 無地の画像、枠のみ、凸数だけを読める未知の絵柄を、共通の座標で用意する */
async function sample(page: Page, kind: 'frame' | 'empty' | 'marks' = 'frame') {
  const url = await page.evaluate((kind) => {
    const canvas = document.createElement('canvas')
    canvas.width = 350
    canvas.height = 210
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas unavailable')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, 350, 210)
    if (kind !== 'empty') {
      ctx.fillStyle = '#202733'
      ctx.fillRect(14, 15, 320, 180)
      ctx.fillStyle = '#eee'
      ctx.fillRect(17, 18, 314, 174)
    }
    if (kind === 'marks') {
      // 暗い凸マーク、左下のLv、属性と虹帯を付ける。絵柄は実カードと異なる斜めのグラデーション
      const gradient = ctx.createLinearGradient(17, 18, 331, 192)
      gradient.addColorStop(0, '#bb3344')
      gradient.addColorStop(1, '#17398a')
      ctx.fillStyle = gradient
      ctx.fillRect(17, 18, 314, 174)
      const fill = (x: number, y: number, w: number, h: number, color: string) => {
        ctx.fillStyle = color
        ctx.fillRect(x + 14, y + 15, w, h)
      }
      fill(50, 164, 245, 11, '#5cd4f9')
      fill(267, 117, 44, 41, '#479fe4')
      fill(3, 98, 43, 62, '#404040')
      fill(9, 100, 15, 16, '#f4f4f4')
      fill(44, 123, 193, 39, '#525252')
    }
    return canvas.toDataURL()
  }, kind)
  return {
    name: kind === 'empty' ? 'blank.png' : 'unknown.png',
    mimeType: 'image/png',
    buffer: Buffer.from(url.split(',')[1], 'base64'),
  }
}

async function readUncaps(page: Page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}'), keys.uncaps)
}

async function registerUnknown(page: Page) {
  await page.getByRole('button', { name: 'スクショから凸数を入力' }).click()
  const viewer = page.getByRole('main', { name: 'スクショから凸数を入力' })
  await viewer.locator('input[type=file]').setInputFiles([await sample(page), await sample(page, 'empty')])
  await expect(viewer.getByRole('tab', { name: '要確認 1' })).toBeVisible()
  await expect(viewer.getByRole('button', { name: '0枚の変更を確認' })).toBeDisabled()
  await viewer.getByRole('button', { name: '確認する', exact: true }).click()
  const picker = viewer.getByRole('combobox', { name: 'カード名' })
  await picker.fill('不可能')
  await viewer.getByRole('option', { name, exact: true }).click()
  await expect(picker).toHaveValue(name)
  await viewer.getByRole('button', { name: '0凸', exact: true }).click()
  await viewer.getByRole('button', { name: 'この内容にする' }).click()
  return viewer
}

async function backup(page: Page) {
  const viewer = page.getByRole('main', { name: 'スクショから凸数を入力' })
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    viewer.getByRole('button', { name: '現在の設定をJSONで保存' }).click(),
  ])
  expect(download.suggestedFilename()).toMatch(/\.json$/)
  const stream = await download.createReadStream()
  const chunks: Buffer[] = []
  for await (const chunk of stream) chunks.push(chunk)
  return JSON.parse(Buffer.concat(chunks).toString('utf8')).data[keys.uncaps]
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(({ key, value }) => localStorage.setItem(key, JSON.stringify(value)), {
    key: keys.uncaps,
    value: initial,
  })
  await page.goto('./')
  await page.getByRole('button', { name: '凸数設定', exact: true }).first().click()
})

test('未知の枠から手動で登録し、既存JSONを保存、確認、取り消しできる', async ({ page }) => {
  const requests: { url: string; method: string }[] = []
  page.context().on('request', (r) => requests.push({ url: r.url(), method: r.method() }))
  // 画面は先読みしても、一覧にいる間は認識用のWorkerや特徴表は読み込まない
  const loaded = () => page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name))
  await expect
    .poll(async () => (await loaded()).some((url) => /cardRecognition-|CardImportPage\.tsx/.test(url)))
    .toBe(true)
  expect((await loaded()).some((url) => /cardRecognitionWorker|supportFeatures/.test(url))).toBe(false)
  const viewer = await registerUnknown(page)
  await expect(viewer.getByText('未所持 → 0凸')).toBeVisible()
  await viewer.getByRole('button', { name: '1枚の変更を確認' }).click()
  expect(await backup(page)).toEqual(initial)
  expect(await readUncaps(page)).toEqual(initial)
  await viewer.getByRole('button', { name: '1枚を反映' }).click()
  await expect(viewer.getByRole('status')).toHaveText('1枚の凸数を変更しました')
  expect(await readUncaps(page)).toEqual({ ...initial, [name]: 0 })
  await viewer.getByRole('button', { name: '今回の変更を取り消す' }).click()
  await expect(viewer.getByRole('status')).toHaveText('変更を取り消しました')
  expect(await readUncaps(page)).toEqual(initial)
  // 端末内で認識するため、スクショのアップロード（POSTなど）や照合用の見本画像の取得がないことを確認する
  expect(requests.filter((r) => r.method !== 'GET' || /^https?:.*\.(png|jpg|webp)(\?|$)/.test(r.url))).toEqual([])
})

test('要確認の候補をチェックだけで採用し、凸数が読めない枠は確認する操作を残す', async ({ page }) => {
  await page.getByRole('button', { name: 'スクショから凸数を入力' }).click()
  const viewer = page.getByRole('main', { name: 'スクショから凸数を入力' })
  await viewer.locator('input[type=file]').setInputFiles([await sample(page, 'marks'), await sample(page)])
  await expect(viewer.getByRole('tab', { name: '要確認 2' })).toBeVisible()
  const accept = viewer.getByRole('checkbox', { name: /を0凸として確認$/ })
  await expect(accept).not.toBeChecked()
  await accept.click()
  await expect(viewer.getByRole('tab', { name: '変更あり 1' })).toBeVisible()
  await viewer.getByRole('tab', { name: '要確認 1' }).click()
  await expect(viewer.getByRole('checkbox')).toHaveCount(0)
  await expect(viewer.getByRole('button', { name: '確認する', exact: true })).toBeVisible()
  await viewer.getByRole('button', { name: '1枚の変更を確認' }).click()
  await expect(viewer.getByText(/→ 0凸/)).toBeVisible()
  await expect(viewer.getByText('要確認の1件は反映しません。')).toBeVisible()
  expect(await readUncaps(page)).toEqual(initial)
})

test('一括入力の途中で画像が壊れていても次の画像を読み、追加時に前の枠を再利用しない', async ({ page }) => {
  await page.getByRole('button', { name: 'スクショから凸数を入力' }).click()
  const viewer = page.getByRole('main', { name: 'スクショから凸数を入力' })
  const input = viewer.locator('input[type=file]')
  const blank = await sample(page, 'empty')
  await input.setInputFiles([
    blank,
    { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('broken') },
    await sample(page),
  ])
  const imageError = viewer.getByRole('alert').filter({ hasText: '読み取れない画像' })
  await expect(imageError).toBeVisible()
  await expect(imageError).toHaveText(/\n/, { useInnerText: true })
  await expect(viewer.getByRole('tab', { name: '要確認 1' })).toBeVisible()
  await expect(viewer.getByRole('button', { name: /枚目の画像を取り消す$/ })).toHaveCount(2)
  await input.setInputFiles(blank)
  await expect(viewer.getByRole('button', { name: '3枚目の画像を取り消す' })).toBeVisible()
  await expect(viewer.getByRole('tab', { name: '要確認 1' })).toBeVisible()
  await expect(viewer.getByRole('alert')).toContainText('1、2、3枚目はサポートカード一覧ではない可能性')
  await expect(viewer.getByRole('alert')).toHaveText(/\n/, { useInnerText: true })
  expect(await readUncaps(page)).toEqual(initial)
})

test('一覧以外の画像を取り消し、未検出を手入力しても確認前に離れれば保存されない', async ({ page }) => {
  const open = page.getByRole('button', { name: 'スクショから凸数を入力' })
  await open.click()
  const viewer = page.getByRole('main', { name: 'スクショから凸数を入力' })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const input = viewer.locator('input[type=file]')
  const image = await sample(page, 'empty')
  await input.setInputFiles([image, image])
  await expect(viewer.getByRole('alert')).toContainText('1、2枚目はサポートカード一覧ではない可能性')
  await viewer.getByRole('button', { name: '1枚目の画像を取り消す' }).click()
  await expect(viewer.getByRole('alert')).toContainText('1枚目はサポートカード一覧ではない可能性')
  await viewer.getByRole('button', { name: '1枚目の画像を取り消す' }).click()
  await expect(viewer.getByRole('tablist')).toHaveCount(0)
  await expect(viewer.getByRole('alert')).toHaveCount(0)
  await input.setInputFiles([await sample(page)])
  await viewer.getByRole('tab', { name: '要確認 1' }).press('ArrowRight')
  await expect(viewer.getByRole('tab', { name: /^未検出 / })).toHaveAttribute('aria-selected', 'true')
  await viewer.getByRole('searchbox').fill(name)
  const card = viewer.getByRole('listitem', { name, exact: true })
  await expect(card).toContainText('未所持')
  await card.getByRole('button', { name: '入力' }).click()
  await card.getByRole('button', { name: '3凸', exact: true }).click()
  await card.getByRole('button', { name: 'この内容にする' }).click()
  await expect(viewer.getByRole('tab', { name: '変更あり 1' })).toHaveAttribute('aria-selected', 'true')
  await expect(viewer.getByText('未所持 → 3凸')).toBeInViewport()
  await viewer.getByRole('button', { name: '1枚の変更を確認' }).click()
  await page.getByRole('button', { name: 'サポート一覧へ戻る' }).click()
  await expect(open).toBeVisible()
  await open.click()
  await expect(viewer.getByRole('button', { name: 'スクショを選ぶ' })).toBeVisible()
  await expect(viewer.getByRole('tablist')).toHaveCount(0)
  expect(await readUncaps(page)).toEqual(initial)
})

test('サポカ一覧とカードの修正で同じ読みを探し、入力しなくても候補から選べる', async ({ page }) => {
  const target = 'いたずらチャンス♪'
  const search = page.getByRole('searchbox', { name: 'サポート名 / Pアイテム / スキルカード' })
  await search.fill('ｲﾀｽﾞﾗちゃんす')
  const entry = page.getByTestId('support-card').filter({ has: page.getByRole('heading', { name: target }) })
  await expect(entry).toHaveCount(1)
  await expect(entry).toBeVisible()
  const selected = entry.getByRole('button', { name: '4凸', exact: true })
  await expect(selected).toHaveAttribute('aria-pressed', 'true')
  const color = await selected.evaluate((button) => getComputedStyle(button).backgroundColor)
  await page.getByRole('button', { name: 'スクショから凸数を入力' }).click()
  const viewer = page.getByRole('main', { name: 'スクショから凸数を入力' })
  await expect(page.getByRole('banner').getByText('サポート一覧へ戻る')).toBeVisible()
  await viewer.locator('input[type=file]').setInputFiles([await sample(page, 'marks')])
  await viewer.getByRole('button', { name: '確認する', exact: true }).click()
  await expect(viewer.getByRole('checkbox', { name: /を0凸として確認/ })).not.toBeChecked()
  const zero = viewer.getByRole('button', { name: '0凸', exact: true })
  await expect(zero).toHaveAttribute('aria-pressed', 'true')
  const highlight = zero.locator('..').locator('span[aria-hidden=true]')
  await expect(highlight).toHaveCSS('background-color', color)
  await expect(highlight).toHaveCSS('transition-property', 'none')
  const picker = viewer.getByRole('combobox', { name: 'カード名' })
  await viewer.getByRole('button', { name: 'すべてのサポートカード' }).click()
  const second = viewer.getByRole('option').nth(1)
  const secondName = await second.innerText()
  await second.click()
  await expect(picker).toHaveValue(secondName)
  await picker.fill('ｲﾀｽﾞﾗちゃんす')
  await expect(viewer.getByRole('option')).toHaveText(target)
  // 変換終了の直後に isComposing が false の Enter が届いても一覧を閉じない
  await picker.evaluate((input) => {
    input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
    input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }))
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  })
  await expect(picker).toHaveAttribute('aria-expanded', 'true')
  await picker.press('ArrowDown')
  await picker.press('Enter')
  await expect(picker).toHaveValue(target)
  await viewer.getByRole('button', { name: 'この内容にする' }).click()
  await expect(viewer.getByRole('listitem', { name: target })).toContainText('4凸 → 0凸')
  expect(await readUncaps(page)).toEqual(initial)
})

test('未検出をまとめて未所持にする操作だけを外せる。保存と取り消しは元々無かったキーも区別する', async ({ page }) => {
  const viewer = await registerUnknown(page)
  await viewer.getByRole('tab', { name: /^未検出 / }).click()
  const search = viewer.getByRole('searchbox', { name: 'カード名で検索' })
  await expect(search).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await search.fill('ｲﾀｽﾞﾗ')
  const bulk = viewer.getByRole('checkbox', { name: /まとめて未所持にする/ })
  await expect(bulk).not.toBeChecked()
  const single = viewer.getByRole('checkbox', { name: 'いたずらチャンス♪を未所持にする' })
  await single.check()
  await expect(viewer.getByRole('button', { name: '2枚の変更を確認' })).toBeEnabled()
  await single.uncheck()
  await bulk.check()
  await expect(viewer.getByText('4凸 → 未所持')).toBeVisible()
  await bulk.uncheck()
  await expect(viewer.getByRole('button', { name: '1枚の変更を確認' })).toBeEnabled()
  await bulk.check()
  await viewer.getByRole('checkbox', { name: 'いたずらチャンス♪を未所持にする' }).uncheck()
  await viewer.getByRole('button', { name: /枚の変更を確認$/ }).click()
  await expect(viewer.getByText(/このうち未検出の.+枚を未所持にします/)).toBeVisible()
  await expect(viewer.getByRole('list', { name: '選択したスクショ' }).locator('img')).toHaveCount(2)
  await expect(viewer.getByRole('button', { name: /枚目の画像を取り消す$/ })).toHaveCount(0)
  await expect(viewer.getByRole('listitem').filter({ hasText: name }).locator('img')).toHaveCount(1)
  await expect(viewer.getByText('いたずらチャンス♪')).toHaveCount(0)
  await expect(viewer.getByRole('checkbox')).toHaveCount(0)
  await viewer.getByRole('button', { name: '戻る', exact: true }).click()
  await expect(single).not.toBeChecked()
  await viewer.getByRole('checkbox', { name: '念入りにストレッチを未所持にする' }).uncheck()
  await viewer.getByRole('button', { name: /枚の変更を確認$/ }).click()
  await expect(viewer.getByText('念入りにストレッチ', { exact: true })).toHaveCount(0)
  expect(await readUncaps(page)).toEqual(initial)
  await viewer.getByRole('button', { name: /枚を反映$/ }).click()
  await expect(viewer.getByRole('status')).toContainText('凸数を変更しました')
  const saved = await readUncaps(page)
  expect(saved).toMatchObject({ [name]: 0, 楽しく悩もう: -1, 選択外: 3 })
  expect(saved).not.toHaveProperty('いたずらチャンス♪')
  expect(saved).not.toHaveProperty('念入りにストレッチ')
  await viewer.getByRole('button', { name: '今回の変更を取り消す' }).click()
  await expect(viewer.getByRole('status')).toHaveText('変更を取り消しました')
  expect(await readUncaps(page)).toEqual(initial)
})

test('凸数を初めて設定する時も、未編集の状態をJSONに残せる', async ({ page }) => {
  await page.evaluate((key) => {
    localStorage.removeItem(key)
    window.dispatchEvent(new StorageEvent('storage', { key, newValue: null }))
  }, keys.uncaps)
  const viewer = await registerUnknown(page)
  await expect(viewer.getByText('4凸 → 0凸')).toBeVisible()
  await viewer.getByRole('button', { name: '1枚の変更を確認' }).click()
  expect(await backup(page)).toEqual({})
  expect(await page.evaluate((key) => localStorage.getItem(key), keys.uncaps)).toBeNull()
  await viewer.getByRole('button', { name: '1枚を反映' }).click()
  expect(await readUncaps(page)).toEqual({ [name]: 0 })
  await viewer.getByRole('button', { name: '今回の変更を取り消す' }).click()
  expect(await readUncaps(page)).toEqual({})
})

test('WebMCPは画像を取得せず、候補の修正だけを画面に反映し、保存は本人の確認を待つ', async ({ page }) => {
  // ブラウザ側の登録口だけを用意し、アプリが実際に公開したツールを操作する
  await page.addInitScript(() => {
    window.cardImportTools = new Map()
    Object.defineProperty(document, 'modelContext', {
      configurable: true,
      value: {
        async registerTool(tool: WebMcpToolDefinition, options?: { signal: AbortSignal }) {
          window.cardImportTools.set(tool.name, tool)
          options?.signal.addEventListener('abort', () => window.cardImportTools.delete(tool.name))
        },
      },
    })
  })
  await page.reload()
  await page.waitForFunction(() => window.cardImportTools.has('control_app_ui'))
  const call = (tool: string, input: Record<string, unknown>) =>
    page.evaluate(({ tool, input }) => window.cardImportTools.get(tool)?.execute(input), { tool, input })
  const control = (action: string, data: Record<string, unknown> = {}) => call('control_app_ui', { action, ...data })
  const results = (importTab: string) =>
    call('get_current_app_state', { sections: ['card_import'], importTab, cardMap: { limit: 1 } })
  const firstId = async (tab: string) => {
    const result = await results(tab)
    if (!isRecord(result) || !isRecord(result.sections) || !isRecord(result.sections.card_import))
      throw new Error('取り込み結果がありません')
    const { items } = result.sections.card_import
    if (!Array.isArray(items) || !isRecord(items[0]) || typeof items[0].rowId !== 'number')
      throw new Error('行番号を取得できません')
    return items[0].rowId
  }

  expect(await control('open_card_import')).toMatchObject({ applied: true, changed: true })
  const viewer = page.getByRole('main', { name: 'スクショから凸数を入力' })
  await expect(viewer.getByRole('button', { name: 'スクショを選ぶ' })).toBeVisible()
  await viewer.locator('input[type=file]').setInputFiles(await sample(page))
  await expect(viewer.getByRole('tab', { name: '要確認 1' })).toBeVisible()
  expect(await control('open_card_import')).toMatchObject({ changed: false })
  const summary = await call('get_current_app_state', {})
  expect(summary).toMatchObject({
    summary: { ui: { cardImport: { images: 1, warnings: [1], counts: { uncertain: 1 } } } },
    sections: {},
  })
  expect(JSON.stringify([summary, await results('uncertain')])).not.toMatch(
    /unknown\.png|blob:|data:image|region|thumbnail/,
  )
  const rowId = await firstId('uncertain')
  expect(await control('edit_card_import', { rowId, cardName: name, uncap: 0 })).toMatchObject({
    changed: true,
    saved: false,
  })
  await expect(viewer.getByText('未所持 → 0凸')).toBeVisible()
  expect(await control('edit_card_import', { rowId, cardName: name, uncap: 3 })).toMatchObject({
    error: { code: 'stale' },
  })
  expect(await control('edit_card_import', { rowId: await firstId('changed'), uncap: 2 })).toMatchObject({
    saved: false,
  })
  await expect(viewer.getByText('未所持 → 2凸')).toBeVisible()
  expect(await results('missing')).toMatchObject({
    sections: { card_import: { tab: 'missing', items: [{ after: null, selected: false }] } },
  })
  const target = await firstId('changed')
  await viewer.getByRole('button', { name: '1枚の変更を確認' }).click()
  expect(await control('edit_card_import', { rowId: target, uncap: 1 })).toMatchObject({ error: { code: 'stale' } })
  expect(await readUncaps(page)).toEqual(initial)
  await viewer.getByRole('button', { name: '1枚を反映' }).click()
  expect(await readUncaps(page)).toEqual({ ...initial, [name]: 2 })
  await page.getByRole('button', { name: 'サポート一覧へ戻る' }).click()
  await expect(viewer).toHaveCount(0)
  expect(await results('changed')).toMatchObject({ sections: { card_import: null } })
})
