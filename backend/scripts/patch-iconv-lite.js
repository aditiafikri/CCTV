/* eslint-disable */
// Perbaikan crash Cloudflare Workers:
// iconv-lite punya field "browser" di package.json yang membuang modul ./lib/streams.
// Bundler Wrangler (esbuild) membaca field itu sehingga startup gagal dengan:
//   "require_streams(...) is not a function"
// Skrip ini menghapus field "browser" pada semua salinan iconv-lite di node_modules.
// Di lingkungan CI (Cloudflare Workers Builds), skrip ini juga otomatis menjalankan
// `prisma generate --schema=prisma/schema.d1.prisma` agar Prisma Client selalu versi D1.
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const backendDir = path.resolve(__dirname, '..');
const root = path.join(backendDir, 'node_modules');
let patched = 0;

function patchPackage(dir) {
  const pkgPath = path.join(dir, 'package.json');
  if (!fs.existsSync(pkgPath)) return;
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    if (pkg.name === 'iconv-lite' && pkg.browser) {
      delete pkg.browser;
      fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2));
      patched++;
    }
  } catch (e) {
    // abaikan
  }
}

function walk(nodeModulesDir, depth) {
  if (depth > 6 || !fs.existsSync(nodeModulesDir)) return;
  let entries = [];
  try {
    entries = fs.readdirSync(nodeModulesDir, { withFileTypes: true });
  } catch (e) {
    return;
  }
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name === '.bin') continue;
    const full = path.join(nodeModulesDir, entry.name);
    if (entry.name.startsWith('@')) {
      for (const scoped of fs.readdirSync(full, { withFileTypes: true })) {
        if (scoped.isDirectory()) {
          const sFull = path.join(full, scoped.name);
          walk(path.join(sFull, 'node_modules'), depth + 1);
        }
      }
      continue;
    }
    if (entry.name === 'iconv-lite') patchPackage(full);
    walk(path.join(full, 'node_modules'), depth + 1);
  }
}

walk(root, 0);
console.log(`[patch-iconv-lite] ${patched} salinan iconv-lite dipatch.`);

if (process.env.CI || process.env.WORKERS_CI || process.env.CF_PAGES) {
  const d1Schema = path.join(backendDir, 'prisma', 'schema.d1.prisma');
  if (fs.existsSync(d1Schema)) {
    console.log('[patch-iconv-lite] Lingkungan CI terdeteksi -> generate Prisma Client D1...');
    execSync('npx prisma generate --schema=prisma/schema.d1.prisma', {
      cwd: backendDir,
      stdio: 'inherit',
    });
  }
}
