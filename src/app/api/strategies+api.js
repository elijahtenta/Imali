import fs from 'node:fs';
import path from 'node:path';

// The strategy tests. The numbers appear only once the tests have really been run and saved.
export function GET() {
  try {
    return Response.json({ ok: true, ready: true, ...JSON.parse(fs.readFileSync(path.join(process.cwd(), '.data', 'strategies.json'), 'utf8')) });
  } catch {
    return Response.json({ ok: true, ready: false });
  }
}
