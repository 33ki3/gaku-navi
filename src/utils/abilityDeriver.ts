/**
 * アビリティ自動導出ユーティリティ
 *
 * アビリティ種別とパラメータ型からトリガーキーとフラグを導出する
 * データ定義（ABILITY_CONFIG / PARAM_TRIGGER_MAP）はdata/card/abilityConfig.tsに置く
 */
import * as abilityData from '../data/card/abilityConfig'
import type { AbilityNameKeyType, ParameterType } from '../types/enums'

/**
 * アビリティ種別とパラメータ型から、計算に使う条件とフラグを自動で決める
 *
 * @param nameKey - アビリティ種別
 * @param paramType - パラメータ種別（パラメータ特化型アビリティの判定に使う）
 * @returns カードと入力フォームで共通の発動条件と計算フラグ
 * @throws アビリティに対応する発動条件が定義されていない場合
 */
export function deriveAbilityConfig(nameKey: AbilityNameKeyType, paramType?: ParameterType) {
  const config = abilityData.ABILITY_CONFIG.get(nameKey)
  if (!config) throw new Error('Unknown ability trigger: ' + nameKey)

  // パラメータ別の発動条件があるときだけ共通設定を上書きする
  const trigger = paramType && abilityData.PARAM_TRIGGER_MAP[config.trigger_key]?.[paramType]
  return trigger ? { ...config, trigger_key: trigger } : config
}
