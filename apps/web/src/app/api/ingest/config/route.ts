import { getDb } from '@/db/client';
import { handleIngestConfig } from '@/lib/ingest';

export async function GET(req: Request) {
  return handleIngestConfig(await getDb(), req);
}
