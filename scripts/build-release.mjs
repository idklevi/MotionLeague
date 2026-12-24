import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, cpSync, mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {loadEnv} from 'vite';

const offline = process.argv.includes('--offline-preview');
const privateValidation = process.argv.includes('--private-validation');
const includeSprint = !offline;
if (offline && privateValidation) throw Error('Private duel validation requires hosted Supabase.');
const dist = offline ? 'dist-preview' : privateValidation ? 'dist-private-validation' : 'dist-release';
const env = loadEnv('deployment', process.cwd(), 'VITE_');
const endpoint = offline ? '' : env.VITE_SUPABASE_URL?.trim();
const key = offline ? '' : env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
const origin = endpoint ? new URL(endpoint) : null;

function isPublic(value) {
  if (value?.startsWith('sb_publishable_')) return true;
  try {
    return JSON.parse(Buffer.from(value?.split('.')[1] ?? '', 'base64url')).role === 'anon';
  } catch { return false; }
}
if (!offline && (!origin || !/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(endpoint) || !isPublic(key))) {
  throw Error('Release requires a hosted HTTPS Supabase project URL and a publishable or legacy anon key.');
}
const model = 'public/pose/lite-v1.task';
const fingerprint = '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a';
if (!existsSync(model) || createHash('sha256').update(readFileSync(model)).digest('hex') !== fingerprint) {
  throw Error('Fetch and verify the pinned Lite v1 model using the README.');
}
const sdk = JSON.parse(readFileSync('node_modules/@mediapipe/tasks-vision/package.json', 'utf8'));
const source = readFileSync('src/pose-assets.ts', 'utf8');
if (!source.includes('/pose/wasm-' + sdk.version)) throw Error('MediaPipe SDK and runtime path differ.');
execFileSync(process.execPath, ['scripts/pose-assets.mjs'], {stdio: 'inherit'});
execFileSync(process.execPath, ['node_modules/typescript/bin/tsc', '--noEmit'], {stdio: 'inherit'});
execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--mode', 'deployment',
  '--outDir', dist], {
  stdio: 'inherit',
  env: {...process.env, VITE_SUPABASE_URL: endpoint, VITE_SUPABASE_PUBLISHABLE_KEY: key,
    VITE_PRIVATE_DUEL_VALIDATION: String(privateValidation), VITE_SPRINT_VALIDATION:String(includeSprint),
    VITE_LIVE_RIVAL_VALIDATION: String(privateValidation && process.env.MOTIONLEAGUE_LIVE_RIVAL_PREVIEW === '1')},
});

if (includeSprint) cpSync('public/sprint', join(dist,'sprint'), {recursive:true});
else {
  rmSync(join(dist,'sprint'), {recursive:true,force:true});
  // Beat Strike draws its stages with the same vendored renderer, so the offline preview keeps that one file.
  mkdirSync(join(dist,'sprint/lib'), {recursive:true});
  for (const name of ['lib/three.min.js','THREE-LICENSE.txt']) cpSync(join('public/sprint',name), join(dist,'sprint',name));
}
const sprintFiles=/^sprint\/(?:index\.html|host\.js|LICENSE\.txt|THREE-LICENSE\.txt|IRLSURFER-LICENSE\.txt|ASSETS-LICENSE\.txt|css\/style\.css|assets\/(?:hero|world|course)\.glb|lib\/(?:three\.min|GLTFLoader)\.js|js\/(?:art|audio|chaser|collectibles|course|fx|hero|input|main|missions|player|scenery|storage|ui|world)\.js)$/;
const permit = [
  /^index\.html$/, /^assets\/[A-Za-z0-9_-]+\.(?:js|css)$/,
  /^sprint\/(?:lib\/three\.min\.js|THREE-LICENSE\.txt)$/,
  /^assets\/kenney-oopi-[A-Za-z0-9_-]+\.webp$/,
  /^assets\/(?:squats|jacks|pushups|run|strike|stack|moves)-[A-Za-z0-9_-]+\.webp$/,
  /^pose\/lite-v1\.task$/, new RegExp('^pose/wasm-' + sdk.version.replaceAll('.', '\\.') + '/vision_wasm_(?:nosimd_)?internal\\.(?:js|wasm)$'),
];
function walk(directory, prefix = '') {
  return readdirSync(directory, {withFileTypes: true}).flatMap(entry => entry.isDirectory()
    ? walk(join(directory, entry.name), prefix + entry.name + '/')
    : [prefix + entry.name]);
}
const wasm = 'pose/wasm-' + sdk.version + '/';
mkdirSync(join(dist, wasm), {recursive: true});
cpSync(model, join(dist, 'pose/lite-v1.task'));
for (const variant of ['internal', 'nosimd_internal']) for (const ext of ['js', 'wasm']) {
  const name = wasm + 'vision_wasm_' + variant + '.' + ext;
  cpSync(join('public', name), join(dist, name));
}
const files = walk(dist);
for (const name of ['index.html', 'pose/lite-v1.task', ...['internal', 'nosimd_internal'].flatMap(v =>
  ['js', 'wasm'].map(ext => wasm + 'vision_wasm_' + v + '.' + ext))]) {
  if (!files.includes(name)) throw Error('Missing release file: ' + name);
}
for (const file of files) {
  const path = join(dist, file);
  if (!(permit.some(rule => rule.test(file)) || includeSprint && sprintFiles.test(file)) || statSync(path).size >= 25 * 1024 * 1024) {
    throw Error('Unexpected or oversized release file: ' + file);
  }
  if (/^assets\/.*\.(?:js|css)$/.test(file)) {
    const code = readFileSync(path, 'utf8');
    if (/https?:\/\/(?:localhost|127\.0\.0\.1):54321|sb_secret_[A-Za-z0-9_-]{12,}|arcadeFixture|beatCamera|motionleague-beat-strike|motionleague\.test|sourceMappingURL=data:/.test(code)) {
      throw Error('Forbidden backend endpoint, secret marker, fixture or song storage code in ' + file);
    }
  }
}

const connect = ["'self'", ...(origin ? [origin.origin, 'wss://' + origin.host] : [])].join(' ');
const csp = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data:; " +
  "media-src 'self' blob:; worker-src 'self' blob:; connect-src " + connect +
  "; font-src 'self'; " + (includeSprint?"frame-src 'self'; ":"") + "base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'";
const commit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
writeFileSync(join(dist,'build-info.json'),JSON.stringify({
  commit, version:commit.slice(0,12), environment:offline?'offline':privateValidation?'validation':'production',
  builtAt:new Date().toISOString()
})+'\n');
writeFileSync(join(dist, '_headers'), `/*
  Content-Security-Policy: ${csp}
  Permissions-Policy: camera=(self), microphone=(), geolocation=()
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Cache-Control: public, max-age=0, must-revalidate

${includeSprint ? `/sprint/*
  ! Content-Security-Policy
  Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'
  ! X-Frame-Options
  X-Frame-Options: SAMEORIGIN
  ! Permissions-Policy
  Permissions-Policy: camera=(), microphone=(), geolocation=()
` : ''}
/assets/*
  ! Cache-Control
  Cache-Control: public, max-age=31536000, immutable

/${wasm}*
  ! Cache-Control
  Cache-Control: public, max-age=31536000, immutable

/pose/lite-v1.task
  Content-Type: application/octet-stream
  ! Cache-Control
  Cache-Control: public, max-age=31536000, immutable

/${wasm}vision_wasm_internal.wasm
  Content-Type: application/wasm

/${wasm}vision_wasm_nosimd_internal.wasm
  Content-Type: application/wasm
`);
cpSync('licenses/Apache-2.0.txt', join(dist, 'Apache-2.0.txt'));
const notices = ['third-party.txt', 'jake-gordon-racer.txt', 'mark-stent-runner.txt', 'kenney-platformer.txt', 'repscount.txt']
  .map(name=>readFileSync(join('licenses',name), 'utf8'));
for (const name of ['react', 'react-dom', 'scheduler', 'tslib', '@supabase/auth-js', '@supabase/functions-js',
  '@supabase/phoenix', '@supabase/postgrest-js', '@supabase/realtime-js', '@supabase/storage-js', '@supabase/supabase-js']) {
  const directory = join('node_modules', name);
  const license = readdirSync(directory).find(file => /^license(?:\..*)?$/i.test(file));
  if (!license) throw Error('Missing redistribution notice: ' + name);
  notices.push(name + '\n' + readFileSync(join(directory, license), 'utf8'));
}
if(includeSprint) for(const file of ['LICENSE.txt','THREE-LICENSE.txt','IRLSURFER-LICENSE.txt','ASSETS-LICENSE.txt'])
  notices.push(readFileSync(join(dist,'sprint',file),'utf8'));
else notices.push(readFileSync(join(dist,'sprint/THREE-LICENSE.txt'),'utf8'));
if (privateValidation) for (const [name, file] of [['qrcode', 'license'], ['dijkstrajs', 'LICENSE.md']]) {
  notices.push(name + '\n' + readFileSync(join('node_modules', name, file), 'utf8'));
}
writeFileSync(join(dist, 'third-party.txt'), notices.join('\n----\n'));
console.log(offline ? 'Offline preview only. Authenticated production publishing requires build:release without --offline-preview.' : 'Hosted release artifact built with validated public configuration.');
console.log('Static asset allowlist, model hash and Cloudflare per-file limit verified.');
