/**
 * アプリ全体で共有する選択肢と識別子をまとめたファイル
 *
 * カード情報・点数計算・画面の絞り込みが同じ値を使うことで、
 * 保存データと画面表示のずれを防ぐ
 */

/**
 * レアリティの種類
 * サポートカードの希少度を表す。SSR > SR > R の順にレアリティが高い
 */
export const RarityType = {
  /** SSR */
  SSR: 'ssr',
  /** SR */
  SR: 'sr',
  /** R */
  R: 'r',
} as const
export type RarityType = (typeof RarityType)[keyof typeof RarityType]

/**
 * アビリティ効果量の定義で使う4段階のレアリティ分類
 * SSRのうち配布系（イベント・ショップ・コインガチャ・パック）は
 * EventSSRとして区別する
 */
export const RarityTierType = {
  /** SSR（ガチャ産） */
  SSR: 'ssr',
  /** SSR（配布系: イベント・ショップ・コインガチャ） */
  EventSSR: 'event_ssr',
  /** SR */
  SR: 'sr',
  /** R */
  R: 'r',
} as const
export type RarityTierType = (typeof RarityTierType)[keyof typeof RarityTierType]

/**
 * サポートカードのタイプ
 * サポートカードが得意とするパラメータの種類（Vo / Da / Vi / アシスト）
 * フィルターやバッジの色分けに使う
 */
export const CardType = {
  /** ボーカルタイプ */
  Vocal: 'vocal',
  /** ダンスタイプ */
  Dance: 'dance',
  /** ビジュアルタイプ */
  Visual: 'visual',
  /** アシストタイプ（全パラメータ対応） */
  Assist: 'assist',
} as const
export type CardType = (typeof CardType)[keyof typeof CardType]

/**
 * 育成で使うパラメータの種類
 * プロデュースで育てる3つの能力値（ボーカル / ダンス / ビジュアル）
 * サポートタイプの Assist を含まない純粋な能力パラメータ
 */
export const ParameterType = {
  /** ボーカル */
  Vocal: 'vocal',
  /** ダンス */
  Dance: 'dance',
  /** ビジュアル */
  Visual: 'visual',
} as const
export type ParameterType = (typeof ParameterType)[keyof typeof ParameterType]

/** カスタム時のパラボ対象外入力フィールドキー */
export const CustomNonBonusFieldType = {
  /** 授業分 */
  ClassBonus: 'customClassBonus',
  /** 試験・その他分 */
  OtherGain: 'customNonBonusGain',
} as const
export type CustomNonBonusFieldType = (typeof CustomNonBonusFieldType)[keyof typeof CustomNonBonusFieldType]

/**
 * 育成プランの種類
 * サポートカードが対応する育成プラン
 * Sense / Logic / Anomaly のほか、プラン制限のない Free がある
 */
export const PlanType = {
  /** プラン制限なし */
  Free: 'free',
  /** センス育成 */
  Sense: 'sense',
  /** ロジック育成 */
  Logic: 'logic',
  /** アノマリー育成 */
  Anomaly: 'anomaly',
} as const
export type PlanType = (typeof PlanType)[keyof typeof PlanType]

/**
 * サポートカードの入手方法
 * サポートをどこで手に入れられるかを示す。ガチャ・限定・フェスなど
 * イベント配布やショップ購入はカテゴリID（"event" / "shop" / "pack"）で表現する
 */
export const SourceType = {
  /** 恒常ガチャ */
  Gacha: 'gacha',
  /** コインガチャ */
  CoinGacha: 'coin_gacha',
  /** 季節限定 */
  SeasonLimited: 'season_limited',
  /** ユニット限定 */
  UnitLimited: 'unit_limited',
  /** ライブツアー限定 */
  LiveTourLimited: 'live_tour_limited',
  /** グラビア限定 */
  GravureLimited: 'gravure_limited',
  /** 初星フェス */
  HatsuboshiFes: 'hatsuboshi_fes',
  /** 初期配布 */
  Initial: 'initial',
  /** イベント配布 */
  Event: 'event',
  /** ショップ購入 */
  Shop: 'shop',
  /** パック購入 */
  Pack: 'pack',
  /** ユーザー定義 */
  User: 'user',
} as const
export type SourceType = (typeof SourceType)[keyof typeof SourceType]

/**
 * アビリティのキーワード
 * サポートアビリティをカテゴリ分けするためのキーワード
 * フィルター画面のトグルボタンに 1 つずつ対応する
 */
export const AbilityKeywordType = {
  /** 初期パラメータ */
  InitialParameter: 'initial_parameter',
  /** パラメータボーナス */
  ParameterBonus: 'parameter_bonus',
  /** SPレッスン */
  SpLesson: 'sp_lesson',
  /** レッスン */
  Lesson: 'lesson',
  /** カード強化 */
  CardEnhance: 'card_enhance',
  /** カード削除 */
  CardDelete: 'card_delete',
  /** カードチェンジ */
  CardChange: 'card_change',
  /** カード獲得 */
  CardAcquire: 'card_acquire',
  /** 授業・営業 */
  ClassWork: 'class_work',
  /** 試験 */
  Exam: 'exam',
  /** 差し入れ・活動支給 */
  ActivitySupplyGift: 'activity_supply_gift',
  /** 差し入れ・活動支給（回数制限） */
  ActivitySupplyGiftCount: 'activity_supply_gift_count',
  /** お出かけ */
  Outing: 'outing',
  /** お出かけ（回数制限） */
  OutingCount: 'outing_count',
  /** 相談 */
  Consult: 'consult',
  /** 相談（回数制限） */
  ConsultCount: 'consult_count',
  /** Pドリンク */
  PDrink: 'p_drink',
  /** 休む */
  Rest: 'rest',
  /** カスタマイズ */
  Customize: 'customize',
  /** Pアイテム */
  PItem: 'p_item',
  /** 特別指導 */
  SpecialTraining: 'special_training',
} as const
export type AbilityKeywordType = (typeof AbilityKeywordType)[keyof typeof AbilityKeywordType]

/** アビリティ名から自動設定する項目のキー */
export const AbilityDerivedFlagType = {
  /** パーセンテージ値 */
  IsPercentage: 'is_percentage',
  /** イベント上昇量の倍率 */
  IsEventBoost: 'is_event_boost',
  /** パラメータボーナス */
  IsParameterBonus: 'is_parameter_bonus',
  /** 初期値上昇 */
  IsInitialStat: 'is_initial_stat',
  /** 計算対象外 */
  SkipCalculation: 'skip_calculation',
} as const
export type AbilityDerivedFlagType = (typeof AbilityDerivedFlagType)[keyof typeof AbilityDerivedFlagType]

/** サポートカードフォームが扱うJSONフィールドのキー */
export const SupportCardFieldKeyType = {
  /** カード名 */
  Name: 'name',
  /** アビリティ名キー */
  NameKey: 'name_key',
  /** 効果値の配列 */
  Values: 'values',
  /** 発動条件キー */
  TriggerKey: 'trigger_key',
  /** 得意パラメータ */
  ParameterType: 'parameter_type',
  /** 発動上限 */
  MaxCount: 'max_count',
  /** イベント解放条件 */
  Release: 'release',
  /** イベント効果種別 */
  EffectType: 'effect_type',
  /** 効果対象パラメータ */
  ParamType: 'param_type',
  /** 効果値 */
  ParamValue: 'param_value',
  /** イベントタイトル */
  Title: 'title',
  /** レアリティ */
  Rarity: 'rarity',
  /** 育成プラン */
  Plan: 'plan',
  /** サポートタイプ */
  Type: 'type',
  /** 入手方法 */
  Source: 'source',
  /** イベント配布カードかどうか */
  IsEventSource: 'is_event_source',
  /** 登場日 */
  ReleaseDate: 'release_date',
  /** アビリティ配列 */
  Abilities: 'abilities',
  /** イベント配列 */
  Events: 'events',
  /** Pアイテム */
  PItem: 'p_item',
  /** スキルカード */
  SkillCard: 'skill_card',
  /** Pアイテムの記憶可否 */
  Memory: 'memory',
  /** 効果 */
  Effect: 'effect',
  /** 効果の基礎値 */
  Boost: 'boost',
  /** 提供アクション回数 */
  ProvidedActionIds: 'provided_action_ids',
  /** 効果トリガー */
  Trigger: 'trigger',
  /** 効果本体 */
  Body: 'body',
  /** 効果制限 */
  Limit: 'limit',
  /** スキルカード使用回数 */
  LessonLimit: 'lesson_limit',
  /** 重複不可フラグ */
  NoDuplicate: 'no_duplicate',
  /** 効果配列 */
  Effects: 'effects',
  /** 上限値 */
  CustomCap: 'custom_cap',
  /** カスタム枠 */
  CustomSlot: 'custom_slot',
  /** 効果テンプレートキー */
  Key: 'key',
  /** 効果対象パラメータの補助値 */
  Param: 'param',
  /** アクションID */
  ActionId: 'action_id',
  /** 回数 */
  Count: 'count',
  /** 効果値 */
  Value: 'value',
} as const
export type SupportCardFieldKeyType = (typeof SupportCardFieldKeyType)[keyof typeof SupportCardFieldKeyType]

/** サポートカード追加フォームが検証する構造のグループ */
export const SupportCardFormFieldGroupType = {
  /** アビリティ */
  Ability: 'ability',
  /** イベント */
  Event: 'event',
  /** サポートカード本体 */
  SupportCard: 'support_card',
  /** Pアイテム */
  PItem: 'p_item',
  /** Pアイテム効果 */
  PItemEffect: 'p_item_effect',
  /** スキルカード */
  SkillCard: 'skill_card',
  /** 効果部品 */
  EffectPart: 'effect_part',
} as const
export type SupportCardFormFieldGroupType =
  (typeof SupportCardFormFieldGroupType)[keyof typeof SupportCardFormFieldGroupType]

/**
 * アビリティ名のキー
 * 各サポートアビリティの識別子。翻訳テンプレート `card.ability_name.*` に対応し、
 * アビリティ表示名の生成やスコア計算でのルックアップに使う
 */
export const AbilityNameKeyType = {
  /** 初期ステータス */
  InitialStat: 'initial_stat',
  /** パラメータボーナス */
  ParameterBonus: 'parameter_bonus',
  /** SPレッスン発生率 */
  SpLessonRate: 'sp_lesson_rate',
  /** SPレッスン発生率（全体） */
  SpLessonRateAll: 'sp_lesson_rate_all',
  /** レッスン終了時 */
  LessonEnd: 'lesson_end',
  /** 通常レッスン終了時 */
  NormalLessonEnd: 'normal_lesson_end',
  /** SPレッスン終了時 */
  SpLessonEnd: 'sp_lesson_end',
  /** スキルカード強化 */
  SkillEnhance: 'skill_enhance',
  /** メンタルスキル強化 */
  MSkillEnhance: 'm_skill_enhance',
  /** アクティブスキル強化 */
  ASkillEnhance: 'a_skill_enhance',
  /** トラブルカードを1枚以上所持中のスキルカード強化 */
  TSkillEnhance: 't_skill_enhance',
  /** スキルカード削除 */
  Delete: 'delete',
  /** スキルカード削除（回数制限） */
  DeleteCount: 'delete_count',
  /** メンタルスキル削除 */
  MSkillDelete: 'm_skill_delete',
  /** アクティブスキル削除 */
  ASkillDelete: 'a_skill_delete',
  /** カードチェンジ */
  Change: 'change',
  /** 名前に「基本」を含むスキルカードチェンジ */
  BasicCardChange: 'basic_card_change',
  /** スキルカード獲得 */
  SkillAcquire: 'skill_acquire',
  /** メンタルスキル獲得 */
  MSkillAcquire: 'm_skill_acquire',
  /** アクティブスキル獲得 */
  ASkillAcquire: 'a_skill_acquire',
  /** 相談でスキルカード獲得 */
  ConsultSkillCardAcquire: 'consult_skill_card_acquire',
  /** 元気系カード獲得 */
  VitalityCardAcquire: 'vitality_card_acquire',
  /** 元気系カード8枚以上でスキルカード獲得 */
  VitalityCardAcquire8: 'vitality_card_acquire_8',
  /** 好調系カード獲得 */
  GoodConditionCardAcquire: 'good_condition_card_acquire',
  /** 好調系カード8枚以上でスキルカード獲得 */
  GoodConditionCardAcquire8: 'good_condition_card_acquire_8',
  /** 集中系カード獲得 */
  ConcentrationCardAcquire: 'concentration_card_acquire',
  /** 集中系カード8枚以上でスキルカード獲得 */
  ConcentrationCardAcquire8: 'concentration_card_acquire_8',
  /** 好印象系カード獲得 */
  GoodImpressionCardAcquire: 'good_impression_card_acquire',
  /** 好印象系カード8枚以上でスキルカード獲得 */
  GoodImpressionCardAcquire8: 'good_impression_card_acquire_8',
  /** やる気系カード獲得 */
  MotivationCardAcquire: 'motivation_card_acquire',
  /** やる気系カード8枚以上でスキルカード獲得 */
  MotivationCardAcquire8: 'motivation_card_acquire_8',
  /** 温存系カード獲得 */
  ReserveCardAcquire: 'reserve_card_acquire',
  /** 温存系カード8枚以上でスキルカード獲得 */
  ReserveCardAcquire8: 'reserve_card_acquire_8',
  /** 強気系カード獲得 */
  AggressiveCardAcquire: 'aggressive_card_acquire',
  /** 強気系カード8枚以上でスキルカード獲得 */
  AggressiveCardAcquire8: 'aggressive_card_acquire_8',
  /** 全力系カード獲得 */
  FullPowerCardAcquire: 'full_power_card_acquire',
  /** 全力系カード8枚以上でスキルカード獲得 */
  FullPowerCardAcquire8: 'full_power_card_acquire_8',
  /** 授業・営業終了時 */
  ClassWorkEnd: 'class_work_end',
  /** 試験終了時 */
  ExamEnd: 'exam_end',
  /** 所持スキルカード15枚以上で試験終了時 */
  Exam15: 'exam_15',
  /** 差し入れ・活動支給 */
  ActivitySupplyGift: 'activity_supply_gift',
  /** 差し入れ・活動支給（回数制限） */
  ActivitySupplyGiftCount: 'activity_supply_gift_count',
  /** お出かけ */
  Outing: 'outing',
  /** お出かけ（回数制限） */
  OutingCount: 'outing_count',
  /** 相談 */
  Consult: 'consult',
  /** 相談（回数制限） */
  ConsultCount: 'consult_count',
  /** Pドリンク交換 */
  PDrinkExchange: 'p_drink_exchange',
  /** 休む */
  Rest: 'rest',
  /** 最大体力 */
  MaxHp: 'max_hp',
  /** Pドリンク獲得 */
  PDrinkAcquire: 'p_drink_acquire',
  /** Pドリンク獲得（回数制限） */
  PDrinkAcquireCount: 'p_drink_acquire_count',
  /** SPレッスン終了時体力回復 */
  SpLessonHp: 'sp_lesson_hp',
  /** SPレッスン終了時体力回復（全体） */
  SpLessonHpAll: 'sp_lesson_hp_all',
  /** カスタマイズ */
  Customize: 'customize',
  /** カスタマイズ（回数制限） */
  CustomizeCount: 'customize_count',
  /** 試験終了時体力回復 */
  ExamHp: 'exam_hp',
  /** 活動支給・差し入れ選択時体力回復 */
  ActivitySupplyGiftHp: 'activity_supply_gift_hp',
  /** SSRカード獲得 */
  SsrCardAcquire: 'ssr_card_acquire',
  /** 初期PP */
  InitialPp: 'initial_pp',
  /** SPレッスン発生率（全体・上位） */
  SpLessonRateAllHigh: 'sp_lesson_rate_all_high',
  /** Pアイテム獲得 */
  PItemAcquire: 'p_item_acquire',
  /** レッスンPPブースト */
  LessonPpBoost: 'lesson_pp_boost',
  /** SPレッスン終了時カード20枚以上 */
  SpLesson20: 'sp_lesson_20',
  /** 相談Pドリンク割引 */
  Discount: 'discount',
  /** 特別指導 */
  SpecialTraining: 'special_training',
  /** SPレッスンPポイント */
  SpLessonPp: 'sp_lesson_pp',
  /** イベントブースト */
  EventBoost: 'event_boost',
  /** イベントPポイントブースト */
  EventPpBoost: 'event_pp_boost',
  /** イベント回復ブースト */
  EventRecoveryBoost: 'event_recovery_boost',
  /** サポート率 */
  SupportRate: 'support_rate',
} as const
export type AbilityNameKeyType = (typeof AbilityNameKeyType)[keyof typeof AbilityNameKeyType]

/**
 * ユーザーサポートフォームのアビリティ入力値
 * `None` は未選択を表すフォーム専用値で、保存するアビリティ識別子には含めない
 */
export const AbilityFormValueType = {
  /** 未選択 */
  None: '',
} as const
export type AbilityFormValueType = (typeof AbilityFormValueType)[keyof typeof AbilityFormValueType]

/**
 * スキルカードのコストタイプ定数。
 * スキルカードを使うときに消費するリソースの種類。
 * None はコストなし、残りは元気・体力・やる気・集中・好調。
 */
export const CostType = {
  /** コストなし */
  None: 'none',
  /** 元気消費 */
  Vitality: 'vitality',
  /** 体力消費 */
  Hp: 'hp',
  /** やる気消費 */
  Motivation: 'motivation',
  /** 集中消費 */
  Concentration: 'concentration',
  /** 好調消費 */
  GoodCondition: 'good_condition',
} as const
export type CostType = (typeof CostType)[keyof typeof CostType]

/**
 * イベント効果の種別
 * サポートイベントの効果を分類する。パラメータ上昇・Pアイテム獲得・
 * スキルカード獲得・カード強化など、イベントの内容をカテゴリ分けする
 */
export const EventEffectType = {
  /** パラメータ上昇 */
  ParamBoost: 'param_boost',
  /** スキルカード獲得 */
  SkillCard: 'skill_card',
  /** Pアイテム獲得 */
  PItem: 'p_item',
  /** 体力回復 */
  HpRecovery: 'hp_recovery',
  /** カード強化 */
  CardEnhance: 'card_enhance',
  /** カード削除 */
  CardDelete: 'card_delete',
  /** カードチェンジ */
  CardChange: 'card_change',
  /** Pポイント獲得 */
  PpGain: 'pp_gain',
  /** 選択強化 */
  SelectEnhance: 'select_enhance',
  /** 選択削除 */
  SelectDelete: 'select_delete',
  /** トラブル削除 */
  TroubleDelete: 'trouble_delete',
} as const
export type EventEffectType = (typeof EventEffectType)[keyof typeof EventEffectType]

/**
 * イベント種別フィルターの値
 * ユーザーがサポート一覧画面でイベント効果で絞り込むためのフィルター値
 * 6 種類のボタンに 1 つずつ対応する
 */
export const EventFilterType = {
  /** スキルカード獲得 */
  SkillCard: 'skill_card',
  /** Pアイテム獲得 */
  PItem: 'p_item',
  /** 強化 */
  Enhance: 'enhance',
  /** カード削除 */
  Delete: 'delete',
  /** チェンジ */
  Change: 'change',
  /** トラブル削除 */
  TroubleDelete: 'trouble_delete',
} as const
export type EventFilterType = (typeof EventFilterType)[keyof typeof EventFilterType]

/**
 * イベントフィルターのカテゴリ
 * フィルター画面でイベント種別を「獲得系」「操作系」に分類する
 */
export const EventFilterCategoryType = {
  /** 獲得系（スキルカード獲得・Pアイテム獲得） */
  Acquire: 'acquire',
  /** 操作系（強化・チェンジ・削除・トラブル削除） */
  Modify: 'modify',
} as const
export type EventFilterCategoryType = (typeof EventFilterCategoryType)[keyof typeof EventFilterCategoryType]

/**
 * Pアイテムが提供するアクションの種別
 * Pアイテムが起こすアクション（強化・削除・チェンジ・トラブル削除・
 * Pドリンク獲得・Pドリンク交換）の識別子
 */
export const PItemActionType = {
  /** カード強化 */
  Enhance: 'enhance',
  /** カード削除 */
  Delete: 'delete',
  /** カードチェンジ */
  Change: 'change',
  /** トラブル削除 */
  TroubleDelete: 'trouble_delete',
  /** Pドリンク獲得 */
  PDrinkAcquire: 'p_drink_acquire',
  /** Pドリンク交換 */
  PDrinkExchange: 'p_drink_exchange',
} as const
export type PItemActionType = (typeof PItemActionType)[keyof typeof PItemActionType]

/**
 * Pアイテムをメモリ化できるかの区分
 * Pアイテムがメモリー編成で使えるかどうかを表す
 * Memorizable = メモリ化可能、NonMemorizable = メモリ化不可
 */
export const PItemMemoryType = {
  /** メモリ化可能 */
  Memorizable: 'memorizable',
  /** メモリ化不可 */
  NonMemorizable: 'non_memorizable',
} as const
export type PItemMemoryType = (typeof PItemMemoryType)[keyof typeof PItemMemoryType]

/**
 * Pアイテムのレアリティ
 * Pアイテムのレアリティ。SSR または SR の 2 段階
 */
export const PItemRarityType = {
  /** SSRランク */
  SSR: 'ssr',
  /** SRランク */
  SR: 'sr',
} as const
export type PItemRarityType = (typeof PItemRarityType)[keyof typeof PItemRarityType]

/**
 * スキルカードのレアリティ
 * スキルカードのレアリティ。SSR / SR / R の 3 段階
 */
export const SkillCardRarityType = {
  /** SSRランク */
  SSR: 'ssr',
  /** SRランク */
  SR: 'sr',
  /** Rランク */
  R: 'r',
} as const
export type SkillCardRarityType = (typeof SkillCardRarityType)[keyof typeof SkillCardRarityType]

/**
 * スキルカードの強化段階
 * Base = 未強化、Plus = 強化済み（+マーク付き）
 */
export const SkillCardLevelType = {
  /** 未強化 */
  Base: 'base',
  /** 強化済み（+マーク付き） */
  Plus: 'plus',
} as const
export type SkillCardLevelType = (typeof SkillCardLevelType)[keyof typeof SkillCardLevelType]

/**
 * スキルカードのタイプ
 * メンタルスキルカードとアクティブスキルカードの 2 種類
 */
export const SkillCardType = {
  /** メンタルスキルカード */
  Mental: 'mental',
  /** アクティブスキルカード */
  Active: 'active',
} as const
export type SkillCardType = (typeof SkillCardType)[keyof typeof SkillCardType]

/**
 * スキルカードの表示モード
 * 詳細モーダルでスキルカードの効果表示を切り替えるモード
 * Unenhanced = 未強化、Enhanced = 強化済み、Custom = カスタム効果
 */
export const SkillCardViewModeType = {
  /** 未強化表示 */
  Unenhanced: 'unenhanced',
  /** 強化済み表示 */
  Enhanced: 'enhanced',
  /** カスタム効果表示 */
  Custom: 'custom',
} as const
export type SkillCardViewModeType = (typeof SkillCardViewModeType)[keyof typeof SkillCardViewModeType]

/**
 * サポート一覧の並び替え項目
 * サポート一覧の並び替え方法。Rarity = レアリティ順、Date = 登場日順、
 * Score = 点数順、Uncap = 凸数順
 */
export const SortModeType = {
  /** レアリティ順 */
  Rarity: 'rarity',
  /** 登場日順 */
  Date: 'date',
  /** 点数順 */
  Score: 'score',
  /** 凸数順 */
  Uncap: 'uncap',
} as const
export type SortModeType = (typeof SortModeType)[keyof typeof SortModeType]

/** 一覧の並び順を表示するための定義 */
export const SortDirectionType = {
  /** 昇順 */
  Ascending: 'ascending',
  /** 降順 */
  Descending: 'descending',
} as const
export type SortDirectionType = (typeof SortDirectionType)[keyof typeof SortDirectionType]

/**
 * サポート一覧で相互排他にする選択系の操作モード
 * 凸数編集は独立した表示状態として管理する
 */
export const CardListInteractionModeType = {
  /** 通常表示 */
  None: 'none',
  /** 最適編成からの除外設定 */
  CardExclusionEdit: 'card_exclusion_edit',
  /** 最適編成への手動編成選択 */
  UnitCardSelect: 'unit_card_select',
} as const
export type CardListInteractionModeType = (typeof CardListInteractionModeType)[keyof typeof CardListInteractionModeType]

/**
 * 回数調整フィルター種別
 *
 * 「未調整」「調整済」の2状態でサポートを絞り込む
 */
export const CountCustomFilter = {
  /** 未調整 */
  Unadjusted: 'unadjusted',
  /** 調整済 */
  Adjusted: 'adjusted',
} as const
export type CountCustomFilter = (typeof CountCustomFilter)[keyof typeof CountCustomFilter]

/** 最適編成候補からの除外状態フィルター */
export const CardExclusionFilterType = {
  /** 最適編成から除外中 */
  Excluded: 'excluded',
  /** 最適編成から除外していない */
  NotExcluded: 'not_excluded',
} as const
export type CardExclusionFilterType = (typeof CardExclusionFilterType)[keyof typeof CardExclusionFilterType]

/** フィルター状態を更新する操作の種別 */
export const FilterActionType = {
  /** 検索テキスト設定 */
  SetSearch: 'SET_SEARCH',
  /** レアリティ切替 */
  ToggleRarity: 'TOGGLE_RARITY',
  /** タイプ切替 */
  ToggleType: 'TOGGLE_TYPE',
  /** SP切替 */
  ToggleSP: 'TOGGLE_SP',
  /** アビリティキーワード切替 */
  ToggleAbilityKeyword: 'TOGGLE_ABILITY_KEYWORD',
  /** プラン切替 */
  TogglePlan: 'TOGGLE_PLAN',
  /** イベントフィルター切替 */
  ToggleEventFilter: 'TOGGLE_EVENT_FILTER',
  /** 入手種別切替 */
  ToggleSource: 'TOGGLE_SOURCE',
  /** 凸数切替 */
  ToggleUncap: 'TOGGLE_UNCAP',
  /** 回数調整フィルター切替 */
  ToggleCountCustom: 'TOGGLE_COUNT_CUSTOM',
  /** 最適編成除外フィルター切替 */
  ToggleCardExclusionFilter: 'TOGGLE_CARD_EXCLUSION_FILTER',
  /** 並び替えモード設定 */
  SetSortMode: 'SET_SORT_MODE',
  /** 並び替え逆順切替 */
  ToggleSortReverse: 'TOGGLE_SORT_REVERSE',
  /** フィルタークリア */
  ClearFilters: 'CLEAR_FILTERS',
} as const
export type FilterActionType = (typeof FilterActionType)[keyof typeof FilterActionType]

/**
 * サポートの凸数
 * サポートカードの上限解放段階を0（無凸）〜4（完凸）で表す
 * 凸数が上がるとアビリティの効果量やレベル上限が上がる
 */
export const UncapType = {
  /** 未所持 */
  NotOwned: -1,
  /** 0凸（無凸） */
  Zero: 0,
  /** 1凸 */
  One: 1,
  /** 2凸 */
  Two: 2,
  /** 3凸 */
  Three: 3,
  /** 4凸（完凸） */
  Four: 4,
} as const
export type UncapType = (typeof UncapType)[keyof typeof UncapType]

/** 凸数を遅延保存する理由 */
export const UncapSaveReason = {
  /** 初回起動時に空の設定を作成する */
  Initialize: 'initialize',
  /** 一覧で変更した凸数を保存する */
  Edit: 'edit',
} as const
export type UncapSaveReason = (typeof UncapSaveReason)[keyof typeof UncapSaveReason]

/** WASMの呼び出しでエラーが起きた処理を識別する名前 */
export const WasmOperation = {
  /** カードごとの単体点と提供アクションを一括で求める */
  CardScoring: 'run_card_scoring_binary',
  /** 一覧の合計点または指定カードの内訳を求める */
  CardListScoring: 'run_card_list_binary',
  /** 他のカードへ提供するアクションの回数を求める */
  ProvidedActions: 'run_provided_actions_binary',
  /** Pアイテムの発動回数と効果を求める */
  PItemEffect: 'run_p_item_effect_binary',
  /** 手動編成を採点するか、条件を満たす最適編成を探索する */
  UnitOptimizer: 'run_full_unit_optimizer_binary',
} as const
export type WasmOperation = (typeof WasmOperation)[keyof typeof WasmOperation]

/**
 * SP分類結果
 * サポートのSPレッスン種別を判定した結果を表す
 */
export const SpCategoryType = {
  /** ボーカルSP */
  Vocal: 'vocal',
  /** ダンスSP */
  Dance: 'dance',
  /** ビジュアルSP */
  Visual: 'visual',
  /** 全SP（Vo/Da/Viすべて） */
  All: 'all',
  /** SP以外 */
  None: 'none',
} as const
export type SpCategoryType = (typeof SpCategoryType)[keyof typeof SpCategoryType]

/**
 * アクションのグループ
 * 点数計算のアクション回数設定で、アクションをセクションごとに
 * グループ分けするためのカテゴリ。画面のアコーディオン表示に対応する
 */
export const ActionGroupType = {
  /** 活動アクション（レッスン・お出かけ等） */
  Activity: 'activity',
  /** スキルカード獲得 */
  SkillAcquire: 'skill_acquire',
  /** スキルカード強化 */
  SkillEnhance: 'skill_enhance',
  /** スキルカード削除 */
  SkillDelete: 'skill_delete',
  /** Pドリンク */
  PDrink: 'p_drink',
  /** その他 */
  Other: 'other',
} as const
export type ActionGroupType = (typeof ActionGroupType)[keyof typeof ActionGroupType]

/**
 * 育成中に発生するアクションの識別子
 * 点数計算で回数を数えるアクションの識別子
 * レッスン・お出かけ・スキル獲得/強化/削除など
 * プロデュース中に発生するすべてのアクションを網羅する
 */
export const ActionIdType = {
  /** レッスン */
  Lesson: 'lesson',
  /** レッスン（Vo） */
  LessonVo: 'lesson_vo',
  /** レッスン（Da） */
  LessonDa: 'lesson_da',
  /** レッスン（Vi） */
  LessonVi: 'lesson_vi',
  /** 通常レッスン */
  NormalLesson: 'normal_lesson',
  /** 通常レッスン（Vo） */
  NormalLessonVo: 'normal_lesson_vo',
  /** 通常レッスン（Da） */
  NormalLessonDa: 'normal_lesson_da',
  /** 通常レッスン（Vi） */
  NormalLessonVi: 'normal_lesson_vi',
  /** 授業・営業 */
  ClassWork: 'class_work',
  /** スキルカード強化 */
  SkillEnhance: 'skill_enhance',
  /** メンタルスキル強化 */
  MSkillEnhance: 'm_skill_enhance',
  /** アクティブスキル強化 */
  ASkillEnhance: 'a_skill_enhance',
  /** トラブルカードを1枚以上所持中のスキルカード強化 */
  TSkillEnhance: 't_skill_enhance',
  /** スキルカード削除 */
  Delete: 'delete',
  /** メンタルスキル削除 */
  MSkillDelete: 'm_skill_delete',
  /** アクティブスキル削除 */
  ASkillDelete: 'a_skill_delete',
  /** カードチェンジ */
  Change: 'change',
  /** 名前に「基本」を含むスキルカードチェンジ */
  BasicCardChange: 'basic_card_change',
  /** スキルカード獲得 */
  SkillAcquire: 'skill_acquire',
  /** センスのスキルカード獲得 */
  SenseSkillAcquire: 'sense_skill_acquire',
  /** ロジックのスキルカード獲得 */
  LogicSkillAcquire: 'logic_skill_acquire',
  /** アノマリーのスキルカード獲得 */
  AnomalySkillAcquire: 'anomaly_skill_acquire',
  /** メンタルスキル獲得 */
  MSkillAcquire: 'm_skill_acquire',
  /** アクティブスキル獲得 */
  ASkillAcquire: 'a_skill_acquire',
  /** 相談でスキルカード獲得 */
  ConsultSkillCardAcquire: 'consult_skill_card_acquire',
  /** 元気系カード獲得 */
  VitalityCardAcquire: 'vitality_card_acquire',
  /** 元気系カード8枚以上でスキルカード獲得 */
  VitalityCardAcquire8: 'vitality_card_acquire_8',
  /** 好調系カード獲得 */
  GoodConditionCardAcquire: 'good_condition_card_acquire',
  /** 好調系カード8枚以上でスキルカード獲得 */
  GoodConditionCardAcquire8: 'good_condition_card_acquire_8',
  /** 集中系カード獲得 */
  ConcentrationCardAcquire: 'concentration_card_acquire',
  /** 集中系カード8枚以上でスキルカード獲得 */
  ConcentrationCardAcquire8: 'concentration_card_acquire_8',
  /** 好印象系カード獲得 */
  GoodImpressionCardAcquire: 'good_impression_card_acquire',
  /** 好印象系カード8枚以上でスキルカード獲得 */
  GoodImpressionCardAcquire8: 'good_impression_card_acquire_8',
  /** やる気系カード獲得 */
  MotivationCardAcquire: 'motivation_card_acquire',
  /** やる気系カード8枚以上でスキルカード獲得 */
  MotivationCardAcquire8: 'motivation_card_acquire_8',
  /** 温存系カード獲得 */
  ReserveCardAcquire: 'reserve_card_acquire',
  /** 温存系カード8枚以上でスキルカード獲得 */
  ReserveCardAcquire8: 'reserve_card_acquire_8',
  /** 強気系カード獲得 */
  AggressiveCardAcquire: 'aggressive_card_acquire',
  /** 強気系カード8枚以上でスキルカード獲得 */
  AggressiveCardAcquire8: 'aggressive_card_acquire_8',
  /** 全力系カード獲得 */
  FullPowerCardAcquire: 'full_power_card_acquire',
  /** 全力系カード8枚以上でスキルカード獲得 */
  FullPowerCardAcquire8: 'full_power_card_acquire_8',
  /** SSRカード獲得 */
  SsrCardAcquire: 'ssr_card_acquire',
  /** 眠気カード獲得 */
  DrowsyAcquire: 'drowsy_acquire',
  /** 試験終了時 */
  ExamEnd: 'exam_end',
  /** 所持スキルカード15枚以上で試験終了時 */
  Exam15: 'exam_15',
  /** 差し入れ・活動支給 */
  ActivitySupplyGift: 'activity_supply_gift',
  /** お出かけ */
  Outing: 'outing',
  /** 相談 */
  Consult: 'consult',
  /** Pドリンク獲得 */
  PDrinkAcquire: 'p_drink_acquire',
  /** Pドリンク交換 */
  PDrinkExchange: 'p_drink_exchange',
  /** 休む */
  Rest: 'rest',
  /** カスタマイズ */
  Customize: 'customize',
  /** Pアイテム獲得 */
  PItemAcquire: 'p_item_acquire',
  /** 試験後Pアイテム獲得 */
  ExamPItemAcquire: 'exam_p_item_acquire',
  /** SPレッスン終了時 */
  SpLesson: 'sp_lesson',
  /** SPレッスン（Vo） */
  SpLessonVo: 'sp_lesson_vo',
  /** SPレッスン（Da） */
  SpLessonDa: 'sp_lesson_da',
  /** SPレッスン（Vi） */
  SpLessonVi: 'sp_lesson_vi',
  /** SPレッスン終了時カード20枚以上 */
  SpLesson20: 'sp_lesson_20',
  /** 特別指導 */
  SpecialTraining: 'special_training',
  /** トラブル削除 */
  TroubleDelete: 'trouble_delete',
  /** 非スコア系（計算対象外） */
  Nothing: 'nothing',
} as const
export type ActionIdType = (typeof ActionIdType)[keyof typeof ActionIdType]

/**
 * スケジュールで選べる活動の識別子
 * プロデュースの週間スケジュールで選べる活動の識別子
 * Vo/Da/Viレッスン・授業・お出かけ・相談・差し入れ・追い込み・試験・休む
 */
export const ActivityIdType = {
  /** Voレッスン */
  VoLesson: 'vo_lesson',
  /** Daレッスン */
  DaLesson: 'da_lesson',
  /** Viレッスン */
  ViLesson: 'vi_lesson',
  /** Voレッスン（サブDa） */
  VoLessonDa: 'vo_lesson_da',
  /** Voレッスン（サブVi） */
  VoLessonVi: 'vo_lesson_vi',
  /** Daレッスン（サブVo） */
  DaLessonVo: 'da_lesson_vo',
  /** Daレッスン（サブVi） */
  DaLessonVi: 'da_lesson_vi',
  /** Viレッスン（サブVo） */
  ViLessonVo: 'vi_lesson_vo',
  /** Viレッスン（サブDa） */
  ViLessonDa: 'vi_lesson_da',
  /** 授業 */
  Class: 'class',
  /** Vo授業 */
  ClassVo: 'class_vo',
  /** Da授業 */
  ClassDa: 'class_da',
  /** Vi授業 */
  ClassVi: 'class_vi',
  /** お出かけ */
  Outing: 'outing',
  /** 相談 */
  Consult: 'consult',
  /** 活動支給（初シナリオ） */
  ActivitySupply: 'activity_supply',
  /** 差し入れ（NIAシナリオ） */
  SupplyGift: 'supply_gift',
  /** 特別指導 */
  SpecialTraining: 'special_training',
  /** 中間試験 */
  MidExam: 'mid_exam',
  /** 最終試験 */
  FinalExam: 'final_exam',
  /** 休む */
  Rest: 'rest',
  /** インターバル */
  Interval: 'interval',
} as const
export type ActivityIdType = (typeof ActivityIdType)[keyof typeof ActivityIdType]

/** HIF公開レッスンのメイン/サブ区分 */
export const LessonPart = {
  /** メイン属性 */
  Main: 'main',
  /** サブ属性 */
  Sub: 'sub',
} as const
export type LessonPart = (typeof LessonPart)[keyof typeof LessonPart]

/** パラメータボーナス内訳行の種別 */
export const BreakdownRowKindType = {
  /** 授業行 */
  Class: 'class',
  /** 試験行 */
  Exam: 'exam',
} as const
export type BreakdownRowKindType = (typeof BreakdownRowKindType)[keyof typeof BreakdownRowKindType]

/** HIFスケジュールのステージ区分 */
export const HifStage = {
  /** 選抜ステージ */
  Selection: 'selection',
  /** 本選ステージ */
  Final: 'final',
} as const
export type HifStage = (typeof HifStage)[keyof typeof HifStage]

/**
 * シナリオの難易度
 * プロデュースの難易度。Regular → Pro → Master → Legend の順に難しくなる
 * スケジュールやレッスンのスコアテーブルが難易度で変わる
 */
export const DifficultyType = {
  /** 難易度なし（HIF・カスタムなど難易度の概念がないシナリオ専用） */
  None: 'none',
  /** レギュラー */
  Regular: 'regular',
  /** プロ */
  Pro: 'pro',
  /** マスター */
  Master: 'master',
  /** レジェンド */
  Legend: 'legend',
} as const
export type DifficultyType = (typeof DifficultyType)[keyof typeof DifficultyType]

/**
 * レッスンの種別
 * SPレッスンのパラメータ上昇量を区別する
 */
export const LessonType = {
  /** SPレッスン */
  Sp: 'sp',
} as const
export type LessonType = (typeof LessonType)[keyof typeof LessonType]

/**
 * 育成シナリオの種類
 * シナリオごとにスケジュールやレッスン内容が異なる
 */
export const ScenarioType = {
  /** カスタムモード（シナリオ非依存の手動設定） */
  Custom: 'custom',
  /** 初シナリオ */
  Hajime: 'hajime',
  /** N.I.Aシナリオ */
  Nia: 'nia',
  /** H.I.Fシナリオ */
  Hif: 'hif',
} as const
export type ScenarioType = (typeof ScenarioType)[keyof typeof ScenarioType]

/**
 * アビリティやPアイテムの発動条件の識別子
 * アビリティの発動条件を表すキー
 * パラメータボーナスや初期ステータスなど計算専用の特殊キーも含む
 * アクション回数とアビリティの発動条件を対応づける
 */
export const TriggerKeyType = {
  /** レッスン終了時（汎用。属性別は Vo/Da/ViLessonEnd を使用） */
  LessonEnd: 'lesson_end',
  /** Voレッスン終了時 */
  VoLessonEnd: 'vo_lesson_end',
  /** Daレッスン終了時 */
  DaLessonEnd: 'da_lesson_end',
  /** Viレッスン終了時 */
  ViLessonEnd: 'vi_lesson_end',
  /** 通常レッスン終了時（汎用。属性別は Vo/Da/ViNormalLessonEnd を使用） */
  NormalLessonEnd: 'normal_lesson_end',
  /** Vo通常レッスン終了時 */
  VoNormalLessonEnd: 'vo_normal_lesson_end',
  /** Da通常レッスン終了時 */
  DaNormalLessonEnd: 'da_normal_lesson_end',
  /** Vi通常レッスン終了時 */
  ViNormalLessonEnd: 'vi_normal_lesson_end',
  /** スキルカード強化 */
  SkillEnhance: 'skill_enhance',
  /** メンタルスキル強化 */
  MSkillEnhance: 'm_skill_enhance',
  /** アクティブスキル強化 */
  ASkillEnhance: 'a_skill_enhance',
  /** トラブルカードを1枚以上所持中のスキルカード強化 */
  TSkillEnhance: 't_skill_enhance',
  /** カード削除 */
  Delete: 'delete',
  /** カード削除（回数制限） */
  DeleteCount: 'delete_count',
  /** メンタルスキル削除 */
  MSkillDelete: 'm_skill_delete',
  /** アクティブスキル削除 */
  ASkillDelete: 'a_skill_delete',
  /** カードチェンジ */
  Change: 'change',
  /** 名前に「基本」を含むスキルカードチェンジ */
  BasicCardChange: 'basic_card_change',
  /** スキルカード獲得 */
  SkillAcquire: 'skill_acquire',
  /** センスのスキルカード獲得 */
  SenseSkillAcquire: 'sense_skill_acquire',
  /** ロジックのスキルカード獲得 */
  LogicSkillAcquire: 'logic_skill_acquire',
  /** アノマリーのスキルカード獲得 */
  AnomalySkillAcquire: 'anomaly_skill_acquire',
  /** メンタルスキル獲得 */
  MSkillAcquire: 'm_skill_acquire',
  /** アクティブスキル獲得 */
  ASkillAcquire: 'a_skill_acquire',
  /** 相談でスキルカード獲得 */
  ConsultSkillCardAcquire: 'consult_skill_card_acquire',
  /** 元気系カード獲得 */
  VitalityCardAcquire: 'vitality_card_acquire',
  /** 元気系カード8枚以上でスキルカード獲得 */
  VitalityCardAcquire8: 'vitality_card_acquire_8',
  /** 好調系カード獲得 */
  GoodConditionCardAcquire: 'good_condition_card_acquire',
  /** 好調系カード8枚以上でスキルカード獲得 */
  GoodConditionCardAcquire8: 'good_condition_card_acquire_8',
  /** 集中系カード獲得 */
  ConcentrationCardAcquire: 'concentration_card_acquire',
  /** 集中系カード8枚以上でスキルカード獲得 */
  ConcentrationCardAcquire8: 'concentration_card_acquire_8',
  /** 好印象系カード獲得 */
  GoodImpressionCardAcquire: 'good_impression_card_acquire',
  /** 好印象系カード8枚以上でスキルカード獲得 */
  GoodImpressionCardAcquire8: 'good_impression_card_acquire_8',
  /** やる気系カード獲得 */
  MotivationCardAcquire: 'motivation_card_acquire',
  /** やる気系カード8枚以上でスキルカード獲得 */
  MotivationCardAcquire8: 'motivation_card_acquire_8',
  /** 温存系カード獲得 */
  ReserveCardAcquire: 'reserve_card_acquire',
  /** 温存系カード8枚以上でスキルカード獲得 */
  ReserveCardAcquire8: 'reserve_card_acquire_8',
  /** 強気系カード獲得 */
  AggressiveCardAcquire: 'aggressive_card_acquire',
  /** 強気系カード8枚以上でスキルカード獲得 */
  AggressiveCardAcquire8: 'aggressive_card_acquire_8',
  /** 全力系カード獲得 */
  FullPowerCardAcquire: 'full_power_card_acquire',
  /** 全力系カード8枚以上でスキルカード獲得 */
  FullPowerCardAcquire8: 'full_power_card_acquire_8',
  /** SSRカード獲得 */
  SsrCardAcquire: 'ssr_card_acquire',
  /** 眠気カード獲得 */
  DrowsyAcquire: 'drowsy_acquire',
  /** 授業・営業終了時 */
  ClassWorkEnd: 'class_work_end',
  /** 試験終了時 */
  ExamEnd: 'exam_end',
  /** 所持スキルカード15枚以上で試験終了時 */
  Exam15: 'exam_15',
  /** 差し入れ・活動支給 */
  ActivitySupplyGift: 'activity_supply_gift',
  /** 差し入れ・活動支給（回数制限） */
  ActivitySupplyGiftCount: 'activity_supply_gift_count',
  /** お出かけ */
  Outing: 'outing',
  /** お出かけ（回数制限） */
  OutingCount: 'outing_count',
  /** 相談 */
  Consult: 'consult',
  /** 相談（回数制限） */
  ConsultCount: 'consult_count',
  /** Pドリンク獲得 */
  PDrinkAcquire: 'p_drink_acquire',
  /** Pドリンク獲得（回数制限） */
  PDrinkAcquireCount: 'p_drink_acquire_count',
  /** Pドリンク交換 */
  PDrinkExchange: 'p_drink_exchange',
  /** 休む */
  Rest: 'rest',
  /** カスタマイズ */
  Customize: 'customize',
  /** カスタマイズ（回数制限） */
  CustomizeCount: 'customize_count',
  /** Pアイテム獲得 */
  PItemAcquire: 'p_item_acquire',
  /** SPレッスン終了時カード20枚以上 */
  SpLesson20: 'sp_lesson_20',
  /** 特別指導 */
  SpecialTraining: 'special_training',
  /** トラブル削除 */
  TroubleDelete: 'trouble_delete',

  // 計算専用の特殊トリガーキー
  /** 初期ステータス上昇 */
  InitialStat: 'initial_stat',
  /** Vo初期ステータス上昇 */
  VoInitialStat: 'vo_initial_stat',
  /** Da初期ステータス上昇 */
  DaInitialStat: 'da_initial_stat',
  /** Vi初期ステータス上昇 */
  ViInitialStat: 'vi_initial_stat',
  /** パラメータボーナス */
  ParameterBonus: 'parameter_bonus',
  /** Voパラメータボーナス */
  VoParameterBonus: 'vo_parameter_bonus',
  /** Daパラメータボーナス */
  DaParameterBonus: 'da_parameter_bonus',
  /** Viパラメータボーナス */
  ViParameterBonus: 'vi_parameter_bonus',
  /** SPレッスン発生率 */
  SpLessonRate: 'sp_lesson_rate',
  /** VoSPレッスン発生率 */
  VoSpLessonRate: 'vo_sp_lesson_rate',
  /** DaSPレッスン発生率 */
  DaSpLessonRate: 'da_sp_lesson_rate',
  /** ViSPレッスン発生率 */
  ViSpLessonRate: 'vi_sp_lesson_rate',
  /** すべてのSPレッスン発生率 */
  SpLessonRateAll: 'sp_lesson_rate_all',
  /** SPレッスン終了 */
  SpLessonEnd: 'sp_lesson_end',
  /** VoSPレッスン終了 */
  VoSpLessonEnd: 'vo_sp_lesson_end',
  /** DaSPレッスン終了 */
  DaSpLessonEnd: 'da_sp_lesson_end',
  /** ViSPレッスン終了 */
  ViSpLessonEnd: 'vi_sp_lesson_end',
  /** SPレッスン体力 */
  SpLessonHp: 'sp_lesson_hp',
  /** VoSPレッスン体力 */
  VoSpLessonHp: 'vo_sp_lesson_hp',
  /** DaSPレッスン体力 */
  DaSpLessonHp: 'da_sp_lesson_hp',
  /** ViSPレッスン体力 */
  ViSpLessonHp: 'vi_sp_lesson_hp',
  /** すべてのSPレッスン体力 */
  SpLessonHpAll: 'sp_lesson_hp_all',
  /** SPレッスンPポイント */
  SpLessonPp: 'sp_lesson_pp',
  /** VoSPレッスンPポイント */
  VoSpLessonPp: 'vo_sp_lesson_pp',
  /** DaSPレッスンPポイント */
  DaSpLessonPp: 'da_sp_lesson_pp',
  /** ViSPレッスンPポイント */
  ViSpLessonPp: 'vi_sp_lesson_pp',
  /** レッスンボーナス */
  LessonBonus: 'lesson_bonus',
  /** Voレッスンボーナス */
  VoLessonBonus: 'vo_lesson_bonus',
  /** Daレッスンボーナス */
  DaLessonBonus: 'da_lesson_bonus',
  /** Viレッスンボーナス */
  ViLessonBonus: 'vi_lesson_bonus',
  /** 最大体力 */
  MaxHp: 'max_hp',
  /** 試験体力 */
  ExamHp: 'exam_hp',
  /** 初期Pポイント */
  InitialPp: 'initial_pp',
  /** イベントブースト倍率 */
  EventBoost: 'event_boost',
  /** サポート率 */
  SupportRate: 'support_rate',
  /** 効果なし（計算スキップ用） */
  Nothing: 'nothing',
  /** 未設定（ユーザー定義サポートの初期状態） */
  None: 'none',
} as const
export type TriggerKeyType = (typeof TriggerKeyType)[keyof typeof TriggerKeyType]

/** バッジのサイズ */
export const BadgeSizeType = {
  /** 小 */
  Sm: 'sm',
  /** 中 */
  Md: 'md',
  /** 中角丸 */
  MdRounded: 'md_rounded',
} as const
export type BadgeSizeType = (typeof BadgeSizeType)[keyof typeof BadgeSizeType]

/** バッジの文字の太さ */
export const BadgeWeightType = {
  /** 太字 */
  Bold: 'bold',
  /** 極太 */
  Black: 'black',
} as const
export type BadgeWeightType = (typeof BadgeWeightType)[keyof typeof BadgeWeightType]

/** ボタンのサイズ */
export const ButtonSizeType = {
  /** 小 */
  Sm: 'sm',
  /** 中 */
  Md: 'md',
  /** 大 */
  Lg: 'lg',
} as const
export type ButtonSizeType = (typeof ButtonSizeType)[keyof typeof ButtonSizeType]

/** 折りたたみセクションの表示形式 */
export const CollapsibleVariantType = {
  /** モーダル用 */
  Modal: 'modal',
  /** パネル用 */
  Panel: 'panel',
} as const
export type CollapsibleVariantType = (typeof CollapsibleVariantType)[keyof typeof CollapsibleVariantType]

/** モーダルの配置 */
export const ModalAlignType = {
  /** 中央 */
  Center: 'center',
  /** 右端 */
  End: 'end',
} as const
export type ModalAlignType = (typeof ModalAlignType)[keyof typeof ModalAlignType]

/** 凸数選択欄の表示形式 */
export const UncapSelectorVariantType = {
  /** サポート一覧用（コンパクト） */
  Compact: 'compact',
  /** サポート詳細用 */
  Detail: 'detail',
  /** スクショの確認画面で横につなげて選ぶ */
  Segmented: 'segmented',
} as const
export type UncapSelectorVariantType = (typeof UncapSelectorVariantType)[keyof typeof UncapSelectorVariantType]

/** フィルター画面のボタンカテゴリとトグルボタンの色 */
export const FilterButtonCategory = {
  /** 汎用アクティブ状態（トグルボタンの ON 表示） */
  Active: 'active',
  /** 非活性状態 */
  Inactive: 'inactive',
  /** アビリティ（初期パラ・パラボ）活性色 */
  AbilityParam: 'ability_param',
  /** アビリティ（効果系）活性色 */
  AbilityEffect: 'ability_effect',
  /** イベント（取得系）活性色 */
  EventAcquire: 'event_acquire',
  /** イベント（操作系）活性色 */
  EventModify: 'event_modify',
  /** 入手種別活性色 */
  Source: 'source',
} as const
export type FilterButtonCategory = (typeof FilterButtonCategory)[keyof typeof FilterButtonCategory]

/**
 * イベントが解放されるタイミング
 * サポートイベントの解放タイミング。初期 / レベル20 / レベル40 の 3 段階
 */
export const ReleaseConditionType = {
  /** 初期（サポート入手時に解放） */
  Initial: 'initial',
  /** レベル20到達で解放 */
  Lv20: 'lv20',
  /** レベル40到達で解放 */
  Lv40: 'lv40',
} as const
export type ReleaseConditionType = (typeof ReleaseConditionType)[keyof typeof ReleaseConditionType]

/**
 * 効果が扱うキーワード
 * Pアイテム効果やスキルカード効果で使われるキーワード識別子
 * 状態異常や能力バフの種類を表す
 */
export const EffectKeywordType = {
  /** 元気 */
  Vitality: 'vitality',
  /** 好調 */
  GoodCondition: 'good_condition',
  /** 絶好調 */
  PerfectCondition: 'perfect_condition',
  /** 集中 */
  Concentration: 'concentration',
  /** 好印象 */
  GoodImpression: 'good_impression',
  /** やる気 */
  Motivation: 'motivation',
  /** 温存 */
  Reserve: 'reserve',
  /** 強気 */
  Aggressive: 'aggressive',
  /** 全力 */
  FullPower: 'full_power',
  /** 全力値 */
  FullPowerValue: 'full_power_value',
  /** 熱意 */
  Enthusiasm: 'enthusiasm',
} as const
export type EffectKeywordType = (typeof EffectKeywordType)[keyof typeof EffectKeywordType]

/**
 * 効果内訳の区分
 * カード効果テンプレートの各セクション（Pアイテム効果・スキルカード効果・
 * カスタムスロット効果・アビリティ名など）を区別する
 * 翻訳キーの先頭部分と1対1で対応する
 */
export const EffectSectionType = {
  /** アビリティ名 */
  AbilityName: 'ability_name',
  /** Pアイテム制限条件 */
  PitemRestriction: 'pitem_restriction',
  /** Pアイテムトリガー */
  PitemTrigger: 'pitem_trigger',
  /** Pアイテム条件 */
  PitemCondition: 'pitem_condition',
  /** Pアイテム本体効果 */
  PitemBody: 'pitem_body',
  /** Pアイテム回数制限 */
  PitemLimit: 'pitem_limit',
  /** スキルカード使用条件 */
  SkillUseCondition: 'skill_use_condition',
  /** スキルカード前修飾 */
  SkillPreModifier: 'skill_pre_modifier',
  /** スキルカード時制 */
  SkillTemporal: 'skill_temporal',
  /** スキルカードトリガー */
  SkillTrigger: 'skill_trigger',
  /** スキルカード条件 */
  SkillCondition: 'skill_condition',
  /** スキルカードアクション */
  SkillAction: 'skill_action',
  /** カスタムスロット名 */
  CustomSlotName: 'custom_slot_name',
  /** カスタムスロット効果 */
  CustomSlotEffect: 'custom_slot_effect',
} as const
export type EffectSectionType = (typeof EffectSectionType)[keyof typeof EffectSectionType]

/**
 * スキルカードの存在場所
 * スキルカード効果で参照するカードの存在場所
 */
export const CardZoneType = {
  /** 手札 */
  Hand: 'hand',
  /** 捨て札 */
  Discard: 'discard',
} as const
export type CardZoneType = (typeof CardZoneType)[keyof typeof CardZoneType]

/**
 * 効果テンプレートの種類
 * Pアイテム効果・スキルカード効果・カスタムスロットの
 * 翻訳テンプレートを識別するキー
 */
export const EffectTemplateKeyType = {
  /** Pドリンク獲得+Pポイント */
  AcquirePdrinkPp: 'acquire_pdrink_pp',
  /** アクティブスキルカード使用時 */
  ActiveCardUse: 'active_card_use',

  /** 全カードパラメータ上昇量ブースト */
  AllCardParamBoost: 'all_card_param_boost',
  /** アクティブスキルカードのパラメータ値増加 */
  ActiveCardParamBoost: 'active_card_param_boost',
  /** パラメータ追加 */
  ParameterAdd: 'parameter_add',
  /** パラメータ加算 */
  ParameterPlus: 'parameter_plus',
  /** パラメータ上昇 */
  ParameterUp: 'parameter_up',
  /** パラメータ上昇（指定パラメータ） */
  ParamUp: 'param_up',
  /** パラメータ上昇+体力回復 */
  ParamUpHp: 'param_up_hp',
  /** パラメータ上昇+Pポイント */
  ParamUpPp: 'param_up_pp',
  /** パラメータ上昇+Pポイント+体力回復 */
  ParamUpPpHp: 'param_up_pp_hp',
  /** パラメータ上昇+ランダムPドリンク獲得 */
  ParamUpRandomPdrink: 'param_up_random_pdrink',
  /** パラメータ上昇+ランダムPドリンク（SR以上）獲得 */
  ParamUpRandomPdrinkSr: 'param_up_random_pdrink_sr',
  /** パラメータ上昇+スキルカード選択チェンジ */
  ParamUpSelectChange: 'param_up_select_change',
  /** パラメータ上昇+スキルカード選択コピー */
  ParamUpSelectCopy: 'param_up_select_copy',
  /** パラメータ上昇量ブースト */
  ParamUpBoost: 'param_up_boost',
  /** パラメータ上昇量ブースト+キーワード */
  ParamUpBoostKeyword: 'param_up_boost_keyword',
  /** パラメータ上昇量ブースト+キーワード乗算 */
  ParamUpBoostKeywordMultiply: 'param_up_boost_keyword_multiply',
  /** パラメータ上昇（回数） */
  ParamUpCount: 'param_up_count',
  /** パラメータ上昇（キーワード乗算） */
  ParamUpKeywordMultiply: 'param_up_keyword_multiply',
  /** パラメータ上昇（複数） */
  ParamUpMulti: 'param_up_multi',
  /** パラメータ上昇+累積キーワード依存の上昇量増加 */
  ParamUpCumulativeKeywordPctBoost: 'param_up_cumulative_keyword_pct_boost',
  /** 指針変更回数に応じた成長パラメータ増加 */
  GrowthPolicyChangeParamBoost: 'growth_policy_change_param_boost',

  /** スキルカード強化 */
  CardEnhance: 'card_enhance',
  /** スキルカード強化追加 */
  CardEnhanceAdd: 'card_enhance_add',
  /** スキルカード使用時 */
  CardUse: 'card_use',
  /** スキルカード引く */
  DrawCard: 'draw_card',
  /** スキルカード複数引く */
  DrawCards: 'draw_cards',
  /** スキルカード引く+固定キーワード */
  DrawFixedKeyword: 'draw_fixed_keyword',
  /** 手札全強化 */
  EnhanceAllHand: 'enhance_all_hand',
  /** スキルカード生成 */
  GenerateCard: 'generate_card',
  /** 強化済みスキルカード生成 */
  GenerateEnhancedCard: 'generate_enhanced_card',
  /** ランダム強化 */
  RandomEnhance: 'random_enhance',
  /** ランダム強化+体力回復 */
  RandomEnhanceHp: 'random_enhance_hp',
  /** ランダム強化+Pポイント */
  RandomEnhancePp: 'random_enhance_pp',
  /** ランダムRスキルカード獲得 */
  RandomSkillCardRAcquire: 'random_skill_card_r_acquire',
  /** 手札全入れ替え */
  ReplaceAllHand: 'replace_all_hand',
  /** スキルカード選択強化 */
  SelectEnhance: 'select_enhance',
  /** スキルカード選択強化+体力回復 */
  SelectEnhanceHp: 'select_enhance_hp',
  /** スキルカード複数選択強化 */
  SelectCardsEnhance: 'select_cards_enhance',
  /** スキルカード複数選択削除 */
  SelectCardsDelete: 'select_cards_delete',
  /** スキルカード選択削除 */
  SelectDelete: 'select_delete',
  /** Rスキルカード選択獲得 */
  SelectSkillCardRAcquire: 'select_skill_card_r_acquire',
  /** スキルカード選択コピー+Pポイント */
  SelectCopyPp: 'select_copy_pp',
  /** スキルカード選択削除+メンタルスキルカード獲得 */
  SelectDeleteAcquireMentalCard: 'select_delete_acquire_mental_card',
  /** スキルカード選択削除+Pポイント */
  SelectDeletePp: 'select_delete_pp',
  /** スキルカード選択チェンジ */
  SelectChange: 'select_change',
  /** スキルカード選択ホールド */
  SelectHold: 'select_hold',
  /** スキルカード選択ホールド（山札/捨札） */
  SelectHoldDeckDiscard: 'select_hold_deck_discard',
  /** アイドル固有スキルカード移動+手札強化 */
  MoveIdolEnhanceHand: 'move_idol_enhance_hand',
  /** アイドル固有スキルカード移動（強化なし） */
  MoveIdolHand: 'move_idol_hand',
  /** SSRスキルカード移動 */
  KeywordUpMoveSsr: 'keyword_up_move_ssr',
  /** キーワード上昇+指定効果スキルカード移動 */
  KeywordUpMoveKeyword: 'keyword_up_move_keyword',

  /** コスト減少 */
  CostReduce: 'cost_reduce',
  /** コスト減少（固定値） */
  CostReduceFlat: 'cost_reduce_flat',
  /** コスト減少（ターン制） */
  CostReduceTurns: 'cost_reduce_turns',
  /** 体力消費 */
  HpCost: 'hp_cost',
  /** 消費体力減少（追加） */
  HpCostReduceAdd: 'hp_cost_reduce_add',
  /** 消費体力減少（加算） */
  HpCostReducePlus: 'hp_cost_reduce_plus',
  /** 消費体力値減少 */
  HpCostValueReduce: 'hp_cost_value_reduce',
  /** 好調コスト */
  GoodConditionCost: 'good_condition_cost',
  /** キーワードコスト値減少（{{keyword}}コスト値-） */
  KeywordCostReduce: 'keyword_cost_reduce',
  /** やる気消費 */
  MotivationCost: 'motivation_cost',
  /** 次のカードコスト0 */
  NextCardCostZero: 'next_card_cost_zero',

  /** 体力回復 */
  HpRecovery: 'hp_recovery',
  /** 体力回復+Pポイント */
  HpRecoveryPp: 'hp_recovery_pp',
  /** 最大体力%回復 */
  MaxHpPctRecovery: 'max_hp_pct_recovery',
  /** Pポイント+体力回復 */
  PpHpRecovery: 'pp_hp_recovery',

  /** Pポイント獲得 */
  PpGain: 'pp_gain',

  /** キーワード追加 */
  KeywordAdd: 'keyword_add',
  /** キーワードカード獲得 */
  KeywordCardAcquire: 'keyword_card_acquire',
  /** キーワードカード強化 */
  KeywordCardEnhance: 'keyword_card_enhance',
  /** キーワード数以上条件 */
  KeywordCountGte: 'keyword_count_gte',
  /** キーワード強化ブースト */
  KeywordEnhanceBoost: 'keyword_enhance_boost',
  /** キーワード一致条件 */
  KeywordEq: 'keyword_eq',
  /** キーワード以上条件 */
  KeywordGte: 'keyword_gte',
  /** キーワード以下条件 */
  KeywordLte: 'keyword_lte',
  /** キーワード増加量ブースト */
  KeywordIncreaseBoost: 'keyword_increase_boost',
  /** キーワード増加量追加 */
  KeywordIncreaseAdd: 'keyword_increase_add',
  /** キーワード%パラメータ追加 */
  KeywordPctParamAdd: 'keyword_pct_param_add',
  /** キーワード%パラメータ加算 */
  KeywordPctParamPlus: 'keyword_pct_param_plus',
  /** キーワード%パラメータ上昇 */
  KeywordPctParamUp: 'keyword_pct_param_up',
  /** キーワード加算 */
  KeywordPlus: 'keyword_plus',
  /** キーワード状態 */
  KeywordState: 'keyword_state',
  /** キーワードステータス */
  KeywordStatus: 'keyword_status',
  /** キーワードターン以上条件 */
  KeywordTurnsGte: 'keyword_turns_gte',
  /** キーワードターン体力消費 */
  KeywordTurnsHpCost: 'keyword_turns_hp_cost',
  /** キーワードターンキーワード減少 */
  KeywordTurnsKeywordDecrease: 'keyword_turns_keyword_decrease',
  /** キーワードターンキーワード上昇 */
  KeywordTurnsKeywordUp: 'keyword_turns_keyword_up',
  /** キーワード上昇 */
  KeywordUp: 'keyword_up',
  /** キーワード3種上昇 */
  KeywordUp3: 'keyword_up_3',
  /** キーワード上昇+体力消費 */
  KeywordUpHpCost: 'keyword_up_hp_cost',
  /** キーワード上昇+消費体力減少 */
  KeywordUpHpCostReduce: 'keyword_up_hp_cost_reduce',
  /** キーワード上昇+体力回復 */
  KeywordUpHpRecovery: 'keyword_up_hp_recovery',
  /** キーワード上昇+備考 */
  KeywordUpNote: 'keyword_up_note',
  /** キーワード上昇+パラメータ */
  KeywordUpParameter: 'keyword_up_parameter',

  /** キーワード以上→キーワード%パラメータ上昇 */
  CondKeywordGteKeywordPctParamUp: 'cond_keyword_gte_keyword_pct_param_up',
  /** 状態変化条件 */
  ConditionChange: 'condition_change',
  /** キーワード以上条件 */
  ConditionKeywordGte: 'condition_keyword_gte',
  /** キーワードターン以上条件 */
  ConditionKeywordTurnsGte: 'condition_keyword_turns_gte',
  /** クリア率以下条件 */
  ClearRateLte: 'clear_rate_lte',
  /** 体力%以上条件 */
  HpGtePct: 'hp_gte_pct',
  /** 体力%以下条件 */
  HpLtePct: 'hp_lte_pct',
  /** 非キーワードステータス条件 */
  NotKeywordStatus: 'not_keyword_status',
  /** パラメータ以上条件 */
  ParamGte: 'param_gte',
  /** パラメータ以下条件 */
  ParamLte: 'param_lte',
  /** 方針転換以上条件 */
  PolicyChangeGte: 'policy_change_gte',
  /** ターン以上条件 */
  TurnGte: 'turn_gte',
  /** 前のアクティブカード条件 */
  PrevActiveCard: 'prev_active_card',
  /** Pポイント以上条件 */
  PpGte: 'pp_gte',

  /** 指針変更（全力・温存・強気の切り替え） */
  ChangePolicy: 'change_policy',
  /** 指針段階変更 */
  ChangePolicyStage: 'change_policy_stage',
  /** 低下状態無効 */
  DebuffNull: 'debuff_null',
  /** 固定キーワード上昇 */
  FixedKeywordUp: 'fixed_keyword_up',
  /** 固定キーワード上昇+低下状態無効 */
  FixedKeywordDebuffNull: 'fixed_keyword_debuff_null',
  /** 好調ターン */
  GoodConditionTurns: 'good_condition_turns',
  /** 絶好調 */
  PerfectCondition: 'perfect_condition',
  /** 絶好調ターン */
  PerfectConditionTurns: 'perfect_condition_turns',

  /** 熱意追加 */
  EnthusiasmAdd: 'enthusiasm_add',
  /** 熱意ブースト */
  EnthusiasmBoost: 'enthusiasm_boost',
  /** 直接効果でキーワードになった時 */
  DirectKeywordGain: 'direct_keyword_gain',
  /** 直接効果でキーワード増加後 */
  DirectKeywordIncreaseAfter: 'direct_keyword_increase_after',

  /** ターン遅延（Nターン後に効果が発動する）。表示例:「2ターン後、」 */
  Delay: 'delay',
  /** 差分値（カスタムスロットの効果量変更に使用）。表示例:「-1」（コスト-1等） */
  Delta: 'delta',
  /** N回カード使用ごと */
  EveryNCardUse: 'every_n_card_use',
  /** N回まで */
  UpToNTimes: 'up_to_n_times',
  /** N回まで使用 */
  UpToNCardUse: 'up_to_n_card_use',
  /** N回まで、N回カードを使うごと */
  UpToEveryNCardUse: 'up_to_every_n_card_use',
  /** 次のターン */
  NextTurn: 'next_turn',
  /** 永続 */
  Ongoing: 'ongoing',
  /** ターン終了時 */
  TurnEnd: 'turn_end',
  /** ターン開始時 */
  TurnStart: 'turn_start',
  /** ターン開始後 */
  TurnStartAfter: 'turn_start_after',

  /** 授業・営業終了時 */
  ClassWorkEnd: 'class_work_end',
  /** 試験開始時 */
  ExamStart: 'exam_start',
  /** 試験終了時 */
  ExamEnd: 'exam_end',
  /** レッスンリミット */
  LessonLimit: 'lesson_limit',
  /** レッスン開始時 */
  LessonStart: 'lesson_start',
  /** レッスン開始時手札 */
  LessonStartInHand: 'lesson_start_in_hand',
  /** レッスンターン */
  LessonTurn: 'lesson_turn',
  /** お出かけ終了時 */
  OutingEnd: 'outing_end',
  /** レッスン終了時パラメータ */
  ParamLessonEnd: 'param_lesson_end',
  /** SPレッスン終了時パラメータ */
  ParamSpLessonEnd: 'param_sp_lesson_end',
  /** レッスン終了時（汎用） */
  LessonEnd: 'lesson_end',
  /** 通常レッスン終了時（汎用） */
  NormalLessonEnd: 'normal_lesson_end',
  /** 通常レッスン終了時パラメータ */
  ParamNormalLessonEnd: 'param_normal_lesson_end',
  /** レッスンリミット解除 */
  RemoveLessonLimit: 'remove_lesson_limit',
  /** スキルカード獲得時 */
  SkillAcquire: 'skill_acquire',
  /** センスのスキルカード獲得時 */
  SenseSkillAcquire: 'sense_skill_acquire',
  /** ロジックのスキルカード獲得時 */
  LogicSkillAcquire: 'logic_skill_acquire',
  /** アノマリーのスキルカード獲得時 */
  AnomalySkillAcquire: 'anomaly_skill_acquire',
  /** メンタルスキルカード獲得時 */
  MSkillAcquire: 'm_skill_acquire',
  /** アクティブスキルカード獲得時 */
  ASkillAcquire: 'a_skill_acquire',
  /** メンタルスキルカード強化時 */
  MSkillEnhance: 'm_skill_enhance',
  /** アクティブスキルカード強化時 */
  ASkillEnhance: 'a_skill_enhance',
  /** スキルカード削除時 */
  SkillDelete: 'skill_delete',
  /** メンタルスキルカード削除時 */
  MSkillDelete: 'm_skill_delete',
  /** アクティブスキルカード削除時 */
  ASkillDelete: 'a_skill_delete',
  /** スキルカードチェンジ時 */
  SkillChange: 'skill_change',
  /** SSRカード獲得時 */
  SsrCardAcquire: 'ssr_card_acquire',
  /** 眠気カード獲得時 */
  DrowsyAcquire: 'drowsy_acquire',
  /** Pドリンク獲得時 */
  PDrinkAcquire: 'p_drink_acquire',
  /** Pドリンク交換時 */
  PDrinkExchange: 'p_drink_exchange',
  /** 休む時 */
  Rest: 'rest',
  /** カスタマイズ時 */
  Customize: 'customize',
  /** Pアイテム獲得時 */
  PItemAcquire: 'p_item_acquire',
  /** SPレッスン終了時（カード20枚以上） */
  SpLesson20: 'sp_lesson_20',
  /** SPレッスン終了時（汎用） */
  SpLessonEnd: 'sp_lesson_end',
  /** 特別指導開始 */
  SpecialTrainingStart: 'special_training_start',
  /** トラブルカード削除時 */
  TroubleDelete: 'trouble_delete',

  /** ランダムPドリンク複数獲得 */
  RandomPdrinkCount: 'random_pdrink_count',
  /** ランダムPドリンク（SR以上）獲得 */
  RandomPdrinkSr: 'random_pdrink_sr',

  /** スキルカード使用数追加 */
  ExtraCardUse: 'extra_card_use',
  /** 成長追加 */
  GrowthAdd: 'growth_add',
  /** 相談割引 */
  ConsultDiscount: 'consult_discount',
  /** 次の特別指導のカスタマイズ割引 */
  SpecialTrainingCustomizeDiscount: 'special_training_customize_discount',
  /** 相談選択 */
  ConsultSelection: 'consult_selection',
  /** 活動支給・差し入れ選択 */
  ActivitySupplyGiftSelection: 'activity_supply_gift_selection',
  /** 眠気移動 */
  MoveDrowsiness: 'move_drowsiness',
  /** 効果なし */
  Null: 'null',
  /** レッスンごと */
  PerLesson: 'per_lesson',
  /** プロデュースごと */
  PerProduce: 'per_produce',
  /** トラブルカード削除+体力回復 */
  TroubleDeleteHp: 'trouble_delete_hp',
  /** トラブルカード削除+パラメータ上昇 */
  TroubleDeleteParamUp: 'trouble_delete_param_up',
  /** トラブルカード削除+Pポイント */
  TroubleDeletePp: 'trouble_delete_pp',
  /** ユーザー定義: 回数付き効果（強化・削除・獲得等） */
  SimpleEffectCount: 'simple_effect_count',
} as const
export type EffectTemplateKeyType = (typeof EffectTemplateKeyType)[keyof typeof EffectTemplateKeyType]

/**
 * アプリケーションの画面操作識別子
 * アプリ内の機能を開く・閉じるなどの操作を識別する
 */
export const ApplicationUiAction = {
  /** 端末でスクショを選択する画面を開く */
  OpenCardImport: 'open_card_import',
  /** 選択した画像から作った確認中の候補を1件修正する */
  EditCardImport: 'edit_card_import',
  /** 点数設定パネルを開く */
  OpenScoreSettings: 'open_score_settings',
  /** 点数設定パネルを閉じる */
  CloseScoreSettings: 'close_score_settings',
  /** 点数設定パネルの固定表示を変更する */
  SetScoreSettingsPinned: 'set_score_settings_pinned',
  /** 最適編成パネルを開く */
  OpenUnitSimulator: 'open_unit_simulator',
  /** 最適編成パネルを閉じる */
  CloseUnitSimulator: 'close_unit_simulator',
  /** 最適編成パネルの固定表示を変更する */
  SetSimulatorPinned: 'set_simulator_pinned',
  /** 絞り込み・並び替えパネルを開く */
  OpenFilterSort: 'open_filter_sort',
  /** 絞り込み・並び替えパネルを閉じる */
  CloseFilterSort: 'close_filter_sort',
  /** 絞り込みパネルのタブを変更する */
  SetFilterSortTab: 'set_filter_sort_tab',
  /** カード一覧の操作モードを変更する */
  SetCardListMode: 'set_card_list_mode',
  /** 凸数編集モードを変更する */
  SetUncapEditMode: 'set_uncap_edit_mode',
  /** カード詳細を開く */
  ShowCard: 'show_card',
  /** カード詳細を閉じる */
  HideCard: 'hide_card',
  /** カード点数内訳を開く */
  ShowCardScore: 'show_card_score',
  /** カード点数内訳を閉じる */
  HideCardScore: 'hide_card_score',
  /** ユーザー定義サポートの新規入力フォームを開く */
  OpenUserSupportForm: 'open_user_support_form',
  /** ユーザー定義サポートの編集フォームを開く */
  EditUserSupportForm: 'edit_user_support_form',
  /** ユーザー定義サポート入力フォームを閉じる */
  CloseUserSupportForm: 'close_user_support_form',
  /** データ管理モーダルを開く */
  OpenDataManagement: 'open_data_management',
  /** データ管理モーダルを閉じる */
  CloseDataManagement: 'close_data_management',
  /** オプションモーダルを開く */
  OpenOptions: 'open_options',
  /** オプションモーダルを閉じる */
  CloseOptions: 'close_options',
} as const

/**
 * ヘルプのセクション識別子
 * ヘルプモーダル内の各セクションを識別するキー
 * セクションの開閉状態を区別する
 */
export const HelpSectionKey = {
  /** フィルター */
  Filter: 'filter',
  /** サポート一覧 */
  CardList: 'cardList',
  /** スコア */
  Score: 'score',
  /** カウント対象 */
  CountTarget: 'countTarget',
  /** 凸数 */
  Uncap: 'uncap',
  /** データ */
  Data: 'data',
  /** WebMCP */
  WebMcp: 'webMcp',
  /** PWA */
  Pwa: 'pwa',
  /** 最適編成 */
  UnitSimulator: 'unitSimulator',
  /** サポート追加 */
  UserSupport: 'userSupport',
} as const
export type HelpSectionKey = (typeof HelpSectionKey)[keyof typeof HelpSectionKey]

/**
 * 点数設定パネルのセクションキー
 * 各設定ブロック（プリセット・シナリオ・スケジュール等）を識別する
 */
export const ScoreSettingsSectionKey = {
  /** プリセット */
  Preset: 'preset',
  /** シナリオ/難易度 */
  Scenario: 'scenario',
  /** スケジュール */
  Schedule: 'schedule',
  /** カスタム授業設定 */
  CustomClass: 'customClass',
  /** パラメータボーナス */
  ParamBonus: 'paramBonus',
  /** アクション回数 */
  Actions: 'actions',
  /** オプション */
  Options: 'options',
} as const
export type ScoreSettingsSectionKey = (typeof ScoreSettingsSectionKey)[keyof typeof ScoreSettingsSectionKey]

/** スコア詳細モーダルのセクションキー */
export const ScoreDetailSectionKey = {
  /** 回数調整 */
  CountCustom: 'countCustom',
} as const
export type ScoreDetailSectionKey = (typeof ScoreDetailSectionKey)[keyof typeof ScoreDetailSectionKey]

/** ユーザーサポートフォームの折りたたみセクションキー */
export const UserFormSectionKey = {
  /** アビリティ */
  Abilities: 'abilities',
  /** イベント */
  Events: 'events',
  /** Pアイテム */
  PItem: 'pitem',
  /** スキルカード */
  SkillCard: 'skillcard',
} as const
export type UserFormSectionKey = (typeof UserFormSectionKey)[keyof typeof UserFormSectionKey]

/** フィルタ・ソートモーダルのタブ種別 */
export const FilterSortTab = {
  /** フィルタタブ */
  Filter: 'filter',
  /** ソートタブ */
  Sort: 'sort',
} as const
export type FilterSortTab = (typeof FilterSortTab)[keyof typeof FilterSortTab]

/**
 * 点数設定・最適編成の表示パネル種別
 * スマホのパネル切り替えと、表示中パネルを区別する
 */
export const SettingsPanelType = {
  /** 点数設定 */
  Score: 'score',
  /** 最適編成 */
  UnitSimulator: 'unitSimulator',
} as const
export type SettingsPanelType = (typeof SettingsPanelType)[keyof typeof SettingsPanelType]

/**
 * ヘッダー・下部ナビゲーションの主要操作キー
 * 表示場所ごとに並び順を変えても、同じ操作を参照できるようにする
 */
export const PrimaryNavigationKey = {
  /** 凸数設定 */
  Uncap: 'uncap',
  /** 最適編成 */
  Simulator: 'simulator',
  /** 点数設定 */
  ScoreSettings: 'scoreSettings',
} as const
export type PrimaryNavigationKey = (typeof PrimaryNavigationKey)[keyof typeof PrimaryNavigationKey]

/**
 * オプションモーダル内のセクションを区別するキー
 * 折りたたみ状態をセクションごとに管理する
 */
export const OptionsSectionKey = {
  /** アプリ全体の表示設定 */
  General: 'general',
  /** 最適編成設定 */
  UnitSimulator: 'unitSimulator',
  /** 点数設定 */
  Score: 'score',
} as const
export type OptionsSectionKey = (typeof OptionsSectionKey)[keyof typeof OptionsSectionKey]

/**
 * データ管理モーダルのセクションキー
 * 保存項目、ファイル、JSON文字列の開閉状態を識別する
 */
export const DataManagementSectionKey = {
  /** 保存項目の選択 */
  Selection: 'selection',
  /** JSONファイルによる入出力 */
  File: 'file',
  /** JSON文字列による入出力 */
  JsonText: 'jsonText',
} as const
export type DataManagementSectionKey = (typeof DataManagementSectionKey)[keyof typeof DataManagementSectionKey]

/** エクスポート日時を分解するときに扱う日時部品 */
export const ExportDatePartType = {
  /** 年 */
  Year: 'year',
  /** 月 */
  Month: 'month',
  /** 日 */
  Day: 'day',
  /** 時 */
  Hour: 'hour',
  /** 分 */
  Minute: 'minute',
  /** 秒 */
  Second: 'second',
} as const
export type ExportDatePartType = (typeof ExportDatePartType)[keyof typeof ExportDatePartType]

/** インポート時に配列要素単位で検証する保存フィールドのキー */
export const ImportArrayFieldKeyType = {
  CustomParamBonusRows: 'customParamBonusRows',
  HifExamRatios: 'hifExamRatios',
  Rarities: 'rarities',
  Types: 'types',
  Plans: 'plans',
  AbilityKeywords: 'abilityKeywords',
  EventFilters: 'eventFilters',
  Sources: 'sources',
  Uncaps: 'uncaps',
  CountCustom: 'countCustom',
  CardExclusionFilters: 'cardExclusionFilters',
  AllowedTypes: 'allowedTypes',
  LockedCards: 'lockedCards',
  SelectedCards: 'selectedCards',
  ExcludedCardNames: 'excludedCardNames',
  Members: 'members',
} as const
export type ImportArrayFieldKeyType = (typeof ImportArrayFieldKeyType)[keyof typeof ImportArrayFieldKeyType]

/**
 * データ管理の操作結果種別
 * 成功・失敗メッセージの表示色を決める
 */
export const DataManagementMessageType = {
  /** 操作成功 */
  Success: 'success',
  /** 一部補完・スキップを伴う操作 */
  Warning: 'warning',
  /** 操作失敗 */
  Error: 'error',
} as const
export type DataManagementMessageType = (typeof DataManagementMessageType)[keyof typeof DataManagementMessageType]

/** アイドルの共有識別子 */
export const IdolId = {
  /** 花海咲季 */
  Saki: 'saki',
  /** 月村手毬 */
  Temari: 'temari',
  /** 藤田ことね */
  Kotone: 'kotone',
  /** 雨夜燕 */
  Tsubame: 'tsubame',
  /** 有村麻央 */
  Mao: 'mao',
  /** 葛城リーリヤ */
  Lilja: 'lilja',
  /** 倉本千奈 */
  China: 'china',
  /** 紫雲清夏 */
  Sumika: 'sumika',
  /** 篠澤広 */
  Hiro: 'hiro',
  /** 十王星南 */
  Sena: 'sena',
  /** 秦谷美鈴 */
  Misuzu: 'misuzu',
  /** 花海佑芽 */
  Ume: 'ume',
  /** 姫崎莉波 */
  Rinami: 'rinami',
  /** 氷渡香名江 */
  Hiwatari: 'hiwatari',
} as const

export type IdolId = (typeof IdolId)[keyof typeof IdolId]

/** プロデュースアチーブメントの識別子 */
export const ProductionAchievementId = {
  /** Pポイント獲得数 */
  PPoints: 'p_points',
  /** アチーブメント獲得数 */
  AchievementsAcquired: 'achievements_acquired',
  /** スキルカード獲得数 */
  SkillCardsAcquired: 'skill_cards_acquired',
  /** Pアイテム獲得数 */
  PItemsAcquired: 'p_items_acquired',
  /** Pドリンク獲得数 */
  PDrinksAcquired: 'p_drinks_acquired',
  /** スキルカード獲得種類数 */
  SkillCardTypesAcquired: 'skill_card_types_acquired',
  /** Pアイテム獲得種類数 */
  PItemTypesAcquired: 'p_item_types_acquired',
  /** Pドリンク獲得種類数 */
  PDrinkTypesAcquired: 'p_drink_types_acquired',
  /** Voレッスン回数 */
  VocalLessons: 'vocal_lessons',
  /** Daレッスン回数 */
  DanceLessons: 'dance_lessons',
  /** Viレッスン回数 */
  VisualLessons: 'visual_lessons',
  /** 活動支給・差し入れ選択回数 */
  ActivitiesClaimed: 'activities_claimed',
  /** 授業/おでかけ回数 */
  ClassesAndOutings: 'classes_and_outings',
  /** スキルカード強化回数 */
  SkillCardsEnhanced: 'skill_cards_enhanced',
  /** 相談での交換回数 */
  ConsultExchanges: 'consult_exchanges',
  /** レッスンクリア回数 */
  LessonsCleared: 'lessons_cleared',
  /** SPレッスンクリア回数 */
  SpLessonsCleared: 'sp_lessons_cleared',
  /** 合計体力消費数 */
  StaminaSpent: 'stamina_spent',
  /** クリア時評価B以上 */
  RankB: 'rank_b',
  /** クリア時評価A以上 */
  RankA: 'rank_a',
  /** クリア時評価A+以上 */
  RankAPlus: 'rank_a_plus',
  /** クリア時評価S以上 */
  RankS: 'rank_s',
  /** クリア時評価S+以上 */
  RankSPlus: 'rank_s_plus',
  /** クリア時評価SS以上 */
  RankSs: 'rank_ss',
  /** クリア時評価SS+以上 */
  RankSsPlus: 'rank_ss_plus',
  /** クリア時評価SSS以上 */
  RankSss: 'rank_sss',
  /** クリア時評価SSS+以上 */
  RankSssPlus: 'rank_sss_plus',
  /** クリア時評価S4以上 */
  RankS4: 'rank_s4',
  /** クリア時評価S4+以上 */
  RankS4Plus: 'rank_s4_plus',
  /** True Endアチーブメント達成数 */
  TrueEndIdols: 'true_end_idols',
  /** H.I.Fボーナスパネルの進捗数 */
  HifBonusPanels: 'hif_bonus_panels',
  /** 『一番星』解放人数 */
  PrimaStellaIdols: 'prima_stella_idols',
  /** プロデュース回数 */
  Productions: 'productions',
} as const

export type ProductionAchievementId = (typeof ProductionAchievementId)[keyof typeof ProductionAchievementId]

/** アイドル別の達成条件の識別子 */
export const IdolAchievementMetric = {
  /** スキルカード使用回数 */
  SkillCardsUsed: 'skill_cards_used',
  /** レッスンクリア回数 */
  LessonsCleared: 'lessons_cleared',
  /** SPレッスンクリア回数 */
  SpLessonsCleared: 'sp_lessons_cleared',
  /** プロデュース回数 */
  Productions: 'productions',
  /** 最終試験合格回数 */
  FinalExamsPassed: 'final_exams_passed',
  /** ファン人数 */
  Fans: 'fans',
  /** プロデュース評価合計 */
  Evaluation: 'evaluation',
  /** スキルカード強化回数 */
  SkillCardsEnhanced: 'skill_cards_enhanced',
  /** 相談での交換回数 */
  ConsultExchanges: 'consult_exchanges',
  /** Pドリンク使用数 */
  DrinksUsed: 'drinks_used',
  /** 元気獲得数 */
  PowerGained: 'power_gained',
  /** 合計体力消費数 */
  StaminaSpent: 'stamina_spent',
  /** 特別指導回数 */
  SpecialTraining: 'special_training',
  /** ファン投票数 */
  FanVotes: 'fan_votes',
  /** 親愛度 */
  Affection: 'affection',
  /** ステータス */
  Status: 'status',
  /** 『初』マスター最終試験1位 */
  MasterFinalExam: 'master_final_exam',
  /** H.I.F最終試験合格回数 */
  HifFinalExams: 'hif_final_exams',
  /** 定期公演『初』True End */
  TrueEndHatsu: 'true_end_hatsu',
  /** N.I.A True End */
  TrueEndNia: 'true_end_nia',
  /** H.I.F True End */
  TrueEndHif: 'true_end_hif',
  /** 特訓段階1〜6 */
  SpecialTrainingStages1To6: 'special_training_stages_1_to_6',
  /** 特訓段階7 */
  SpecialTrainingStage7: 'special_training_stage_7',
  /** クリア時評価B以上 */
  RankB: 'rank_b',
  /** クリア時評価A以上 */
  RankA: 'rank_a',
  /** クリア時評価S以上 */
  RankS: 'rank_s',
  /** クリア時評価S+以上 */
  RankSPlus: 'rank_s_plus',
  /** クリア時評価SS以上 */
  RankSs: 'rank_ss',
  /** クリア時評価SS+以上 */
  RankSsPlus: 'rank_ss_plus',
  /** クリア時評価SSS以上 */
  RankSss: 'rank_sss',
  /** クリア時評価SSS+以上 */
  RankSssPlus: 'rank_sss_plus',
  /** クリア時評価S4以上 */
  RankS4: 'rank_s4',
  /** クリア時評価S4+以上 */
  RankS4Plus: 'rank_s4_plus',
  /** Pアイドルの所持種類数 */
  PIdolTypesOwned: 'p_idol_types_owned',
  /** 衣装の所持種類数 */
  CostumesOwned: 'costumes_owned',
  /** 髪型の所持種類数 */
  HairstylesOwned: 'hairstyles_owned',
  /** 楽曲の解放種類数 */
  MusicUnlocked: 'music_unlocked',
  /** Trueライブの視聴種類数 */
  TrueLivesViewed: 'true_lives_viewed',
  /** 写真の撮影数 */
  PhotosTaken: 'photos_taken',
  /** お仕事の累計時間 */
  WorkHours: 'work_hours',
  /** コンテストへの挑戦回数 */
  ContestAttempts: 'contest_attempts',
  /** プロデューサーランキング2000位以内の入賞シーズン数 */
  ProducerRankingTop2000Seasons: 'producer_ranking_top_2000_seasons',
} as const

export type IdolAchievementMetric = (typeof IdolAchievementMetric)[keyof typeof IdolAchievementMetric]

/** Pアイドルごとの達成項目の識別子 */
export const PIdolCardAchievementId = {
  /** 最終試験に合格 */
  FinalExamPassed: 'final_exam_passed',
  /** 特訓段階3にする */
  SpecialTraining3: 'special_training_3',
  /** クリア時評価A+以上 */
  EvaluationAPlus: 'evaluation_a_plus',
  /** 特訓段階4にする */
  SpecialTraining4: 'special_training_4',
  /** 特訓段階5にする */
  SpecialTraining5: 'special_training_5',
  /** 特訓段階6にする */
  SpecialTraining6: 'special_training_6',
} as const

export type PIdolCardAchievementId = (typeof PIdolCardAchievementId)[keyof typeof PIdolCardAchievementId]

/** プロデュース報酬を補正する試験結果の識別子 */
export const ProductionRunRewardAdjustmentId = {
  /** レギュラー：中間試験不合格 */
  RegularMidtermFailed: 'regular_midterm_failed',
  /** レギュラー：最終試験まで到達 */
  RegularFinalExam: 'regular_final_exam',
  /** プロ・マスター：試験不合格 */
  ProMasterFailed: 'pro_master_failed',
} as const

export type ProductionRunRewardAdjustmentId =
  (typeof ProductionRunRewardAdjustmentId)[keyof typeof ProductionRunRewardAdjustmentId]

/** その他の経験値を分類するセクションの識別子 */
export const OtherExperienceSectionId = {
  /** 初星課題・P課題 */
  InitialAndPTasks: 'initial_and_p_tasks',
  /** パネルミッション・N.I.A編 */
  Nia: 'nia',
  /** パネルミッション・STEP3編 */
  Step3: 'step3',
  /** パネルミッション・H.I.F応援編 */
  HifSupport: 'hif_support',
} as const

export type OtherExperienceSectionId = (typeof OtherExperienceSectionId)[keyof typeof OtherExperienceSectionId]

/** アチーブ計算機で切り替える入力カテゴリ */
export const CalculatorTab = {
  /** アイドル別のアチーブメント */
  Idol: 'idol',
  /** プロデュース全体のアチーブメント */
  Production: 'production',
  /** 課題・パネルミッション・アイドルへの道 */
  Other: 'other',
} as const

export type CalculatorTab = (typeof CalculatorTab)[keyof typeof CalculatorTab]

/** URLとは独立して切り替えるアプリ内ページ */
export const AppPage = {
  /** サポートカードの閲覧・編成 */
  SupportList: 'support_list',
  /** 画像からの凸数入力と変更内容の確認 */
  CardImport: 'card_import',
  /** アチーブメントと経験値の記録 */
  AchievementCalculator: 'achievement_calculator',
} as const

export type AppPage = (typeof AppPage)[keyof typeof AppPage]

/** スクショの取り込み画面と外部照会で共有する進行状況 */
export const CardImportPhase = {
  Choose: 'choose',
  Reading: 'reading',
  Review: 'review',
  Confirm: 'confirm',
  Done: 'done',
  Undone: 'undone',
} as const

export type CardImportPhase = (typeof CardImportPhase)[keyof typeof CardImportPhase]

/** 画像単位の失敗、認識処理の失敗、保存時の失敗を区別する */
export const CardImportError = {
  Image: 'image',
  Reader: 'reader',
  Storage: 'storage',
} as const

export type CardImportError = (typeof CardImportError)[keyof typeof CardImportError]

/** 外部から修正した行の状態 */
export const CardImportEditResult = {
  Changed: 'changed',
  Invalid: 'invalid',
  Stale: 'stale',
} as const

export type CardImportEditResult = (typeof CardImportEditResult)[keyof typeof CardImportEditResult]

/** 画像からの入力画面と外部照会で共有する確認区分 */
export const CardImportTab = {
  /** 既存の凸数と異なるカード */
  Changed: 'changed',
  /** カード名または凸数が未確定の枠 */
  Uncertain: 'uncertain',
  /** 既存の凸数と同じカード */
  Unchanged: 'unchanged',
  /** 名前が確定した枠に含まれないカード */
  Missing: 'missing',
} as const

export type CardImportTab = (typeof CardImportTab)[keyof typeof CardImportTab]
