/**
 * 最適計算中の手動編成表示を検証する
 *
 * 手動設定と直前の計算結果が一致しない場合も、計算中は現在の手動編成の
 * スロット一覧を表示し続け、計算完了まで一覧が消えないことを確認する
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import React from 'react'
import { I18nextProvider } from 'react-i18next'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { UnitOptimizationSection } from '../../../components/unitSimulator/UnitOptimizationSection'
import * as constant from '../../../constant'
import * as data from '../../../data'
import i18n from '../../../i18n'
import * as enums from '../../../types/enums'
import type { UnitMember, UnitResult, UnitSimulatorSettings } from '../../../types/unit'
import { createEmptyResult } from '../../../utils/calculator/emptyCardResult'
import { createDefaultSettings } from '../../../utils/scoreSettings'

function createMember(cardName: string): UnitMember {
  // 結果表示に必要なカードだけを実データから取り出し、表示可能な0点の結果を持たせる
  const card = data.AllCards.find((candidate) => candidate.name === cardName) ?? data.AllCards[0]
  return {
    card,
    uncap: enums.UncapType.Four,
    isRental: false,
    result: createEmptyResult(card),
    supportSynergy: 0,
    supportSynergyDetail: {},
    synergyProviders: [],
    paramBonusPercent: { vocal: 0, dance: 0, visual: 0 },
  }
}

function createResult(cardNames: string[]): UnitResult {
  // テストではカード名の一致判定だけが目的なので、合計値はすべて0に固定する
  return {
    members: cardNames.map(createMember),
    totalScore: 0,
    totalParamBonusPercent: { vocal: 0, dance: 0, visual: 0 },
    parameterBonus: { vocal: 0, dance: 0, visual: 0 },
    parameterBonusBase: { vocal: 0, dance: 0, visual: 0 },
    outsideParamBonusPercent: { vocal: 0, dance: 0, visual: 0 },
  }
}

/** 編成の固定操作と表示を同じ設定で確認するための描画 */
function renderSection(
  settings: UnitSimulatorSettings,
  result: UnitResult,
  setSettings = vi.fn(),
  isCalculating = false,
) {
  const setPItemCount = vi.fn()
  const view = render(
    React.createElement(
      I18nextProvider,
      { i18n },
      React.createElement(UnitOptimizationSection, {
        simulator: {
          settings,
          setSettings,
          optimizeRemaining: vi.fn(),
          isCalculating,
          result,
          hasCalculated: true,
          noCandidates: false,
          exhaustiveProgress: null,
        },
        manualSelection: {
          active: false,
          setActive: vi.fn(),
          startSlotSelection: vi.fn(),
          clearTargetSlot: vi.fn(),
        },
        scoreSettings: createDefaultSettings(enums.ScenarioType.Hajime),
        countCustom: {
          cardCountCustom: {},
          setSelfTrigger: vi.fn(),
          removeSelfTrigger: vi.fn(),
          setPItemCount,
          removePItemCount: vi.fn(),
          clearCardCustom: vi.fn(),
          setCardCountCustom: vi.fn(),
          applyCardCountCustom: vi.fn(),
        },
        customizedCardNames: new Set<string>(),
        allCardByName: new Map(data.AllCards.map((card) => [card.name, card])),
      }),
    ),
  )
  return { ...view, setPItemCount }
}

afterEach(cleanup)

describe('UnitOptimizationSection', () => {
  it('展開した行だけに回数調整を表示し、開き直してもそのカードのPアイテムを操作する', () => {
    const name = 'いたずらチャンス♪'
    const selectedCards = [name, 'ふわふわでワクワク']
    const result = createResult(selectedCards)
    const action = enums.ActionIdType.SpLessonDa
    result.members[0].result.autoCounts[action] = 2
    const { setPItemCount } = renderSection({ ...constant.DEFAULT_UNIT_SIMULATOR_SETTINGS, selectedCards }, result)
    const toggle = () => fireEvent.click(screen.getByText(name))
    const item = () => screen.queryByRole<HTMLInputElement>('spinbutton', { name: '好き放題アレンジ♪' })
    expect(item()).toBeNull()
    toggle()
    expect(item()?.value).toBe('2')
    toggle()
    expect(item()).toBeNull()
    fireEvent.click(screen.getByText(selectedCards[1]))
    toggle()
    fireEvent.change(screen.getByRole('spinbutton', { name: '好き放題アレンジ♪' }), { target: { value: '1' } })
    expect(setPItemCount).toHaveBeenCalledExactlyOnceWith(name, action, 1)
  })

  it('手動編成と古い結果が異なる計算中もユニット一覧を表示する', () => {
    const first = data.AllCards[0].name
    const second = data.AllCards[1].name
    // 設定には2枚ある一方、保存済み結果には1枚しかない「計算結果が古い」状態を作る
    const settings = {
      ...constant.DEFAULT_UNIT_SIMULATOR_SETTINGS,
      selectedCards: [first, second],
    }

    // 計算中フラグを立て、古い1枚結果と現在の2枚設定が混在する状態を表示する
    renderSection(settings, createResult([first]), vi.fn(), true)

    // 古い結果側のカード一覧と、結果ビューの合計値ラベルが消えないことを確認する
    expect(screen.getByText(first)).toBeTruthy()
    expect(screen.getByText('合計パラメータ上昇量')).toBeTruthy()
    // 新しい手動設定は計算完了後に反映するため、計算中の結果一覧にはまだ出ない
    expect(screen.queryByText(second)).toBeNull()
  })

  it('固定一覧にレンタル名がある保存値も、固定ボタン1回で解除する', () => {
    const cardNames = data.AllCards.slice(0, constant.UNIT_SIZE).map((card) => card.name)
    const rentalName = cardNames[constant.UNIT_SIZE - 1]
    const result = createResult(cardNames)
    result.members[constant.UNIT_SIZE - 1].isRental = true
    const settings = {
      ...constant.DEFAULT_UNIT_SIMULATOR_SETTINGS,
      selectedCards: cardNames,
      rentalCardName: rentalName,
      lockedCards: [rentalName],
    }
    const setSettings = vi.fn()
    renderSection(settings, result, setSettings)

    fireEvent.click(screen.getByTitle('固定'))

    expect(setSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        rentalCardName: rentalName,
        lockedCards: [],
      }),
    )
  })
  it('4枠目を外しても5枠目とレンタルの位置を保持する', () => {
    const cardNames = data.AllCards.slice(0, constant.UNIT_SIZE).map((card) => card.name)
    const rentalCardName = cardNames[constant.UNIT_SIZE - 1]
    const result = createResult(cardNames)
    result.members[constant.UNIT_SIZE - 1].isRental = true
    const settings = { ...constant.DEFAULT_UNIT_SIMULATOR_SETTINGS, selectedCards: cardNames, rentalCardName }
    const setSettings = vi.fn()
    const { container } = renderSection(settings, result, setSettings)

    const row = within(container).getByText(cardNames[3]).closest<HTMLDivElement>('.border-l-4')
    expect(row).not.toBeNull()
    fireEvent.click(within(row!).getAllByRole('button')[1])

    expect(setSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        selectedCards: [cardNames[0], cardNames[1], cardNames[2], null, cardNames[4], rentalCardName],
        rentalCardName,
      }),
    )
  })
})
