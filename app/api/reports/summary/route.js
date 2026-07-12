import connectDB from '@/lib/db';
import { requireAuth } from '@/lib/auth';
import { successResponse, withRouteHandler } from '@/lib/api';
import Product from '@/models/Product';

export const GET = withRouteHandler(async (request) => {
  await requireAuth(request, ['admin']);
  await connectDB();

  const [summary, topProducts] = await Promise.all([
    Product.aggregate([
      {
        $group: {
          _id: null,
          totalInventoryValue: { $sum: { $multiply: ['$price', '$stock'] } },
          healthy: {
            $sum: {
              $cond: [{ $gte: ['$stock', '$lowStockThreshold'] }, 1, 0],
            },
          },
          low: {
            $sum: {
              $cond: [
                { $and: [{ $gt: ['$stock', 0] }, { $lt: ['$stock', '$lowStockThreshold'] }] },
                1,
                0,
              ],
            },
          },
          out: { $sum: { $cond: [{ $eq: ['$stock', 0] }, 1, 0] } },
        },
      },
    ]),
    Product.aggregate([
      { $addFields: { inventoryValue: { $multiply: ['$price', '$stock'] } } },
      { $sort: { inventoryValue: -1 } },
      { $limit: 5 },
      { $project: { name: 1, sku: 1, stock: 1, price: 1, inventoryValue: 1 } },
    ]),
  ]);

  const totals = summary[0] || { totalInventoryValue: 0, healthy: 0, low: 0, out: 0 };

  return successResponse({
    totalInventoryValue: Number(totals.totalInventoryValue.toFixed(2)),
    statusCounts: {
      healthy: totals.healthy,
      low: totals.low,
      out: totals.out,
    },
    topProducts: topProducts.map((product) => ({
      ...product,
      _id: product._id.toString(),
      inventoryValue: Number(product.inventoryValue.toFixed(2)),
    })),
  });
});
