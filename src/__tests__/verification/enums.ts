/** CP-SATの検証入力と結果をテスト間で共有する識別子 */

/** CP-SATに渡す候補IDの先頭で、同名カードの利用可能な枠を区別する */
export const CandidateMode = {
  /** 所持凸で通常枠にだけ使う */
  Normal: 'normal',
  /** 4凸でレンタル枠にだけ使う */
  Rental: 'rental',
  /** 同じ採点結果を通常・レンタルの両枠で共有する */
  Shared: 'shared',
} as const
export type CandidateMode = (typeof CandidateMode)[keyof typeof CandidateMode]

/** 編成検証で使用する所持状況と設定の決め方 */
export const OptimizerCaseKind = {
  /** 全カードを4凸に固定して比較する */
  AllFourControl: 'all_four_control',
  /** 同じシードで所持状況や点数設定を再現する */
  Randomized: 'randomized',
} as const
export type OptimizerCaseKind = (typeof OptimizerCaseKind)[keyof typeof OptimizerCaseKind]

/** Pythonの検証結果と、検証を呼び出す側の実行状態 */
export const CpSatStatus = {
  /** アプリの編成が最適と証明された */
  Optimal: 'optimal',
  /** アプリの編成を上回る得点が見つかった */
  NonOptimal: 'non_optimal',
  /** 時間や探索量の制限内で最適性を証明できなかった */
  Unknown: 'unknown',
  /** 検証要求の形式が不正 */
  InvalidInput: 'invalid_input',
  /** 比較対象の編成が制約を満たさない */
  InvalidCandidate: 'invalid_candidate',
  /** アプリと検証側で同じ編成の点数が異なる */
  ScoreMismatch: 'score_mismatch',
  /** CP-SATのモデルが不正 */
  ModelInvalid: 'model_invalid',
  /** 制約を満たす編成がない */
  NoLegalLineup: 'no_legal_lineup',
  /** ソルバーが想定外の状態で終了した */
  SolverError: 'solver_error',
  /** 候補の確認だけを行い、ソルバーは実行しない */
  Preview: 'preview',
  /** 検証処理の例外で結果を取得できなかった */
  Error: 'error',
} as const
export type CpSatStatus = (typeof CpSatStatus)[keyof typeof CpSatStatus]
