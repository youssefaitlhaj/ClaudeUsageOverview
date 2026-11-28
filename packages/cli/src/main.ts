import { parseArgs } from 'node:util';
import { runLogin } from './commands/login.ts';
import { runStatus } from './commands/status.ts';
import { runSync } from './commands/sync.ts';

const HELP = `claude-usage — sync Claude Code usage stats (numbers only, never content)

Usage:
  claude-usage login --url <app URL>   Connect this Mac with a device token
  claude-usage sync [--full]           Send new usage (--full resends everything)
  claude-usage status                  Show connection and pending sessions`;

export async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: { url: { type: 'string' }, full: { type: 'boolean', default: false }, help: { type: 'boolean', short: 'h' } },
  });
  const cmd = positionals[0];
  try {
    if (cmd === 'login') await runLogin(values.url);
    else if (cmd === 'sync') {
      const r = await runSync({ full: values.full ?? false });
      console.log(`Synced ${r.sessions} sessions, ${r.events} events (${r.skipped} unchanged).`);
    } else if (cmd === 'status') await runStatus();
    else {
      console.log(HELP);
      return cmd && !values.help ? 1 : 0;
    }
    return 0;
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    return 1;
  }
}
