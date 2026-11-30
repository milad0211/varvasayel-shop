import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const rootDir = process.cwd();
const publicDir = path.join(rootDir, 'public');
const distDir = path.join(rootDir, 'dist');
const tempDir = path.join(rootDir, '.temp-cpanel-pack');
const zipOut = path.join(rootDir, 'varvasayel-cpanel-ready.zip');

console.log('[Packer] Cleaning temp directory...');
if (fs.existsSync(tempDir)) {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
fs.mkdirSync(tempDir, { recursive: true });

console.log('[Packer] Copying dist/ files...');
if (fs.existsSync(distDir)) {
  fs.cpSync(distDir, tempDir, { recursive: true });
}

console.log('[Packer] Copying public/ files (PHP APIs, uploads, .htaccess, verification)...');
if (fs.existsSync(publicDir)) {
  fs.cpSync(publicDir, tempDir, { recursive: true });
}

// Copy manifest
const manifestPath = path.join(rootDir, 'cpanel-files-manifest.json');
if (fs.existsSync(manifestPath)) {
  fs.copyFileSync(manifestPath, path.join(tempDir, 'cpanel-files-manifest.json'));
}

// Ensure google verification file is in root of zip
const gFile = path.join(rootDir, 'googleca2e5a7ff8ea3ab9.html');
if (fs.existsSync(gFile)) {
  fs.copyFileSync(gFile, path.join(tempDir, 'googleca2e5a7ff8ea3ab9.html'));
}

// Never package live credentials if exists or make sure config is clean
// Remove temp lock or logs if any
const sensitiveFiles = [
  path.join(tempDir, '.DS_Store'),
  path.join(tempDir, 'node_modules')
];
for (const s of sensitiveFiles) {
  if (fs.existsSync(s)) fs.rmSync(s, { recursive: true, force: true });
}

console.log('[Packer] Creating updated varvasayel-cpanel-ready.zip...');
if (fs.existsSync(zipOut)) {
  fs.unlinkSync(zipOut);
}

execSync(`cd "${tempDir}" && zip -r -q "${zipOut}" .`, { stdio: 'inherit' });

console.log('[Packer] Cleaning up temp directory...');
fs.rmSync(tempDir, { recursive: true, force: true });

const stats = fs.statSync(zipOut);
const mb = (stats.size / (1024 * 1024)).toFixed(2);
console.log(`[Packer] Successfully created varvasayel-cpanel-ready.zip (${mb} MB)!`);
