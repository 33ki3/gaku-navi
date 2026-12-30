/** 解析中、手動確認中、確定後それぞれの保存境界と画像の解放を検証する */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CardImportPage from '../../../components/cardRecognition/CardImportPage'
import * as constant from '../../../constant'
import * as data from '../../../data'
import type { CardImportSession, OwnedUncap, RecognitionResult } from '../../../types/cardRecognition'
import * as enums from '../../../types/enums'
import { createReader } from '../../../utils/cardRecognition/reader'

vi.mock('../../../utils/cardRecognition/reader', () => ({ createReader: vi.fn() }))
const read = vi.fn<ReturnType<typeof createReader>['read']>()
const close = vi.fn()
const revoke = vi.fn()
const name = data.AllCards[0].name
const current = { [name]: -1, その他: 2 } as const
const initial = JSON.stringify(current)
const key = constant.UNCAP_STORAGE_KEY
const file = new File(['test'], 'shot.png', { type: 'image/png' })

/** 同じカードが複数枚に写ったケースを作る。認識自体は画素テストとE2Eで検証する */
function result(uncap: OwnedUncap | null, card = name): NonNullable<RecognitionResult> {
  const region = { x: 10, y: 15, width: 160, height: 90 }
  return {
    width: 500,
    height: 800,
    thumbnail: new Blob(['shot']),
    rows: [{ region, matched: true, candidates: [card], uncap }],
  }
}

function select(...files: File[]) {
  const input = screen.getByRole('main').querySelector('input[type=file]')
  if (!input) throw new Error('ファイル入力がありません')
  fireEvent.change(input, { target: { files } })
}
const button = (name: string) => screen.getByRole('button', { name })

beforeEach(() => {
  let serial = 0
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = () => 'blob:shot-' + ++serial
      static revokeObjectURL = revoke
    },
  )
  vi.mocked(createReader).mockReturnValue({ read, close })
  localStorage.setItem(key, initial)
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})

describe('スクショからの凸数登録', () => {
  it('貼り付けた画像だけを順に読み取り、続けて追加しても確認前に保存しない', async () => {
    const other = new File(['other'], 'other.jpg', { type: 'image/jpeg' })
    const text = new File(['text'], 'note.txt', { type: 'text/plain' })
    read.mockResolvedValueOnce([result(1), result(1)]).mockResolvedValueOnce([result(1)])
    const onSave = vi.fn()
    const view = render(<CardImportPage current={current} onSave={onSave} onBack={vi.fn()} />)
    const paste = (...files: File[]) => fireEvent.paste(document.body, { clipboardData: { files } })

    expect(paste()).toBe(true)
    expect(paste(text)).toBe(true)
    expect(read).not.toHaveBeenCalled()
    expect(paste(file, text, other)).toBe(false)
    await screen.findByText('未所持 → 1凸')
    expect(read.mock.calls[0][0]).toEqual([file, other])
    expect(paste(file)).toBe(false)
    await screen.findByRole('button', { name: '3枚目の画像を取り消す' })
    fireEvent.click(button('1枚の変更を確認'))
    expect(paste(file)).toBe(true)
    expect(onSave).not.toHaveBeenCalled()
    expect(localStorage.getItem(key)).toBe(initial)
    view.unmount()
    expect(paste(file)).toBe(true)
    expect(read).toHaveBeenCalledTimes(2)
  })

  it('未検出の検索欄への貼り付けを画像追加として扱わない', async () => {
    read.mockResolvedValueOnce([result(1)])
    render(<CardImportPage current={current} onSave={vi.fn()} onBack={vi.fn()} />)
    select(file)
    fireEvent.click(await screen.findByRole('tab', { name: /^未検出 / }))
    const search = screen.getByRole('searchbox')
    expect(fireEvent.paste(search, { clipboardData: { files: [file] } })).toBe(true)
    expect(read).toHaveBeenCalledOnce()
  })

  it('重複した異なる凸数を要確認にまとめ、手動確定・選択・最終確認の後だけ書き込む', async () => {
    read.mockResolvedValueOnce([result(0), result(2)])
    const onSave = vi.fn(() => true)
    const view = render(<CardImportPage current={current} onSave={onSave} onBack={vi.fn()} />)
    select(file, file)
    await screen.findByText('凸数が異なります')
    expect(screen.queryByRole('checkbox')).toBeNull()
    fireEvent.click(button('確認する'))
    fireEvent.click(button('1凸'))
    fireEvent.click(button('この内容にする'))
    expect(screen.getByText('未所持 → 1凸')).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox'))
    expect(button('0枚の変更を確認').hasAttribute('disabled')).toBe(true)
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(button('1枚の変更を確認'))
    expect(onSave).not.toHaveBeenCalled()
    fireEvent.click(button('1枚を反映'))
    expect(onSave).toHaveBeenCalledExactlyOnceWith({ ...current, [name]: 1 })
    expect(revoke).toHaveBeenCalledTimes(2)
    expect(close).toHaveBeenCalledOnce()
    view.unmount()
    expect(revoke).toHaveBeenCalledTimes(2)
  })

  it('重複の片方を取り消すと残った画像の凸数に戻り、再解析せず選択解除も保持する', async () => {
    read.mockResolvedValueOnce([result(0), result(2), result(2)])
    const onSave = vi.fn()
    render(<CardImportPage current={current} onSave={onSave} onBack={vi.fn()} />)
    select(file, file, file)
    await screen.findByText('凸数が異なります')
    fireEvent.click(button('1枚目の画像を取り消す'))
    expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:shot-1')
    expect(screen.getByText('未所持 → 2凸')).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(button('1枚目の画像を取り消す'))
    expect(revoke).toHaveBeenLastCalledWith('blob:shot-2')
    expect(screen.getByText('未所持 → 2凸')).toBeTruthy()
    expect(button('0枚の変更を確認').hasAttribute('disabled')).toBe(true)
    fireEvent.click(button('1枚目の画像を取り消す'))
    expect(button('スクショを選ぶ')).toBeTruthy()
    expect(screen.queryByRole('tablist')).toBeNull()
    expect(revoke).toHaveBeenCalledTimes(3)
    expect(read).toHaveBeenCalledOnce()
    expect(onSave).not.toHaveBeenCalled()
  })

  it('一覧らしくない画像の番号を示し、取り消し時に警告と候補を更新する', async () => {
    const unknown = result(null)
    unknown.rows[0].matched = false
    read.mockResolvedValueOnce([result(0), unknown, { ...result(null), rows: [] }])
    const ref = createRef<CardImportSession>()
    const view = render(<CardImportPage ref={ref} current={current} onSave={vi.fn()} onBack={vi.fn()} />)
    select(file, file, file)
    expect((await screen.findByRole('alert')).textContent).toContain('2、3枚目')
    expect(ref.current?.summary).toMatchObject({
      phase: 'review',
      images: 3,
      warnings: [2, 3],
      counts: { changed: 1, uncertain: 1, missing: data.AllCards.length - 1 },
    })
    expect(ref.current?.list(enums.CardImportTab.Uncertain, 0, 1)).toMatchObject([
      {
        rowId: expect.any(Number),
        name: null,
        before: null,
        after: null,
        selected: false,
        candidates: [name],
      },
    ])
    const published = JSON.stringify([ref.current?.summary, ref.current?.list(enums.CardImportTab.Changed, 0, 1)])
    expect(published).not.toMatch(/blob:|shot.png|preview|region/)
    fireEvent.click(button('2枚目の画像を取り消す'))
    expect(screen.getByRole('alert').textContent).toContain('2枚目')
    expect(ref.current?.summary.counts.uncertain).toBe(0)
    fireEvent.click(button('2枚目の画像を取り消す'))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByText('未所持 → 0凸')).toBeTruthy()
    view.unmount()
    expect(ref.current).toBeNull()
    expect(revoke).toHaveBeenCalledTimes(3)
  })

  it('未検出はマスターから確定名だけを除く。検索と手入力だけでは保存せず、追加画像と競合したら要確認にする', async () => {
    const other = data.AllCards[1].name
    const decided = data.AllCards[2].name
    read.mockResolvedValueOnce([result(null, other), result(4, decided)]).mockResolvedValueOnce([result(1)])
    const onSave = vi.fn(() => true)
    const ref = createRef<CardImportSession>()
    render(<CardImportPage ref={ref} current={current} onSave={onSave} onBack={vi.fn()} />)
    select(file, file)
    const tab = await screen.findByRole('tab', { name: '未検出 ' + (data.AllCards.length - 2) })
    fireEvent.click(tab)
    const list = screen.getByRole('tabpanel')
    expect(within(list).queryByText(other)).toBeNull()
    expect(within(list).queryByText(decided)).toBeNull()
    expect(within(list).queryByText('その他')).toBeNull()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: name } })
    expect(within(list).getByText('未所持')).toBeTruthy()
    fireEvent.click(button('入力'))
    expect(button('この内容にする').hasAttribute('disabled')).toBe(true)
    fireEvent.click(button('2凸'))
    fireEvent.click(button('この内容にする'))
    expect(screen.getByRole('tab', { name: '変更あり 1' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByText('未所持 → 2凸')).toBeTruthy()
    expect(ref.current?.summary.selected).toBe(1)
    expect(onSave).not.toHaveBeenCalled()
    select(file)
    await waitFor(() => expect(ref.current?.summary.counts.uncertain).toBe(2))
    fireEvent.click(screen.getByRole('tab', { name: '要確認 2' }))
    expect(screen.getByText('凸数が異なります')).toBeTruthy()
    expect(ref.current?.summary.selected).toBe(0)
    fireEvent.click(button('3枚目の画像を取り消す'))
    fireEvent.click(screen.getByRole('tab', { name: '変更あり 1' }))
    expect(screen.getByText('未所持 → 2凸')).toBeTruthy()
    fireEvent.click(button('1枚の変更を確認'))
    expect(ref.current?.summary.phase).toBe('confirm')
    expect(onSave).not.toHaveBeenCalled()
    fireEvent.click(button('1枚を反映'))
    expect(onSave).toHaveBeenCalledExactlyOnceWith({ ...current, [name]: 2 })
    expect(ref.current?.summary).toMatchObject({ phase: 'done', images: 0, selected: 1, counts: { missing: 0 } })
    expect(ref.current?.list(enums.CardImportTab.Changed, 0, 5)).toEqual([])
  })

  it('未検出で既存の凸数を入力した場合は変更なしへ移動し、未所持への変更も解除する', async () => {
    const target = 'いたずらチャンス♪'
    read.mockResolvedValueOnce([result(4, data.AllCards[1].name)])
    const onSave = vi.fn()
    render(<CardImportPage current={current} onSave={onSave} onBack={vi.fn()} />)
    select(file)
    fireEvent.click(await screen.findByRole('tab', { name: /^未検出 / }))
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: target } })
    fireEvent.click(screen.getByRole('checkbox', { name: target + 'を未所持にする' }))
    expect(button('1枚の変更を確認')).toBeTruthy()
    fireEvent.click(button('入力'))
    fireEvent.click(button('4凸'))
    fireEvent.click(button('この内容にする'))
    expect(screen.getByRole('tab', { name: '変更なし 2' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByText(target)).toBeTruthy()
    expect(button('0枚の変更を確認').hasAttribute('disabled')).toBe(true)
    expect(onSave).not.toHaveBeenCalled()
  })

  it('要確認の第一候補と読めた0凸をチェック1回で確定し、判定保留の枠は手動確認に残す', async () => {
    const possible = result(0)
    possible.rows[0].matched = false
    const hidden = result(null, data.AllCards[1].name)
    hidden.rows[0].matched = false
    read.mockResolvedValueOnce([possible, hidden])
    const onSave = vi.fn(() => true)
    render(<CardImportPage current={current} onSave={onSave} onBack={vi.fn()} />)
    select(file, file)
    const check = await screen.findByRole('checkbox', { name: name + 'を0凸として確認' })
    expect(screen.getByText('未所持 → 0凸')).toBeTruthy()
    expect(check).toHaveProperty('checked', false)
    expect(screen.getAllByRole('checkbox')).toHaveLength(1)
    expect(button('0枚の変更を確認').hasAttribute('disabled')).toBe(true)
    fireEvent.click(check)
    expect(screen.getByRole('tab', { name: '要確認 1' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: '変更あり 1' })).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: '要確認 1' }))
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(button('確認する')).toBeTruthy()
    fireEvent.click(button('1枚の変更を確認'))
    expect(screen.getByText('要確認の1件は反映しません。')).toBeTruthy()
    expect(onSave).not.toHaveBeenCalled()
    fireEvent.click(button('1枚を反映'))
    expect(onSave).toHaveBeenCalledExactlyOnceWith({ ...current, [name]: 0 })
  })

  it('チェックした候補が他の画像の同名カードと食い違えば自動で変更しない', async () => {
    const possible = result(3)
    possible.rows[0].matched = false
    read.mockResolvedValueOnce([possible, result(1)])
    render(<CardImportPage current={current} onSave={vi.fn()} onBack={vi.fn()} />)
    select(file, file)
    fireEvent.click(await screen.findByRole('tab', { name: '要確認 1' }))
    fireEvent.click(screen.getByRole('checkbox', { name: name + 'を3凸として確認' }))
    expect(screen.getByText('凸数が異なります')).toBeTruthy()
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(button('0枚の変更を確認').hasAttribute('disabled')).toBe(true)
    expect(localStorage.getItem(key)).toBe(initial)
  })

  it('検索前は候補が先頭。変換中のEnterや検索の中止で名前を確定せず、かなで全マスターから選べる', async () => {
    const reading = result(0)
    reading.rows[0].candidates = [name, data.AllCards[1].name]
    read.mockResolvedValueOnce([reading])
    const onSave = vi.fn()
    render(<CardImportPage current={current} onSave={onSave} onBack={vi.fn()} />)
    select(file)
    fireEvent.click(await screen.findByRole('button', { name: '修正' }))
    const picker = screen.getByRole('combobox', { name: 'カード名' })
    fireEvent.click(button('すべてのサポートカード'))
    const list = screen.getByRole('listbox')
    const options = list.querySelectorAll('[role=option]')
    expect(options).toHaveLength(data.AllCards.length)
    expect(options[0].textContent).toBe(name)
    expect(options[1].textContent).toBe(data.AllCards[1].name)
    fireEvent.click(options[1])
    expect(picker).toHaveProperty('value', data.AllCards[1].name)
    fireEvent.change(picker, { target: { value: '検索結果なし' } })
    expect(screen.getByText('一致するカードがありません。')).toBeTruthy()
    fireEvent.keyDown(picker, { key: 'Escape' })
    expect(picker).toHaveProperty('value', data.AllCards[1].name)
    fireEvent.change(picker, { target: { value: 'ｲﾀｽﾞﾗちゃんす' } })
    expect(screen.getByRole('option').textContent).toBe('いたずらチャンス♪')
    fireEvent.keyDown(picker, { key: 'Enter', isComposing: true })
    expect(picker.getAttribute('aria-expanded')).toBe('true')
    fireEvent.keyDown(picker, { key: 'ArrowDown' })
    expect(picker.getAttribute('aria-activedescendant')).toBe(screen.getByRole('option').id)
    fireEvent.keyDown(picker, { key: 'Enter' })
    expect(picker).toHaveProperty('value', 'いたずらチャンス♪')
    const highlight = button('0凸').parentElement?.querySelector('span[aria-hidden="true"]')
    expect(highlight?.className).toContain('bg-amber-400')
    expect(highlight).toHaveProperty('style.left', '0%')
    fireEvent.click(button('4凸'))
    expect(button('4凸').getAttribute('aria-pressed')).toBe('true')
    expect(highlight).toHaveProperty('style.left', '80%')
    fireEvent.click(button('0凸'))
    fireEvent.click(button('この内容にする'))
    expect(screen.getByText('いたずらチャンス♪')).toBeTruthy()
    expect(onSave).not.toHaveBeenCalled()
  })

  it('未検出の一括設定は明示操作でのみ有効になり、検索に影響されず、画像の取り消しで解除される', async () => {
    const other = data.AllCards[1].name
    const maybe = result(0, other)
    maybe.rows[0].matched = false
    read.mockResolvedValueOnce([result(1), maybe])
    const ref = createRef<CardImportSession>()
    const onSave = vi.fn()
    render(<CardImportPage ref={ref} current={current} onSave={onSave} onBack={vi.fn()} />)
    select(file, file)
    fireEvent.click(await screen.findByRole('tab', { name: /^未検出 / }))
    const bulk = () => screen.getByLabelText(/まとめて未所持にする/, { selector: 'input' })
    const count = data.AllCards.length - 2
    expect(bulk()).toHaveProperty('checked', false)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ｲﾀｽﾞﾗ' } })
    expect(screen.getByText('いたずらチャンス♪')).toBeTruthy()
    fireEvent.click(bulk())
    expect(ref.current?.summary.selected).toBe(count + 1)
    const missing = ref.current?.list(enums.CardImportTab.Missing, 0, data.AllCards.length)
    expect(missing?.find((item) => item.name === other)).toMatchObject({ after: null, selected: false })
    expect(missing?.find((item) => item.name === 'いたずらチャンス♪')).toMatchObject({ after: -1, selected: true })
    expect(screen.getByText('4凸 → 未所持')).toBeTruthy()
    const individual = screen.getByRole('checkbox', { name: 'いたずらチャンス♪を未所持にする' })
    fireEvent.click(individual)
    expect(ref.current?.summary.selected).toBe(count)
    expect(bulk()).toHaveProperty('indeterminate', true)
    fireEvent.click(individual)
    expect(ref.current?.summary.selected).toBe(count + 1)
    fireEvent.click(bulk())
    expect(ref.current?.summary.selected).toBe(1)
    fireEvent.click(individual)
    expect(ref.current?.summary.selected).toBe(2)
    expect(bulk()).toHaveProperty('indeterminate', true)
    fireEvent.click(individual)
    expect(ref.current?.summary.selected).toBe(1)
    fireEvent.click(bulk())
    fireEvent.click(button('2枚目の画像を取り消す'))
    expect(bulk()).toHaveProperty('checked', false)
    expect(ref.current?.summary.selected).toBe(1)
    expect(onSave).not.toHaveBeenCalled()
    expect(localStorage.getItem(key)).toBe(initial)
  })

  it('未検出の4凸が要確認の第2候補でも個別に未所持にでき、一括選択・解除ではその指定を変えない', async () => {
    const first = data.AllCards[1].name
    const second = data.AllCards[2].name
    const before = { ...current, [second]: 4 } as const
    localStorage.setItem(key, JSON.stringify(before))
    const pending = result(2, first)
    pending.rows[0].matched = false
    pending.rows[0].candidates = [first, second, name]
    read.mockResolvedValueOnce([pending])
    const ref = createRef<CardImportSession>()
    const onSave = vi.fn(() => true)
    render(<CardImportPage ref={ref} current={before} onSave={onSave} onBack={vi.fn()} />)
    select(file)
    fireEvent.click(await screen.findByRole('tab', { name: /^未検出 / }))
    const bulk = () => screen.getByLabelText(/まとめて未所持にする/, { selector: 'input' })
    const individual = () => screen.getByLabelText(second + 'を未所持にする')
    expect(screen.queryByLabelText(name + 'を未所持にする')).toBeNull()
    expect(screen.getAllByText('要確認の候補')).toHaveLength(3)
    // 全カードのチェック欄を毎回探さず、検索で表示を切り替えて両方の候補を確認する
    const search = screen.getByRole('searchbox')
    fireEvent.change(search, { target: { value: second } })
    fireEvent.click(individual())
    expect(screen.getByText('4凸 → 未所持')).toBeTruthy()
    expect(bulk()).toHaveProperty('indeterminate', false)
    fireEvent.click(bulk())
    expect(individual()).toHaveProperty('checked', true)
    expect(bulk()).toHaveProperty('checked', true)
    fireEvent.change(search, { target: { value: first } })
    expect(screen.getByLabelText(first + 'を未所持にする')).toHaveProperty('checked', false)
    fireEvent.change(search, { target: { value: second } })
    fireEvent.click(bulk())
    expect(individual()).toHaveProperty('checked', true)
    expect(ref.current?.summary.selected).toBe(1)
    const list = ref.current?.list(enums.CardImportTab.Missing, 0, data.AllCards.length)
    expect(list?.find((row) => row.name === second)).toMatchObject({
      before: 4,
      after: -1,
      selected: true,
      pendingCandidate: true,
    })
    fireEvent.click(button('1枚の変更を確認'))
    expect(screen.getByText('このうち未検出の1枚を未所持にします。')).toBeTruthy()
    expect(onSave).not.toHaveBeenCalled()
    fireEvent.click(button('1枚を反映'))
    expect(onSave).toHaveBeenCalledExactlyOnceWith({ ...before, [second]: -1 })
  })

  it('要確認の候補を確定してから別の絵柄に訂正しても、以前の未所持の指定は復活しない', async () => {
    const card = data.AllCards[1].name
    const pending = result(1, card)
    pending.rows[0].matched = false
    read.mockResolvedValueOnce([pending])
    const ref = createRef<CardImportSession>()
    render(<CardImportPage ref={ref} current={current} onSave={vi.fn()} onBack={vi.fn()} />)
    select(file)
    fireEvent.click(await screen.findByRole('tab', { name: /^未検出 / }))
    fireEvent.click(screen.getByLabelText(card + 'を未所持にする'))
    fireEvent.click(screen.getByRole('tab', { name: /^要確認 / }))
    fireEvent.click(screen.getByLabelText(card + 'を1凸として確認'))
    const changed = ref.current?.list(enums.CardImportTab.Changed, 0, 1)[0]
    if (!changed) throw Error('確定したカードがありません')
    expect(changed).toMatchObject({ name: card, after: 1, selected: true })
    expect(ref.current?.summary.selected).toBe(1)
    act(() => {
      expect(ref.current?.edit({ rowId: changed.rowId, cardName: name, uncap: 3 })).toBe('changed')
    })
    const items = ref.current?.list(enums.CardImportTab.Missing, 0, data.AllCards.length)
    expect(items?.find((item) => item.name === card)).toMatchObject({ after: null, selected: false })
    expect(ref.current?.summary.selected).toBe(1)
    expect(localStorage.getItem(key)).toBe(initial)
  })

  it('外部操作は最新の対象だけを修正し、確認中の変更と古い行番号による修正は受け付けない', async () => {
    const other = data.AllCards[1].name
    const source = result(3)
    source.rows[0].matched = false
    read.mockResolvedValueOnce([source, result(1, other)])
    const ref = createRef<CardImportSession>()
    const onSave = vi.fn(() => true)
    render(<CardImportPage ref={ref} current={current} onSave={onSave} onBack={vi.fn()} />)
    select(file, file)
    await screen.findByRole('tablist')
    const session = ref.current
    if (!session) throw Error('画面がありません')
    const [unknown] = session.list(enums.CardImportTab.Uncertain, 0, 1)
    const [known] = session.list(enums.CardImportTab.Changed, 0, 1)
    expect(session.edit({ rowId: unknown.rowId, cardName: '未登録のカード', uncap: 0 })).toBe('invalid')
    expect(session.edit({ rowId: unknown.rowId, uncap: 0 })).toBe('invalid')
    act(() => {
      expect(session.edit({ rowId: unknown.rowId, cardName: name, uncap: 0 })).toBe('changed')
    })
    expect(screen.getByText('未所持 → 0凸')).toBeTruthy()
    expect(ref.current?.edit({ rowId: unknown.rowId, uncap: 3 })).toBe('stale')
    fireEvent.click(button('2枚目の画像を取り消す'))
    expect(ref.current?.edit({ rowId: known.rowId, uncap: 2 })).toBe('stale')
    const updated = ref.current?.list(enums.CardImportTab.Changed, 0, 1)[0]
    if (!updated) throw Error('修正された候補がありません')
    act(() => {
      expect(ref.current?.edit({ rowId: updated.rowId, uncap: 2 })).toBe('changed')
    })
    const [target] = ref.current?.list(enums.CardImportTab.Changed, 0, 1) ?? []
    expect(target).toMatchObject({ name, after: 2 })
    fireEvent.click(button('1枚の変更を確認'))
    expect(ref.current?.edit({ rowId: target.rowId, uncap: 1 })).toBe('stale')
    expect(onSave).not.toHaveBeenCalled()
    expect(localStorage.getItem(key)).toBe(initial)
    fireEvent.click(button('1枚を反映'))
    expect(onSave).toHaveBeenCalledExactlyOnceWith({ ...current, [name]: 2 })
  })

  it('同じ一括選択の画像をまとめて渡し、読めない画像が間にあっても順序を保つ', async () => {
    const bad = new File([], 'broken.png', { type: 'image/png' })
    const last = new File(['last'], 'last.png', { type: 'image/png' })
    read.mockResolvedValueOnce([result(0), null, result(0)])
    render(<CardImportPage current={current} onSave={vi.fn()} onBack={vi.fn()} />)
    select(file, bad, last)
    await screen.findByRole('alert')
    expect(read).toHaveBeenCalledOnce()
    expect(read.mock.calls[0][0].map((image) => image.name)).toEqual([file.name, bad.name, last.name])
    expect(screen.getAllByRole('button', { name: /枚目の画像を取り消す$/ })).toHaveLength(2)
    expect(localStorage.getItem(key)).toBe(initial)
  })

  it('追加をキャンセルした一括分はプレビューを作らず、遅れて届いた結果も無視する', async () => {
    let finish: (value: RecognitionResult[]) => void
    const pending = new Promise<RecognitionResult[]>((resolve) => {
      finish = resolve
    })
    read.mockResolvedValueOnce([result(1)]).mockImplementationOnce((_, onProgress) => {
      onProgress(1)
      return pending
    })
    const onSave = vi.fn(() => true)
    const view = render(<CardImportPage current={current} onSave={onSave} onBack={vi.fn()} />)
    select(file)
    await screen.findByRole('checkbox')
    select(file, file)
    await waitFor(() => expect(screen.getByRole('progressbar').getAttribute('value')).toBe('1'))
    expect(fireEvent.paste(document.body, { clipboardData: { files: [file] } })).toBe(true)
    fireEvent.click(button('キャンセル'))
    expect(close).toHaveBeenCalledOnce()
    await act(async () => finish([result(2), result(0)]))
    expect(screen.getByText('未所持 → 1凸')).toBeTruthy()
    expect(onSave).not.toHaveBeenCalled()
    expect(revoke).not.toHaveBeenCalled()
    expect(localStorage.getItem(key)).toBe(initial)
    view.unmount()
    expect(revoke).toHaveBeenLastCalledWith('blob:shot-1')
  })

  it('確認前に外部更新された凸数は上書きしない', async () => {
    read.mockResolvedValue([result(0)])
    const onSave = vi.fn(() => true)
    render(<CardImportPage current={current} onSave={onSave} onBack={vi.fn()} />)
    select(file)
    fireEvent.click(await screen.findByText('1枚の変更を確認'))
    localStorage.setItem(key, JSON.stringify({ ...current, [name]: 3 }))
    fireEvent.click(button('1枚を反映'))
    expect(screen.getByRole('alert').textContent).toContain('所持状況が変わった')
    expect(onSave).not.toHaveBeenCalled()
  })

  it('保存に失敗した場合は完了にせず、取り消し時も反映後の手入力を保護する', async () => {
    read.mockResolvedValue([result(0)])
    const onSave = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true)
    const view = render(<CardImportPage current={current} onSave={onSave} onBack={vi.fn()} />)
    select(file)
    fireEvent.click(await screen.findByText('1枚の変更を確認'))
    fireEvent.click(button('1枚を反映'))
    expect(screen.getByRole('alert').textContent).toContain('保存できません')
    fireEvent.click(button('1枚を反映'))
    const edited = { ...current, [name]: 3 } as const
    localStorage.setItem(key, JSON.stringify(edited))
    view.rerender(<CardImportPage current={edited} onSave={onSave} onBack={vi.fn()} />)
    fireEvent.click(button('今回の変更を取り消す'))
    expect(screen.getByRole('alert').textContent).toContain('所持状況が変わった')
    expect(onSave).toHaveBeenCalledTimes(2)
    expect(localStorage.getItem(key)).toBe(JSON.stringify(edited))
  })

  it('認識データの読み込みエラー後も再試行でき、前の画像は残さない', async () => {
    read.mockRejectedValueOnce(new Error()).mockResolvedValueOnce([result(0)])
    render(<CardImportPage current={current} onSave={vi.fn()} onBack={vi.fn()} />)
    select(file, file)
    await screen.findByRole('alert')
    expect(revoke).not.toHaveBeenCalled()
    select(file)
    await screen.findByText('未所持 → 0凸')
    expect(createReader).toHaveBeenCalledTimes(2)
    expect(localStorage.getItem(key)).toBe(initial)
  })
})
