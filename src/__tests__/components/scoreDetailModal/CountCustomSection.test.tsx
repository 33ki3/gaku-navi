/** 一覧と編成結果で共通の回数調整を、実カードと保存用のフックで検証する */
import { useContext } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { CountCustomSection } from '../../../components/scoreDetailModal/CountCustomSection'
import { EffectiveActionCountsContext } from '../../../contexts/CardContext'
import { useCardCountCustom } from '../../../hooks/useCardCountCustom'
import type { SupportCard } from '../../../types/card'
import * as enums from '../../../types/enums'
import { createCardScoreCalculationContext } from '../../../utils/calculator/calculateCardScores'
import { resolveEffectTrigger } from '../../../utils/pItemResolver'
import { createDefaultSettings } from '../../../utils/scoreSettings'
import { createTestCardByName } from '../../fixtures/cards'

const cardByName = createTestCardByName()

function CountEditor({ card }: { card: SupportCard }) {
  const custom = useCardCountCustom()
  return (
    <CountCustomSection
      card={card}
      autoCounts={useContext(EffectiveActionCountsContext)}
      selfTriggerCustom={custom.cardCountCustom[card.name]?.selfTrigger ?? {}}
      pItemCountCustom={custom.cardCountCustom[card.name]?.pItemCount ?? {}}
      onSelfTriggerChange={(action, count) => custom.setSelfTrigger(card.name, action, count)}
      onRemoveSelfTrigger={(action) => custom.removeSelfTrigger(card.name, action)}
      onPItemCountChange={(action, count) => custom.setPItemCount(card.name, action, count)}
      onRemovePItemCount={(action) => custom.removePItemCount(card.name, action)}
    />
  )
}

afterEach(cleanup)

it('ふわふわでもこもこはDaのSPレッスンごとにPドリンク2本を提供し、個別指定を戻すと再び追従する', () => {
  const card = cardByName.get('ふわふわでワクワク')
  if (!card) throw new Error('ふわふわでワクワクが見つかりません')
  const editor = (scheduleSelections: Record<number, enums.ActivityIdType>) => {
    const { effectiveCounts } = createCardScoreCalculationContext({
      ...createDefaultSettings(enums.ScenarioType.Hajime),
      useScheduleLimits: true,
      scheduleSelections,
    })
    return (
      <EffectiveActionCountsContext value={effectiveCounts}>
        <CountEditor card={card} />
      </EffectiveActionCountsContext>
    )
  }
  const da = enums.ActivityIdType.DaLesson
  const { rerender } = render(editor({ 4: da, 7: da, 12: da }))
  // 「Pアイテム獲得」はイベントの欄。Pアイテム自体の発動回数を指定する欄はない
  expect(screen.getAllByRole('spinbutton')).toHaveLength(2)
  expect(screen.getByRole<HTMLInputElement>('spinbutton', { name: 'Pアイテム獲得' }).value).toBe('1')
  const drinks = screen.getByRole<HTMLInputElement>('spinbutton', { name: 'Pドリンク獲得' })
  expect(drinks.value).toBe('6')
  fireEvent.change(drinks, { target: { value: '5' } })
  rerender(editor({ 4: da, 7: da }))
  expect(drinks.value).toBe('4')
  rerender(editor({ 4: da, 7: da, 12: da }))
  expect(drinks.value).toBe('5')
  rerender(editor({ 4: da, 7: da }))
  fireEvent.change(drinks, { target: { value: '4' } })
  rerender(editor({ 4: da }))
  expect(drinks.value).toBe('2')
  rerender(editor({}))
  expect(drinks.value).toBe('0')
})

it('サポート追加でPドリンク獲得だけを登録した場合も、パラメータ上昇用の発動回数欄は出さない', () => {
  const card = cardByName.get('ふわふわでワクワク')
  if (!card?.p_item) throw new Error('ふわふわでもこもこが見つかりません')
  const trigger = enums.TriggerKeyType.DaSpLessonEnd
  const item = card.p_item
  const action = enums.ActionIdType.PDrinkAcquire
  const editor = (value: number) => {
    const provider: SupportCard = {
      ...card,
      events: [],
      abilities: [],
      p_item: {
        ...item,
        trigger_key: trigger,
        boost: { trigger_key: trigger, parameter_type: enums.ParameterType.Dance, value },
        effect: {
          trigger: resolveEffectTrigger(trigger),
          body: [{ key: enums.EffectTemplateKeyType.SimpleEffectCount, action_id: action, count: 2 }],
        },
        provided_action_ids: { [action]: 2 },
      },
    }
    return (
      <EffectiveActionCountsContext value={{ [enums.ActionIdType.SpLessonDa]: 3 }}>
        <CountEditor card={provider} />
      </EffectiveActionCountsContext>
    )
  }
  const { rerender } = render(editor(0))
  expect(screen.getAllByRole('spinbutton')).toHaveLength(1)
  expect(screen.getByRole<HTMLInputElement>('spinbutton', { name: 'Pドリンク獲得' }).value).toBe('6')
  rerender(editor(5))
  expect(screen.getByRole('spinbutton', { name: item.name })).toBeDefined()
  expect(screen.getByRole<HTMLInputElement>('spinbutton', { name: 'Pドリンク獲得' }).value).toBe('6')
})

it('アビリティ内訳にレッスンがなくても、レッスンごとに発動するPアイテムの獲得回数を表示する', () => {
  const card = cardByName.get('すっかり仲良しって感じ♪')
  if (!card) throw new Error('レッスン開始時にカードを獲得するサポートが見つかりません')
  const editor = (lessons: number) => (
    <EffectiveActionCountsContext value={{ [enums.ActionIdType.Lesson]: lessons }}>
      <CountEditor card={card} />
    </EffectiveActionCountsContext>
  )
  const { rerender } = render(editor(18))
  const total = screen.getByRole<HTMLInputElement>('spinbutton', { name: 'スキルカード獲得' })
  expect(total.value).toBe('18')
  rerender(editor(0))
  expect(total.value).toBe('0')
})

it('強化3回ならメンタルとアクティブをそれぞれ3回まで指定できる', () => {
  const card = cardByName.get('はいっ、みんなも一緒に♪')
  if (!card) throw new Error('強化3回のサポートが見つかりません')
  render(<CountEditor card={card} />)
  const total = screen.getByRole<HTMLInputElement>('spinbutton', { name: 'スキルカード強化' })
  const mental = screen.getByRole<HTMLInputElement>('spinbutton', { name: 'メンタルスキル強化' })
  const active = screen.getByRole<HTMLInputElement>('spinbutton', { name: 'アクティブスキル強化' })
  fireEvent.change(mental, { target: { value: '3' } })
  fireEvent.change(active, { target: { value: '3' } })
  expect([total.value, mental.value, active.value]).toEqual(['3', '3', '3'])
  expect([mental.max, active.max]).toEqual(['3', '3'])
})

it.each([
  {
    totalLabel: 'スキルカード強化',
    mentalLabel: 'メンタルスキル強化',
    actions: { [enums.ActionIdType.SkillEnhance]: 1, [enums.ActionIdType.MSkillEnhance]: 2 },
  },
  {
    totalLabel: 'スキルカード削除',
    mentalLabel: 'メンタルスキル削除',
    actions: { [enums.ActionIdType.Delete]: 1, [enums.ActionIdType.MSkillDelete]: 2 },
  },
])(
  '$totalLabel が1回、$mentalLabel が2回なら合計3回を表示し、調整後は各欄の値を保つ',
  ({ totalLabel, mentalLabel, actions }) => {
    const card = cardByName.get('仲直りしましょう')
    if (!card) throw new Error('テスト用のサポートが見つかりません')
    const provider = {
      ...card,
      events: [],
      abilities: [],
      p_item: {
        name: '発動時効果のテスト',
        rarity: enums.PItemRarityType.SR,
        memory: enums.PItemMemoryType.NonMemorizable,
        provided_action_ids: actions,
      },
    }
    render(<CountEditor card={provider} />)
    const total = screen.getByRole<HTMLInputElement>('spinbutton', { name: totalLabel })
    const mental = screen.getByRole<HTMLInputElement>('spinbutton', { name: mentalLabel })
    expect([total.value, mental.value]).toEqual(['3', '2'])
    fireEvent.change(total, { target: { value: '1' } })
    expect([total.value, mental.value]).toEqual(['1', '2'])
    fireEvent.change(mental, { target: { value: '0' } })
    expect([total.value, mental.value]).toEqual(['1', '0'])
    fireEvent.change(total, { target: { value: '3' } })
    expect([total.value, mental.value]).toEqual(['3', '0'])
  },
)

describe('トラブル削除の回数調整', () => {
  it.each(['食欲の秋なんです', 'キュッと締めて'])('%s の選択削除で種類別の回数をそれぞれ設定できる', (name) => {
    const card = cardByName.get(name)
    if (!card) throw new Error(`テスト対象のサポートが見つかりません ${name}`)
    render(<CountEditor card={card} />)
    const total = screen.getByRole<HTMLInputElement>('spinbutton', { name: 'スキルカード削除' })
    const types = ['アクティブスキル削除', 'メンタルスキル削除', 'トラブルカード削除'].map((label) =>
      screen.getByRole<HTMLInputElement>('spinbutton', { name: label }),
    )
    expect(types.map((input) => input.value)).toEqual(['0', '0', '0'])
    for (const input of types) fireEvent.change(input, { target: { value: '1' } })
    expect(types.map((input) => input.value)).toEqual(['1', '1', '1'])
    expect(total.value).toBe('1')
  })

  it('点数設定の表示順で獲得と削除をそれぞれまとめる', () => {
    const card = cardByName.get('仲直りしましょう')
    if (!card) throw new Error('仲直りしましょうが見つかりません')
    render(<CountEditor card={card} />)
    const labels = () => screen.getAllByRole('spinbutton').map((input) => input.getAttribute('aria-label'))
    const expected = [
      'スキルカード獲得',
      'メンタルスキル獲得',
      'SSRカード獲得',
      'スキルカード削除',
      'トラブルカード削除',
    ]
    expect(labels()).toEqual(expected)
    fireEvent.change(screen.getByRole('spinbutton', { name: 'トラブルカード削除' }), { target: { value: '0' } })
    expect(labels()).toEqual(expected)
  })

  it.each(['仕事のつもりで臨みなさい', '仲直りしましょう', 'スパルタ＆スパイス'])(
    '%s ではスキルカード削除とトラブル削除を個別に変更し、元に戻せる',
    (name) => {
      const card = cardByName.get(name)
      if (!card) throw new Error(`テスト対象のサポートが見つかりません ${name}`)
      render(<CountEditor card={card} />)
      const skill = screen.getByRole<HTMLInputElement>('spinbutton', { name: 'スキルカード削除' })
      const trouble = screen.getByRole<HTMLInputElement>('spinbutton', { name: 'トラブルカード削除' })
      expect([skill.value, trouble.value]).toEqual(['1', '1'])

      fireEvent.change(skill, { target: { value: '0' } })
      expect([skill.value, trouble.value]).toEqual(['0', '1'])
      fireEvent.change(skill, { target: { value: '1' } })
      expect([skill.value, trouble.value]).toEqual(['1', '1'])

      fireEvent.change(trouble, { target: { value: '0' } })
      expect([skill.value, trouble.value]).toEqual(['1', '0'])
      fireEvent.change(trouble, { target: { value: '1' } })
      expect([skill.value, trouble.value]).toEqual(['1', '1'])
    },
  )
})

it('好き放題アレンジ♪の発動回数を変えても種類別の保存値は維持する', () => {
  const card = cardByName.get('いたずらチャンス♪')!
  render(
    <EffectiveActionCountsContext value={{ [enums.ActionIdType.SpLessonDa]: 3 }}>
      <CountEditor card={card} />
    </EffectiveActionCountsContext>,
  )
  const input = (name: string) => screen.getByRole<HTMLInputElement>('spinbutton', { name })
  const item = input('好き放題アレンジ♪')
  const mental = input('メンタルスキル獲得')
  expect(item.value).toBe('2')
  fireEvent.change(mental, { target: { value: '2' } })
  for (const count of ['1', '0', '2']) {
    fireEvent.change(item, { target: { value: count } })
    expect(mental.value).toBe(count)
    expect(input('スキルカード獲得').value).toBe(count)
    expect(input('スキルカード削除').value).toBe(count)
    expect(input('アクティブスキル削除').max).toBe(count)
  }
})
