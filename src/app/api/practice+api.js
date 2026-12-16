import { practiceState, sayYes } from '@/server/state';

// The practice record, and "yes" to a suggestion. A yes writes a practice trade on this computer
// and does nothing else.
export async function GET() {
  return Response.json({ ok: true, ...(await practiceState()) });
}

export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const result = await sayYes(Number(body.signalId));
  return Response.json({ ...result, ...(await practiceState()) });
}
