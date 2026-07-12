import mongoose from 'mongoose';
import connectDB from '@/lib/db';
import { requireAuth } from '@/lib/auth';
import { successResponse, withRouteHandler } from '@/lib/api';
import { AppError } from '@/lib/errors';
import { stockLogQuerySchema } from '@/lib/validation';
import StockLog from '@/models/StockLog';

export const GET = withRouteHandler(async (request) => {
  await requireAuth(request, ['admin']);
  await connectDB();

  const { searchParams } = new URL(request.url);
  const productId = searchParams.get('productId');
  const { limit } = stockLogQuerySchema.parse({ limit: searchParams.get('limit') || undefined });

  if (!productId || !mongoose.Types.ObjectId.isValid(productId)) {
    throw new AppError('A valid productId query parameter is required', 400);
  }

  const logs = await StockLog.find({ productId })
    .populate('productId', 'name sku')
    .populate('changedBy', 'name email role')
    .populate('purchaseOrderId', 'reference status')
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();

  return successResponse({
    items: logs.map((log) => ({
      ...log,
      _id: log._id.toString(),
      productId: log.productId
        ? { _id: log.productId._id.toString(), name: log.productId.name, sku: log.productId.sku }
        : null,
      changedBy: log.changedBy
        ? { _id: log.changedBy._id.toString(), name: log.changedBy.name, email: log.changedBy.email }
        : null,
      purchaseOrderId: log.purchaseOrderId
        ? { _id: log.purchaseOrderId._id.toString(), reference: log.purchaseOrderId.reference, status: log.purchaseOrderId.status }
        : null,
    })),
  });
});
