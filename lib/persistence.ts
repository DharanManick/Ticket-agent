import fs from 'fs';
import os from 'os';
import path from 'path';

let cachedDataDir: string | null = null;

/**
 * Resolve and ensure the persistent `./data` directory (or `TICKET_AUDIT_DATA_DIR` override),
 * falling back to `os.tmpdir()` only if the workspace path is not writable.
 */
export function getDataDir(): string {
  const envDir = process.env.TICKET_AUDIT_DATA_DIR?.trim();
  if (envDir) {
    fs.mkdirSync(envDir, { recursive: true });
    return envDir;
  }

  if (cachedDataDir && fs.existsSync(cachedDataDir)) {
    return cachedDataDir;
  }

  const primaryDir = path.join(process.cwd(), 'data');
  try {
    fs.mkdirSync(primaryDir, { recursive: true });
    cachedDataDir = primaryDir;
    return primaryDir;
  } catch {
    const fallbackDir = path.join(os.tmpdir(), 'ticket-audit-agent-data');
    fs.mkdirSync(fallbackDir, { recursive: true });
    cachedDataDir = fallbackDir;
    return fallbackDir;
  }
}

/**
 * Return the resolved path inside the persistent data directory for a store file.
 */
export function getDataFilePath(filename: string): string {
  return path.join(getDataDir(), filename);
}

function getLegacyCandidatePaths(filename: string): string[] {
  const candidates = [
    path.join(process.cwd(), 'node_modules', '.cache', 'servicenow', filename),
    path.join(os.tmpdir(), 'servicenow-cache', filename),
  ];

  if (filename === 'mandatory_metrics_config.json') {
    candidates.unshift(path.join(process.cwd(), 'mandatory_metrics_config.json'));
  }

  return candidates;
}

function migrateLegacyFileIfNeeded(filename: string, destPath: string): void {
  if (fs.existsSync(destPath)) return;

  for (const candidate of getLegacyCandidatePaths(filename)) {
    try {
      if (candidate !== destPath && fs.existsSync(candidate)) {
        const raw = fs.readFileSync(candidate, 'utf8');
        JSON.parse(raw); // Only migrate valid JSON payloads
        writeTextAtomically(destPath, raw);
        console.log(`[Persistence] Migrated ${filename} from legacy location (${candidate}) to ${destPath}.`);
        return;
      }
    } catch {
      // Ignore unreadable/invalid legacy candidate and try next
    }
  }
}

function writeTextAtomically(destPath: string, content: string): void {
  const dir = path.dirname(destPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${destPath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  try {
    fs.writeFileSync(tmpPath, content, 'utf8');
    fs.renameSync(tmpPath, destPath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // Best-effort temp cleanup
    }
    throw err;
  }
}

/**
 * Load a JSON store from `./data/<filename>`, automatically migrating from legacy locations
 * if present. Returns `fallback` when the file is missing or cannot be parsed.
 */
export function loadJsonStore<T>(filename: string, fallback: T): T {
  const destPath = getDataFilePath(filename);
  migrateLegacyFileIfNeeded(filename, destPath);

  try {
    if (!fs.existsSync(destPath)) {
      return fallback;
    }
    const raw = fs.readFileSync(destPath, 'utf8');
    if (!raw.trim()) {
      return fallback;
    }
    return JSON.parse(raw) as T;
  } catch (err) {
    console.warn(`[Persistence] Failed to load ${filename}, using fallback:`, err);
    return fallback;
  }
}

/**
 * Persist a JSON store atomically to `./data/<filename>`.
 */
export function saveJsonStore<T>(filename: string, data: T): boolean {
  const destPath = getDataFilePath(filename);
  try {
    writeTextAtomically(destPath, JSON.stringify(data, null, 2));
    return true;
  } catch (err) {
    console.warn(`[Persistence] Failed to save ${filename}:`, err);
    return false;
  }
}
