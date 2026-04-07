import { NextResponse } from 'next/server';
import { AppError, isAppError } from '@/lib/errors';

export function successResponse(data, status = 200) {
  return NextResponse.json(
    {
      success: true,
      data,
    },
    { status }
  );
}

export function errorResponse(message, status = 500, details = null) {
  return NextResponse.json(
    {
      success: false,
      error: message,
      details,
    },
    { status }
  );
}

export async function parseJsonBody(request) {
  try {
    return await request.json();
  } catch (error) {
    throw new AppError('Invalid JSON payload', 400);
  }
}

export function handleRouteError(error) {
  if (isAppError(error)) {
    return errorResponse(error.message, error.statusCode, error.details);
  }

  if (error?.name === 'ZodError') {
    return errorResponse('Validation failed', 400, error.flatten());
  }

  if (error?.code === 11000) {
    return errorResponse('A unique field already exists', 409, error.keyValue);
  }

  console.error('Route error', error);
  return errorResponse('Something went wrong', 500);
}

export function withRouteHandler(handler) {
  return async function wrappedHandler(request, context) {
    try {
      return await handler(request, context);
    } catch (error) {
      return handleRouteError(error);
    }
  };
}
