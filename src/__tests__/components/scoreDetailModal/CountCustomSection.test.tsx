/** Pアイテムの発動回数と提供アクションの調整欄を検証する */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { CountCustomSection } from '../../../components/scoreDetailModal/CountCustomSection'
import * as data from '../../../data'
import ja from '../../../i18n/locales/ja.json'
import * as enums from '../../../types/enums'

afterEach(cleanup)

it.each([
  [0, 0],
  [1, 1],
  [3, 2],
])('相談%d回で居眠り注意！の発動回数を%d回と表示する', (count, expected) => {
  const card = data.AllCards.find((entry) => entry.p_item?.name === '居眠り注意！')!
  render(
    <CountCustomSection
      card={card}
      selfTriggerCustom={{}}
      pItemCountCustom={{}}
      autoCounts={{ [enums.ActionIdType.Consult]: count }}
      onSelfTriggerChange={vi.fn()}
      onRemoveSelfTrigger={vi.fn()}
      onPItemCountChange={vi.fn()}
      onRemovePItemCount={vi.fn()}
    />,
  )
  const row = within(screen.getByText('居眠り注意！').parentElement!)
  expect(row.getByDisplayValue(String(expected))).toBeDefined()
})

it('好き放題アレンジ♪の獲得・削除の内訳をそれぞれ変更できる', () => {
  const card = data.AllCards.find((entry) => entry.name === 'いたずらチャンス♪')!
  const onChange = vi.fn()
  render(
    <CountCustomSection
      card={card}
      selfTriggerCustom={{}}
      pItemCountCustom={{}}
      autoCounts={{ [enums.ActionIdType.SpLessonDa]: 2 }}
      onSelfTriggerChange={onChange}
      onRemoveSelfTrigger={vi.fn()}
      onPItemCountChange={vi.fn()}
      onRemovePItemCount={vi.fn()}
    />,
  )

  const labels = ja.score.action
  const action = enums.ActionIdType
  for (const [label, id] of [
    [labels.mental_acquire, action.MSkillAcquire],
    [labels.active_acquire, action.ASkillAcquire],
    [labels.mental_delete, action.MSkillDelete],
    [labels.active_delete, action.ASkillDelete],
  ] as const) {
    const row = within(screen.getByText(label).parentElement!)
    const input = row.getByDisplayValue('0')
    fireEvent.change(input, { target: { value: '1' } })
    fireEvent.blur(input)
    expect(onChange).toHaveBeenLastCalledWith(id, 1)
  }
})

it('Pアイテムの発動可能回数が戻るとメンタル獲得の保存値を再表示する', () => {
  const card = data.AllCards.find((entry) => entry.name === 'いたずらチャンス♪')!
  const action = enums.ActionIdType
  const onChange = vi.fn()
  const onRemove = vi.fn()
  const section = (count: number) => (
    <CountCustomSection
      card={card}
      selfTriggerCustom={{ [action.MSkillAcquire]: 2 }}
      pItemCountCustom={{ [action.SpLessonDa]: count }}
      autoCounts={{ [action.SpLessonDa]: 2 }}
      onSelfTriggerChange={onChange}
      onRemoveSelfTrigger={onRemove}
      onPItemCountChange={vi.fn()}
      onRemovePItemCount={vi.fn()}
    />
  )
  const { rerender } = render(section(2))
  for (const count of [2, 1, 0, 2]) {
    rerender(section(count))
    const row = within(screen.getByText(ja.score.action.mental_acquire).parentElement!)
    expect(row.getByDisplayValue(String(count))).toBeDefined()
  }
  expect(onChange).not.toHaveBeenCalled()
  expect(onRemove).not.toHaveBeenCalled()
})

it('美鈴からの贈り物の強化回数と各入力上限がVoのSPレッスン回数に追従する', () => {
  const card = data.AllCards.find((entry) => entry.name === '今はあえて、背を向けて')!
  const action = enums.ActionIdType
  const labels = ja.score.action
  const section = (count: number) => (
    <CountCustomSection
      card={card}
      selfTriggerCustom={{ [action.MSkillEnhance]: 2 }}
      pItemCountCustom={{}}
      autoCounts={{ [action.SpLessonVo]: count }}
      onSelfTriggerChange={vi.fn()}
      onRemoveSelfTrigger={vi.fn()}
      onPItemCountChange={vi.fn()}
      onRemovePItemCount={vi.fn()}
    />
  )
  const { rerender } = render(section(2))
  for (const count of [2, 1, 0, 2]) {
    rerender(section(count))
    for (const label of [labels.skill_enhance, labels.mental_enhance, labels.active_enhance]) {
      const row = within(screen.getByText(label).parentElement!)
      const value = label === labels.active_enhance ? 0 : count
      expect(row.getByDisplayValue(String(value))).toBeDefined()
      expect(row.getByText(ja.ui.symbol.plus).hasAttribute('disabled')).toBe(value === count)
    }
  }
})
