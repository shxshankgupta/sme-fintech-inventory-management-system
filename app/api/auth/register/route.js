import connectDB from '@/lib/db';
import { hashPassword, sanitizeUser, setAuthCookie, signAuthToken } from '@/lib/auth';
import { parseJsonBody, successResponse, withRouteHandler } from '@/lib/api';
import { AppError } from '@/lib/errors';
import { registerSchema } from '@/lib/validation';
import User from '@/models/User';

export const POST = withRouteHandler(async (request) => {
  await connectDB();

  const payload = registerSchema.parse(await parseJsonBody(request));
  const email = payload.email.toLowerCase();
  const existingUser = await User.findOne({ email });

  if (existingUser) {
    throw new AppError('An account with this email already exists', 409);
  }

  const role =
    payload.role === 'admin' && payload.adminRegistrationKey === process.env.ADMIN_REGISTRATION_KEY
      ? 'admin'
      : payload.role === 'admin'
        ? null
        : 'user';

  if (!role) {
    throw new AppError('Invalid admin registration key', 403);
  }

  const user = await User.create({
    name: payload.name,
    email,
    passwordHash: await hashPassword(payload.password),
    role,
  });

  const token = await signAuthToken(user);
  const response = successResponse({
    user: sanitizeUser(user),
  }, 201);

  return setAuthCookie(response, token);
});
