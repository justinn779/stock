interface Props {
  width?: string | number;
  height?: string | number;
  className?: string;
}

/** 首次載入時取代「尚無資料」文字用的骨架方塊。 */
export function Skeleton({ width = '100%', height = 14, className }: Props) {
  return <span className={`skeleton ${className ?? ''}`} style={{ width, height }} aria-hidden="true" />;
}

export function SkeletonLines({ count = 3 }: { count?: number }) {
  return (
    <div className="skeleton-lines">
      {Array.from({ length: count }).map((_, i) => (
        <Skeleton key={i} width={i === count - 1 ? '60%' : '100%'} />
      ))}
    </div>
  );
}

export function SkeletonGrid({ count = 6 }: { count?: number }) {
  return (
    <div className="chip-grid">
      {Array.from({ length: count }).map((_, i) => (
        <div className="chip-row-item" key={i}>
          <Skeleton width="50%" height={11} />
          <Skeleton width="70%" height={16} />
        </div>
      ))}
    </div>
  );
}
