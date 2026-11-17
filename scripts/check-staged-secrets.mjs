import 'dotenv/config';
import { execFileSync } from 'node:child_process';
const paths = execFileSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACMR'], { encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean);
const keys = ['DATABASE_URL', 'DIRECT_URL', 'BETTER_AUTH_SECRET', 'BETTER_AUTH_API_KEY', 'PAYSTACK_SECRET_KEY', 'PAYSTACK_WEBHOOK_SECRET'];
let failed = false;
for (const path of paths) {
  if (/(^|\/)\.env($|\.)/.test(path) && !path.endsWith('.env.example')) {
    console.error(`Private environment file staged: ${path}`); failed = true;
  }
  const content = execFileSync('git', ['show', `:${path}`], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
  for (const key of keys) {
    const value = process.env[key];
    if (value && value.length >= 12 && content.includes(value)) {
      console.error(`Configured ${key} value found in staged file: ${path}`); failed = true;
    }
  }
}
if (failed) process.exitCode = 1;
else console.log(`Checked ${paths.length} staged files: no configured secret values or private environment files found.`);
