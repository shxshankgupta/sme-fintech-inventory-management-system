const mongoose = require('mongoose');

const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/inventory-db';

const products = [
  { name: 'Aster Wireless Scanner', sku: 'AST-SCAN-01', description: 'Compact wireless barcode scanner for retail counters.', category: 'Electronics', price: 89, stock: 24, lowStockThreshold: 8 },
  { name: 'Ledger Receipt Roll', sku: 'LED-ROLL-80', description: 'Thermal receipt paper rolls, 80 mm format.', category: 'Office', price: 4.5, stock: 160, lowStockThreshold: 40 },
  { name: 'Nimbus Cash Drawer', sku: 'NIM-DRAW-04', description: 'Locking steel cash drawer with removable till.', category: 'Hardware', price: 125, stock: 7, lowStockThreshold: 10 },
  { name: 'Pulse Card Reader', sku: 'PUL-READ-02', description: 'Tap, chip, and swipe card terminal.', category: 'Electronics', price: 219, stock: 12, lowStockThreshold: 6 },
  { name: 'Stock Count Labels', sku: 'STK-LABEL-10', description: 'Durable adhesive labels for shelving and bins.', category: 'Office', price: 12.75, stock: 85, lowStockThreshold: 20 },
  { name: 'Commerce Counter Stand', sku: 'COM-STAND-01', description: 'Adjustable tablet stand for point-of-sale workstations.', category: 'Hardware', price: 69, stock: 0, lowStockThreshold: 5 },
  { name: 'Merchant Tote Bag', sku: 'MER-TOTE-01', description: 'Reusable branded tote for order packing.', category: 'Other', price: 8, stock: 43, lowStockThreshold: 12 },
  { name: 'Daily Cashbook', sku: 'DAY-BOOK-01', description: 'Bound cashbook for daily store reconciliation.', category: 'Books', price: 15.5, stock: 18, lowStockThreshold: 8 },
];

async function seed() {
  await mongoose.connect(uri);
  const db = mongoose.connection.db;
  const now = new Date();
  const inserted = [];

  for (const product of products) {
    const result = await db.collection('products').updateOne(
      { sku: product.sku },
      {
        $setOnInsert: {
          ...product,
          isActive: true,
          soldCount: 0,
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true }
    );

    if (result.upsertedCount) {
      inserted.push({ _id: result.upsertedId, ...product });
    }
  }

  const logs = inserted
    .filter((product) => product.stock > 0)
    .map((product) => ({
          productId: product._id,
          previousStock: 0,
          newStock: product.stock,
          changeReason: 'import',
          changedBy: null,
          purchaseOrderId: null,
          createdAt: now,
          updatedAt: now,
        }));

  if (logs.length > 0) {
    await db.collection('stocklogs').insertMany(logs);
  }

  console.log(`Seed complete: ${inserted.length} products inserted, ${products.length - inserted.length} already present.`);
  await mongoose.disconnect();
}

seed().catch(async (error) => {
  console.error(error);
  await mongoose.disconnect();
  process.exit(1);
});
