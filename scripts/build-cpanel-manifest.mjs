import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve('dist');
const publicDir = path.resolve('public');

// Remove AI Studio chat attachment screenshots from dist/ so production package stays lean
const distAiStudioDir = path.join(distDir, 'assets', 'aistudio');
if (fs.existsSync(distAiStudioDir)) {
  fs.rmSync(distAiStudioDir, { recursive: true, force: true });
}

/** @type {Record<string, string>} */
const filesMap = {};

function walk(dir, prefix = '') {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (
      entry.name === 'cpanel-files-manifest.json' ||
      entry.name === 'aistudio' ||
      entry.name.endsWith('.zip') ||
      entry.name.startsWith('.DS_Store')
    ) {
      continue;
    }
    const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath, relPath);
    } else if (entry.isFile()) {
      const buf = fs.readFileSync(fullPath);
      filesMap[relPath] = buf.toString('base64');
    }
  }
}

walk(distDir);

// Ensure .htaccess, index.php, PHP API scripts, schema, initial sanitized database, and robots.txt from public/ are always included with latest base64
for (const criticalRel of [
  '.htaccess',
  'index.php',
  'index.html',
  'uploads/.htaccess',
  'api/store.php',
  'api/payment.php',
  'api/config.example.php',
  'api/migrate_json_to_mysql.php',
  'api/sync_mihanstore.php',
  'api/sync_webhook.php',
  'api/localize_images.php',
  'api/torob_products.php',
  'api/sitemap.php',
  'api/sms_service.php',
  'api/varvasayel-mysql-schema.sql',
  'api/storage/varvasayel_store_db.json',
  'robots.txt',
  'googleca2e5a7ff8ea3ab9.html',
]) {
  const srcFile = path.join(publicDir, criticalRel);
  if (fs.existsSync(srcFile)) {
    filesMap[criticalRel] = fs.readFileSync(srcFile).toString('base64');
  }
}

const setupGuidePath = path.resolve('CPANEL_SETUP_FA.md');
if (fs.existsSync(setupGuidePath)) {
  filesMap['CPANEL_SETUP_FA.md'] = fs
    .readFileSync(setupGuidePath)
    .toString('base64');
}

// Never package live server secrets (api/config.php), static sitemap.xml, or removed blog image into the deployable manifest
delete filesMap['api/config.php'];
delete filesMap['sitemap.xml'];
delete filesMap['assets/images/blog_installment_shopping_1794599975462.jpg'];

const fileCount = Object.keys(filesMap).length;
const manifest = {
  generatedAt: new Date().toISOString(),
  version: '5.2.0-mysql-pdo-hardened',
  fileCount,
  files: filesMap,
};

const jsonStr = JSON.stringify(manifest);
fs.writeFileSync(path.join(publicDir, 'cpanel-files-manifest.json'), jsonStr);
if (fs.existsSync(distDir)) {
  fs.writeFileSync(path.join(distDir, 'cpanel-files-manifest.json'), jsonStr);
}

console.log(
  `[cPanel Manifest] Packed ${fileCount} production files (base64) into cpanel-files-manifest.json (${(
    Buffer.byteLength(jsonStr) /
    (1024 * 1024)
  ).toFixed(2)} MB)`
);
