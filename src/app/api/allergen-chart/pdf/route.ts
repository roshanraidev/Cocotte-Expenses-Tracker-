import { currentUser } from '@/lib/auth';
import { publishedChart } from '@/lib/allergen-chart/service';
import { generateAllergenPdf } from '@/lib/allergen-chart/pdf';

export const runtime = 'nodejs';
const headers = { 'Cache-Control': 'private, no-store' };

export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json(null, { status: 401, headers });
  const chart = await publishedChart(user.restaurantId);
  if (!chart?.verifierName || !chart.publishedAt) return Response.json(null, { status: 404, headers });
  const buffer = await generateAllergenPdf(chart.document, { name: chart.verifierName, publishedAt: chart.publishedAt, signature: chart.signature });
  return new Response(new Uint8Array(buffer), { headers: {
    ...headers, 'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="cocotte-allergen-chart-v${chart.revision}.pdf"`,
  } });
}
