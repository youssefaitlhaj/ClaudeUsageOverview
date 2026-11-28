import { homedir } from 'node:os';
import { join } from 'node:path';

// Functions, not constants, so the env overrides (used by tests) are read at call time.
export const claudeProjectsDir = () => process.env.CLAUDE_USAGE_PROJECTS_DIR ?? join(homedir(), '.claude', 'projects');
export const configDir = () => process.env.CLAUDE_USAGE_CONFIG_DIR ?? join(homedir(), '.config', 'claude-usage');
export const claudeSettingsPath = () => process.env.CLAUDE_USAGE_SETTINGS_PATH ?? join(homedir(), '.claude', 'settings.json');
