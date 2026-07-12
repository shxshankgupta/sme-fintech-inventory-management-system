const baseUrl = process.env.STOCKPILOT_BASE_URL || 'http://localhost:3000';
const cookie = process.env.STOCKPILOT_USER_COOKIE;

if (!cookie) {
  console.error('Set STOCKPILOT_USER_COOKIE to a non-admin inventory-platform-auth cookie.');
  process.exit(1);
}

async function verify() {
  const response = await fetch(`${baseUrl}/api/products`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: cookie,
    },
    body: JSON.stringify({
      name: 'RBAC bypass attempt',
      sku: `RBAC-${Date.now()}`,
      price: 99,
      stock: 5,
      category: 'Office',
      lowStockThreshold: 2,
    }),
  });

  const body = await response.json().catch(() => ({}));

  if (response.status !== 401 && response.status !== 403) {
    console.error('RBAC verification failed:', response.status, body);
    process.exit(1);
  }

  console.log(`RBAC verification passed: POST /api/products returned ${response.status}.`);
}

verify().catch((error) => {
  console.error(error);
  process.exit(1);
});
