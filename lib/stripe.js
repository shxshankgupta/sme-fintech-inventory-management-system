import Stripe from 'stripe';
import { AppError } from '@/lib/errors';

export function getStripeClient() {
  if (!process.env.STRIPE_SECRET_KEY) {
    throw new AppError('Stripe is not configured', 503);
  }

  return new Stripe(process.env.STRIPE_SECRET_KEY);
}
