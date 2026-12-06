// One command for the release files: the web build, the signed Android APK and
// the Windows installer, collected in release/ with their SHA-256 sums. It does
// not change version numbers, tag, push or upload anything.
//
//   npm run release                    APK and installer
//   npm run release -- --android       only the APK
//   npm run release -- --desktop       only the installer
//   npm run release -- --offline       pass --offline to Gradle
//
// The APK needs Java 21 (JAVA_HOME) and android/keystore.properties. Set GRADLE
// to a Gradle executable to use it instead of the project's wrapper.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const args = new Set(process.argv.slice(2));
const onlyAndroid = args.has('--android');
const onlyDesktop = args.has('--desktop');
const android = !onlyDesktop;
const desktop = !onlyAndroid && process.platform === 'win32';
const windows = process.platform === 'win32';
const out = join(root, 'release');

const fail = (message) => {
  console.error(`\n发版打包停止：${message}`);
  process.exit(1);
};
const step = (title) => console.log(`\n== ${title}`);
/** .bat/.cmd files (npm, npx, gradlew, apksigner) need a shell on Windows, given one quoted command line. */
function spawn(command, commandArgs, options) {
  if (!options.shell) return spawnSync(command, commandArgs, options);
  const line = [command, ...commandArgs].map((value) => (/[\s&()^]/.test(value) ? `"${value}"` : value)).join(' ');
  return spawnSync(line, options);
}
/** Runs a command, streaming its output; stops the script if it fails. */
function run(command, commandArgs, options = {}) {
  const shown = [command, ...commandArgs].join(' ');
  console.log(`> ${shown}`);
  const result = spawn(command, commandArgs, { cwd: root, stdio: 'inherit', shell: windows, ...options });
  if (result.status !== 0) fail(`${shown} 失败（退出码 ${result.status ?? result.signal}）`);
}
function capture(command, commandArgs, options = {}) {
  return spawn(command, commandArgs, { cwd: root, encoding: 'utf8', ...options });
}
const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
const megabytes = (file) => `${(statSync(file).size / 1024 / 1024).toFixed(1)} MB`;

// ---- versions: both builds must say the same thing; this script never edits them
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const gradleFile = readFileSync(join(root, 'android/app/build.gradle'), 'utf8');
const versionName = /versionName\s+"([^"]+)"/.exec(gradleFile)?.[1];
const versionCode = /versionCode\s+(\d+)/.exec(gradleFile)?.[1];
console.log(`版本 ${version}（安卓 versionName ${versionName}，versionCode ${versionCode}）`);
if (android && versionName !== version) {
  fail(`package.json 是 ${version}，android/app/build.gradle 的 versionName 是 ${versionName}。请先把两处改成同一个版本（versionCode 也要加一）。`);
}
if (android) {
  if (!existsSync(join(root, 'android/keystore.properties'))) fail('缺少 android/keystore.properties，无法给 APK 签名（见 README 的 Android 构建）。');
  if (!process.env.JAVA_HOME) fail('请设置 JAVA_HOME 指向 Java 21。');
}

// ---- web build, shared by both
step('构建网页');
run('npm', ['run', 'build']);

if (android) {
  step('同步到安卓工程');
  const gitStatus = () => capture('git', ['status', '--porcelain', '--', 'android']).stdout ?? '';
  const before = new Set(gitStatus().split('\n').filter(Boolean));
  run('npx', ['cap', 'sync', 'android']);
  // cap sync rewrites a few generated Gradle files; undo changes that are only line endings.
  for (const line of gitStatus().split('\n').filter(Boolean)) {
    if (before.has(line) || !line.startsWith(' M ')) continue;
    const file = line.slice(3);
    const same = capture('git', ['diff', '--quiet', '--ignore-cr-at-eol', '--ignore-space-at-eol', '--', file]).status === 0;
    if (same) capture('git', ['checkout', '--', file]);
  }

  step('构建签名的 release APK');
  const gradle = process.env.GRADLE || (windows ? join(root, 'android', 'gradlew.bat') : './gradlew');
  run(gradle, ['assembleRelease', ...(args.has('--offline') ? ['--offline'] : [])], { cwd: join(root, 'android') });
  const apkDir = join(root, 'android/app/build/outputs/apk/release');
  const apk = join(apkDir, 'app-release.apk');
  if (!existsSync(apk)) fail(`没有找到已签名的 ${apk}（${existsSync(apkDir) ? readdirSync(apkDir).join('、') : '目录不存在'}）。`);

  // Check the signature with apksigner from the newest build-tools, if there are any.
  const localProps = existsSync(join(root, 'android/local.properties'))
    ? /^sdk\.dir=(.*)$/m.exec(readFileSync(join(root, 'android/local.properties'), 'utf8'))?.[1]?.replace(/\\(.)/g, '$1')
    : undefined;
  const sdk = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, localProps].find((dir) => dir && existsSync(dir));
  const tools = sdk && existsSync(join(sdk, 'build-tools'))
    ? readdirSync(join(sdk, 'build-tools')).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).reverse()
      .map((v) => join(sdk, 'build-tools', v, windows ? 'apksigner.bat' : 'apksigner')).find(existsSync)
    : undefined;
  if (tools) {
    const verify = capture(tools, ['verify', '--print-certs', apk], { shell: windows });
    if (verify.status !== 0) fail(`APK 签名校验失败：\n${verify.stdout}${verify.stderr}`);
    const digest = /certificate SHA-256 digest: (\w+)/.exec(verify.stdout)?.[1];
    console.log(`签名校验通过，证书 SHA-256：${digest ?? '（未读到）'}`);
  } else {
    console.log('没找到 apksigner，跳过签名校验。');
  }
  mkdirSync(out, { recursive: true });
  copyFileSync(apk, join(out, `mixology-notebook-${version}.apk`));
}

if (desktop) {
  step('打包 Windows 安装程序');
  run('npx', ['electron-builder', '--win', 'nsis']);
} else if (!onlyAndroid) {
  console.log('\n电脑版安装程序只能在 Windows 上打包，已跳过。');
}

// ---- what to upload
step('产物');
const files = [
  android && `mixology-notebook-${version}.apk`,
  desktop && `mixology-notebook-setup-${version}.exe`,
].filter(Boolean).map((name) => join(out, name));
const missing = files.filter((file) => !existsSync(file));
if (missing.length) fail(`缺少产物：${missing.join('、')}`);
const sums = files.map((file) => `${sha256(file)}  ${file.slice(out.length + 1)}`);
writeFileSync(join(out, `SHA256SUMS-${version}.txt`), `${sums.join('\n')}\n`);
for (const file of files) console.log(`${file.slice(root.length)}  ${megabytes(file)}`);
console.log(`\nSHA-256（已写入 release/SHA256SUMS-${version}.txt）：\n${sums.join('\n')}`);
console.log('\n把上面的文件附到 GitHub 发行版：手机版“检查更新”找 .apk，电脑版找 .exe。');
