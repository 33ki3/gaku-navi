/** 認識結果の確認・重複・反映・取り消しと既存の保存形式との互換性を検証する */
import { afterEach, describe, expect, it } from 'vitest'
import * as constant from '../../constant'
import * as data from '../../data'
import type { OwnedUncap, ReviewRow } from '../../types/cardRecognition'
import * as enums from '../../types/enums'
import {
  applyChanges,
  collectChanges,
  createReviewRow,
  decideReviewRow,
  groupRows,
  isCurrentStorage,
  mergeRows,
  selectMissingInBulk,
} from '../../utils/cardRecognition/review'
import { getUserDataJson, prepareImportText } from '../../utils/exportImport'
import { sortCards } from '../../utils/filterCards'

const source = { suspect: false, url: 'blob:test', width: 900, height: 1600 }
function row(uncap: OwnedUncap | null, name = '対象', matched = true): ReviewRow {
  return createReviewRow(source, {
    region: { x: 10, y: 15, width: 160, height: 90 },
    matched,
    uncap,
    candidates: [name],
  })
}

afterEach(() => localStorage.clear())

describe('所持カードの登録', () => {
  it('同じ結果はまとめ、異なる凸数はどの順でも自動採用しない', () => {
    expect(mergeRows([row(1), row(1), row(1)])).toHaveLength(1)
    for (const values of [
      [row(0), row(4), row(0)],
      [row(4), row(0), row(2)],
    ]) {
      const out = mergeRows(values)
      expect(out[0].conflict?.length).toBeGreaterThanOrEqual(2)
      expect(out[0].uncap).toBeNull()
      expect(collectChanges(out, {})).toEqual([])
    }
  })

  it('要確認、選択解除、未検出は勝手に反映しない', () => {
    const x = row(3, '対象', false)
    const cleared = { ...row(0), selected: false }
    expect(collectChanges([x, row(null, '未確定'), cleared], { 別のカード: 1 })).toEqual([])
    const decided = { ...x, edited: true, name: '別のカード', selected: true }
    expect(collectChanges([decided], { 別のカード: 1 })).toEqual([{ name: '別のカード', before: 1, after: 3 }])
  })

  it('既定値と一致する未設定キーは追加せず、未所持から0凸へ変えられる', () => {
    const before = { 対象: -1, 手入力: 2 } as const
    const diff = collectChanges([row(0), row(4, '未設定'), row(2, '追加')], before)
    const after = applyChanges(before, diff, false)
    expect(after).toEqual({ 対象: 0, 手入力: 2, 追加: 2 })
    expect(before).toEqual({ 対象: -1, 手入力: 2 })
    expect(applyChanges({ ...after, 別の変更: 3 }, diff, true)).toEqual({ ...before, 別の変更: 3 })
  })

  it('各タブと最終確認は編集前の凸数を使い、サポカ一覧のレアリティ順に揃える', () => {
    const before = { [data.AllCards[0].name]: 1, [data.AllCards[1].name]: -1 } as const
    const expected = sortCards(data.AllCards, {
      sortMode: enums.SortModeType.Rarity,
      sortReverse: false,
      sortCardUncaps: before,
      cardScores: new Map(),
    }).map((card) => card.name)
    const inputs = expected.toReversed().map((name) => row(0, name))
    const { changed } = groupRows(inputs, before, true)
    expect(changed.map((item) => item.name)).toEqual(expected)
    expect(groupRows([], before, true).missing.map((item) => item.name)).toEqual(expected)
    const unknown = inputs.map((item) => ({ ...item, name: '' }))
    expect(groupRows(unknown, before, true).uncertain.map((item) => item.candidates[0])).toEqual(expected)
    expect(collectChanges(inputs, before).map((item) => item.name)).toEqual(expected)
  })

  it('未検出を一括選択しても要確認の全候補・未所持・手入力・マスター外のカードに影響しない', () => {
    const [found, maybe, second, third, unowned, manual, owned, unset] = data.AllCards.map((card) => card.name)
    const before = { [unowned]: -1, [owned]: 2, 自作: 3 } as const
    const uncertain = { ...row(2, maybe, false), candidates: [maybe, second, third] }
    const rows = [row(4, found), uncertain]
    const initial = groupRows(rows, before, true)
    expect(collectChanges(initial.missing, before)).toEqual([])
    const selection = selectMissingInBulk(initial.missing, true)
    const groups = groupRows(rows, before, true, selection)
    const changes = collectChanges(groups.missing, before)
    expect(changes).toHaveLength(data.AllCards.length - 5)
    for (const name of [found, maybe, second, third, unowned, '自作']) {
      expect(changes.some((change) => change.name === name)).toBe(false)
    }
    const pending = groups.missing.filter((item) => item.pendingCandidate)
    expect(pending.map((item) => item.name).sort()).toEqual([maybe, second, third].sort())
    expect(pending.every((item) => item.canMarkMissing && !item.selected)).toBe(true)
    const individual = groupRows(rows, before, true, new Set([second, unowned]))
    expect(collectChanges(individual.missing, before)).toEqual([{ name: second, before: undefined, after: -1 }])
    expect(selectMissingInBulk(individual.missing, false)).toEqual(new Set([second]))
    expect(selectMissingInBulk(individual.missing, true)).toEqual(new Set([...selection, second]))
    const choice = groups.missing.find((item) => item.name === manual)!
    const input = decideReviewRow(choice, manual, 0)
    const afterInput = groupRows([...rows, input], before, true, selection)
    const combined = collectChanges([...afterInput.changed, ...afterInput.missing], before)
    const after = applyChanges(before, combined, false)
    expect(after).toMatchObject({ [manual]: 0, [owned]: -1, [unset]: -1, [unowned]: -1, 自作: 3 })
    expect(applyChanges(after!, combined, true)).toEqual(before)
    expect(applyChanges({ ...before, [owned]: 1 }, combined, false)).toBeNull()
    expect(groupRows([], before, false, selection).missing).toEqual([])
  })

  it('手で変更された対象があれば反映も取り消しも中断する', () => {
    const diff = collectChanges([row(0), row(1, '追加')], { 対象: 1 })
    expect(applyChanges({ 対象: 2 }, diff, false)).toBeNull()
    expect(applyChanges({ 対象: 3, 追加: 1 }, diff, true)).toBeNull()
    localStorage.setItem(constant.UNCAP_STORAGE_KEY, '{"対象":3}')
    expect(isCurrentStorage({ 対象: 1 })).toBe(false)
    localStorage.setItem(constant.UNCAP_STORAGE_KEY, '破損')
    expect(isCurrentStorage({})).toBe(false)
  })

  it('更新した凸数を既存のバックアップから読み戻せる', () => {
    const values = { 対象: 0, 残す: -1 } as const
    localStorage.setItem(constant.UNCAP_STORAGE_KEY, JSON.stringify(values))
    expect(isCurrentStorage(values)).toBe(true)
    const text = getUserDataJson(new Date(), [constant.UNCAP_STORAGE_KEY])
    expect(JSON.parse(text).data[constant.UNCAP_STORAGE_KEY]).toEqual(values)
    expect(prepareImportText(text, [constant.UNCAP_STORAGE_KEY]).entries).toEqual([
      [constant.UNCAP_STORAGE_KEY, JSON.stringify(values)],
    ])
  })
})
