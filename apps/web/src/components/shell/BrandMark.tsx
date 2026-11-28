/** Original mark: clay rounded square with three ascending ivory bars. */
export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <span className="brand-mark" style={{ width: size, height: size, borderRadius: size * 0.28 }} aria-hidden="true">
      <svg width={size * 0.56} height={size * 0.56} viewBox="0 0 16 16">
        <rect x="2" y="9" width="3" height="5" rx="1" />
        <rect x="6.5" y="6" width="3" height="8" rx="1" />
        <rect x="11" y="2" width="3" height="12" rx="1" />
      </svg>
    </span>
  );
}
