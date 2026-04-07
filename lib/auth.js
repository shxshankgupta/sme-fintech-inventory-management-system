import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';
import { AppError } from '@/lib/errors';
import connectDB from '@/lib/db';
import User from '@/models/User';

const AUTH_COOKIE_NAME = 'inventory-platform-auth';
const encoder = new TextEncoder();

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    throw new Error('JWT_SECRET is not configured');
  }

  return encoder.encode(secret);
}

export async function hashPassword(password) {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password, hashedPassword) {
  return bcrypt.compare(password, hashedPassword);
}

export async function signAuthToken(user) {
  return new SignJWT({
    sub: user._id.toString(),
    email: user.email,
    role: user.role,
    name: user.name,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(getJwtSecret());
}

export async function verifyAuthToken(token) {
  const { payload } = await jwtVerify(token, getJwtSecret());
  return payload;
}

export function getCookieOptions() {
  const isProduction = process.env.NODE_ENV === 'production';

  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProduction,
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  };
}

export function setAuthCookie(response, token) {
  response.cookies.set(AUTH_COOKIE_NAME, token, getCookieOptions());
  return response;
}

export function clearAuthCookie(response) {
  response.cookies.set(AUTH_COOKIE_NAME, '', {
    ...getCookieOptions(),
    maxAge: 0,
  });

  return response;
}

export function getAuthCookieName() {
  return AUTH_COOKIE_NAME;
}

export function getTokenFromRequest(request) {
  return request.cookies.get(AUTH_COOKIE_NAME)?.value;
}

export async function requireAuth(request, allowedRoles = []) {
  const token = getTokenFromRequest(request);

  if (!token) {
    throw new AppError('Authentication required', 401);
  }

  let payload;

  try {
    payload = await verifyAuthToken(token);
  } catch (error) {
    throw new AppError('Invalid or expired session', 401);
  }

  await connectDB();
  const user = await User.findById(payload.sub).lean();

  if (!user) {
    throw new AppError('Account not found', 401);
  }

  if (user.status !== 'active') {
    throw new AppError('Account is inactive', 403);
  }

  if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    throw new AppError('You do not have access to this resource', 403);
  }

  return {
    _id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
  };
}

export function sanitizeUser(user) {
  return {
    _id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}
