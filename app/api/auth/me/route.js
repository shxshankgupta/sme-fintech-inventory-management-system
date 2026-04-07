import { requireAuth } from '@/lib/auth';
import { successResponse, withRouteHandler } from '@/lib/api';

export const GET = withRouteHandler(async (request) => {
  const user = await requireAuth(request, ['admin', 'user']);

  return successResponse({
    user,
  });
});
