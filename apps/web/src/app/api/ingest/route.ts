import { getDb } from '@/db/client';
import { handleIngest } from '@/lib/ingest';

export async function POST(req: Request) {
  return handleIngest(await getDb(), req);
}
