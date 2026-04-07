import Alert from '@/models/Alert';

export async function syncLowStockAlert(product, session = null) {
  const filter = {
    productId: product._id,
    type: 'low-stock',
  };

  const alertDetails = {
    title:
      product.stock === 0
        ? `${product.name} is out of stock`
        : `${product.name} is running low`,
    message:
      product.stock === 0
        ? `${product.name} has reached 0 units and needs replenishment.`
        : `${product.name} is at ${product.stock} units, below the threshold of ${product.lowStockThreshold}.`,
    severity: product.stock === 0 ? 'high' : 'medium',
    threshold: product.lowStockThreshold,
    currentStock: product.stock,
    status: 'open',
  };

  if (product.stock < product.lowStockThreshold) {
    await Alert.findOneAndUpdate(
      filter,
      {
        $set: alertDetails,
      },
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
        session,
      }
    );
    return;
  }

  await Alert.updateMany(
    {
      ...filter,
      status: { $in: ['open', 'read'] },
    },
    {
      $set: {
        status: 'resolved',
        currentStock: product.stock,
        threshold: product.lowStockThreshold,
      },
    },
    { session }
  );
}
