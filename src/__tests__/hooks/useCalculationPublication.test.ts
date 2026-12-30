/** 保存直前の値と画面の同期がずれた場合も、変更した項目だけを再計算する */
import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import * as constant from '../../constant'
import { useAppOptions } from '../../hooks/useAppOptions'
import { useAppState } from '../../hooks/useAppState'
import { useApplicationCommands } from '../../hooks/useApplicationCommands'
import * as enums from '../../types/enums'

function renderCalculator() {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  return renderHook(() => {
    const state = useAppState()
    const { commands } = useApplicationCommands({
      state,
      options: useAppOptions(state.unitSettings),
      presets: [],
      setPresets: vi.fn(),
      importState: {},
      setImportState: vi.fn(),
    })
    return { state, command: commands.calculation }
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  localStorage.clear()
})

const noWait = { waitForStateSync: false }

it('編成だけの反映で点数入力やプレビューを作り直さず、同じ内容の複製も再計算しない', async () => {
  const { result } = renderCalculator()
  const { command, state } = result.current
  const before = command.getSnapshot().value
  act(() => {
    state.scores.previewScoreSettings({ ...before.scoreSettings, includePItem: !before.scoreSettings.includePItem })
  })
  const current = result.current.state.scores
  await act(async () => {
    const update = await command.update(
      {
        ...structuredClone(before),
        unitSimulatorSettings: { ...before.unitSimulatorSettings, paramCapOverride: 3021 },
      },
      noWait,
    )
    expect(update.ok).toBe(true)
  })
  const { scores, unitSettings } = result.current.state
  expect(unitSettings.settings.paramCapOverride).toBe(3021)
  expect(scores.scoreSettings).toBe(current.scoreSettings)
  expect(scores.persistedScoreSettings).toBe(current.persistedScoreSettings)
  expect(scores.cardUncaps).toBe(current.cardUncaps)
  expect(scores.countCustom.cardCountCustom).toBe(current.countCustom.cardCountCustom)
  expect(scores.cardScores).toBe(current.cardScores)
})

it('描画を挟まない連続更新で凸数を元の値に戻しても、途中の値を残さない', async () => {
  const { result } = renderCalculator()
  const { command, state } = result.current
  const before = command.getSnapshot().value
  const card = state.userCards.allCards[0].name
  await act(async () => {
    expect((await command.patch({ cardUncaps: { [card]: enums.UncapType.Zero } }, noWait)).ok).toBe(true)
    expect((await command.patch({ cardUncaps: before.cardUncaps }, noWait)).ok).toBe(true)
  })
  expect(result.current.state.scores.cardUncaps).toEqual(before.cardUncaps)
  expect(command.getSnapshot().value.cardUncaps).toEqual(before.cardUncaps)
  expect(JSON.parse(localStorage.getItem(constant.UNCAP_STORAGE_KEY) ?? 'null')).toEqual(before.cardUncaps)
})
