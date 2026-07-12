import mongoose from 'mongoose';
import connectDB, { runInTransaction } from '@/lib/db';
import { requireAuth } from '@/lib/auth';
import { parseJsonBody, successResponse, withRouteHandler } from '@/lib/api';
import { AppError } from '@/lib/errors';
import { syncLowStockAlert } from '@/lib/alerts';
import { productUpdateSchema } from '@/lib/validation';
import { adjustStock, notifyLowStock, setStock } from '@/lib/stock';
import Product from '@/models/Product';

function assertObjectId(id) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid product id', 400);
  }
}

export const GET = withRouteHandler(async (request, { params }) => {
  const user = await requireAuth(request, ['admin', 'user']);
  await connectDB();
  assertObjectId(params.id);

  const product = await Product.findOne(
    user.role === 'admin' ? { _id: params.id } : { _id: params.id, isActive: true }
  ).lean();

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
  const user = await requireAuth(request, ['admin']);
  await connectDB();
  assertObjectId(params.id);

  const payload = productUpdateSchema.parse(await parseJsonBody(request));
  const product = await runInTransaction(async (session) => {
    const currentProduct = await Product.findById(params.id).session(session);

    if (!currentProduct) {
      throw new AppError('Product not found', 404);
    }

    if (payload.name !== undefined) currentProduct.name = payload.name;
    if (payload.sku !== undefined) currentProduct.sku = payload.sku.toUpperCase();
    if (payload.description !== undefined) currentProduct.description = payload.description;
    if (payload.category !== undefined) currentProduct.category = payload.category;
    if (payload.price !== undefined) currentProduct.price = payload.price;
    if (payload.lowStockThreshold !== undefined) {
      currentProduct.lowStockThreshold = payload.lowStockThreshold;
    }
    if (payload.isActive !== undefined) currentProduct.isActive = payload.isActive;

    await currentProduct.save({ session });

    if (payload.stock !== undefined) {
      return setStock({
        productId: currentProduct._id,
        nextStock: payload.stock,
        changedBy: user._id,
        session,
      });
    }

    if (payload.stockAdjustment !== undefined && payload.stockAdjustment !== 0) {
      return adjustStock({
        productId: currentProduct._id,
        delta: payload.stockAdjustment,
        reason: 'manual_adjustment',
        changedBy: user._id,
        session,
      });
    }

    await syncLowStockAlert(currentProduct, session);
    return currentProduct;
  });

  await notifyLowStock([product]);

  return successResponse({
    item: {
      ...product.toObject(),
      _id: product._id.toString(),
    },
  });
});
