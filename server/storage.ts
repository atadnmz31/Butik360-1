import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function isWritableEnv(): boolean {
  if (
    process.env.VERCEL === '1' ||
    Boolean(process.env.VERCEL_ENV) ||
    process.env.NETLIFY === 'true' ||
    Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME)
  ) {
    return false;
  }
  return true;
}

function getKvCredentials(): { url: string; token: string } | null {
  const url =
    process.env.UPSTASH_REDIS_REST_URL?.trim() ||
    process.env.KV_REST_API_URL?.trim() ||
    '';
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN?.trim() ||
    process.env.KV_REST_API_TOKEN?.trim() ||
    '';
  if (!url || !token) return null;
  if (!url.startsWith('https://') && !url.startsWith('http://')) return null;
  return { url: url.replace(/\/+$/, ''), token };
}

export function isCloudKvConfigured(): boolean {
  return getKvCredentials() !== null;
}

let cachedDataDir: string | null = null;

function copyMissingRecursive(srcDir: string, destDir: string): void {
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyMissingRecursive(srcPath, destPath);
    } else if (entry.isFile() && !fs.existsSync(destPath)) {
      fs.copyFileSync(srcPath, destPath, fs.constants.COPYFILE_EXCL);
    }
  }
}

export function getPersistentDataDir(): string {
  if (cachedDataDir) return cachedDataDir;

  const customDir = process.env.BUTIK360_DATA_DIR?.trim();
  if (customDir) {
    cachedDataDir = path.resolve(customDir);
    return cachedDataDir;
  }

  const legacyProjectDir = path.resolve(process.cwd(), '.butik360-data');

  if (isWritableEnv()) {
    // Store outside the project code folder so code updates / folder replacements keep memberships intact
    try {
      const homeStorage = path.join(os.homedir(), '.butik360-storage');
      fs.mkdirSync(homeStorage, { recursive: true });
      // Auto-migrate any existing records from legacy project-local .butik360-data
      if (fs.existsSync(legacyProjectDir)) {
        copyMissingRecursive(legacyProjectDir, homeStorage);
      }
      cachedDataDir = homeStorage;
      return cachedDataDir;
    } catch {
      // Fallback to project-local directory if home dir is restricted
    }
  }

  cachedDataDir = legacyProjectDir;
  return cachedDataDir;
}

export function getStorageModeInfo(): {
  mode: 'cloud-kv' | 'persistent-disk' | 'memory-only';
  locationLabel: string;
} {
  if (isCloudKvConfigured()) {
    return {
      mode: 'cloud-kv',
      locationLabel: 'Bulut Kalıcı Veritabanı (Upstash / KV)',
    };
  }
  if (isWritableEnv()) {
    return {
      mode: 'persistent-disk',
      locationLabel: `Kod Dışı Kalıcı Dizin (${getPersistentDataDir()})`,
    };
  }
  return {
    mode: 'memory-only',
    locationLabel:
      'Geçici Sunucu Belleği (Kalıcılık için KV_REST_API_URL veya UPSTASH_REDIS_REST_URL tanımlayın)',
  };
}

export async function kvGetJson<T>(key: string): Promise<T | null> {
  const creds = getKvCredentials();
  if (!creds) return null;

  try {
    const res = await fetch(creds.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${creds.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(['GET', key]),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { result?: string | null };
    if (typeof json.result !== 'string' || !json.result) return null;
    return JSON.parse(json.result) as T;
  } catch {
    return null;
  }
}

export async function kvSetJson<T>(key: string, value: T): Promise<boolean> {
  const creds = getKvCredentials();
  if (!creds) return false;

  try {
    const res = await fetch(creds.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${creds.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(['SET', key, JSON.stringify(value)]),
    });
    return res.ok;
  } catch {
    return false;
  }
}
