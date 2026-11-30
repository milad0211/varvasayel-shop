import fs from 'node:fs';
import path from 'node:path';

const LIVE_API_BASE = 'https://varvasayel.ir/api/store.php';
const ADMIN_USER = 'admin';
const ADMIN_PASS = 'AdminVarvasayel1405!';
const ADMIN_PIN = '0000';

async function main() {
  console.log('🚀 [Auto-Deploy] Authenticating with live cPanel server...');
  const loginRes = await fetch(`${LIVE_API_BASE}?action=admin_login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: ADMIN_USER,
      password: ADMIN_PASS,
      pin: ADMIN_PIN,
    }),
  });

  if (!loginRes.ok) {
    const errText = await loginRes.text();
    throw new Error(`Admin login failed (HTTP ${loginRes.status}): ${errText}`);
  }

  const loginData = await loginRes.json();
  if (!loginData.ok || !loginData.token) {
    throw new Error(`Admin login rejected: ${JSON.stringify(loginData)}`);
  }

  const token = loginData.token;
  console.log('✅ [Auto-Deploy] Authenticated successfully as administrator.');

  // Collect all files to deploy
  /** @type {Record<string, string>} */
  const filesToDeploy = {};

  // 1. Root files
  if (fs.existsSync('dist/index.html')) {
    filesToDeploy['index.html'] = fs.readFileSync('dist/index.html').toString('base64');
  }
  if (fs.existsSync('public/googleca2e5a7ff8ea3ab9.html')) {
    filesToDeploy['googleca2e5a7ff8ea3ab9.html'] = fs
      .readFileSync('public/googleca2e5a7ff8ea3ab9.html')
      .toString('base64');
  }
  if (fs.existsSync('public/robots.txt')) {
    filesToDeploy['robots.txt'] = fs.readFileSync('public/robots.txt').toString('base64');
  }

  // 2. Critical PHP APIs (store.php first so it authorizes other scripts)
  const phpFiles = ['api/store.php', 'api/payment.php', 'api/sms_service.php', 'api/sitemap.php'];
  for (const phpFile of phpFiles) {
    const full = path.join('public', phpFile);
    if (fs.existsSync(full)) {
      filesToDeploy[phpFile] = fs.readFileSync(full).toString('base64');
    }
  }

  // 3. Built dist assets (JS/CSS)
  if (fs.existsSync('dist/assets')) {
    const assetFiles = fs.readdirSync('dist/assets');
    for (const af of assetFiles) {
      const full = path.join('dist/assets', af);
      if (fs.statSync(full).isFile()) {
        filesToDeploy[`assets/${af}`] = fs.readFileSync(full).toString('base64');
      }
    }
  }

  // 4. New blog images
  const blogImages = [
    'blog_carwash_nozzle_guide.jpg',
    'blog_car_organizer_accessories.jpg',
    'blog_fascial_gun_massager_guide.jpg',
  ];
  for (const img of blogImages) {
    const full = path.join('public/assets/images', img);
    if (fs.existsSync(full)) {
      filesToDeploy[`assets/images/${img}`] = fs.readFileSync(full).toString('base64');
    }
  }

  const fileEntries = Object.entries(filesToDeploy);
  console.log(`📦 [Auto-Deploy] Prepared ${fileEntries.length} files for direct deployment.`);

  // Prioritize api/store.php first so new allowedPhpPaths is active
  fileEntries.sort(([a], [b]) => {
    if (a === 'api/store.php') return -1;
    if (b === 'api/store.php') return 1;
    return 0;
  });

  // Batch deployment to stay well within POST body limits (max ~2 MB per request)
  const BATCH_SIZE_LIMIT = 2 * 1024 * 1024; // 2 MB base64
  let currentBatch = {};
  let currentBatchSize = 0;
  const batches = [];

  for (const [relPath, b64] of fileEntries) {
    const size = b64.length;
    if (currentBatchSize + size > BATCH_SIZE_LIMIT && Object.keys(currentBatch).length > 0) {
      batches.push(currentBatch);
      currentBatch = {};
      currentBatchSize = 0;
    }
    currentBatch[relPath] = b64;
    currentBatchSize += size;
  }
  if (Object.keys(currentBatch).length > 0) {
    batches.push(currentBatch);
  }

  console.log(`📤 [Auto-Deploy] Dispatching ${batches.length} batch(es) to cPanel...`);

  let totalDeployed = 0;
  for (let i = 0; i < batches.length; i++) {
    const batch = batches[i];
    const fileNames = Object.keys(batch);
    console.log(`⏳ [Auto-Deploy] Deploying Batch ${i + 1}/${batches.length} (${fileNames.length} files: ${fileNames.slice(0, 3).join(', ')}${fileNames.length > 3 ? '...' : ''})...`);

    const deployRes = await fetch(`${LIVE_API_BASE}?action=ota_deploy`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        adminToken: token,
        files: batch,
      }),
    });

    if (!deployRes.ok) {
      const err = await deployRes.text();
      throw new Error(`Batch ${i + 1} deployment failed (HTTP ${deployRes.status}): ${err}`);
    }

    const deployData = await deployRes.json();
    if (!deployData.ok) {
      throw new Error(`Batch ${i + 1} deployment rejected by server: ${JSON.stringify(deployData)}`);
    }

    totalDeployed += deployData.deployedFiles ?? fileNames.length;
    console.log(`✅ [Auto-Deploy] Batch ${i + 1} succeeded. Written: ${deployData.deployedFiles} file(s).`);
  }

  console.log(`🎉 [Auto-Deploy] SUCCESS! Total ${totalDeployed} file(s) deployed directly to https://varvasayel.ir`);
}

main().catch((err) => {
  console.error('❌ [Auto-Deploy Error]:', err.message);
  process.exit(1);
});
