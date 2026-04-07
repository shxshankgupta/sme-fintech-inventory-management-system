import mongoose from 'mongoose';
import connectDB from '@/lib/db';
import { requireAuth } from '@/lib/auth';
import { parseJsonBody, successResponse, withRouteHandler } from '@/lib/api';
import { AppError } from '@/lib/errors';
import { syncLowStockAlert } from '@/lib/alerts';
import { productUpdateSchema } from '@/lib/validation';
import Product from '@/models/Product';

function assertObjectId(id) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid product id', 400);
  }
}

export const GET = withRouteHandler(async (request, { params }) => {
  await requireAuth(request, ['admin', 'user']);
  await connectDB();
  assertObjectId(params.id);

  const product = await Product.findById(params.id).lean();

  if (!product) {
    throw new AppError('Product not found', 404);
  }

  return successResponse({
    item: {
      ...product,
      _id: product._id.toString(),
    },
  });
});

export const PATCH = withRouteHandler(async (request, { params }) => {
  await requireAuth(request, ['admin']);
  await connectDB();
  assertObjectId(params.id);

  const payload = productUpdateSchema.parse(await parseJsonBody(request));
  const update = {};
  const setFields = {};

  if (payload.name !== undefined) setFields.name = payload.name;
  if (payload.sku !== undefined) setFields.sku = payload.sku.toUpperCase();
  if (payload.description !== undefined) setFields.description = payload.description;
  if (payload.category !== undefined) setFields.category = payload.category;
  if (payload.price !== undefined) setFields.price = payload.price;
  if (payload.lowStockThreshold !== undefined) {
    setFields.lowStockThreshold = payload.lowStockThreshold;
  }
  if (payload.isActive !== undefined) setFields.isActive = payload.isActive;
  if (payload.stock !== undefined) setFields.stock = payload.stock;

  if (Object.keys(setFields).length > 0) {
    update.$set = setFields;
  }

  if (payload.stockAdjustment !== undefined) {
    update.$inc = { stock: payload.stockAdjustment };
  }

  const query =
    payload.stockAdjustment !== undefined && payload.stockAdjustment < 0
      ? {
          _id: params.id,
          stock: { $gte: Math.abs(payload.stockAdjustment) },
        }
      : { _id: params.id };

  const product = await Product.findOneAndUpdate(query, update, {
    new: true,
    runValidators: true,
  });

  if (!product) {
    throw new AppError(
      payload.stockAdjustment !== undefined
        ? 'Unable to reduce stock below zero'
        : 'Product not found',
      payload.stockAdjustment !== undefined ? 409 : 404
    );
  }

  await syncLowStockAlert(product);

  return successResponse({
    item: {
      ...product.toObject(),
      _id: product._id.toString(),
    },
  });
});
