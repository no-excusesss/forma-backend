import 'dotenv/config';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';

const connectionString = process.env.DIRECT_URL;
if (!connectionString) {
  throw new Error('Set DIRECT_URL in .env before opening TablePlus.');
}

const connection = new URL(connectionString);
if (!['postgres:', 'postgresql:'].includes(connection.protocol)) {
  throw new Error('DIRECT_URL must be a PostgreSQL connection URL.');
}
connection.protocol = 'postgresql:';
connection.searchParams.set('sslmode', 'require');
connection.searchParams.set('name', 'NestJS Backend');

let command;
let args;
if (process.platform === 'win32') {
  const candidates = [
    process.env.TABLEPLUS_PATH,
    join(
      process.env.ProgramFiles ?? 'C:\\Program Files',
      'TablePlus',
      'TablePlus.exe',
    ),
    join(
      process.env.LOCALAPPDATA ?? '',
      'Programs',
      'TablePlus',
      'TablePlus.exe',
    ),
    join(process.env.LOCALAPPDATA ?? '', 'TablePlus', 'TablePlus.exe'),
  ].filter(Boolean);
  command = candidates.find((candidate) => existsSync(candidate));
  if (!command) {
    throw new Error(
      'TablePlus was not found. Install it or set TABLEPLUS_PATH.',
    );
  }
  args = [connection.toString()];
} else if (process.platform === 'darwin') {
  command = 'open';
  args = ['-a', 'TablePlus', connection.toString()];
} else {
  command = 'tableplus';
  args = [connection.toString()];
}

// Keep the URL (and its password) out of console output and shell interpolation.
const child = spawn(command, args, {
  shell: false,
  detached: true,
  stdio: 'ignore',
  windowsHide: true,
});
child.once('error', () => {
  console.error(
    'Could not open TablePlus. Check the installation and TABLEPLUS_PATH.',
  );
  process.exitCode = 1;
});
child.once('spawn', () => {
  child.unref();
  console.log(
    'Opened TablePlus for NestJS Backend using DIRECT_URL with SSL required.',
  );
  console.log('Review the connection, then save it as NestJS Backend.');
});
