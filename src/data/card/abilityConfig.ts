/**
 * アビリティ種別から計算属性を導出する設定
 *
 * cards.json の省略項目と、ユーザー定義カードのフォームで使う
 */
import { type AbilityDerivedFlagType, AbilityNameKeyType, ParameterType, TriggerKeyType } from '../../types/enums'

type AbilityFlags = Partial<Record<AbilityDerivedFlagType, boolean>>
type AbilityAutoConfig = Readonly<AbilityFlags & { trigger_key: TriggerKeyType }>

/**
 * アビリティ単体の対象パラメータを持たない種類。
 *
 * それ以外はカードの parameter_type を対象として扱う。
 */
export const ABILITY_WITHOUT_PARAMETER_TYPE: ReadonlySet<AbilityNameKeyType> = new Set([
  AbilityNameKeyType.InitialPp,
  AbilityNameKeyType.SupportRate,
  AbilityNameKeyType.EventBoost,
  AbilityNameKeyType.LessonPpBoost,
  AbilityNameKeyType.Discount,
  AbilityNameKeyType.EventPpBoost,
  AbilityNameKeyType.MaxHp,
  AbilityNameKeyType.SpLessonHpAll,
  AbilityNameKeyType.ExamHp,
  AbilityNameKeyType.EventRecoveryBoost,
  AbilityNameKeyType.ActivitySupplyGiftHp,
])

/** 基本の発動条件とパラメータ種別から、実際に使う発動条件を探す表 */
export const PARAM_TRIGGER_MAP: Partial<Record<TriggerKeyType, Record<ParameterType, TriggerKeyType>>> = {
  [TriggerKeyType.ParameterBonus]: {
    [ParameterType.Vocal]: TriggerKeyType.VoParameterBonus,
    [ParameterType.Dance]: TriggerKeyType.DaParameterBonus,
    [ParameterType.Visual]: TriggerKeyType.ViParameterBonus,
  },
  [TriggerKeyType.InitialStat]: {
    [ParameterType.Vocal]: TriggerKeyType.VoInitialStat,
    [ParameterType.Dance]: TriggerKeyType.DaInitialStat,
    [ParameterType.Visual]: TriggerKeyType.ViInitialStat,
  },
  [TriggerKeyType.LessonEnd]: {
    [ParameterType.Vocal]: TriggerKeyType.VoLessonEnd,
    [ParameterType.Dance]: TriggerKeyType.DaLessonEnd,
    [ParameterType.Visual]: TriggerKeyType.ViLessonEnd,
  },
  [TriggerKeyType.NormalLessonEnd]: {
    [ParameterType.Vocal]: TriggerKeyType.VoNormalLessonEnd,
    [ParameterType.Dance]: TriggerKeyType.DaNormalLessonEnd,
    [ParameterType.Visual]: TriggerKeyType.ViNormalLessonEnd,
  },
  [TriggerKeyType.SpLessonEnd]: {
    [ParameterType.Vocal]: TriggerKeyType.VoSpLessonEnd,
    [ParameterType.Dance]: TriggerKeyType.DaSpLessonEnd,
    [ParameterType.Visual]: TriggerKeyType.ViSpLessonEnd,
  },
  [TriggerKeyType.SpLessonRate]: {
    [ParameterType.Vocal]: TriggerKeyType.VoSpLessonRate,
    [ParameterType.Dance]: TriggerKeyType.DaSpLessonRate,
    [ParameterType.Visual]: TriggerKeyType.ViSpLessonRate,
  },
  [TriggerKeyType.SpLessonHp]: {
    [ParameterType.Vocal]: TriggerKeyType.VoSpLessonHp,
    [ParameterType.Dance]: TriggerKeyType.DaSpLessonHp,
    [ParameterType.Visual]: TriggerKeyType.ViSpLessonHp,
  },
  [TriggerKeyType.SpLessonPp]: {
    [ParameterType.Vocal]: TriggerKeyType.VoSpLessonPp,
    [ParameterType.Dance]: TriggerKeyType.DaSpLessonPp,
    [ParameterType.Visual]: TriggerKeyType.ViSpLessonPp,
  },
}

// 名前から決まらない発動条件と、該当する能力にだけ付けるフラグを定義する
const overrides: Partial<Record<AbilityNameKeyType, AbilityAutoConfig>> = {
  // パラメータ特化型は、得意パラメータに応じて発動条件が変わる
  [AbilityNameKeyType.ParameterBonus]: {
    trigger_key: TriggerKeyType.ParameterBonus,
    is_percentage: true,
    is_parameter_bonus: true,
  },
  [AbilityNameKeyType.InitialStat]: {
    trigger_key: TriggerKeyType.InitialStat,
    is_initial_stat: true,
  },
  [AbilityNameKeyType.SpLessonPp]: {
    trigger_key: TriggerKeyType.SpLessonPp,
    is_percentage: true,
  },
  // パラメータ種別がないアビリティは、名前と同じ発動条件を使う
  [AbilityNameKeyType.EventBoost]: {
    trigger_key: TriggerKeyType.EventBoost,
    is_percentage: true,
    is_event_boost: true,
  },
  [AbilityNameKeyType.SupportRate]: {
    trigger_key: TriggerKeyType.SupportRate,
    is_percentage: true,
    skip_calculation: true,
  },
  [AbilityNameKeyType.InitialPp]: {
    trigger_key: TriggerKeyType.InitialPp,
    skip_calculation: true,
  },
  // アビリティ名と、登録・計算に使う発動条件名が異なるもの
  [AbilityNameKeyType.ActivitySupplyGiftHp]: {
    trigger_key: TriggerKeyType.ActivitySupplyGift,
  },
  [AbilityNameKeyType.Discount]: {
    trigger_key: TriggerKeyType.Nothing,
  },
  [AbilityNameKeyType.EventPpBoost]: {
    trigger_key: TriggerKeyType.Nothing,
  },
  [AbilityNameKeyType.EventRecoveryBoost]: {
    trigger_key: TriggerKeyType.Nothing,
  },
  [AbilityNameKeyType.LessonPpBoost]: {
    trigger_key: TriggerKeyType.Nothing,
  },
  [AbilityNameKeyType.SpLessonRateAllHigh]: {
    trigger_key: TriggerKeyType.SpLessonRateAll,
  },
}

/** 名前と発動条件のIDが共通の項目を補い、カード復元・追加フォーム・入力検証で同じ値を使う */
export const ABILITY_CONFIG: ReadonlyMap<string, AbilityAutoConfig> = new Map<string, AbilityAutoConfig>([
  ...Object.values(TriggerKeyType).map((trigger_key) => [trigger_key, { trigger_key }] as const),
  ...Object.entries(overrides),
])

/** カードマスタ専用の表示・採点指定。ユーザー定義サポートの保存済みフラグには追加しない */
export const MASTER_ABILITY_FLAGS: Partial<Record<AbilityNameKeyType, AbilityFlags>> = {
  [AbilityNameKeyType.SpLessonRate]: { is_percentage: true, skip_calculation: true },
  [AbilityNameKeyType.SpLessonHp]: { skip_calculation: true },
  [AbilityNameKeyType.SpLessonPp]: { skip_calculation: true },
  [AbilityNameKeyType.MaxHp]: { skip_calculation: true },
  [AbilityNameKeyType.SpLessonHpAll]: { skip_calculation: true },
  [AbilityNameKeyType.ExamHp]: { skip_calculation: true },
  [AbilityNameKeyType.SpLessonRateAll]: { is_percentage: true, skip_calculation: true },
  [AbilityNameKeyType.ActivitySupplyGiftHp]: { skip_calculation: true },
  [AbilityNameKeyType.Discount]: { skip_calculation: true },
  [AbilityNameKeyType.EventRecoveryBoost]: { skip_calculation: true },
  [AbilityNameKeyType.LessonPpBoost]: { is_percentage: true, skip_calculation: true },
  [AbilityNameKeyType.SpLessonRateAllHigh]: { is_percentage: true, skip_calculation: true },
}
