//! TypeScriptの `ActionIdType` とRustの採点処理でアクションIDを共有する

// 列挙子と通信上の文字列を同じ場所に置き、検証時だけ全項目の一覧を作る
macro_rules! define_action_ids {
    ($($id:ident => $key:literal),+ $(,)?) => {
        #[allow(dead_code)]
        #[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
        pub(crate) enum ActionId {
            $($id),+
        }

        impl ActionId {
            #[cfg(test)]
            pub(crate) const ALL: &'static [Self] = &[$(Self::$id),+];

            pub(crate) const fn as_str(self) -> &'static str {
                match self {
                    $(Self::$id => $key),+
                }
            }
        }
    };
}

define_action_ids! {
    // レッスンと授業で得るアクション
    Lesson => "lesson",
    LessonVo => "lesson_vo",
    LessonDa => "lesson_da",
    LessonVi => "lesson_vi",
    NormalLesson => "normal_lesson",
    NormalLessonVo => "normal_lesson_vo",
    NormalLessonDa => "normal_lesson_da",
    NormalLessonVi => "normal_lesson_vi",
    ClassWork => "class_work",
    // スキルカードの強化・削除・獲得
    SkillEnhance => "skill_enhance",
    MSkillEnhance => "m_skill_enhance",
    ASkillEnhance => "a_skill_enhance",
    TSkillEnhance => "t_skill_enhance",
    Delete => "delete",
    MSkillDelete => "m_skill_delete",
    ASkillDelete => "a_skill_delete",
    // カード変化と、スキルカード以外の獲得
    Change => "change",
    BasicCardChange => "basic_card_change",
    SkillAcquire => "skill_acquire",
    SenseSkillAcquire => "sense_skill_acquire",
    LogicSkillAcquire => "logic_skill_acquire",
    AnomalySkillAcquire => "anomaly_skill_acquire",
    MSkillAcquire => "m_skill_acquire",
    ASkillAcquire => "a_skill_acquire",
    ConsultSkillCardAcquire => "consult_skill_card_acquire",
    VitalityCardAcquire => "vitality_card_acquire",
    VitalityCardAcquire8 => "vitality_card_acquire_8",
    GoodConditionCardAcquire => "good_condition_card_acquire",
    GoodConditionCardAcquire8 => "good_condition_card_acquire_8",
    ConcentrationCardAcquire => "concentration_card_acquire",
    ConcentrationCardAcquire8 => "concentration_card_acquire_8",
    GoodImpressionCardAcquire => "good_impression_card_acquire",
    GoodImpressionCardAcquire8 => "good_impression_card_acquire_8",
    MotivationCardAcquire => "motivation_card_acquire",
    MotivationCardAcquire8 => "motivation_card_acquire_8",
    ReserveCardAcquire => "reserve_card_acquire",
    ReserveCardAcquire8 => "reserve_card_acquire_8",
    AggressiveCardAcquire => "aggressive_card_acquire",
    AggressiveCardAcquire8 => "aggressive_card_acquire_8",
    FullPowerCardAcquire => "full_power_card_acquire",
    FullPowerCardAcquire8 => "full_power_card_acquire_8",
    SsrCardAcquire => "ssr_card_acquire",
    DrowsyAcquire => "drowsy_acquire",
    // 試験、活動、外出・相談で得るアクション
    ExamEnd => "exam_end",
    Exam15 => "exam_15",
    ActivitySupplyGift => "activity_supply_gift",
    Outing => "outing",
    Consult => "consult",
    PDrinkAcquire => "p_drink_acquire",
    PDrinkExchange => "p_drink_exchange",
    Rest => "rest",
    Customize => "customize",
    // Pアイテム獲得とSPレッスン
    PItemAcquire => "p_item_acquire",
    ExamPItemAcquire => "exam_p_item_acquire",
    SpLesson => "sp_lesson",
    SpLessonVo => "sp_lesson_vo",
    SpLessonDa => "sp_lesson_da",
    SpLessonVi => "sp_lesson_vi",
    SpLesson20 => "sp_lesson_20",
    SpecialTraining => "special_training",
    TroubleDelete => "trouble_delete",
    // 対応するアクションがない能力を表す
    Nothing => "nothing",
}

#[cfg(test)]
mod tests {
    use super::ActionId;
    use std::collections::BTreeSet;

    const TYPESCRIPT_SOURCE: &str = include_str!("../../../src/types/enums.ts");

    #[test]
    fn action_ids_match_typescript_definition() {
        // TypeScriptの定数オブジェクトから文字列値だけを抽出し、Rust側と集合で比較する
        let declaration = TYPESCRIPT_SOURCE
            .split_once("export const ActionIdType = {")
            .expect("TypeScriptのActionIdType定義が見つからない")
            .1;
        let body = declaration
            .split_once("} as const")
            .expect("TypeScriptのActionIdType定義が閉じられていない")
            .0;
        let typescript_values = body
            .lines()
            .filter_map(|line| {
                let (name, value) = line.trim().split_once(": ")?;
                if name.is_empty()
                    || !name
                        .chars()
                        .all(|character| character.is_ascii_alphanumeric() || character == '_')
                {
                    return None;
                }
                value
                    .trim_end_matches(',')
                    .strip_prefix('\'')?
                    .strip_suffix('\'')
            })
            .collect::<Vec<_>>();
        let rust_values = ActionId::ALL
            .iter()
            .map(|action_id| action_id.as_str())
            .collect::<Vec<_>>();
        let typescript_set = typescript_values.iter().copied().collect::<BTreeSet<_>>();
        let rust_set = rust_values.iter().copied().collect::<BTreeSet<_>>();

        assert_eq!(
            typescript_values.len(),
            typescript_set.len(),
            "TypeScript側に重複IDがある"
        );
        assert_eq!(rust_values.len(), rust_set.len(), "Rust側に重複IDがある");
        assert_eq!(
            rust_set, typescript_set,
            "RustのActionIdとTypeScriptのActionIdTypeが一致しない"
        );
    }
}
