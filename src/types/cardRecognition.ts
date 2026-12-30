/** 端末内のスクリーンショット解析で共有する入力と候補。保存用の所持データと分ける */
import type {
  CardImportEditResult,
  CardImportError,
  CardImportPhase,
  CardImportTab,
  CardType,
  RarityType,
  UncapType,
} from './enums'

/** 自作カードを除いたマスターの照合に使う項目 */
export interface RecognitionCard {
  name: string
  rarity: RarityType
  type: CardType
}

/** 未所持は画像から推定できない。判定と手入力の対象は0〜4凸のみ */
export type OwnedUncap = Exclude<UncapType, typeof UncapType.NotOwned>

/** 解析キャンバスの左上を原点としたピクセル範囲 */
export interface CardRegion {
  x: number
  y: number
  width: number
  height: number
}

/** 画像の照合結果と確認中の行で共有する候補 */
interface CardCandidates {
  /** 似ている順のカード名。先頭も本人の確認対象 */
  candidates: string[]
  /** マークが確実に読めたときの凸数。未所持の推測には使わない */
  uncap: OwnedUncap | null
}

export interface CardReading extends CardCandidates {
  region: CardRegion
  /** 絵柄の一致度と次点との差が両方しきい値を満たしたか */
  matched: boolean
}

export interface RecognitionInit {
  cards: RecognitionCard[]
  hash: number
}

/** 選択した画像の参照はまとめて渡し、解析結果は1枚ずつ受け取る。マスターは初回だけ */
export interface RecognitionRequest {
  files: File[]
  init?: RecognitionInit
}

/** 正常終了は候補付き、画像をデコードできない場合はnull。特徴表の異常は処理全体を中断する */
export type RecognitionResult = {
  width: number
  height: number
  rows: CardReading[]
  thumbnail: Blob
} | null

/** 縮小画像の参照は取り込み画面を離れるか、画像を取り消すまでだけ保持する */
export interface Screenshot {
  url: string
  width: number
  height: number
  /** 認識した時点で所持一覧らしい枠が見つからなかった画像 */
  suspect: boolean
}

/** 未検出からの手入力にはプレビューがない。元の画像に紐づく枠とは区別する */
export interface ReviewRow extends CardCandidates {
  preview?: { source: Screenshot; region: CardRegion }
  name: string
  selected: boolean
  edited: boolean
  /** 未検出のうち、所持中で個別に未所持にできる行 */
  canMarkMissing?: boolean
  /** 要確認の候補にもある未検出カード。一括選択や一括解除の対象から除く */
  pendingCandidate?: boolean
  /** 同じカードで別々の凸数を読んだときの比較用の枠 */
  conflict?: ReviewRow[]
}

/** JSON保存に使う既存形式。未設定のカードにはキーがない */
export type CardUncaps = Record<string, UncapType>

/** 未設定キーの有無も取り消せるよう、変更したカードだけ元の値を保持する */
export interface UncapChange {
  name: string
  before: UncapType | undefined
  after: UncapType
}

/** 読み取った枠に対する修正。画像の選択や所持データの保存は含めない */
export interface CardImportEdit {
  /** 読み取り結果を取得した時点の行を指定する */
  rowId: number
  /** 指定がなければ確定済みの名前を使う */
  cardName?: string
  /** 指定がなければ読み取った凸数を使う */
  uncap?: OwnedUncap
}

/** 取り込み画面を開いている間だけ公開する概要 */
export interface CardImportSummary {
  /** 画像選択、読み取り、候補確認、最終確認、反映、取り消しの進行状況 */
  phase: CardImportPhase
  /** 読み込み済みの画像数 */
  images: number
  /** 一覧以外の可能性がある画像番号。画面と同じ1始まり */
  warnings: number[]
  /** 選択中の区分。結果がないときは未指定 */
  tab?: CardImportTab
  /** 確認区分ごとの合計 */
  counts: Record<CardImportTab, number>
  /** 反映する、または反映した変更数 */
  selected: number
  /** 追加中の画像の処理状況 */
  progress?: { done: number; total: number }
  /** エラーの種類だけを返し、画像や端末の情報を含めない */
  error?: CardImportError
}

/** 画像や端末の情報を含まない確認用の1行 */
export interface CardImportItem {
  /** 並び替わっても別の行を指さない一時ID */
  rowId: number
  /** 未確定のカード名はnull */
  name: string | null
  /** 現在の凸数。カード名が不明ならnull */
  before: UncapType | null
  /** 確認中の凸数。未確定はnull、未検出のカードを未所持に指定した場合は-1 */
  after: UncapType | null
  /** 最終確認に含めるか */
  selected: boolean
  /** 未検出のうち、要確認の候補にもなっている場合だけ返す */
  pendingCandidate?: boolean
  /** 要確認の枠に限って返す修正候補 */
  candidates?: string[]
  /** 同じカードで異なる凸数が出たときの値 */
  conflict?: (OwnedUncap | null)[]
}

export interface CardImportAccess {
  /** 取得済みの行だけ修正し、確認後や読み取り中は変更を受け付けない */
  edit: (input: CardImportEdit) => CardImportEditResult
  /** 指定した区分からページ内のカード名・凸数・修正候補だけを返す */
  list: (tab: CardImportTab, offset: number, limit: number) => CardImportItem[]
}

/** 取り込み画面だけの操作。選択したファイルや画像URLを画面の外に渡さない */
export interface CardImportSession extends CardImportAccess {
  summary: CardImportSummary
}
