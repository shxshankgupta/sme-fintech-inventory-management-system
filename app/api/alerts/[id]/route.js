import mongoose from 'mongoose';
import connectDB from '@/lib/db';
import { requireAuth } from '@/lib/auth';
import { parseJsonBody, successResponse, withRouteHandler } from '@/lib/api';
import { AppError } from '@/lib/errors';
import { alertUpdateSchema } from '@/lib/validation';
import Alert from '@/models/Alert';

export const PATCH = withRouteHandler(async (request, { params }) => {
  await requireAuth(request, ['admin']);
  await connectDB();

  if (!mongoose.Types.ObjectId.isValid(params.id)) {
    throw new AppError('Invalid alert id', 400);
  }

  const payload = alertUpdateSchema.parse(await parseJsonBody(request));
  const alert = await Alert.findByIdAndUpdate(
    params.id,
    {
      $set: {
        status: payload.status,
      },
    },
    {
      new: true,
      runValidators: true,
    }
  )
    .populate('productId', 'name sku stock lowStockThreshold')
    .lean();

  if (!alert) {
    throw new AppError('Alert not found', 404);
  }

  return successResponse({
    item: {
      ...alert,
      _id: alert._id.toString(),
      productId: alert.productId
        ? {
            _id: alert.productId._id.toString(),
            name: alert.productId.name,
            sku: alert.productId.sku,
            stock: alert.productId.stock,
            lowStockThreshold: alert.productId.lowStockThreshold,
          }
        : null,
    },
  });
});
