import Link from 'next/link';
import { BrandMark } from '@/components/shell/BrandMark';
import { LastSynced } from '@/components/shell/LastSynced';
import { Nav } from '@/components/shell/Nav';
import { OfflineBanner } from '@/components/pwa/OfflineBanner';
import { Tooltip } from '@/components/ui/Tooltip';
import { getDb } from '@/db/client';
import { requireOwner } from '@/lib/auth';
import { getLastSync } from '@/lib/stats/queries';

export default async function AppLayout({ children }: LayoutProps<'/'>) {
  await requireOwner();
  const lastSync = await getLastSync(await getDb());
  return (
    <>
      <aside className="side">
        <Link className="brand" href="/">
          <BrandMark />
          Usage Overview
        </Link>
        <Nav variant="side" />
        <div className="side-foot">
          <LastSynced at={lastSync} />
        </div>
      </aside>
      <main className="main">
        <div className="wrap">
          <div className="mobile-sync"><LastSynced at={lastSync} /></div>
          {children}
        </div>
      </main>
      <Nav variant="tabs" />
      <Tooltip />
      <OfflineBanner renderedAt={new Date().toISOString()} />
    </>
  );
}
