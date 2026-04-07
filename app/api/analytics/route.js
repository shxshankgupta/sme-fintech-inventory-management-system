import connectDB from '@/lib/db';
import { requireAuth } from '@/lib/auth';
import { successResponse, withRouteHandler } from '@/lib/api';
import Alert from '@/models/Alert';
import Product from '@/models/Product';
import Transaction from '@/models/Transaction';

function startOfDay(date) {
  const value = new Date(date);
  value.setHours(0, 0, 0, 0);
  return value;
}

export const GET = withRouteHandler(async (request) => {
  await requireAuth(request, ['admin']);
  await connectDB();

  const successfulTransactionsPromise = Transaction.countDocuments({
    status: 'success',
  });
  const failedTransactionsPromise = Transaction.countDocuments({
    status: 'failed',
  });
  const totalTransactionsPromise = Transaction.countDocuments();
  const revenuePromise = Transaction.aggregate([
    { $match: { status: 'success' } },
    { $group: { _id: null, totalRevenue: { $sum: '$amount' } } },
  ]);
  const lowStockCountPromise = Product.countDocuments({
    $expr: { $lt: ['$stock', '$lowStockThreshold'] },
  });
  const inventorySummaryPromise = Product.aggregate([
    {
      $group: {
        _id: null,
        totalProducts: { $sum: 1 },
        activeProducts: {
          $sum: { $cond: ['$isActive', 1, 0] },
        },
        totalUnits: { $sum: '$stock' },
        inventoryValue: {
          $sum: { $multiply: ['$price', '$stock'] },
        },
        outOfStockCount: {
          $sum: { $cond: [{ $eq: ['$stock', 0] }, 1, 0] },
        },
      },
    },
  ]);
  const recentTransactionsPromise = Transaction.find({})
    .populate('userId', 'name email role')
    .populate('productId', 'name sku category price')
    .sort({ createdAt: -1 })
    .limit(8)
    .lean();
  const topSellingProductsPromise = Transaction.aggregate([
    { $match: { status: 'success' } },
    {
      $group: {
        _id: '$productId',
        unitsSold: { $sum: '$quantity' },
        revenue: { $sum: '$amount' },
      },
    },
    { $sort: { unitsSold: -1, revenue: -1 } },
    { $limit: 5 },
    {
      $lookup: {
        from: 'products',
        localField: '_id',
        foreignField: '_id',
        as: 'product',
      },
    },
    {
      $unwind: {
        path: '$product',
        preserveNullAndEmptyArrays: true,
      },
    },
  ]);

  const today = startOfDay(new Date());
  const sevenDaysAgo = startOfDay(new Date(today));
  sevenDaysAgo.setDate(today.getDate() - 6);

  const revenueTrendPromise = Transaction.aggregate([
    {
      $match: {
        status: 'success',
        createdAt: { $gte: sevenDaysAgo },
      },
    },
    {
      $group: {
        _id: {
          year: { $year: '$createdAt' },
          month: { $month: '$createdAt' },
          day: { $dayOfMonth: '$createdAt' },
        },
        revenue: { $sum: '$amount' },
        count: { $sum: 1 },
      },
    },
    {
      $sort: {
        '_id.year': 1,
        '_id.month': 1,
        '_id.day': 1,
      },
    },
  ]);

  const alertsPromise = Alert.find({ status: { $in: ['open', 'read'] } })
    .populate('productId', 'name sku stock lowStockThreshold')
    .sort({ updatedAt: -1 })
    .limit(6)
    .lean();

  const [
    totalTransactions,
    successfulTransactions,
    failedTransactions,
    revenueAggregate,
    lowStockCount,
    inventorySummaryAggregate,
    recentTransactions,
    topSellingProducts,
    revenueTrend,
    alerts,
  ] = await Promise.all([
    totalTransactionsPromise,
    successfulTransactionsPromise,
    failedTransactionsPromise,
    revenuePromise,
    lowStockCountPromise,
    inventorySummaryPromise,
    recentTransactionsPromise,
    topSellingProductsPromise,
    revenueTrendPromise,
    alertsPromise,
  ]);

  const revenueTrendMap = new Map(
    revenueTrend.map((item) => [
      `${item._id.year}-${item._id.month}-${item._id.day}`,
      item,
    ])
  );

  const dailyRevenue = Array.from({ length: 7 }).map((_, index) => {
    const date = new Date(sevenDaysAgo);
    date.setDate(sevenDaysAgo.getDate() + index);
    const key = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
    const trendItem = revenueTrendMap.get(key);

    return {
      label: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      revenue: Number((trendItem?.revenue ?? 0).toFixed(2)),
      count: trendItem?.count ?? 0,
    };
  });

  return successResponse({
    kpis: {
      totalRevenue: Number((revenueAggregate[0]?.totalRevenue ?? 0).toFixed(2)),
      totalTransactions,
      successfulTransactions,
      failedTransactions,
      lowStockCount,
    },
    inventorySummary: {
      totalProducts: inventorySummaryAggregate[0]?.totalProducts ?? 0,
      activeProducts: inventorySummaryAggregate[0]?.activeProducts ?? 0,
      totalUnits: inventorySummaryAggregate[0]?.totalUnits ?? 0,
      inventoryValue: Number(
        (inventorySummaryAggregate[0]?.inventoryValue ?? 0).toFixed(2)
      ),
      outOfStockCount: inventorySummaryAggregate[0]?.outOfStockCount ?? 0,
      lowStockCount,
    },
    recentTransactions: recentTransactions.map((transaction) => ({
      ...transaction,
      _id: transaction._id.toString(),
      userId: transaction.userId
        ? {
            _id: transaction.userId._id.toString(),
            name: transaction.userId.name,
            email: transaction.userId.email,
            role: transaction.userId.role,
          }
        : null,
      productId: transaction.productId
        ? {
            _id: transaction.productId._id.toString(),
            name: transaction.productId.name,
            sku: transaction.productId.sku,
            category: transaction.productId.category,
            price: transaction.productId.price,
          }
        : null,
    })),
    topSellingProducts: topSellingProducts.map((item) => ({
      productId: item._id?.toString(),
      name: item.product?.name ?? 'Archived product',
      sku: item.product?.sku ?? 'N/A',
      category: item.product?.category ?? 'Unknown',
      unitsSold: item.unitsSold,
      revenue: Number(item.revenue.toFixed(2)),
      stock: item.product?.stock ?? 0,
    })),
    dailyRevenue,
    alerts: alerts.map((alert) => ({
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
    })),
  });
});
