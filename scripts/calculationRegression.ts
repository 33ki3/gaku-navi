/** base/headの数値計算観測だけを比較し、スクリーンショットジョブを待たずに報告する */
import { mkdir, readFile, readdir, realpath, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isMissingPathError, isRecord, isStringArray } from './regressionShared.js'
import { escapeLineupCell, parameterTypeLabels, planLabel, renderLineupTable, scoreGuide } from './lineupSummary.js'

/** パース済みJSONのうち、名前付きプロパティを持つオブジェクト */
type JsonRecord = Record<string, unknown>

/** 編成表に表示するサポートカード1枚分 */
interface CalculationLineupMember {
  name: string
  parameterType?: string
  uncap?: number
  isRental?: boolean
  cardScore?: number
}

/** 最適編成の表示情報 */
interface CalculationLineup {
  totalScore?: number
  members: CalculationLineupMember[]
}

/** base/head間でシナリオIDを照合し、数値計算結果を比較するための1件分の観測 */
export interface CalculationObservation {
  /** base/headで同じ計算条件を対応付ける固定ID */
  id: string
  /** レポートに表示する条件の説明 */
  description?: string
  /** 計算に使った意味的入力を正規化して作ったhash */
  scenarioHash?: string
  /** 再現・差分確認に使う計算入力 */
  semanticInput?: JsonRecord
  /** アプリの計算器が返した結果。内部結果は`internal`に入る */
  calculation: unknown
  /** テストが失敗したときの理由 */
  error?: string
  /** 最適編成のカード内訳 */
  lineup?: CalculationLineup
}

/** base/headで異なる計算値1項目の差分 */
interface ValueChange {
  /** 差分項目のJSON内パス */
  path: string
  /** base側の値 */
  before: unknown
  /** head側の値 */
  after: unknown
  /** 両方が数値の場合のhead - base */
  delta?: number
  /** 文字列配列から削除された値 */
  removed?: string[]
  /** 文字列配列へ追加された値 */
  added?: string[]
  /** 値は同じだが、文字列配列の順序が変わったことを示す */
  reordered?: boolean
}

/** 同じシナリオIDで見つかった計算差分 */
interface ScenarioChange {
  /** base/headで対応付いたシナリオID */
  id: string
  /** 条件の説明 */
  description?: string
  /** 計算条件に設定されているプラン */
  plan?: string
  /** 入力hashがbase/headで異なるか */
  inputChanged: boolean
  /** base側の総合点 */
  baseScore?: number
  /** head側の総合点 */
  headScore?: number
  /** base側の最適編成 */
  baseLineup?: CalculationLineup
  /** head側の最適編成 */
  headLineup?: CalculationLineup
  /** 内部計算結果の差分一覧 */
  changes: ValueChange[]
  /** ランダム条件の生成プロファイル */
  randomProfile?: JsonRecord
  /** 計算自体の失敗。変更前後の値が異なるだけのケースと区別する */
  error?: string
  /** 片方のブランチだけにある条件は一致や差分に数えない */
  unavailable?: '比較元なし' | '削除'
}

/** 計算比較の集計結果。MarkdownコメントとActions summaryの入力に使う */
export interface CalculationRegressionReport {
  /** 比較に使った乱数seed */
  seed: string
  /** base側の計算テスト実行状態 */
  baseStatus: string
  /** head側の計算テスト実行状態 */
  headStatus: string
  /** base側に比較可能な観測が1件以上あるか */
  baselineAvailable: boolean
  /** base側で読み込んだ観測数 */
  baseScenarioCount: number
  /** head側で読み込んだ観測数 */
  headScenarioCount: number
  /** base/headの両方に存在するシナリオ数 */
  comparedScenarioCount: number
  /** base/head両方に存在する全シナリオの結果 */
  comparedScenarios: ScenarioChange[]
  /** baseに存在せずheadに追加されたシナリオID */
  newScenarioIds: string[]
  /** 変更後に追加されたシナリオの結果 */
  newScenarioResults: ScenarioChange[]
  /** テスト失敗のため比較できなかった条件 */
  failures: ScenarioChange[]
  /** 変更前だけにある条件の結果 */
  removedScenarioResults: ScenarioChange[]
  /** headに存在せずbaseから削除されたシナリオID */
  removedScenarioIds: string[]
  /** 入力または計算値に差分があったシナリオ */
  changes: ScenarioChange[]
}

/** JSONから読み込んだ1件の観測を検証し、比較に必要な項目だけを取り出す */
function observationFrom(value: unknown, filename: string): CalculationObservation {
  if (!isRecord(value) || typeof value.id !== 'string' || !('calculation' in value)) {
    throw new Error(`Invalid calculation observation: ${filename}`)
  }

  const lineup = lineupFrom(value.lineup)
  return {
    id: value.id,
    ...(typeof value.description === 'string' ? { description: value.description } : {}),
    ...(typeof value.scenarioHash === 'string' ? { scenarioHash: value.scenarioHash } : {}),
    ...(isRecord(value.semanticInput) ? { semanticInput: value.semanticInput } : {}),
    calculation: value.calculation,
    ...(typeof value.error === 'string' ? { error: value.error } : {}),
    ...(lineup ? { lineup } : {}),
  }
}

/** JSON観測の編成内訳を検証し、不正な値は省略する */
function lineupFrom(value: unknown): CalculationLineup | undefined {
  if (!isRecord(value) || !Array.isArray(value.members)) return undefined

  const members = value.members.flatMap((member): CalculationLineupMember[] => {
    if (!isRecord(member) || typeof member.name !== 'string') return []
    return [
      {
        name: member.name,
        ...(typeof member.parameterType === 'string' ? { parameterType: member.parameterType } : {}),
        ...(typeof member.uncap === 'number' && Number.isFinite(member.uncap) ? { uncap: member.uncap } : {}),
        ...(typeof member.isRental === 'boolean' ? { isRental: member.isRental } : {}),
        ...(typeof member.cardScore === 'number' && Number.isFinite(member.cardScore)
          ? { cardScore: member.cardScore }
          : {}),
      },
    ]
  })

  if (members.length === 0) return undefined
  return {
    ...(typeof value.totalScore === 'number' && Number.isFinite(value.totalScore)
      ? { totalScore: value.totalScore }
      : {}),
    members,
  }
}

/** 指定ディレクトリのJSON観測を読み、シナリオIDをキーにまとめる */
async function readObservations(directory: string): Promise<Map<string, CalculationObservation>> {
  let filenames: string[]
  try {
    filenames = await readdir(directory)
  } catch (error) {
    // 初回PRなどで出力ディレクトリがない場合は、観測0件として差分レポートを作れるようにする
    if (isMissingPathError(error)) return new Map()
    throw error
  }

  // ファイル順でレポートが揺れないよう名前順に読み、同じIDが重複した場合は不正な出力として失敗させる
  const observations = await Promise.all(
    filenames
      .filter((filename) => filename.endsWith('.json'))
      .sort()
      .map(async (filename) => {
        const contents: unknown = JSON.parse(await readFile(path.join(directory, filename), 'utf8'))
        return observationFrom(contents, filename)
      }),
  )
  const result = new Map(observations.map((observation) => [observation.id, observation]))
  if (result.size !== observations.length) throw new Error(`Duplicate calculation observation in ${directory}`)
  return result
}

/** base/headの値を再帰比較し、差分パスごとに値と数値差を記録する */
function collectValueChanges(
  before: unknown,
  after: unknown,
  keyPath = '',
  changes: ValueChange[] = [],
): ValueChange[] {
  if (Object.is(before, after)) return changes

  // 総合点や各パラメータは、表示で増減を読みやすくするためdeltaを付ける
  if (typeof before === 'number' && typeof after === 'number') {
    changes.push({ path: keyPath, before, after, delta: after - before })
    return changes
  }

  if (Array.isArray(before) && Array.isArray(after)) {
    // 文字列配列は要素の追加・削除と並べ替えを区別し、それ以外の配列はindexごとに比較する
    if (isStringArray(before) && isStringArray(after)) {
      const beforeSet = new Set(before)
      const afterSet = new Set(after)
      const removed = before.filter((value) => !afterSet.has(value))
      const added = after.filter((value) => !beforeSet.has(value))
      if (removed.length || added.length) changes.push({ path: keyPath, before, after, removed, added })
      else if (before.some((value, index) => value !== after[index])) {
        changes.push({ path: keyPath, before, after, reordered: true })
      }
      return changes
    }

    for (let index = 0; index < Math.max(before.length, after.length); index += 1) {
      collectValueChanges(before[index], after[index], `${keyPath}[${index}]`, changes)
    }
    return changes
  }

  if (isRecord(before) && isRecord(after)) {
    // キー順に依存しない差分になるよう、両側に現れた全キーをソートして走査する
    const keys = new Set([...Object.keys(before), ...Object.keys(after)])
    for (const key of [...keys].sort()) {
      collectValueChanges(before[key], after[key], keyPath ? `${keyPath}.${key}` : key, changes)
    }
    return changes
  }

  changes.push({ path: keyPath, before, after })
  return changes
}

/** 結果を外側の情報と`internal`計算結果で包む形式から比較対象の内部値を取り出す */
function calculationInternal(value: unknown): unknown {
  return isRecord(value) && 'internal' in value ? value.internal : value
}

/** 内部計算結果に総合点がある場合だけレポート用に返す */
function calculationScore(value: unknown): number | undefined {
  const internal = calculationInternal(value)
  return isRecord(internal) && typeof internal.totalScore === 'number' ? internal.totalScore : undefined
}

/** 観測された編成に計算結果の総合点を補う */
function lineupForObservation(observation: CalculationObservation | undefined): CalculationLineup | undefined {
  if (!observation?.lineup) return undefined

  const score = calculationScore(observation.calculation)
  return {
    ...observation.lineup,
    ...(observation.lineup.totalScore === undefined && score !== undefined ? { totalScore: score } : {}),
  }
}

/** 意味的入力に保存されたランダム生成プロファイルを取り出す */
function randomProfile(observation: CalculationObservation | undefined): JsonRecord | undefined {
  const input = observation?.semanticInput
  return input && isRecord(input.randomProfile) ? input.randomProfile : undefined
}

/** 意味的入力またはランダムprofileから最適化プランを取り出す */
function scenarioPlan(observation: CalculationObservation | undefined): string | undefined {
  const settings = observation?.semanticInput?.settings
  if (isRecord(settings) && typeof settings.plan === 'string') return planLabel(settings.plan)
  const profile = randomProfile(observation)
  if (typeof profile?.plan === 'string') return planLabel(profile.plan)
  const descriptionPlan = observation?.description
    ?.split(' / ')
    .find((part) => ['sense', 'logic', 'anomaly'].includes(part.toLowerCase()))
  return descriptionPlan ? planLabel(descriptionPlan) : undefined
}

/**
 * base/headの観測をシナリオIDで対応付け、入力hashと内部計算値の差分を集計する
 *
 * @param base base revisionで読み込んだ観測
 * @param head head revisionで読み込んだ観測
 * @param metadata seedと各revisionのテスト実行状態
 * @returns コメントとActions summaryへ表示する比較結果
 */
export function compareCalculationObservations(
  base: ReadonlyMap<string, CalculationObservation>,
  head: ReadonlyMap<string, CalculationObservation>,
  metadata: { seed: string; baseStatus: string; headStatus: string },
): CalculationRegressionReport {
  const ids = [...new Set([...base.keys(), ...head.keys()])].sort()
  const failures: ScenarioChange[] = []
  const newScenarioResults: ScenarioChange[] = []
  const removedScenarioResults: ScenarioChange[] = []
  const comparedScenarios: ScenarioChange[] = []
  for (const id of ids) {
    const before = base.get(id)
    const after = head.get(id)
    const error = [before?.error && `変更前 ${before.error}`, after?.error && `変更後 ${after.error}`]
      .filter(Boolean)
      .join(' / ')
    const canCompare = before && after && !error
    const comparison: ScenarioChange = {
      id,
      description: after?.description ?? before?.description,
      plan: scenarioPlan(after) ?? scenarioPlan(before),
      inputChanged: Boolean(canCompare && before.scenarioHash !== after.scenarioHash),
      baseScore: calculationScore(before?.calculation),
      headScore: calculationScore(after?.calculation),
      baseLineup: lineupForObservation(before),
      headLineup: lineupForObservation(after),
      changes: canCompare
        ? collectValueChanges(calculationInternal(before.calculation), calculationInternal(after.calculation))
        : [],
      randomProfile: randomProfile(after) ?? randomProfile(before),
    }
    if (error) failures.push({ ...comparison, error })
    else if (!before) newScenarioResults.push({ ...comparison, unavailable: '比較元なし' })
    else if (!after) removedScenarioResults.push({ ...comparison, unavailable: '削除' })
    else comparedScenarios.push(comparison)
  }

  return {
    ...metadata,
    baselineAvailable: base.size > 0,
    baseScenarioCount: base.size,
    headScenarioCount: head.size,
    comparedScenarioCount: comparedScenarios.length,
    comparedScenarios,
    failures,
    newScenarioIds: newScenarioResults.map(({ id }) => id),
    newScenarioResults,
    removedScenarioIds: removedScenarioResults.map(({ id }) => id),
    removedScenarioResults,
    changes: comparedScenarios.filter(hasDifference),
  }
}

function hasDifference(row: ScenarioChange): boolean {
  return row.changes.length > 0 || row.inputChanged
}

/**
 * 差分の種類に合わせて数値・配列・その他の値をMarkdown 1行へ整形する
 *
 * @param change 表示する差分
 * @returns Markdownの箇条書き1行
 */
function formatChange(change: ValueChange): string {
  const labels: Record<string, string> = {
    selectedCards: '採用カード',
    rentalCards: 'レンタル',
    totalScore: '総合点',
    total: '合計点',
    parameterBonus: 'パラボ',
    eventBoost: 'イベント加点',
    abilityBreakdown: 'アビリティ内訳',
    vocal: 'ボーカル',
    dance: 'ダンス',
    visual: 'ビジュアル',
  }
  const field = change.path
    .split('.')
    .map((key) => labels[key] ?? key)
    .join('・')
  if (change.removed?.length || change.added?.length) {
    const details = [
      ...(change.removed?.length ? [`削除: ${change.removed.join('、')}`] : []),
      ...(change.added?.length ? [`追加: ${change.added.join('、')}`] : []),
    ]
    return `- ${field} ${details.join(' / ')}`
  }

  const before = JSON.stringify(change.before) ?? 'なし'
  const after = JSON.stringify(change.after) ?? 'なし'
  const delta = typeof change.delta === 'number' ? `（${change.delta >= 0 ? '+' : ''}${change.delta}）` : ''
  const reordered = change.reordered ? '（順序変更）' : ''
  return `- ${field} ${before} → ${after}${delta}${reordered}`
}

function testStatus(status: string): string {
  const labels: Record<string, string> = {
    success: '成功',
    failure: '失敗',
    skipped: 'スキップ',
    cancelled: '中止',
    unknown: '不明',
  }
  return labels[status] ?? status
}

/** base/headの編成を同じ列構成で表示する */
function renderLineup(
  lineup: CalculationLineup | undefined,
  score: number | undefined,
  side: '変更前' | '変更後',
): string[] {
  const title = `**最適編成（${side} / アプリの結果）**`
  if (!lineup) return [title, '', '編成データがありません。']

  const totalScore = lineup.totalScore ?? score
  return [title, '', renderLineupTable(lineup.members, totalScore)]
}

/** 条件説明からプランと凸数表記を分離し、比較表の条件欄を簡潔にする */
function conditionLabel(description: string | undefined, id: string, plan: string | undefined): string {
  const planValue = plan?.toLowerCase()
  const parts = (description ?? id)
    .split(' / ')
    .filter((part) => planLabel(part).toLowerCase() !== planValue && part !== '全カード4凸')
  return parts.join(' / ')
}

/** ランダム設定を人が読める短い条件に整える */
function randomProfileLabel(profile: JsonRecord | undefined): string {
  if (!profile) return ''
  const parts: string[] = []
  if (typeof profile.sample === 'number' && Number.isInteger(profile.sample) && profile.sample > 0) {
    parts.push(`ランダム条件${profile.sample}`)
  }
  if (typeof profile.plan === 'string') parts.push(`プラン ${planLabel(profile.plan)}`)

  const lessonCounts = profile.lessonCounts
  if (isRecord(lessonCounts)) {
    const values = Object.entries(parameterTypeLabels).flatMap(([type, label]) => {
      const value = lessonCounts[type]
      return typeof value === 'number' && Number.isInteger(value) && value > 0 ? [`${label}${value}`] : []
    })
    if (values.length > 0) parts.push(`レッスン配分 ${values.join('・')}`)
  }

  const parameterBonus = profile.paramBonusPercent
  if (isRecord(parameterBonus)) {
    const values = Object.entries(parameterTypeLabels).flatMap(([type, label]) => {
      const value = parameterBonus[type]
      return typeof value === 'number' && Number.isFinite(value) ? [`${label} ${value}%`] : []
    })
    if (values.length > 0) parts.push(`パラメータボーナス ${values.join('・')}`)
  }

  if (profile.uncapProfile === 'all-four') parts.push('凸数 全カード4凸')
  else if (typeof profile.uncapProfile === 'string') parts.push(`凸数 ${profile.uncapProfile}`)
  return parts.join(' / ')
}

/** 条件ごとの総合点を一覧する */
function renderScoreComparisonTable(rows: ScenarioChange[]): string {
  const lines = [
    '| 状態 | 条件 | プラン | 変更前の総合点 | 変更後の総合点 | 差 |',
    '| --- | --- | --- | ---: | ---: | ---: |',
  ]

  for (const row of rows) {
    const status = row.error
      ? '❌ 計算エラー'
      : (row.unavailable ?? (row.inputChanged ? '⚠️ 入力差分' : row.changes.length > 0 ? '⚠️ 計算差分' : '✅ 一致'))
    const difference =
      row.baseScore !== undefined && row.headScore !== undefined ? row.headScore - row.baseScore : undefined
    const differenceLabel = difference === undefined ? '—' : difference > 0 ? `+${difference}` : String(difference)
    const label = conditionLabel(row.description, row.id, row.plan)
    lines.push(
      `| ${status} | ${label} | ${planLabel(row.plan ?? row.randomProfile?.plan)} | ${row.baseScore ?? '—'} | ${row.headScore ?? '—'} | ${differenceLabel} |`,
    )
  }

  return lines.join('\n')
}

/** base/headで同じ編成なら1つにまとめ、差があれば両方を表示する */
function renderLineupComparison(
  baseLineup: CalculationLineup | undefined,
  headLineup: CalculationLineup | undefined,
  baseScore: number | undefined,
  headScore: number | undefined,
): string[] {
  const baseTable = baseLineup ? renderLineupTable(baseLineup.members, baseLineup.totalScore ?? baseScore) : undefined
  const headTable = headLineup ? renderLineupTable(headLineup.members, headLineup.totalScore ?? headScore) : undefined

  if (!baseLineup && !headLineup) return []
  if (baseTable && headTable && baseTable === headTable) {
    return ['**変更前後共通の最適編成**', '', baseTable]
  }

  return [
    ...(baseLineup || baseScore !== undefined ? renderLineup(baseLineup, baseScore, '変更前') : []),
    ...(headLineup || headScore !== undefined ? ['', ...renderLineup(headLineup, headScore, '変更後')] : []),
  ]
}

/** 条件の点数、変更内容、編成を折りたたみの中で確認できるようにする */
function renderScenarioDetails(row: ScenarioChange): string[] {
  const condition = conditionLabel(row.description, row.id, row.plan)
  const status = row.error
    ? '計算エラー'
    : (row.unavailable ??
      (row.inputChanged ? '入力差分あり' : row.changes.length > 0 ? '計算差分あり' : '変更前後で一致'))
  const lines = [
    '<details>',
    `<summary>${condition} / ${planLabel(row.plan ?? row.randomProfile?.plan)} / ${status}</summary>`,
    '',
  ]
  const profileLabel = randomProfileLabel(row.randomProfile)
  if (profileLabel) lines.push(`条件設定: ${profileLabel}`, '')
  if (row.inputChanged) lines.push('入力条件が変更前後で異なります。', '')

  if (row.error) {
    lines.push(`計算エラー（${escapeLineupCell(row.error.slice(0, 300))}）`, '')
  } else if (row.unavailable) {
    lines.push('片方の条件しかないため比較できません。', '')
  } else if (row.changes.length > 0) {
    lines.push('**計算値の差分**', '', ...row.changes.map(formatChange), '')
  } else {
    lines.push('変更前後の計算結果は一致しました。', '')
  }

  lines.push(...renderLineupComparison(row.baseLineup, row.headLineup, row.baseScore, row.headScore), '')
  if (row.randomProfile) {
    lines.push(
      '<details>',
      '<summary>再現用プロフィール（JSON）</summary>',
      '',
      '```json',
      JSON.stringify(row.randomProfile, null, 2),
      '```',
      '',
      '</details>',
      '',
    )
  }
  lines.push('</details>', '')
  return lines
}

/**
 * 計算比較結果をPRコメントとActions summaryに載せるMarkdownへ変換する
 *
 * @param report 比較済みの計算結果
 * @returns comment markerを含むMarkdown本文
 */
export function renderCalculationRegressionReport(report: CalculationRegressionReport): string {
  const isRandom = (id: string) => id.startsWith('optimization-random-')
  const randomRows = (rows: ScenarioChange[]) => rows.filter(({ id }) => isRandom(id))
  const compared = randomRows(report.comparedScenarios)
  const differences = compared.filter(hasDifference)
  const errors = randomRows(report.failures)
  const added = randomRows(report.newScenarioResults)
  const removed = randomRows(report.removedScenarioResults)
  const randomTotal = compared.length + added.length + removed.length + errors.length
  const randomLimit = 30
  const lines = [
    '<!-- gaku-navi-calculation-regression -->',
    '# 計算回帰テスト',
    '',
    `乱数シード \`${report.seed}\``,
    `観測件数 変更前 ${report.baseScenarioCount}件 / 変更後 ${report.headScenarioCount}件`,
    `比較できた条件: ${report.comparedScenarioCount}件 / ランダム条件: ${randomTotal}件 / 計算差分: ${report.changes.length}件 / 計算エラー: ${report.failures.length}件`,
    `新規条件: ${report.newScenarioIds.length}件 / 削除条件: ${report.removedScenarioIds.length}件`,
    `単体テスト 変更前 ${testStatus(report.baseStatus)} / 変更後 ${testStatus(report.headStatus)}`,
    '',
    '<details>',
    '<summary>結果の見方</summary>',
    '',
    '- ' + scoreGuide,
    `- 固定条件は全件、ランダム条件はエラーと差分を優先して最大${randomLimit}件を表示します。`,
    '- 計算差分は情報表示です。計算テストの失敗は自動チェックで検出します。',
    '</details>',
    '',
  ]

  // 比較元がない初回実行では差分を捏造せず、headの観測が用意できたことを説明する
  if (!report.baselineAvailable) lines.push('変更前の計算結果がないため、変更後の結果を基準として保存しました。', '')

  const fixed = [
    ...report.failures,
    ...report.comparedScenarios,
    ...report.newScenarioResults,
    ...report.removedScenarioResults,
  ].filter(({ id }) => !isRandom(id))
  if (fixed.length) {
    lines.push(
      '<details>',
      `<summary>固定条件（${fixed.length}件 / 差分 ${report.changes.length - differences.length}件 / 計算エラー ${report.failures.length - errors.length}件）</summary>`,
      '',
      renderScoreComparisonTable(fixed),
      '',
    )
    for (const row of fixed) lines.push(...renderScenarioDetails(row))
    lines.push('</details>', '')
  }

  if (randomTotal > 0) {
    // 差分が少ないときも初・HIF両方の先頭の組を確認できるよう、同じ番号の条件を隣に並べる
    const bySample = (a: ScenarioChange, b: ScenarioChange) =>
      Number(a.randomProfile?.sample ?? 0) - Number(b.randomProfile?.sample ?? 0)
    const rows = [
      ...errors,
      ...differences,
      ...removed,
      ...compared.filter((row) => !hasDifference(row)).sort(bySample),
      ...added.sort(bySample),
    ].slice(0, randomLimit)
    lines.push(
      '<details>',
      `<summary>ランダム条件（比較 ${compared.length}件 / 差分 ${differences.length}件 / 計算エラー ${errors.length}件 / 比較元なし ${added.length}件 / 削除 ${removed.length}件）</summary>`,
      '',
      renderScoreComparisonTable(rows),
      '',
    )
    if (rows.length < randomTotal)
      lines.push(`全${randomTotal}件中${rows.length}件を表示。以降${randomTotal - rows.length}件を省略しました。`, '')
    for (const row of rows) lines.push(...renderScenarioDetails(row))
    lines.push('</details>', '')
  }

  if (
    report.changes.length === 0 &&
    report.failures.length === 0 &&
    report.headStatus !== 'failure' &&
    report.baseStatus !== 'failure' &&
    report.newScenarioIds.length === 0 &&
    report.removedScenarioIds.length === 0 &&
    report.baselineAvailable
  ) {
    lines.push('✅ 比較した計算結果に差分はありません。', '')
  }

  // 差分表示だけではCIを落とさず、計算そのものの失敗はVitestの終了状態で判定する
  return `${lines.join('\n')}\n`
}

/** CLI引数・Actions環境変数から比較対象を読み、Markdownレポートを書き出す */
async function compare(): Promise<void> {
  const [baseArgument, headArgument, outputArgument] = process.argv.slice(3)
  const baseDirectory = path.resolve(process.cwd(), baseArgument ?? 'tmp/pr-calculations/base/calculations')
  const headDirectory = path.resolve(process.cwd(), headArgument ?? 'tmp/pr-calculations/head/calculations')
  const outputDirectory = path.resolve(process.cwd(), outputArgument ?? 'tmp/pr-calculations/report')
  const seed = process.env.REGRESSION_RANDOM_SEED ?? 'unknown'
  const baseStatus = process.env.REGRESSION_BASE_TEST_RESULT ?? 'unknown'
  const headStatus = process.env.REGRESSION_HEAD_TEST_RESULT ?? 'unknown'
  const [base, head] = await Promise.all([readObservations(baseDirectory), readObservations(headDirectory)])
  const report = compareCalculationObservations(base, head, { seed, baseStatus, headStatus })

  await mkdir(outputDirectory, { recursive: true })
  await writeFile(path.join(outputDirectory, 'report.md'), renderCalculationRegressionReport(report))
}

// テストから関数をimportした場合にCLI処理を開始せず、直接実行したときだけcompareを起動する
const scriptPath = fileURLToPath(import.meta.url)
const invokedScriptPath = process.argv[1] ? await realpath(process.argv[1]) : undefined
if (invokedScriptPath === scriptPath) {
  if (process.argv[2] === 'compare') await compare()
  else
    throw new Error('Usage: node calculationRegression.js compare <base-directory> <head-directory> <report-directory>')
}
