const { spawn } = require('child_process');
const path = require('path');

const env = { ...process.env };
delete env.ANDROID_PREFS_ROOT;

const boothDir = path.resolve(__dirname, '..');
const cliPath = require.resolve('react-native/cli.js', { paths: [boothDir] });

const child = spawn(process.execPath, [cliPath, 'run-android', ...process.argv.slice(2)], {
  cwd: boothDir,
  env,
  stdio: 'inherit',
});

child.on('exit', (code) => {
  process.exit(code || 0);
});
