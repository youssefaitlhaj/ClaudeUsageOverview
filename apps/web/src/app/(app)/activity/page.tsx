import type { Metadata } from 'next';
import { HourWeekdayGrid } from '@/components/activity/HourWeekdayGrid';
import { YearHeatmap } from '@/components/activity/YearHeatmap';
import { Card, PageHead, StatCard } from '@/components/ui/Card';
import { pageContext } from '@/lib/context';
import { getActivity } from '@/lib/stats/queries';

export const metadata: Metadata = { title: 'Activity' };
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export default async function ActivityPage() {
  const { db, tz } = await pageContext();
  const a = await getActivity(db, tz);
  const byDay = a.hourWeekday.map((r) => r.reduce((s, v) => s + v, 0));
  const byHour = Array.from({ length: 24 }, (_, h) => a.hourWeekday.reduce((s, r) => s + r[h]!, 0));
  const any = byDay.some((v) => v > 0);
  const busiestDay = DAY_NAMES[byDay.indexOf(Math.max(...byDay))]!;
  const busiestHour = byHour.indexOf(Math.max(...byHour));

  return (
    <>
      <PageHead title="When you work with Claude" sub={`Times are in ${tz}.`} />
      <div className="kpis">
        <StatCard label="Current streak" value={`${a.streaks.current} day${a.streaks.current === 1 ? '' : 's'}`} hint={a.streaks.current ? 'Counts today or yesterday' : 'Starts with your next session'} />
        <StatCard label="Longest streak" value={`${a.streaks.longest} day${a.streaks.longest === 1 ? '' : 's'}`} hint={`${a.activeDays} active days in total`} />
        <StatCard label="Busiest day" value={any ? busiestDay : '—'} hint="by tokens, all time" />
        <StatCard label="Busiest hour" value={any ? `${String(busiestHour).padStart(2, '0')}:00` : '—'} hint="by tokens, all time" />
      </div>
      <Card title="Last 12 months" action={<span className="small muted">API-equivalent cost per day</span>}>
        <YearHeatmap days={a.days} />
      </Card>
      <Card title="Hour of day and weekday" action={<span className="small muted">tokens, all time</span>}>
        <HourWeekdayGrid grid={a.hourWeekday} />
      </Card>
    </>
  );
}
