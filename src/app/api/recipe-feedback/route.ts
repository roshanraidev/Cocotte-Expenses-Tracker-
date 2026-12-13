import { currentUser } from '@/lib/auth';
import { can } from '@/lib/permissions';
import { db } from '@/lib/db';
import { feedbackSnapshot, unresolvedFeedbackWhere } from '@/lib/recipe-feedback';

const headers = { 'Cache-Control': 'private, no-store' };

export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) return Response.json(null, { status: 401, headers });
  const id = new URL(request.url).searchParams.get('recipe');
  if (id === null) {
    if (!can(user, 'feedback.view')) return Response.json(null, { status: 403, headers });
    const count = await db().recipeFeedback.count({ where: unresolvedFeedbackWhere(user.restaurantId) });
    return Response.json({ count }, { headers });
  }
  if (!can(user, 'recipes.view')) return Response.json(null, { status: 403, headers });
  const snapshot = id.length && id.length <= 200 ? await feedbackSnapshot(user, id) : null;
  return Response.json(snapshot, { status: snapshot ? 200 : 404, headers });
}
