// Cross-platform Gradle wrapper entry point; no global Gradle install required.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const task = process.argv[2];
if (task !== 'assembleDebug' && task !== 'bundleRelease') {
  throw new Error('Use assembleDebug or bundleRelease');
}
const android = fileURLToPath(new URL('../android/', import.meta.url));
const windows = process.platform === 'win32';
const result = spawnSync(windows ? 'gradlew.bat' : './gradlew', [task, '--no-daemon'], {
  cwd: android,
  stdio: 'inherit',
  shell: windows,
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
