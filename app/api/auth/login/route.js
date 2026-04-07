import connectDB from '@/lib/db';
import { sanitizeUser, setAuthCookie, signAuthToken, verifyPassword } from '@/lib/auth';
import { parseJsonBody, successResponse, withRouteHandler } from '@/lib/api';
import { AppError } from '@/lib/errors';
import { loginSchema } from '@/lib/validation';
import User from '@/models/User';

export const POST = withRouteHandler(async (request) => {
  await connectDB();
  const payload = loginSchema.parse(await parseJsonBody(request));
  const email = payload.email.toLowerCase();

  const user = await User.findOne({ email });

  if (!user) {
    throw new AppError('Invalid email or password', 401);
  }

  const isValidPassword = await verifyPassword(payload.password, user.passwordHash);

  if (!isValidPassword) {
    throw new AppError('Invalid email or password', 401);
  }

  if (user.status !== 'active') {
    throw new AppError('Account is inactive', 403);
  }

  const token = await signAuthToken(user);
  const response = successResponse({
    user: sanitizeUser(user),
  });

  return setAuthCookie(response, token);
});
