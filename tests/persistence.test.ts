import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getDataDir, getDataFilePath, loadJsonStore, saveJsonStore } from '../lib/persistence';

test('Persistence: saveJsonStore writes atomically and loadJsonStore reads back', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ticket-audit-persist-'));
  const prevEnv = process.env.TICKET_AUDIT_DATA_DIR;
  process.env.TICKET_AUDIT_DATA_DIR = tmpDir;

  try {
    assert.strictEqual(getDataDir(), tmpDir);
    const payload = [{ id: 'rule_1', keywords: ['timeout'], closureCode: 'Workaround' }];
    const ok = saveJsonStore('audit_rules.json', payload);
    assert.strictEqual(ok, true);
    assert.strictEqual(fs.existsSync(getDataFilePath('audit_rules.json')), true);

    const loaded = loadJsonStore<typeof payload>('audit_rules.json', []);
    assert.deepStrictEqual(loaded, payload);
  } finally {
    if (prevEnv === undefined) delete process.env.TICKET_AUDIT_DATA_DIR;
    else process.env.TICKET_AUDIT_DATA_DIR = prevEnv;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Persistence: loadJsonStore returns fallback when file is missing or corrupt JSON', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ticket-audit-corrupt-'));
  const prevEnv = process.env.TICKET_AUDIT_DATA_DIR;
  process.env.TICKET_AUDIT_DATA_DIR = tmpDir;

  try {
    const fallback = { enabled: true };
    assert.deepStrictEqual(loadJsonStore('missing.json', fallback), fallback);

    fs.writeFileSync(getDataFilePath('corrupt.json'), '{not-valid-json', 'utf8');
    assert.deepStrictEqual(loadJsonStore('corrupt.json', fallback), fallback);
  } finally {
    if (prevEnv === undefined) delete process.env.TICKET_AUDIT_DATA_DIR;
    else process.env.TICKET_AUDIT_DATA_DIR = prevEnv;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
