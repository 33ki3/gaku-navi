/** CP-SATの固定条件とランダム条件で、必須チェックを止める結果を区別する */
import { CpSatStatus, OptimizerCaseKind } from './enums'

/** ランダムケースの不一致・未証明は記録するが、必須チェックを止めない */
export function isNonBlockingRandomizedResult(kind: OptimizerCaseKind, status: CpSatStatus): boolean {
  return kind === OptimizerCaseKind.Randomized && (status === CpSatStatus.NonOptimal || status === CpSatStatus.Unknown)
}
