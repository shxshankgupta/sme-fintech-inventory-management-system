import connectDB, { runInTransaction } from '@/lib/db';
import { requireAuth } from '@/lib/auth';
import { successResponse, withRouteHandler, parseJsonBody } from '@/lib/api';
import { AppError } from '@/lib/errors';
import { productCreateSchema } from '@/lib/validation';
import { syncLowStockAlert } from '@/lib/alerts';
import { notifyLowStock } from '@/lib/stock';
import Product from '@/models/Product';
import StockLog from '@/models/StockLog';

export const GET = withRouteHandler(async (request) => {
  const user = await requireAuth(request, ['admin', 'user']);
  await connectDB();

  const query =
    user.role === 'admin' ? {} : { isActive: true };

  const products = await Product.find(query).sort({ createdAt: -1 }).lean();

  return successResponse({
    items: products.map((product) => ({
      ...product,
      _id: product._id.toString(),
    })),
  });
});

export const POST = withRouteHandler(async (request) => {
  const user = await requireAuth(request, ['admin']);
  await connectDB();

  const payload = productCreateSchema.parse(await parseJsonBody(request));
  const existingProduct = await Product.findOne({ sku: payload.sku.toUpperCase() });

  if (existingProduct) {
    throw new AppError('A product with this SKU already exists', 409);
  }

  const product = await runInTransaction(async (session) => {
    const [createdProduct] = await Product.create(
      [
        {
          ...payload,
          sku: payload.sku.toUpperCase(),
        },
      ],
      { session }
    );

    if (createdProduct.stock > 0) {
      await StockLog.create(
        [
          {
            productId: createdProduct._id,
            previousStock: 0,
            newStock: createdProduct.stock,
            changeReason: 'import',
            changedBy: user._id,
          },
        ],
        { session }
      );
    }

    await syncLowStockAlert(createdProduct, session);
    return createdProduct;
  });

  await notifyLowStock([product], { force: true });

  return successResponse(
    {
      item: {
        ...product.toObject(),
        _id: product._id.toString(),
      },
    },
    201
  );
});
