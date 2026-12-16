import { currentAdvice } from '@/server/state';

// What Imali says right now. Reading only: nothing here can place a trade.
export async function GET() {
  try {
    return Response.json({ ok: true, advice: await currentAdvice() });
  } catch (error) {
    return Response.json({ ok: false, error: String(error.message || error) }, { status: 500 });
  }
}
