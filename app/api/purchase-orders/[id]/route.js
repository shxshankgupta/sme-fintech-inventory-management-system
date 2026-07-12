import mongoose from 'mongoose';
import connectDB from '@/lib/db';
import { requireAuth } from '@/lib/auth';
import { parseJsonBody, successResponse, withRouteHandler } from '@/lib/api';
import { AppError } from '@/lib/errors';
import { purchaseOrderActionSchema } from '@/lib/validation';
import { receivePurchaseOrder } from '@/lib/purchase-orders';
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
            stock: item.productId.stock,
          }
        : null,
    })),
  };
}

export const PATCH = withRouteHandler(async (request, { params }) => {
  const user = await requireAuth(request, ['admin']);
  await connectDB();

  if (!mongoose.Types.ObjectId.isValid(params.id)) {
    throw new AppError('Invalid purchase order id', 400);
  }

  const { action } = purchaseOrderActionSchema.parse(await parseJsonBody(request));

  if (action === 'order') {
    const order = await PurchaseOrder.findOneAndUpdate(
      { _id: params.id, status: 'draft' },
      { $set: { status: 'ordered', orderedAt: new Date() } },
      { new: true }
    )
      .populate('lineItems.productId', 'name sku stock')
      .lean();

    if (!order) {
      throw new AppError('Only draft purchase orders can be marked ordered', 409);
    }

    return successResponse({ item: serializePurchaseOrder(order) });
  }

  const { purchaseOrder } = await receivePurchaseOrder({
    purchaseOrderId: params.id,
    receivedBy: user._id,
  });

  const hydratedOrder = await PurchaseOrder.findById(purchaseOrder._id)
    .populate('lineItems.productId', 'name sku stock')
    .lean();

  return successResponse({ item: serializePurchaseOrder(hydratedOrder) });
});
