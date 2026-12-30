/** 同じスクショの各枠で縮小画像を共有し、原寸の画像を行ごとにデコードしない */
import type { CardRegion, Screenshot } from '../../types/cardRecognition'

interface CardPreviewProps {
  source: Screenshot
  region: CardRegion
}

/**
 * 元の縦横比を保ち、指定された1枠の絵柄と凸マークを表示する
 *
 * @param props 共有する縮小画像と解析時のカード枠
 * @returns 親要素の幅に合わせたカード画像
 */
export function CardPreview({ source, region }: CardPreviewProps) {
  // 検出枠を基準にした割合で画像を配置し、確認画面と一覧のどちらでも同じ範囲を見せる
  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-md bg-slate-100">
      <img
        alt=""
        src={source.url}
        loading="lazy"
        draggable={false}
        className="absolute max-w-none"
        style={{
          left: (-region.x / region.width) * 100 + '%',
          top: (-region.y / region.height) * 100 + '%',
          width: (source.width / region.width) * 100 + '%',
          height: (source.height / region.height) * 100 + '%',
        }}
      />
    </div>
  )
}
