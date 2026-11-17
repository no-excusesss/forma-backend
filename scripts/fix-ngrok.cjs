// The ngrok npm package's Windows shim does not resolve its adjacent executable.
// Keep both `npx ngrok ...` and `npm run tunnel` working after a fresh install.
const fs = require('node:fs');
const path = require('node:path');

if (process.platform === 'win32') {
  const shim = path.join(
    __dirname,
    '..',
    'node_modules',
    'ngrok',
    'bin',
    'ngrok.cmd',
  );
  if (fs.existsSync(shim)) {
    fs.writeFileSync(shim, '@"%~dp0ngrok.exe" %*\r\n');
  }
}
