import JSZip from 'jszip';
import { getAdminSessionToken } from '../components/AdminSecurityGate';

export interface CpanelManifest {
  generatedAt: string;
  fileCount: number;
  files: Record<string, string>; // relative path -> base64 content
}

export interface LiveStoreSnapshot {
  config: unknown;
  products: unknown;
  categories: unknown;
  orders: unknown;
  coupons: unknown;
  reviews: unknown;
  questions: unknown;
}

function verifyZipBinarySignature(bytes: Uint8Array): boolean {
  if (bytes.length < 22) return false;
  if (
    bytes[0] !== 0x50 ||
    bytes[1] !== 0x4b ||
    bytes[2] !== 0x03 ||
    bytes[3] !== 0x04
  ) {
    return false;
  }

  const minPos = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minPos; i--) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      return true;
    }
  }
  return false;
}

const CLOUD_BUILDER_ORIGIN =
  'https://ais-pre-2xybertuliwfvtqdhgicxo-317388673972.us-west2.run.app';

async function fetchValidCpanelManifest(): Promise<CpanelManifest> {
  const isExternalDomain =
    typeof window !== 'undefined' &&
    window.location.hostname.includes('varvasayel.ir');

  const candidateUrls = isExternalDomain
    ? [
        `${CLOUD_BUILDER_ORIGIN}/cpanel-files-manifest.json?t=${Date.now()}`,
        `/cpanel-files-manifest.json?t=${Date.now()}`,
      ]
    : [
        `/cpanel-files-manifest.json?t=${Date.now()}`,
        `${CLOUD_BUILDER_ORIGIN}/cpanel-files-manifest.json?t=${Date.now()}`,
      ];

  for (const url of candidateUrls) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) continue;
      const text = await res.text();
      if (text.trim().startsWith('<')) {
        continue;
      }
      const parsed = JSON.parse(text) as CpanelManifest;
      if (
        parsed &&
        parsed.files &&
        typeof parsed.files === 'object' &&
        !Array.isArray(parsed.files) &&
        Object.keys(parsed.files).length > 0
      ) {
        return parsed;
      }
    } catch {
      // Try next candidate
    }
  }

  throw new Error(
    'مانیفست بیلد روی دامنه فعلی یافت نشد. لطفاً دکمه دانلود ZIP را از پنجره پیش‌نمایش AI Studio بزنید.'
  );
}

/**
 * Builds and downloads a clean, lightweight, binary-verified PKZIP package for cPanel public_html
 * without redundant manifest or duplicate seed files.
 */
export async function buildAndDownloadVerifiedCpanelZip(
  liveSnapshot?: LiveStoreSnapshot,
  onStatus?: (msg: string) => void
): Promise<{ ok: boolean; sizeMB: string; fileCount: number; error?: string }> {
  try {
    onStatus?.('در حال دریافت فایل‌های هسته پروداکشن...');
    const manifest = await fetchValidCpanelManifest();

    onStatus?.('در حال بسته‌بندی استاندارد PKZIP برای لینوکس cPanel...');
    const zip = new JSZip();

    const entries = Object.entries(manifest.files).filter(
      ([relPath]) =>
        relPath !== 'cpanel-files-manifest.json' &&
        relPath !== 'api/storage/store_data.json' &&
        relPath !== 'api/config.php'
    );

    for (const [relPath, b64Content] of entries) {
      zip.file(relPath, b64Content, {
        base64: true,
        createFolders: true,
        unixPermissions: '644',
      });
    }

    // Protect api/storage from direct HTTP access
    zip.file(
      'api/storage/.htaccess',
      '<IfModule mod_authz_core.c>\n  Require all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\n  Order deny,allow\n  Deny from all\n</IfModule>\n'
    );

    if (!manifest.files['api/storage/varvasayel_store_db.json'] && liveSnapshot) {
      const snapshotJson = JSON.stringify(
        {
          ...liveSnapshot,
          orders: [],
          reviews: [],
          questions: [],
          coupons: [],
          updatedAt: new Date().toISOString(),
        },
        null,
        2
      );
      zip.file('api/storage/varvasayel_store_db.json', snapshotJson);
    }

    const zipBytes = await zip.generateAsync({
      type: 'uint8array',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
      platform: 'UNIX',
      comment: 'Varvasayel Production cPanel Package (varvasayel.ir)',
    });

    if (!verifyZipBinarySignature(zipBytes)) {
      throw new Error('امضای باینری End-of-Central-Directory تایید نشد.');
    }

    const sizeMB = (zipBytes.byteLength / (1024 * 1024)).toFixed(2);
    onStatus?.(`در حال دانلود فایل تاییدشده (${sizeMB} مگابایت)...`);

    const blob = new Blob([zipBytes as unknown as BlobPart], {
      type: 'application/zip',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'varvasayel-cpanel-ready.zip';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 15000);

    return {
      ok: true,
      sizeMB,
      fileCount: entries.length + 1,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'خطای ناشناخته در ساخت فایل ZIP';
    return {
      ok: false,
      sizeMB: '0',
      fileCount: 0,
      error: message,
    };
  }
}

/**
 * Pushes the compiled production manifest to https://varvasayel.ir/api/store.php?action=ota_deploy
 * authenticated exclusively with the server-verified Admin Session Token (no public deploy key in JS).
 */
export async function pushLiveOtaToVarvasayelDomain(
  domain = 'https://varvasayel.ir',
  liveSnapshot?: LiveStoreSnapshot,
  onProgress?: (msg: string) => void
): Promise<{ ok: boolean; writtenFiles?: number; error?: string }> {
  try {
    const adminToken = getAdminSessionToken();
    if (!adminToken) {
      return {
        ok: false,
        error: 'نشست امنیتی مدیر منقضی شده است. لطفاً مجدداً وارد پنل مدیریت شوید.',
      };
    }

    const cleanDomain = domain.replace(/\/+$/, '');
    onProgress?.('در حال خواندن مانیفست بیلد نهایی...');
    const manifest = await fetchValidCpanelManifest();

    const allEntries = Object.entries(manifest.files)
      .filter(
        ([relPath]) =>
          relPath !== 'cpanel-files-manifest.json' &&
          relPath !== 'api/storage/store_data.json' &&
          relPath !== 'api/config.php'
      )
      .sort(([a], [b]) => {
        const score = (p: string) => {
          if (
            (p.startsWith('api/') && p.endsWith('.php')) ||
            p === 'api/varvasayel-mysql-schema.sql' ||
            p === '.htaccess' ||
            p === 'index.html'
          ) {
            return 0;
          }
          if (p.endsWith('.js') || p.endsWith('.css')) return 1;
          return 2;
        };
        return score(a) - score(b);
      });

    const MAX_CHUNK_CHARS = 2_400_000;
    const batches: Record<string, string>[] = [];
    let currentBatch: Record<string, string> = {};
    let currentSize = 0;

    for (const [relPath, b64] of allEntries) {
      if (
        currentSize + b64.length > MAX_CHUNK_CHARS &&
        Object.keys(currentBatch).length > 0
      ) {
        batches.push(currentBatch);
        currentBatch = {};
        currentSize = 0;
      }
      currentBatch[relPath] = b64;
      currentSize += b64.length;
    }
    if (Object.keys(currentBatch).length > 0) {
      batches.push(currentBatch);
    }

    let totalWritten = 0;
    for (let i = 0; i < batches.length; i++) {
      onProgress?.(
        `در حال انتقال امن بسته ${i + 1} از ${batches.length} به هاست ${cleanDomain}...`
      );
      const deployRes = await fetch(
        `${cleanDomain}/api/store.php?action=ota_deploy`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'text/plain;charset=UTF-8',
          },
          body: JSON.stringify({
            adminToken,
            files: batches[i],
          }),
        }
      );

      if (!deployRes.ok) {
        return {
          ok: false,
          writtenFiles: totalWritten,
          error: `سرور هاست کد وضعیت ${deployRes.status} برگرداند.`,
        };
      }

      const result = (await deployRes.json()) as {
        ok?: boolean;
        writtenFiles?: number;
        error?: string;
      };

      if (!result.ok || (result.writtenFiles ?? 0) === 0) {
        return {
          ok: false,
          writtenFiles: totalWritten,
          error:
            result.error ||
            'خطا در احراز هویت توکن مدیریت روی هاست. لطفاً ابتدا بسته زیپ جدید را در سی‌پنل استخراج نمایید.',
        };
      }
      totalWritten += result.writtenFiles ?? 0;
    }

    if (liveSnapshot) {
      onProgress?.('در حال همگام‌سازی جداول دیتابیس رابطه‌ای روی هاست...');
      await fetch(`${cleanDomain}/api/store.php?action=save`, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=UTF-8',
        },
        body: JSON.stringify({
          ...liveSnapshot,
          adminToken,
        }),
      }).catch(() => {
        // Ignore if state sync is handled separately
      });
    }

    return { ok: true, writtenFiles: totalWritten };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'خطای ارتباط شبکه با هاست',
    };
  }
}

export async function deployViaDirectCpanelServerUapi(params: {
  host?: string;
  username?: string;
  password?: string;
  apiToken?: string;
  liveSnapshot?: LiveStoreSnapshot;
}): Promise<{ ok: boolean; uploadedCount?: number; message?: string; error?: string }> {
  const endpoints = [
    '/api/cpanel/deploy',
    `${CLOUD_BUILDER_ORIGIN}/api/cpanel/deploy`,
  ];

  for (const endpoint of endpoints) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getAdminSessionToken()}`,
        },
        body: JSON.stringify(params),
      });
      const text = await res.text();
      if (text.trim().startsWith('<')) {
        continue;
      }
      const data = JSON.parse(text) as {
        ok?: boolean;
        uploadedCount?: number;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        return {
          ok: false,
          error: data.error || `خطای سرور (${res.status})`,
        };
      }
      return {
        ok: true,
        uploadedCount: data.uploadedCount,
        message: data.message,
      };
    } catch {
      // Try next endpoint
    }
  }

  return {
    ok: false,
    error: 'خطا در برقراری ارتباط با سرویس استقرار خودکار سی‌پنل.',
  };
}
