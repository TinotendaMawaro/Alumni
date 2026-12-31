// Copies the word pattern from src/utils/language.js into supabase/security.sql.
import { readFileSync, writeFileSync } from 'node:fs';
import { BLOCKED_PATTERN } from '../src/utils/language.js';

const file = new URL('../supabase/security.sql', import.meta.url);
const sql = readFileSync(file, 'utf8');
const next = sql.replace(/\$pattern\$[\s\S]*?\$pattern\$/, () => `$pattern$${BLOCKED_PATTERN}$pattern$`);
if (!sql.includes('$pattern$')) throw new Error('Pattern marker not found in security.sql');
writeFileSync(file, next);
console.log(next === sql ? 'security.sql is already up to date.' : 'security.sql updated.');
