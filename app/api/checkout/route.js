import mongoose from 'mongoose';
import connectDB from '@/lib/db';
import { requireAuth } from '@/lib/auth';
import { parseJsonBody, successResponse, withRouteHandler } from '@/lib/api';
import { AppError } from '@/lib/errors';
import { checkoutSchema } from '@/lib/validation';
import { receivePurchaseOrder } from '@/lib/purchase-orders';
import { getStripeClient } from '@/lib/stripe';
import PurchaseOrder from '@/models/PurchaseOrder';

function serializePurchaseOrder(order) {
  return {
    ...order,
    _id: order._id.toString(),
    lineItems: order.lineItems.map((item) => ({
      ...item,
      productId: item.productId
        ? {
            _id: item.productId._id?.toString() || item.productId.toString(),
            name: item.productId.name,
            sku: item.productId.sku,
          }
        : null,
    })),
  };
}

export const POST = withRouteHandler(async (request) => {
  const user = await requireAuth(request, ['admin']);
  await connectDB();

  const payload = checkoutSchema.parse(await parseJsonBody(request));

  if (!mongoose.Types.ObjectId.isValid(payload.purchaseOrderId)) {
    throw new AppError('Invalid purchase order id', 400);
  }

  const purchaseOrder = await PurchaseOrder.findById(payload.purchaseOrderId)
    .populate('lineItems.productId', 'name sku')
    .lean();

  if (!purchaseOrder) {
    throw new AppError('Purchase order not found', 404);
  }

  if (purchaseOrder.status !== 'draft') {
    throw new AppError('Only draft purchase orders can begin checkout', 409);
  }

  if (payload.simulationOutcome) {
    if (process.env.ENABLE_PAYMENT_SIMULATION !== 'true') {
      throw new AppError('Payment simulation is disabled outside local development', 403);
    }

    if (payload.simulationOutcome === 'failed') {
      await PurchaseOrder.findByIdAndUpdate(purchaseOrder._id, {
        $set: { paymentStatus: 'failed' },
      });
      throw new AppError('Simulated payment failure', 402);
    }

    await PurchaseOrder.findByIdAndUpdate(purchaseOrder._id, {
      $set: {
        status: 'ordered',
        orderedAt: new Date(),
        paymentStatus: 'pending',
      },
    });

    const { purchaseOrder: receivedOrder } = await receivePurchaseOrder({
      purchaseOrderId: purchaseOrder._id,
      receivedBy: user._id,
    });

    const hydratedOrder = await PurchaseOrder.findById(receivedOrder._id)
      .populate('lineItems.productId', 'name sku')
      .lean();

    return successResponse({
      mode: 'simulation',
      item: serializePurchaseOrder(hydratedOrder),
    });
  }

  if (purchaseOrder.totalAmount <= 0) {
    throw new AppError('Purchase orders must have a positive total for Stripe checkout', 400);
  }

  const stripe = getStripeClient();
  const origin = new URL(request.url).origin;
  const checkoutSession = await stripe.checkout.sessions.create({
    mode: 'payment',
    payment_method_types: ['card'],
    line_items: purchaseOrder.lineItems.map((item) => ({
      quantity: item.quantity,
      price_data: {
        currency: 'usd',
        unit_amount: Math.round(item.unitCost * 100),
        product_data: {
          name: item.productId?.name || 'StockPilot inventory item',
          metadata: {
            sku: item.productId?.sku || '',
          },
        },
      },
    })),
    metadata: {
      purchaseOrderId: purchaseOrder._id.toString(),
    },
    success_url: `${origin}/?checkout=success&purchaseOrder=${purchaseOrder._id}`,
    cancel_url: `${origin}/?checkout=cancelled&purchaseOrder=${purchaseOrder._id}`,
  });

  const orderedPurchaseOrder = await PurchaseOrder.findOneAndUpdate(
    { _id: purchaseOrder._id, status: 'draft' },
    {
      $set: {
        status: 'ordered',
        orderedAt: new Date(),
        paymentStatus: 'pending',
        stripeSessionId: checkoutSession.id,
      },
    },
    { new: true }
  );

  if (!orderedPurchaseOrder) {
    throw new AppError('Purchase order was updated before checkout could start', 409);
  }

  return successResponse({
    mode: 'stripe',
    checkoutUrl: checkoutSession.url,
    sessionId: checkoutSession.id,
  });
});
