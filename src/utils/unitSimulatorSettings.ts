/** 最適編成設定をブラウザの保存領域へ保存・復元する */
import * as constant from '../constant'
import type { UnitSimulatorSettings } from '../types/unit'
import { isUnitSimulatorSettings } from './settingsValidation'
import { isRecord } from './valueValidation'

/**
 * 画面側の編集が既定値に影響しないよう、配列や入れ子も複製する
 *
 * @param settings - 検証済みの保存値。未指定の場合は既定値を使う
 * @returns 入れ子まで複製した最適編成設定
 */
export function cloneUnitSettings(
  settings: UnitSimulatorSettings = constant.DEFAULT_UNIT_SIMULATOR_SETTINGS,
): UnitSimulatorSettings {
  return {
    ...settings,
    allowedTypes: [...settings.allowedTypes],
    spConstraint: { ...settings.spConstraint },
    typeCountMin: { ...settings.typeCountMin },
    typeCountMax: { ...settings.typeCountMax },
    paramBonusPercent: { ...settings.paramBonusPercent },
    lockedCards: [...settings.lockedCards],
    selectedCards: [...settings.selectedCards],
    excludedCardNames: [...settings.excludedCardNames],
    initialParams: { ...settings.initialParams },
  }
}

/**
 * 既定値に定義された編成設定だけを保存値から取り出し、欠けた項目を補完する
 *
 * @param value - 保存データから読み込んだ値
 * @returns 検証前の設定。オブジェクト以外は呼び出し元の検証に委ねる
 */
export function fillUnitSimulatorSettingsDefaults(value: unknown): unknown {
  if (!isRecord(value)) return value
  const settings: Record<string, unknown> = { ...constant.DEFAULT_UNIT_SIMULATOR_SETTINGS }
  // 明示された不正値は既定値で隠さず、後続の検証へ渡す
  for (const key of Object.keys(settings)) {
    if (Object.hasOwn(value, key)) settings[key] = value[key]
  }
  return settings
}

function parseUnitSimulatorSettings(value: unknown): UnitSimulatorSettings | null {
  const settings = fillUnitSimulatorSettingsDefaults(value)
  return isUnitSimulatorSettings(settings) ? cloneUnitSettings(settings) : null
}

/**
 * ブラウザの保存領域から最適編成設定を読み込む
 *
 * @returns 保存済み設定。未保存または不正な場合は既定値
 */
export function loadUnitSimulatorSettings(): UnitSimulatorSettings {
  try {
    // 保存データの構文エラーや保存領域の例外があっても、既定設定で起動する
    const raw = localStorage.getItem(constant.UNIT_SIMULATOR_STORAGE_KEY)
    if (raw === null) return cloneUnitSettings()

    const parsed: unknown = JSON.parse(raw)
    return parseUnitSimulatorSettings(parsed) ?? cloneUnitSettings()
  } catch {
    return cloneUnitSettings()
  }
}

/**
 * 最適編成設定を保存する
 *
 * @param settings - 保存する最適編成設定
 * @returns 保存できた場合はtrue
 */
export function saveUnitSimulatorSettings(settings: UnitSimulatorSettings): boolean {
  // どの保存経路から呼ばれても、不完全な設定を保存領域へ残さない
  if (!isUnitSimulatorSettings(settings)) return false
  try {
    localStorage.setItem(
      constant.UNIT_SIMULATOR_STORAGE_KEY,
      JSON.stringify(fillUnitSimulatorSettingsDefaults(settings)),
    )
    return true
  } catch {
    return false
  }
}
