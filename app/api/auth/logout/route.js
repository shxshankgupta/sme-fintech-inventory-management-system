import { clearAuthCookie } from '@/lib/auth';
import { successResponse, withRouteHandler } from '@/lib/api';

export const POST = withRouteHandler(async () => {
  const response = successResponse({
    message: 'Logged out successfully',
  });

  return clearAuthCookie(response);
});
