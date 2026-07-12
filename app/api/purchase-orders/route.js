import mongoose from 'mongoose';
import connectDB from '@/lib/db';
import { requireAuth } from '@/lib/auth';
import { parseJsonBody, successResponse, withRouteHandler } from '@/lib/api';
import { AppError } from '@/lib/errors';
import { purchaseOrderCreateSchema } from '@/lib/validation';
import Product from '@/models/Product';
import PurchaseOrder from '@/models/PurchaseOrder';

function serializePurchaseOrder(order) {
  return {
    ...order,
    _id: order._id.toString(),
    createdBy: order.createdBy
      ? { _id: order.createdBy._id?.toString() || order.createdBy.toString(), name: order.createdBy.name, email: order.createdBy.email }
      : null,
    receivedBy: order.receivedBy
      ? { _id: order.receivedBy._id?.toString() || order.receivedBy.toString(), name: order.receivedBy.name, email: order.receivedBy.email }
      : null,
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

export const GET = withRouteHandler(async (request) => {
  await requireAuth(request, ['admin']);
  await connectDB();

  const orders = await PurchaseOrder.find({})
    .populate('lineItems.productId', 'name sku stock')
    .populate('createdBy', 'name email')
    .populate('receivedBy', 'name email')
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  return successResponse({ items: orders.map(serializePurchaseOrder) });
});

export const POST = withRouteHandler(async (request) => {
  const user = await requireAuth(request, ['admin']);
  await connectDB();

  const payload = purchaseOrderCreateSchema.parse(await parseJsonBody(request));
  const productIds = payload.lineItems.map((item) => item.productId);

  if (productIds.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
    throw new AppError('One or more product IDs are invalid', 400);
  }

  const products = await Product.find({ _id: { $in: productIds } }).select('_id').lean();

  if (products.length !== new Set(productIds).size) {
    throw new AppError('One or more purchase order products do not exist', 404);
  }

  const totalAmount = Number(
    payload.lineItems
      .reduce((total, item) => total + item.quantity * item.unitCost, 0)
      .toFixed(2)
  );

  const order = await PurchaseOrder.create({
    reference: `PO-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
    supplierName: payload.supplierName,
    notes: payload.notes,
    lineItems: payload.lineItems,
    totalAmount,
    createdBy: user._id,
  });

  const hydratedOrder = await PurchaseOrder.findById(order._id)
    .populate('lineItems.productId', 'name sku stock')
    .populate('createdBy', 'name email')
    .lean();

  return successResponse({ item: serializePurchaseOrder(hydratedOrder) }, 201);
});
