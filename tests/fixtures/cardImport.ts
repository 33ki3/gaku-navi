/** スクショの操作テストと画面比較で同じ画像・カードを使う */
import { type Locator, type Page, expect } from '@playwright/test'

export const importCardName = '我々に不可能はないッ！'

/** 無地の画像、枠のみ、凸数だけを読める未知の絵柄を、共通の座標で用意する */
export async function createCardImportSample(page: Page, kind: 'frame' | 'empty' | 'marks' = 'frame') {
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

/** 候補の順位によらず、要確認のカードを同じ名前・0凸に確定する */
export async function confirmImportCard(viewer: Locator) {
  await viewer.getByRole('button', { name: '確認する', exact: true }).click()
  const picker = viewer.getByRole('combobox', { name: 'カード名' })
  await picker.fill('不可能')
  await viewer.getByRole('option', { name: importCardName, exact: true }).click()
  await expect(picker).toHaveValue(importCardName)
  await viewer.getByRole('button', { name: '0凸', exact: true }).click()
  await viewer.getByRole('button', { name: 'この内容にする' }).click()
}
