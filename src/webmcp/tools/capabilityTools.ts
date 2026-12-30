/** 計算条件の動的な選択肢を取得するWebMCPツール */
import * as constant from '../../constant'
import * as data from '../../data'
import i18n from '../../i18n'
import * as enums from '../../types/enums'
import { getSelfTriggerEntries } from '../../utils/calculator/cardScoringWasm'
import { getPItemCountEntry } from '../../utils/pItemResolver'
import { isEnumValue } from '../../utils/valueValidation'
import type { WebMcpToolFactoryContext } from '../context'
import { asInputRecord, readCalculationInput } from '../context'
import { readOnlyAnnotations, scoreDifficultySchema, scoreScenarioSchema } from '../schemas'
import type { WebMcpToolDefinition } from '../types'
import { WebMcpCapabilitySection, WebMcpErrorCode, WebMcpSchemaField, WebMcpToolName } from '../types'

/** capability取得APIで選択できる計算条件の区分 */
const capabilitySections = Object.values(WebMcpCapabilitySection)

/**
 * 指定または現在のシナリオで各週に指定できる活動だけを返す
 *
 * @param context - 現在の計算状態とエラー生成を含む共通の操作情報
 * @param input - 対応機能の取得条件
 * @returns schedule capabilityまたは入力エラー
 */
function createScheduleCapabilities(context: WebMcpToolFactoryContext, input: Record<string, unknown>) {
  const current = readCalculationInput(context.getRuntime()).scoreSettings
  const {
    scenario: scenarioValue = current.scenario,
    hifLessonSplitSub: hifLessonSplitSubValue = current.hifLessonSplitSub,
  } = input
  const scenario = isEnumValue(scenarioValue, enums.ScenarioType) ? scenarioValue : null
  // シナリオだけを変更した場合は画面と同じ既定難易度を使う
  const difficulties = scenario ? data.SupportedScoreDifficulties[scenario] : undefined
  const difficultyValue =
    input.difficulty === undefined
      ? scenario === current.scenario
        ? current.difficulty
        : difficulties?.[0]
      : input.difficulty
  const difficulty = isEnumValue(difficultyValue, enums.DifficultyType) ? difficultyValue : null
  const hifLessonSplitSub = typeof hifLessonSplitSubValue === 'boolean' ? hifLessonSplitSubValue : null
  if (scenario === null || difficulty === null || hifLessonSplitSub === null || !difficulties?.includes(difficulty)) {
    return context.createToolError(
      WebMcpErrorCode.InvalidInput,
      i18n.t('webmcp.messages.invalid_schedule_configuration'),
    )
  }

  const activityIds = Object.values(enums.ActivityIdType)
  const weeks = data.getScheduleData(scenario, difficulty).map((week) => ({
    week: week.week,
    fixed: week.fixed,
    activityIds: activityIds.filter((activityId) =>
      data.isScheduleActivityAllowed(week, activityId, scenario, hifLessonSplitSub),
    ),
  }))

  return {
    section: WebMcpCapabilitySection.Schedule,
    scenario,
    difficulty,
    hifLessonSplitSub,
    useScheduleLimits: current.useScheduleLimits,
    weeks,
  }
}

/**
 * 指定カードの回数調整フォームに実際に現れるIDだけを返す
 *
 * @param context - 現在の計算状態とエラー生成を含む共通の操作情報
 * @param cardName - capabilityを取得するカード名
 * @returns 回数調整 capabilityまたはカード未検出エラー
 */
function createCardCountCapabilities(context: WebMcpToolFactoryContext, cardName: string) {
  const runtime = context.getRuntime()
  const snapshot = readCalculationInput(runtime)
  const card = snapshot.cardByName.get(cardName)
  if (!card) {
    return context.createToolError(WebMcpErrorCode.NotFound, i18n.t('webmcp.messages.card_not_found', { cardName }))
  }

  const custom = snapshot.cardCountCustom[cardName]
  const entries = getSelfTriggerEntries(card, runtime.effectiveCounts, custom?.pItemCount)
  const item = card.p_item?.boost
    ? getPItemCountEntry(card.p_item, runtime.getCardResult(cardName)?.autoCounts ?? {}, custom?.pItemCount)
    : null
  return {
    section: WebMcpCapabilitySection.CardCountCustom,
    cardName,
    selfTriggerActionIds: entries.map(({ actionId }) => actionId),
    // 保存値を切り詰めずに、今の条件で画面に表示される値と入力できる上限を返す
    selfTrigger: Object.fromEntries(
      entries.map(({ actionId, autoCount, itemLimit, maxCount }) => [
        actionId,
        {
          autoCount,
          current: Math.min(custom?.selfTrigger?.[actionId] ?? autoCount, itemLimit ?? Infinity),
          max: Math.min(maxCount ?? Infinity, constant.ACTION_COUNT_MAX),
        },
      ]),
    ),
    pItemCount: item
      ? {
          actionId: item.actionId,
          max: item.maxCount ?? constant.ACTION_COUNT_MAX,
          autoCount: item.autoCount,
          current: item.current,
        }
      : null,
    // 自動カウントとPアイテム回数に共通する入力範囲
    // 特定の能力やアクションだけの回数ではない
    countRange: { min: 0, max: constant.ACTION_COUNT_MAX, integer: true },
  }
}

/**
 * 軽量な定義から省いた計算パラメータ一覧を必要時だけ取得するツールを返す
 *
 * @param context - 現在の計算状態とエラー生成を含む共通の操作情報
 * @returns 計算条件の選択肢を取得するWebMCPツール定義
 */
export function createCapabilityTools(context: WebMcpToolFactoryContext): WebMcpToolDefinition[] {
  return [
    {
      name: WebMcpToolName.GetCalculationCapabilities,
      title: i18n.t('webmcp.tools.get_calculation_capabilities.title'),
      description: i18n.t('webmcp.tools.get_calculation_capabilities.description'),
      inputSchema: {
        type: 'object',
        properties: {
          [WebMcpSchemaField.Section]: { type: 'string', enum: capabilitySections },
          [WebMcpSchemaField.CardName]: { type: 'string' },
          [WebMcpSchemaField.Scenario]: scoreScenarioSchema,
          [WebMcpSchemaField.Difficulty]: scoreDifficultySchema,
          [WebMcpSchemaField.HifLessonSplitSub]: { type: 'boolean' },
        },
        required: [WebMcpSchemaField.Section],
        additionalProperties: false,
      },
      annotations: readOnlyAnnotations,
      execute: (rawInput) => {
        const input = asInputRecord(rawInput)
        if (input === null) {
          return context.createToolError(WebMcpErrorCode.InvalidInput, i18n.t('webmcp.messages.invalid_section'))
        }
        const section = isEnumValue(input.section, WebMcpCapabilitySection) ? input.section : null
        if (section === null) {
          return context.createToolError(WebMcpErrorCode.InvalidInput, i18n.t('webmcp.messages.invalid_section'))
        }

        if (section === WebMcpCapabilitySection.Score) {
          return {
            section,
            actionIds: data.ActionCategoryList.map(({ id }) => id),
            scheduleControlledActionIds: [...data.ScheduleControlledIds],
            scenarios: Object.fromEntries(
              Object.entries(data.SupportedScoreDifficulties).map(([id, values]) => [id, [...values]]),
            ),
            uncapValues: Object.values(enums.UncapType),
            actionCount: { min: 0, max: constant.ACTION_COUNT_MAX, integer: true },
            hifExamRatioRows: 3,
          }
        }
        if (section === WebMcpCapabilitySection.Unit) {
          return {
            section,
            plans: Object.values(enums.PlanType),
            cardTypes: Object.values(enums.CardType),
            parameterTypes: Object.values(enums.ParameterType),
            limits: {
              unitSize: constant.UNIT_SIZE,
              spTotalMax: constant.UNIT_SIZE,
              initialParameter: { min: 0, max: constant.INITIAL_PARAMETER_MAX, integer: true },
              parameterBonusPercent: {
                min: 0,
                max: constant.PARAMETER_BONUS_PERCENT_MAX,
                step: constant.PARAMETER_BONUS_PERCENT_STEP,
              },
              parameterCap: { min: constant.PARAM_CAP_MIN, max: constant.INITIAL_PARAMETER_MAX, integer: true },
            },
          }
        }
        if (section === WebMcpCapabilitySection.Schedule) {
          return createScheduleCapabilities(context, input)
        }

        if (typeof input.cardName !== 'string' || input.cardName.trim() === '') {
          return context.createToolError(
            WebMcpErrorCode.InvalidInput,
            i18n.t('webmcp.messages.card_count_custom_card_name_required'),
          )
        }
        return createCardCountCapabilities(context, input.cardName)
      },
    },
  ]
}
