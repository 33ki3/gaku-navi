/** タップ後に発生するマウスイベントと、通常のホバーを区別できることを確認する */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { HelpTooltip } from '../../../components/ui/HelpTooltip'

afterEach(cleanup)

it('マウスイベントが発生する端末でも最初のタップで開き、次のタップで閉じる', () => {
  render(<HelpTooltip text="回数調整の説明" />)
  const button = screen.getByRole('button')
  fireEvent.pointerOver(button, { pointerType: 'touch' })
  fireEvent.pointerOut(button, { pointerType: 'touch' })
  fireEvent.mouseOver(button)
  fireEvent.mouseDown(button)
  fireEvent.click(button)
  expect(screen.queryByText('回数調整の説明')).not.toBeNull()
  fireEvent.click(button)
  expect(screen.queryByText('回数調整の説明')).toBeNull()
})

it('マウスではカーソルを重ねている間に説明が開く', () => {
  render(<HelpTooltip text="回数調整の説明" />)
  const button = screen.getByRole('button')
  fireEvent.pointerOver(button, { pointerType: 'mouse' })
  expect(screen.queryByText('回数調整の説明')).not.toBeNull()
  fireEvent.pointerOut(button, { pointerType: 'mouse' })
  expect(screen.queryByText('回数調整の説明')).toBeNull()
})
