import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../src/', import.meta.url));
const forbidden = /from\s+'(express|mysql2[^']*|openai[^']*|@qdrant\/[^']*|pino[^']*|helmet|express-rate-limit|[^']*\/adapters\/[^']*|[^']*\/composition\/[^']*|[^']*\/main\/[^']*)'/;

async function files(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(entries.map((entry) => (entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)])));
  return nested.flat().filter((file) => file.endsWith('.js'));
}

describe('hexagonal boundaries', () => {
  it('keeps domain and application free of infrastructure imports', async () => {
    const core = (await files(root)).filter((file) => file.includes(`${sep}domain${sep}`) || file.includes(`${sep}application${sep}`));
    assert.ok(core.length > 0);
    const violations = [];
    for (const file of core) {
      const match = forbidden.exec(await readFile(file, 'utf8'));
      if (match) violations.push(`${file.replace(root, 'src/')}: ${match[1]}`);
    }
    assert.deepEqual(violations, []);
  });
});
