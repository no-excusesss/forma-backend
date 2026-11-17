import 'dotenv/config';

// Report setting names only. Never print connection strings, passwords or keys.
const errors = [];
function databaseUrl(name, required) {
  const value = process.env[name]?.trim();
  if (!value) {
    if (required) errors.push(`${name} is missing or blank.`);
    return;
  }
  try {
    const url = new URL(value);
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || !url.pathname.slice(1)) throw new Error();
  } catch {
    errors.push(`${name} must be a complete PostgreSQL connection URL, without surrounding quotes.`);
  }
}
databaseUrl('DATABASE_URL', true);
databaseUrl('DIRECT_URL', false);
if ((process.env.BETTER_AUTH_SECRET?.trim().length ?? 0) < 32)
  errors.push('BETTER_AUTH_SECRET is missing or shorter than 32 characters.');

if (errors.length) {
  console.error('Render startup configuration needs attention:');
  for (const error of errors) console.error(`- ${error}`);
  console.error('Open the forma-backend service → Environment, add the missing settings, then choose Save and deploy.');
  console.error('Use the private .env.render import file prepared on your computer. Never post secret values in logs or chat.');
  process.exitCode = 1;
} else {
  console.log('Required backend settings are present. Starting database migrations.');
}
