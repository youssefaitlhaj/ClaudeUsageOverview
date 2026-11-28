import { ImageResponse } from 'next/og';

// Original mark: clay square with three ascending ivory bars. Rendered to PNG on demand.
const SIZES: Record<string, { size: number; pad: number; radius: number }> = {
  '192': { size: 192, pad: 0, radius: 42 },
  '512': { size: 512, pad: 0, radius: 112 },
  maskable: { size: 512, pad: 0, radius: 0 },
  apple: { size: 180, pad: 0, radius: 0 },
};

export async function GET(_req: Request, ctx: RouteContext<'/icons/[name]'>) {
  const spec = SIZES[(await ctx.params).name];
  if (!spec) return new Response('Not found', { status: 404 });
  const s = spec.size;
  const bar = s * 0.12;
  const gap = s * 0.06;
  const heights = [0.22, 0.34, 0.48];
  return new ImageResponse(
    (
      <div style={{ width: s, height: s, background: '#c15f3c', borderRadius: spec.radius, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', paddingBottom: s * 0.26, gap }}>
        {heights.map((h) => (
          <div key={h} style={{ width: bar, height: s * h, background: '#f5f4ee', borderRadius: bar * 0.3 }} />
        ))}
      </div>
    ),
    { width: s, height: s, headers: { 'cache-control': 'public, max-age=86400' } },
  );
}
