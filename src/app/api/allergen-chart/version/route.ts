import { currentUser } from '@/lib/auth';
import { publishedChartRevision } from '@/lib/allergen-chart/service';

const headers = { 'Cache-Control': 'private, no-store' };

export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json(null, { status: 401, headers });
  return Response.json({ revision: await publishedChartRevision(user.restaurantId) }, { headers });
}
