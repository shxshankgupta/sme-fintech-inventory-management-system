import { NextResponse } from 'next/server';
import { getStripeClient } from '@/lib/stripe';
import { receivePurchaseOrder } from '@/lib/purchase-orders';

export const runtime = 'nodejs';

export async function POST(request) {
  const signature = request.headers.get('stripe-signature');

  if (!signature || !process.env.STRIPE_WEBHOOK_SECRET) {
    return NextResponse.json({ success: false, error: 'Invalid Stripe webhook configuration' }, { status: 400 });
  }

  try {
    const stripe = getStripeClient();
    const event = stripe.webhooks.constructEvent(
      await request.text(),
      signature,
      process.env.STRIPE_WEBHOOK_SECRET
    );

    if (event.type === 'checkout.session.completed') {
      const checkoutSession = event.data.object;
      const purchaseOrderId = checkoutSession.metadata?.purchaseOrderId;

      if (purchaseOrderId) {
        await receivePurchaseOrder({
          purchaseOrderId,
          stripeSessionId: checkoutSession.id,
          stripePaymentIntentId:
            typeof checkoutSession.payment_intent === 'string'
              ? checkoutSession.payment_intent
              : '',
        });
      }
    }

    return NextResponse.json({ received: true });
  } catch (error) {
    console.error('Stripe webhook error', error);
    return NextResponse.json({ success: false, error: 'Webhook signature verification failed' }, { status: 400 });
  }
}
