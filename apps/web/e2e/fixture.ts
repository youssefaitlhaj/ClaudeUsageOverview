// Test-only values for the e2e run (fresh embedded database each run).
export const E2E_PASSWORD = 'e2e-owner-password-123';

const ts = new Date(Date.now() - 60 * 60_000).toISOString();
export const payload = {
  machineId: '7d9f2a52-4f6b-4c8e-9a43-0b6b3f7c1e11',
  machineName: 'e2e-mac',
  sessions: [{
    id: 'e2e-session', projectRoot: '/Users/e2e/Projects/Sample', gitBranch: 'main', startedAt: ts, endedAt: ts, activeSeconds: 900, claudeSeconds: 600,
    events: [{ id: 'e2e-msg', ts, model: 'claude-opus-5-5', speed: 'standard', isSidechain: false, input: 1_000_000, output: 0, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0 }],
  }],
};
