/** 認識候補を確認用に整理し、確定された差分だけを既存の凸数データへ適用する */
import * as constant from '../../constant'
import * as data from '../../data'
import type {
  CardReading,
  CardUncaps,
  OwnedUncap,
  ReviewRow,
  Screenshot,
  UncapChange,
} from '../../types/cardRecognition'
import * as enums from '../../types/enums'
import { sortCards } from '../filterCards'
import { isRecord } from '../valueValidation'

/**
 * 画像の取り消しや手入力で警告の根拠が変わらないよう、認識直後の枠だけを調べる
 *
 * @param cards 1枚のスクショから読み取った全枠
 * @returns カード名や凸数が読めて、1枠のみまたは一覧のように隣り合う枠があればtrue
 */
export function looksLikeSupportList(cards: CardReading[]): boolean {
  if (!cards.some((row) => row.matched || row.uncap !== null)) return false
  // 1枠だけの切り抜きでは列や余白を比較できないため、枠自体の読み取りを優先する
  if (cards.length === 1) return true

  // 一覧の隣り合う枠は余白が小さい。横に2枚のサポートが読めた場合は間隔の広い配置も認める
  return cards.some(({ region, matched }, i) => {
    if (!i) return false
    const previous = cards[i - 1]
    const dx = Math.abs(region.x - previous.region.x)
    const dy = Math.abs(region.y - previous.region.y)
    const gap = region.height * constant.CARD_LIST_GAP_RATIO
    if (dy < gap) return (matched && previous.matched) || Math.abs(dx - region.width) < gap
    return dx < gap && Math.abs(dy - region.height) < gap
  })
}

/**
 * 認識結果を確認用の行に変換し、一覧で名前と凸数が両方判明した場合だけチェックを入れる
 *
 * @param source 画像を取り消す単位となるスクショ
 * @param reading 絵柄の候補と凸数を含む1枠の判定
 * @returns 画像の表示範囲と修正前の選択状態を持つ行
 */
export function createReviewRow(source: Screenshot, reading: CardReading): ReviewRow {
  const { region, candidates, uncap, matched } = reading
  // 並びが不自然でも読み取れた名前と凸数は候補として表示し、本人がチェックするまで保留する
  const name = matched && !source.suspect ? candidates[0] : ''
  return {
    preview: { source, region },
    name,
    candidates,
    uncap,
    selected: !!name && uncap !== null,
    edited: false,
  }
}

/**
 * 同名のカードは1行にまとめ、異なる凸数があれば凸数ごとに代表の画像を残す
 *
 * @param rows 複数の画像から読み取った行と手入力の行
 * @returns 重複をまとめ、凸数が競合した行の選択を解除した一覧
 */
export function mergeRows(rows: ReviewRow[]): ReviewRow[] {
  const result: ReviewRow[] = []
  const positions = new Map<string, number>()
  for (const row of rows) {
    const at = positions.get(row.name)
    if (at === undefined) {
      if (row.name) positions.set(row.name, result.length)
      result.push(row)
      continue
    }
    const previous = result[at]
    if (
      previous.conflict ||
      row.conflict ||
      (previous.uncap !== null && row.uncap !== null && previous.uncap !== row.uncap)
    ) {
      const evidence = [...(previous.conflict ?? [previous]), ...(row.conflict ?? [row])]
      const conflict = Array.from(new Map(evidence.filter((v) => v.uncap !== null).map((v) => [v.uncap, v])).values())
      result[at] = { ...previous, conflict, uncap: null, selected: false }
    } else if (previous.uncap === null || row.edited) {
      result[at] = row
    }
  }
  return result
}

/**
 * 画面でも外部操作でも、カード名と凸数を両方確認できた行だけ反映候補にする
 *
 * @param row 修正前の行
 * @param name 本人が選んだマスターのカード名
 * @param uncap 確認済みの0〜4凸
 * @returns 競合を解消し、反映対象に選択した行
 */
export function decideReviewRow(row: ReviewRow, name: string, uncap: OwnedUncap): ReviewRow {
  return {
    ...row,
    name,
    uncap,
    selected: true,
    edited: true,
    conflict: undefined,
    canMarkMissing: undefined,
    pendingCandidate: undefined,
  }
}

/**
 * 画像ごとの元の枠を保ち、重複行で本人が決めた凸数と選択状態だけを共有する
 *
 * @param rows 画像ごとの元の行と手入力の行
 * @param row 一覧で操作された行
 * @param next 確認後のカード名、凸数、選択状態を持つ行
 * @returns 元の画像との対応を維持した更新後の行
 */
export function updateReview(rows: ReviewRow[], row: ReviewRow, next: ReviewRow): ReviewRow[] {
  if (!row.preview && !row.edited && !row.conflict) return [...rows, next]
  return rows.map((item) => {
    if (item.name !== row.name) return item
    if (!row.name || row.name !== next.name) return item.preview === row.preview ? next : item
    if (row.uncap === next.uncap && row.edited === next.edited) return { ...item, selected: next.selected }
    return { ...item, edited: true, selected: next.selected, uncap: next.uncap }
  })
}

/**
 * サポカ一覧と同じレアリティ順を、読み取り前の凸数で固定する
 *
 * @param baseline 読み取り前の所持データ
 * @returns 自作カードを除いたカード名と一覧での並び順の対応表
 */
export function createReviewOrder(baseline: CardUncaps) {
  const cards = sortCards(data.AllCards, {
    sortMode: enums.SortModeType.Rarity,
    sortReverse: false,
    sortCardUncaps: baseline,
    cardScores: new Map(),
  })
  return new Map(cards.map(({ name }, index) => [name, index]))
}

/**
 * 名前が不明な枠は第一候補を使い、候補もない枠は末尾へ置く
 *
 * @param order カード名ごとの表示順
 * @param item 確定した名前または候補を持つ行
 * @returns 比較に使う表示位置
 */
function position(order: ReadonlyMap<string, number>, item: { name: string; candidates?: string[] }) {
  return order.get(item.name || item.candidates?.[0] || '') ?? order.size
}

/**
 * 確定した名前の重複をまとめ、所持データとの差と確認状況から表示先を決める
 *
 * @param rows 読み取った各枠と手入力の行
 * @param baseline 比較元の所持データ
 * @param hasInput スクショか手入力の行があり、未検出一覧を表示できるか
 * @param missingSelection 未所持にすると本人が指定したカード名
 * @param order 比較元の凸数に基づくレアリティ順
 * @returns 変更あり、要確認、変更なし、未検出の各タブに表示する行
 */
export function groupRows(
  rows: ReviewRow[],
  baseline: CardUncaps,
  hasInput: boolean,
  missingSelection: ReadonlySet<string> | null = null,
  order = createReviewOrder(baseline),
) {
  const changed: ReviewRow[] = []
  const uncertain: ReviewRow[] = []
  const unchanged: ReviewRow[] = []
  const names = new Set<string>()
  const sorted = mergeRows(rows).sort((a, b) => position(order, a) - position(order, b))
  for (const row of sorted) {
    if (row.name) names.add(row.name)
    if (!row.name || row.uncap === null) uncertain.push(row)
    else if ((baseline[row.name] ?? constant.DEFAULT_UNCAP) === row.uncap) unchanged.push(row)
    else changed.push(row)
  }
  const missing: ReviewRow[] = []
  if (hasInput) {
    // 画面上は未検出でも、未確定の絵柄や競合した枠の候補を一括で未所持にしない
    const pending = new Set(uncertain.flatMap((row) => (row.conflict ?? [row]).flatMap((item) => item.candidates)))
    for (const name of order.keys()) {
      if (names.has(name)) continue
      const canMarkMissing = baseline[name] !== enums.UncapType.NotOwned
      missing.push({
        name,
        candidates: [],
        uncap: null,
        selected: canMarkMissing && !!missingSelection?.has(name),
        edited: false,
        canMarkMissing,
        pendingCandidate: pending.has(name),
      })
    }
  }
  return { changed, uncertain, unchanged, missing }
}

/**
 * 一括操作では要確認の候補のチェックを変えず、個別の指定をそのまま残す
 *
 * @param rows 検索で絞り込む前の未検出一覧
 * @param checked 一括選択ならtrue、一括解除ならfalse
 * @returns 未所持にするカード名の集合
 */
export function selectMissingInBulk(rows: ReviewRow[], checked: boolean): Set<string> {
  const selection = new Set<string>()
  for (const row of rows) {
    if (row.canMarkMissing && (row.pendingCandidate ? row.selected : checked)) selection.add(row.name)
  }
  return selection
}

/**
 * 画像認識が返す0〜4凸と、利用者だけが選べる未所持を区別する
 *
 * @param row 選択状態を含む確認中の行
 * @returns 反映候補の凸数または未所持。判定できなかった場合はnull
 */
export function reviewUncap(row: ReviewRow): enums.UncapType | null {
  return row.canMarkMissing && row.selected ? enums.UncapType.NotOwned : row.uncap
}

/**
 * 既定値を含め変わらないカードと、本人が選んでいないカードは更新対象にしない
 *
 * @param rows 変更候補と未検出の行
 * @param before 取り消しで復元する元の所持データ
 * @param order 確認画面で使用する並び順
 * @returns 確認時と保存時に共用するカードごとの差分
 */
export function collectChanges(
  rows: ReviewRow[],
  before: CardUncaps,
  order = createReviewOrder(before),
): UncapChange[] {
  const changes: UncapChange[] = []
  for (const row of mergeRows(rows)) {
    const { selected, name, conflict } = row
    const after = reviewUncap(row)
    if (selected && name && after !== null && !conflict && (before[name] ?? constant.DEFAULT_UNCAP) !== after)
      changes.push({ name, before: before[name], after })
  }
  return changes.sort((a, b) => position(order, a) - position(order, b))
}

/**
 * 別タブでの変更がまだ画面に反映されていない場合や保存値が壊れている場合は書き込まない
 *
 * @param current 画面が保持している最新の所持データ
 * @returns 保存先のキーと値が画面の内容とすべて一致すればtrue
 */
export function isCurrentStorage(current: CardUncaps): boolean {
  try {
    const raw = localStorage.getItem(constant.UNCAP_STORAGE_KEY)
    const stored: unknown = raw === null ? {} : JSON.parse(raw)
    return (
      isRecord(stored) &&
      Object.keys(stored).length === Object.keys(current).length &&
      Object.entries(stored).every(([name, value]) => Object.hasOwn(current, name) && current[name] === value)
    )
  } catch {
    return false
  }
}

/**
 * 確認中や反映後に手で編集した値を保護する。衝突時は一部だけ変更せず全体を中断する
 *
 * @param current 保存直前の所持データ
 * @param changes 本人が確認した変更一覧
 * @param undo 反映後の値を照合して元の状態へ戻すか
 * @returns 変更後の所持データのコピー。1件でも値が競合した場合はnull
 */
export function applyChanges(current: CardUncaps, changes: UncapChange[], undo: boolean): CardUncaps | null {
  const next = { ...current }
  for (const { name, before, after } of changes) {
    if (current[name] !== (undo ? after : before)) return null
    if (undo && before === undefined) delete next[name]
    else next[name] = undo && before !== undefined ? before : after
  }
  return next
}
