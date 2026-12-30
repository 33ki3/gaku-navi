/** サポートカード点数と最適編成を比較するWebMCPツール */
import type { CalculationVariant } from '../../application/query/calculationQuery'
import { createCalculationQuery, createComparisonOptions } from '../../application/query/calculationQuery'
import { createUnitOptimizationQuery } from '../../application/query/unitOptimizationQuery'
import * as constant from '../../constant'
import i18n from '../../i18n'
import { ApplicationOperationStatus } from '../../types/application'
import type { UnitSimulatorSettings } from '../../types/unit'
import * as webMcpConstant from '../constants'
import type { WebMcpToolError, WebMcpToolFactoryContext } from '../context'
import { asInputRecord, withOptionalDetails } from '../context'
import { parseCalculationVariantPatch, parseSupportCardComparisonPatch } from '../input'
import { createCardSummary, createScoreResult, createUnitResultSummary } from '../results'
import {
  calculationSchemaDefs,
  calculationVariantPatchSchema,
  readOnlyAnnotations,
  scoreSchemaDefs,
  supportCardComparisonPatchSchema,
} from '../schemas'
import type { WebMcpToolExecuteOptions } from '../types'
import { WebMcpErrorCode, WebMcpSchemaField, type WebMcpToolDefinition, WebMcpToolName } from '../types'

/** 入力の順番と、検証済み条件の配列にある位置との対応 */
type ParsedVariant =
  | { valid: true; index: number; validIndex: number; label: string }
  | { valid: false; index: number; label?: string; error: WebMcpToolError }

/**
 * 点数比較と編成比較で、ラベル・中止判定・エラーの位置を同じ方法で扱う
 *
 * @param variants - 呼び出し元が指定した順番の比較条件
 * @param context - 中止の確認とエラー作成の処理
 * @param options - 中止通知などの実行条件
 * @param parsePatch - ツールごとに許可する項目の検証と変換
 * @param invalidPatchMessage - 不正な条件を検出したときのメッセージ
 * @returns 元の順番と計算する条件の一覧。中止された場合はundefined
 */
function parseComparisonVariants(
  variants: readonly unknown[],
  context: WebMcpToolFactoryContext,
  options: WebMcpToolExecuteOptions | undefined,
  parsePatch: typeof parseCalculationVariantPatch,
  invalidPatchMessage: () => string,
) {
  const parsedVariants: ParsedVariant[] = []
  const validVariants: CalculationVariant[] = []
  for (const [index, rawVariant] of variants.entries()) {
    // 比較条件ごとに中止を確認し、条件数が多くても中止要求へ応答する
    if (context.isExecutionAborted(options)) return undefined
    const variantInput = asInputRecord(rawVariant)
    if (variantInput === null || variantInput.patch === undefined) {
      parsedVariants.push({
        valid: false,
        index,
        error: context.createToolError(WebMcpErrorCode.InvalidInput, i18n.t('webmcp.messages.patch_required')),
      })
      continue
    }
    const label = variantInput.label === undefined ? `variant_${index + 1}` : variantInput.label
    if (typeof label !== 'string') {
      parsedVariants.push({
        valid: false,
        index,
        error: context.createToolError(WebMcpErrorCode.InvalidInput, i18n.t('webmcp.messages.label_string')),
      })
      continue
    }
    const patch = parsePatch(variantInput.patch)
    if (patch === null) {
      parsedVariants.push({
        valid: false,
        index,
        label,
        error: context.createToolError(WebMcpErrorCode.InvalidInput, invalidPatchMessage()),
      })
      continue
    }
    const validIndex = validVariants.length
    validVariants.push({ label, patch })
    parsedVariants.push({ valid: true, index, validIndex, label })
  }
  return { parsedVariants, validVariants }
}

/**
 * 最適編成の候補が存在しない理由を、入力不備と区別できる形で返す
 *
 * @param settings - 判定対象の最適編成設定
 * @param context - エラー生成を含む共通の操作情報
 * @returns 実行不能理由を表すツールエラー
 */
function createNoFeasibleUnitError(settings: UnitSimulatorSettings, context: WebMcpToolFactoryContext) {
  // SP条件の合計が編成上限を超える場合は、SP条件が原因の実行不能として返す
  const spTotal = settings.spConstraint.vocal + settings.spConstraint.dance + settings.spConstraint.visual
  if (spTotal > constant.UNIT_SIZE) {
    return context.createToolError(
      WebMcpErrorCode.NoFeasibleUnit,
      i18n.t('webmcp.messages.no_feasible_sp_total', { unitSize: constant.UNIT_SIZE }),
    )
  }

  // タイプ別の下限合計が編成枚数を超える場合は、下限制約が原因の実行不能として返す
  const typeMinTotal = Object.values(settings.typeCountMin).reduce((sum, value) => sum + value, 0)
  if (typeMinTotal > constant.UNIT_SIZE) {
    return context.createToolError(
      WebMcpErrorCode.NoFeasibleUnit,
      i18n.t('webmcp.messages.no_feasible_type_min_total', { unitSize: constant.UNIT_SIZE }),
    )
  }
  // タイプ別の上限合計が編成枚数に届かない場合は、上限制約が原因の実行不能として返す
  const typeMaxTotal = Object.values(settings.typeCountMax).reduce((sum, value) => sum + value, 0)
  if (typeMaxTotal < constant.UNIT_SIZE) {
    return context.createToolError(
      WebMcpErrorCode.NoFeasibleUnit,
      i18n.t('webmcp.messages.no_feasible_type_max_total', { unitSize: constant.UNIT_SIZE }),
    )
  }

  return context.createToolError(WebMcpErrorCode.NoFeasibleUnit, i18n.t('webmcp.messages.no_feasible_constraints'))
}

/**
 * 現在条件が変わった比較結果を、再実行が必要なエラーへ変換する
 *
 * @param context - エラー生成を含む共通の操作情報
 * @returns 条件が変わったため再実行が必要なツールエラー
 */
function createScoreComparisonStaleError(context: WebMcpToolFactoryContext) {
  return context.createToolError(WebMcpErrorCode.Stale, i18n.t('webmcp.messages.score_comparison_stale'))
}

/**
 * 現在条件が変わった最適編成比較を、再実行が必要なエラーへ変換する
 *
 * @param context - エラー生成を含む共通の操作情報
 * @returns 条件が変わったため再実行が必要なツールエラー
 */
function createUnitComparisonStaleError(context: WebMcpToolFactoryContext) {
  return context.createToolError(WebMcpErrorCode.Stale, i18n.t('webmcp.messages.unit_comparison_stale'))
}

/** サポートカード比較の入力を検証し、保存値を変更せずに各variantを計算する */
function executeCompareSupportCardScores(
  context: WebMcpToolFactoryContext,
  input: Record<string, unknown>,
  includeDetails: boolean,
  options?: WebMcpToolExecuteOptions,
) {
  // 比較開始時点の条件を基準に固定し、
  // 各比較条件が互いの変更を引き継がないようにする
  if (typeof input.cardName !== 'string' || input.cardName.trim() === '') {
    return context.createToolError(
      WebMcpErrorCode.InvalidInput,
      i18n.t('webmcp.messages.comparison_card_name_required'),
    )
  }
  if (
    !Array.isArray(input.variants) ||
    input.variants.length < 1 ||
    input.variants.length > webMcpConstant.WEB_MCP_MAX_SCORE_COMPARISON_VARIANTS
  ) {
    return context.createToolError(WebMcpErrorCode.InvalidInput, i18n.t('webmcp.messages.score_variants_range'))
  }

  const runtime = context.getRuntime()
  const snapshot = runtime.getCalculationSnapshot()
  const baseCard = snapshot.cardByName.get(input.cardName)
  if (!baseCard) {
    return context.createToolError(
      WebMcpErrorCode.NotFound,
      i18n.t('webmcp.messages.card_not_found', { cardName: input.cardName }),
    )
  }

  const query = createCalculationQuery(
    snapshot,
    createComparisonOptions(snapshot, () => runtime.getCalculationSnapshot(), runtime.getCalculationInput),
  )
  const parsed = parseComparisonVariants(input.variants, context, options, parseSupportCardComparisonPatch, () =>
    i18n.t('webmcp.messages.score_patch_invalid'),
  )
  if (!parsed)
    return context.createToolError(WebMcpErrorCode.Aborted, i18n.t('webmcp.messages.score_comparison_aborted'))
  const { parsedVariants, validVariants } = parsed
  const comparison = query.compareCardScores(input.cardName, validVariants, { signal: options?.signal })
  if (comparison.status === ApplicationOperationStatus.Aborted) {
    return context.createToolError(WebMcpErrorCode.Aborted, i18n.t('webmcp.messages.score_comparison_aborted'))
  }
  if (comparison.status === ApplicationOperationStatus.Stale) return createScoreComparisonStaleError(context)

  const variants = parsedVariants.map((parsedVariant) => {
    if (!parsedVariant.valid) return parsedVariant
    // 問い合わせは検証済みの入力と同じ順番で、失敗を含め各条件につき1件返す
    const result = comparison.variants[parsedVariant.validIndex]
    if (!result || !result.valid) {
      return {
        index: parsedVariant.index,
        label: parsedVariant.label,
        valid: false,
        error: context.createToolError(WebMcpErrorCode.InvalidVariant, i18n.t('webmcp.messages.score_variant_invalid')),
      }
    }

    return {
      index: parsedVariant.index,
      label: parsedVariant.label,
      valid: true,
      ...createScoreResult(result.snapshot ?? query.baseline.snapshot, baseCard, result.value, includeDetails),
    }
  })

  return {
    card: createCardSummary(baseCard),
    current: createScoreResult(query.baseline.snapshot, baseCard, comparison.current, includeDetails),
    variants,
  }
}

/** 最適編成の比較入力を検証し、保存値を変更せずに各variantを計算する */
async function executeCompareUnitOptimizations(
  context: WebMcpToolFactoryContext,
  input: Record<string, unknown>,
  includeDetails: boolean,
  options?: WebMcpToolExecuteOptions,
) {
  // 最適編成比較も同じ基準条件から開始し、保存値や前の比較条件を変更しない
  if (
    !Array.isArray(input.variants) ||
    input.variants.length < 1 ||
    input.variants.length > webMcpConstant.WEB_MCP_MAX_UNIT_COMPARISON_VARIANTS
  ) {
    return context.createToolError(WebMcpErrorCode.InvalidInput, i18n.t('webmcp.messages.unit_variants_range'))
  }

  const runtime = context.getRuntime()
  const snapshot = runtime.getCalculationSnapshot()
  const query = createUnitOptimizationQuery(
    snapshot,
    createComparisonOptions(snapshot, () => runtime.getCalculationSnapshot(), runtime.getCalculationInput),
  )
  const parsed = parseComparisonVariants(input.variants, context, options, parseCalculationVariantPatch, () =>
    i18n.t('webmcp.messages.unit_patch_invalid'),
  )
  if (!parsed)
    return context.createToolError(WebMcpErrorCode.Aborted, i18n.t('webmcp.messages.unit_comparison_aborted'))
  const { parsedVariants, validVariants } = parsed
  const comparison = await query.compare(validVariants, { signal: options?.signal })
  if (comparison.status === ApplicationOperationStatus.Aborted) {
    return context.createToolError(WebMcpErrorCode.Aborted, i18n.t('webmcp.messages.unit_comparison_aborted'))
  }
  if (comparison.status === ApplicationOperationStatus.Stale) return createUnitComparisonStaleError(context)

  const variants = parsedVariants.map((parsedVariant) => {
    if (!parsedVariant.valid) return parsedVariant
    // 問い合わせは検証済みの入力と同じ順番で、失敗を含め各条件につき1件返す
    const result = comparison.variants[parsedVariant.validIndex]
    if (!result?.valid || result.result === undefined) {
      return {
        index: parsedVariant.index,
        label: parsedVariant.label,
        valid: false,
        error: context.createToolError(WebMcpErrorCode.InvalidVariant, i18n.t('webmcp.messages.unit_variant_invalid')),
      }
    }
    if (result.result === null) {
      return {
        index: parsedVariant.index,
        label: parsedVariant.label,
        valid: false,
        error: createNoFeasibleUnitError(
          result.snapshot?.unitSettings ?? query.baseline.snapshot.unitSettings,
          context,
        ),
      }
    }

    return {
      index: parsedVariant.index,
      label: parsedVariant.label,
      valid: true,
      result: createUnitResultSummary(result.result, includeDetails),
    }
  })

  return { variants }
}

/**
 * 条件比較・最適編成比較のツールを返す
 *
 * @param context - 現在の計算状態とエラー生成を含む共通の操作情報
 * @returns カード点数・最適編成比較のWebMCPツール定義
 */
export function createComparisonTools(context: WebMcpToolFactoryContext): WebMcpToolDefinition[] {
  return [
    withOptionalDetails({
      name: WebMcpToolName.CompareSupportCardScores,
      title: i18n.t('webmcp.tools.compare_support_card_scores.title'),
      description: i18n.t('webmcp.tools.compare_support_card_scores.description'),
      inputSchema: {
        $defs: scoreSchemaDefs,
        type: 'object',
        properties: {
          [WebMcpSchemaField.CardName]: { type: 'string' },
          [WebMcpSchemaField.Variants]: {
            type: 'array',
            minItems: 1,
            maxItems: webMcpConstant.WEB_MCP_MAX_SCORE_COMPARISON_VARIANTS,
            items: {
              type: 'object',
              properties: {
                [WebMcpSchemaField.Label]: { type: 'string' },
                [WebMcpSchemaField.Patch]: supportCardComparisonPatchSchema,
              },
              required: [WebMcpSchemaField.Patch],
              additionalProperties: false,
            },
          },
        },
        required: [WebMcpSchemaField.CardName, WebMcpSchemaField.Variants],
        additionalProperties: false,
      },
      annotations: readOnlyAnnotations,
      execute: (input, includeDetails, options) =>
        executeCompareSupportCardScores(context, input, includeDetails, options),
    }),
    withOptionalDetails({
      name: WebMcpToolName.CompareUnitOptimizations,
      title: i18n.t('webmcp.tools.compare_unit_optimizations.title'),
      description: i18n.t('webmcp.tools.compare_unit_optimizations.description'),
      inputSchema: {
        $defs: calculationSchemaDefs,
        type: 'object',
        properties: {
          [WebMcpSchemaField.Variants]: {
            type: 'array',
            minItems: 1,
            maxItems: webMcpConstant.WEB_MCP_MAX_UNIT_COMPARISON_VARIANTS,
            items: {
              type: 'object',
              properties: {
                [WebMcpSchemaField.Label]: { type: 'string' },
                [WebMcpSchemaField.Patch]: calculationVariantPatchSchema,
              },
              required: [WebMcpSchemaField.Patch],
              additionalProperties: false,
            },
          },
        },
        required: [WebMcpSchemaField.Variants],
        additionalProperties: false,
      },
      annotations: readOnlyAnnotations,
      execute: (input, includeDetails, options) =>
        executeCompareUnitOptimizations(context, input, includeDetails, options),
    }),
  ]
}
