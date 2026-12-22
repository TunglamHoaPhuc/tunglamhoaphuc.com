// Tệp lịch của một kỳ đang hiện, để người xem thêm vào lịch của máy (RV-33). Chỉ đọc bản đã xuất bản.
import { holdingIcs } from '@/lib/event-series/ics';
import { loadHolding } from '@/lib/event-series/source';
import { absoluteUrl } from '@/lib/site-url';

export async function GET(_request: Request, { params }: { params: Promise<{ series: string; ky: string }> }) {
  const { series, ky } = await params;
  const holding = await loadHolding(series, ky);
  if (!holding) return new Response('Không có lịch này.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  const body = holdingIcs({ id: holding.id, doc: holding.doc, url: absoluteUrl(holding.path), stamp: holding.publishedAt ?? '' });
  return new Response(body, {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': `inline; filename="${holding.slug.replace(/[^\w-]/g, '')}.ics"`, 'Cache-Control': 'public, max-age=60' },
  });
}
