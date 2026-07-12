'use client';

import { useCallback, useEffect, useState } from 'react';
import AddProductForm from '@/components/AddProductForm';
import ReportsPanel from '@/components/stockpilot/ReportsPanel';
import ThemeToggle from '@/components/stockpilot/ThemeToggle';
import { useToast } from '@/components/providers/ToastProvider';

const AUTH_INITIAL = {
  name: '',
  email: '',
  password: '',
  role: 'user',
  adminRegistrationKey: '',
};

const USER_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'catalog', label: 'Products' },
  { id: 'transactions', label: 'Transactions' },
];

const ADMIN_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'orders', label: 'Purchase orders' },
  { id: 'reports', label: 'Reports' },
  { id: 'catalog', label: 'Products' },
  { id: 'transactions', label: 'Transactions' },
  { id: 'alerts', label: 'Alerts' },
];

function formatCurrency(value) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 2,
  }).format(value || 0);
}

function formatDate(value) {
  if (!value) return 'Not set';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value));
}

function paymentReference() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `SALE-${crypto.randomUUID()}`;
  }

  return `SALE-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
}

function stockStatus(product) {
  if (product.stock === 0) return { label: 'Out of stock', tone: 'danger' };
  if (product.stock < product.lowStockThreshold) return { label: 'Low stock', tone: 'warning' };
  return { label: 'Healthy stock', tone: 'success' };
}

function cn(...values) {
  return values.filter(Boolean).join(' ');
}

async function api(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body && !(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(url, { cache: 'no-store', ...options, headers });
  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(payload.error || 'Request failed');
    error.status = response.status;
    error.data = payload.data;
    throw error;
  }

  return payload.data;
}

export default function FintechPlatform() {
  const { pushToast } = useToast();
  const [user, setUser] = useState(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [authMode, setAuthMode] = useState('login');
  const [authForm, setAuthForm] = useState(AUTH_INITIAL);
  const [authLoading, setAuthLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [products, setProducts] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [reports, setReports] = useState(null);
  const [alerts, setAlerts] = useState([]);
  const [purchaseOrders, setPurchaseOrders] = useState([]);
  const [stockLogs, setStockLogs] = useState([]);
  const [selectedProductId, setSelectedProductId] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResult, setSearchResult] = useState(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [productBusy, setProductBusy] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [purchaseBusy, setPurchaseBusy] = useState({});
  const [orderBusy, setOrderBusy] = useState('');
  const [transactionFilter, setTransactionFilter] = useState('all');
  const [quantities, setQuantities] = useState({});
  const [adjustments, setAdjustments] = useState({});
  const [poForm, setPoForm] = useState({ supplierName: '', notes: '', lineItems: [] });
  const [poLine, setPoLine] = useState({ productId: '', quantity: '1', unitCost: '' });

  const isAdmin = user?.role === 'admin';
  const simulationEnabled = process.env.NEXT_PUBLIC_ENABLE_PAYMENT_SIMULATION === 'true';

  const loadSession = useCallback(async () => {
    setSessionLoading(true);
    try {
      const data = await api('/api/auth/me');
      setUser(data.user);
      setActiveTab(data.user.role === 'admin' ? 'overview' : 'catalog');
    } catch (requestError) {
      setUser(null);
    } finally {
      setSessionLoading(false);
    }
  }, []);

  const loadData = useCallback(async (currentUser) => {
    if (!currentUser) return;
    setLoading(true);
    setError('');

    try {
      const requests = [api('/api/products'), api('/api/transactions?limit=30')];

      if (currentUser.role === 'admin') {
        requests.push(api('/api/analytics'));
        requests.push(api('/api/reports/summary'));
        requests.push(api('/api/alerts?limit=20'));
        requests.push(api('/api/purchase-orders'));
      }

      const [productData, transactionData, analyticsData, reportData, alertData, orderData] = await Promise.all(requests);
      setProducts(productData.items || []);
      setTransactions(transactionData.items || []);
      setAnalytics(analyticsData || null);
      setReports(reportData || null);
      setAlerts(alertData?.items || []);
      setPurchaseOrders(orderData?.items || []);
    } catch (requestError) {
      setError(requestError.message || 'Unable to load StockPilot data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  useEffect(() => {
    if (user?._id) loadData(user);
  }, [loadData, user]);

  async function submitAuth(event) {
    event.preventDefault();
    setAuthLoading(true);

    try {
      const isLogin = authMode === 'login';
      const payload = isLogin
        ? { email: authForm.email, password: authForm.password }
        : {
            name: authForm.name,
            email: authForm.email,
            password: authForm.password,
            role: authForm.role,
            adminRegistrationKey: authForm.adminRegistrationKey || undefined,
          };
      const data = await api(isLogin ? '/api/auth/login' : '/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setUser(data.user);
      setActiveTab(data.user.role === 'admin' ? 'overview' : 'catalog');
      setAuthForm(AUTH_INITIAL);
      pushToast({ title: isLogin ? 'Welcome back' : 'Account created', tone: 'success' });
    } catch (requestError) {
      pushToast({ title: 'Could not continue', description: requestError.message, tone: 'error' });
    } finally {
      setAuthLoading(false);
      setSessionLoading(false);
    }
  }

  async function signOut() {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } finally {
      setUser(null);
      setProducts([]);
      setTransactions([]);
      setReports(null);
      setAnalytics(null);
      setAlerts([]);
      setPurchaseOrders([]);
      setSearchResult(null);
    }
  }

  async function createProduct(payload) {
    setProductBusy(true);
    try {
      await api('/api/products', { method: 'POST', body: JSON.stringify(payload) });
      pushToast({ title: 'Product created', description: `${payload.name} was added to inventory.`, tone: 'success' });
      await loadData(user);
    } catch (requestError) {
      pushToast({ title: 'Product creation failed', description: requestError.message, tone: 'error' });
      throw requestError;
    } finally {
      setProductBusy(false);
    }
  }

  async function importCsv(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    setImportBusy(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const data = await api('/api/products/import', { method: 'POST', body: formData });
      pushToast({
        title: `${data.inserted} products imported`,
        description: data.skipped ? `${data.skipped} rows were skipped.` : 'All rows were imported.',
        tone: 'success',
      });
      await loadData(user);
    } catch (requestError) {
      pushToast({ title: 'CSV import failed', description: requestError.message, tone: 'error' });
    } finally {
      event.target.value = '';
      setImportBusy(false);
    }
  }

  async function adjustStock(product) {
    const adjustment = Number(adjustments[product._id] || 0);
    if (!Number.isInteger(adjustment) || adjustment === 0) {
      pushToast({ title: 'Enter a non-zero stock adjustment', tone: 'error' });
      return;
    }

    setProductBusy(true);
    try {
      await api(`/api/products/${product._id}`, {
        method: 'PATCH',
        body: JSON.stringify({ stockAdjustment: adjustment }),
      });
      setAdjustments((current) => ({ ...current, [product._id]: '' }));
      pushToast({ title: 'Stock adjusted', description: `${product.name} was updated.`, tone: 'success' });
      await loadData(user);
      if (selectedProductId === product._id) await loadStockLogs(product._id);
    } catch (requestError) {
      pushToast({ title: 'Stock adjustment failed', description: requestError.message, tone: 'error' });
    } finally {
      setProductBusy(false);
    }
  }

  async function loadStockLogs(productId) {
    setSelectedProductId(productId);
    try {
      const data = await api(`/api/stock-logs?productId=${productId}`);
      setStockLogs(data.items || []);
    } catch (requestError) {
      pushToast({ title: 'Could not load stock history', description: requestError.message, tone: 'error' });
    }
  }

  async function submitAiSearch(event) {
    event.preventDefault();
    if (searchQuery.trim().length < 2) return;

    setSearchLoading(true);
    try {
      const data = await api('/api/ai-search', {
        method: 'POST',
        body: JSON.stringify({ query: searchQuery }),
      });
      setSearchResult(data);
    } catch (requestError) {
      pushToast({ title: 'AI search failed', description: requestError.message, tone: 'error' });
    } finally {
      setSearchLoading(false);
    }
  }

  async function purchaseProduct(product) {
    const quantity = Number(quantities[product._id] || 1);
    setPurchaseBusy((current) => ({ ...current, [product._id]: true }));
    try {
      await api('/api/transactions', {
        method: 'POST',
        body: JSON.stringify({
          productId: product._id,
          quantity,
          paymentReference: paymentReference(),
          paymentOutcome: 'auto',
        }),
      });
      pushToast({ title: 'Purchase submitted', description: `${quantity} unit${quantity > 1 ? 's' : ''} processed.`, tone: 'success' });
      await loadData(user);
    } catch (requestError) {
      pushToast({ title: 'Purchase failed', description: requestError.message, tone: 'error' });
    } finally {
      setPurchaseBusy((current) => ({ ...current, [product._id]: false }));
    }
  }

  function addPurchaseOrderLine() {
    const quantity = Number(poLine.quantity);
    const unitCost = Number(poLine.unitCost);
    if (!poLine.productId || !Number.isInteger(quantity) || quantity < 1 || unitCost < 0) {
      pushToast({ title: 'Complete the purchase order line', description: 'Choose a product, quantity, and unit cost.', tone: 'error' });
      return;
    }

    const product = products.find((item) => item._id === poLine.productId);
    setPoForm((current) => ({
      ...current,
      lineItems: [...current.lineItems, { ...poLine, quantity, unitCost, name: product?.name || 'Product' }],
    }));
    setPoLine({ productId: '', quantity: '1', unitCost: '' });
  }

  async function createPurchaseOrder(event) {
    event.preventDefault();
    if (!poForm.supplierName.trim() || poForm.lineItems.length === 0) {
      pushToast({ title: 'Purchase order is incomplete', description: 'Add a supplier and at least one line item.', tone: 'error' });
      return;
    }

    setOrderBusy('create');
    try {
      await api('/api/purchase-orders', {
        method: 'POST',
        body: JSON.stringify({
          supplierName: poForm.supplierName,
          notes: poForm.notes,
          lineItems: poForm.lineItems.map(({ productId, quantity, unitCost }) => ({ productId, quantity, unitCost })),
        }),
      });
      setPoForm({ supplierName: '', notes: '', lineItems: [] });
      pushToast({ title: 'Draft purchase order created', tone: 'success' });
      await loadData(user);
    } catch (requestError) {
      pushToast({ title: 'Could not create purchase order', description: requestError.message, tone: 'error' });
    } finally {
      setOrderBusy('');
    }
  }

  async function updatePurchaseOrder(order, action) {
    setOrderBusy(`${order._id}-${action}`);
    try {
      await api(`/api/purchase-orders/${order._id}`, {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      });
      pushToast({ title: action === 'order' ? 'Purchase order marked ordered' : 'Stock received and logged', tone: 'success' });
      await loadData(user);
    } catch (requestError) {
      pushToast({ title: 'Purchase order update failed', description: requestError.message, tone: 'error' });
    } finally {
      setOrderBusy('');
    }
  }

  async function checkoutPurchaseOrder(order, simulationOutcome) {
    setOrderBusy(`${order._id}-${simulationOutcome || 'checkout'}`);
    try {
      const data = await api('/api/checkout', {
        method: 'POST',
        body: JSON.stringify({ purchaseOrderId: order._id, simulationOutcome }),
      });
      if (data.checkoutUrl) {
        window.location.assign(data.checkoutUrl);
        return;
      }
      pushToast({ title: 'Simulated payment completed', description: 'Purchase order received and stock updated.', tone: 'success' });
      await loadData(user);
    } catch (requestError) {
      pushToast({ title: 'Checkout could not start', description: requestError.message, tone: 'error' });
    } finally {
      setOrderBusy('');
    }
  }

  async function updateAlert(alert, status) {
    try {
      await api(`/api/alerts/${alert._id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      setAlerts((current) => current.map((item) => (item._id === alert._id ? { ...item, status } : item)));
      pushToast({ title: `Alert marked ${status}`, tone: 'success' });
    } catch (requestError) {
      pushToast({ title: 'Alert update failed', description: requestError.message, tone: 'error' });
    }
  }

  if (sessionLoading) return <LoadingScreen />;
  if (!user) return <AuthScreen authMode={authMode} setAuthMode={setAuthMode} authForm={authForm} setAuthForm={setAuthForm} loading={authLoading} onSubmit={submitAuth} />;

  const tabs = isAdmin ? ADMIN_TABS : USER_TABS;
  const visibleProducts = searchResult?.items || products;
  const successfulTransactions = transactions.filter((transaction) => transaction.status === 'success');
  const personalSpend = successfulTransactions.reduce((total, transaction) => total + transaction.amount, 0);
  const userSummary = {
    totalInventoryValue: products.reduce((total, product) => total + product.price * product.stock, 0),
    statusCounts: {
      healthy: products.filter((product) => stockStatus(product).tone === 'success').length,
      low: products.filter((product) => stockStatus(product).tone === 'warning').length,
      out: products.filter((product) => stockStatus(product).tone === 'danger').length,
    },
  };

  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8 lg:py-6">
        <header className="sp-card p-4 sm:p-5">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-base font-bold text-accent-foreground">S</div>
              <div>
                <p className="text-lg font-semibold tracking-tight text-primary">StockPilot</p>
                <p className="text-sm text-secondary">Inventory operations workspace</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <ThemeToggle />
              <span className="hidden rounded-xl bg-surface-muted px-3 py-2 text-sm text-secondary sm:block">{user.name}</span>
              <button type="button" onClick={() => loadData(user)} className="sp-button-secondary">Refresh</button>
              <button type="button" onClick={signOut} className="sp-button-secondary">Sign out</button>
            </div>
          </div>
          <div className="mt-5 flex gap-2 overflow-x-auto pb-1">
            {tabs.map((tab) => (
              <button key={tab.id} type="button" onClick={() => setActiveTab(tab.id)} className={cn('whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium transition', activeTab === tab.id ? 'bg-accent text-accent-foreground' : 'bg-surface-muted text-secondary hover:text-primary')}>
                {tab.label}
              </button>
            ))}
          </div>
        </header>

        <section className="mt-4 sp-card p-4 sm:p-5">
          <form onSubmit={submitAiSearch} className="flex flex-col gap-3 md:flex-row">
            <div className="min-w-0 flex-1">
              <label htmlFor="ai-search" className="sr-only">AI inventory search</label>
              <input id="ai-search" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} className="sp-input" placeholder="Ask StockPilot: electronics under 10 units" />
            </div>
            <div className="flex gap-2">
              <button type="submit" disabled={searchLoading} className="sp-button-primary flex-1 md:flex-none">{searchLoading ? 'Searching...' : 'AI search'}</button>
              {searchResult ? <button type="button" onClick={() => { setSearchResult(null); setSearchQuery(''); }} className="sp-button-secondary">Clear</button> : null}
            </div>
          </form>
          {searchResult ? <p className="mt-3 text-sm text-secondary">{searchResult.message} {searchResult.items.length} matching products shown.</p> : null}
        </section>

        {error ? <div className="mt-4 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">{error}</div> : null}

        {activeTab === 'overview' ? (
          <Overview
            isAdmin={isAdmin}
            reports={isAdmin ? reports : userSummary}
            analytics={analytics}
            transactions={transactions}
            personalSpend={personalSpend}
            loading={loading}
          />
        ) : null}

        {activeTab === 'catalog' ? <section className="mt-6"><ProductCatalog products={visibleProducts} isAdmin={isAdmin} quantities={quantities} setQuantities={setQuantities} purchaseBusy={purchaseBusy} onPurchase={purchaseProduct} /></section> : null}

        {activeTab === 'inventory' && isAdmin ? (
          <section className="mt-6 space-y-6">
            <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
              <AddProductForm onSubmit={createProduct} loading={productBusy} />
              <div className="sp-card p-6">
                <p className="text-sm font-medium text-primary">Bulk import</p>
                <p className="mt-2 text-sm leading-6 text-secondary">Upload CSV columns: name, price, stock, category, SKU, threshold.</p>
                <label className="mt-5 flex cursor-pointer flex-col items-center rounded-xl border border-dashed border-border bg-surface-muted px-4 py-7 text-center transition hover:border-accent">
                  <span className="text-sm font-medium text-primary">{importBusy ? 'Importing...' : 'Choose CSV file'}</span>
                  <span className="mt-1 text-xs text-secondary">Up to 500 rows</span>
                  <input type="file" accept=".csv,text/csv" disabled={importBusy} onChange={importCsv} className="sr-only" />
                </label>
              </div>
            </div>
            <InventoryTable products={products} adjustments={adjustments} setAdjustments={setAdjustments} onAdjust={adjustStock} onHistory={loadStockLogs} busy={productBusy} />
            {selectedProductId ? <StockLogPanel logs={stockLogs} product={products.find((product) => product._id === selectedProductId)} /> : null}
          </section>
        ) : null}

        {activeTab === 'orders' && isAdmin ? <section className="mt-6"><PurchaseOrdersPanel products={products} orders={purchaseOrders} poForm={poForm} setPoForm={setPoForm} poLine={poLine} setPoLine={setPoLine} onAddLine={addPurchaseOrderLine} onCreate={createPurchaseOrder} onAction={updatePurchaseOrder} onCheckout={checkoutPurchaseOrder} busy={orderBusy} simulationEnabled={simulationEnabled} /></section> : null}

        {activeTab === 'reports' && isAdmin ? <section className="mt-6"><ReportsPanel summary={reports} loading={loading} /></section> : null}

        {activeTab === 'transactions' ? <section className="mt-6"><TransactionsPanel transactions={transactions} filter={transactionFilter} setFilter={setTransactionFilter} isAdmin={isAdmin} /></section> : null}

        {activeTab === 'alerts' && isAdmin ? <section className="mt-6"><AlertsPanel alerts={alerts} onUpdate={updateAlert} /></section> : null}
      </div>
    </main>
  );
}

function AuthScreen({ authMode, setAuthMode, authForm, setAuthForm, loading, onSubmit }) {
  const isLogin = authMode === 'login';

  return (
    <main className="min-h-screen bg-background p-4 sm:p-8">
      <div className="mx-auto grid min-h-[calc(100vh-2rem)] max-w-6xl overflow-hidden rounded-3xl border border-border bg-surface lg:grid-cols-[1.1fr_0.9fr]">
        <section className="flex flex-col justify-between bg-surface-muted p-8 sm:p-12">
          <div>
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent font-bold text-accent-foreground">S</div>
            <p className="mt-10 text-sm font-semibold uppercase tracking-[0.16em] text-accent">StockPilot</p>
            <h1 className="mt-4 max-w-lg text-4xl font-semibold tracking-tight text-primary sm:text-5xl">Clear inventory decisions, every day.</h1>
            <p className="mt-5 max-w-lg text-base leading-7 text-secondary">A focused operations workspace for stock visibility, supplier orders, audit history, and actionable reporting.</p>
          </div>
          <div className="mt-12 grid gap-3 sm:grid-cols-3">
            <MiniFeature label="Live stock" detail="Threshold-aware" />
            <MiniFeature label="Audit trail" detail="Every adjustment" />
            <MiniFeature label="Purchase orders" detail="Draft to received" />
          </div>
        </section>

        <section className="flex items-center p-8 sm:p-12">
          <div className="w-full">
            <p className="text-sm text-secondary">{isLogin ? 'Welcome back' : 'Start with StockPilot'}</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-primary">{isLogin ? 'Sign in to your workspace' : 'Create your workspace account'}</h2>
            <form onSubmit={onSubmit} className="mt-8 space-y-5">
              {!isLogin ? <Field label="Name"><input className="sp-input" required value={authForm.name} onChange={(event) => setAuthForm({ ...authForm, name: event.target.value })} placeholder="Ava Merchant" /></Field> : null}
              <Field label="Email"><input className="sp-input" required type="email" value={authForm.email} onChange={(event) => setAuthForm({ ...authForm, email: event.target.value })} placeholder="you@company.com" /></Field>
              <Field label="Password"><input className="sp-input" required type="password" value={authForm.password} onChange={(event) => setAuthForm({ ...authForm, password: event.target.value })} placeholder="At least 8 characters" /></Field>
              {!isLogin ? <>
                <Field label="Role"><select className="sp-input" value={authForm.role} onChange={(event) => setAuthForm({ ...authForm, role: event.target.value })}><option value="user">User</option><option value="admin">Admin</option></select></Field>
                {authForm.role === 'admin' ? <Field label="Admin registration key"><input className="sp-input" type="password" value={authForm.adminRegistrationKey} onChange={(event) => setAuthForm({ ...authForm, adminRegistrationKey: event.target.value })} /></Field> : null}
              </> : null}
              <button className="sp-button-primary w-full" disabled={loading}>{loading ? 'Please wait...' : isLogin ? 'Sign in' : 'Create account'}</button>
            </form>
            <button type="button" onClick={() => setAuthMode(isLogin ? 'register' : 'login')} className="mt-6 text-sm font-medium text-accent hover:opacity-80">{isLogin ? 'Need an account? Register' : 'Already have an account? Sign in'}</button>
          </div>
        </section>
      </div>
    </main>
  );
}

function Overview({ isAdmin, reports, analytics, transactions, personalSpend, loading }) {
  const stats = [
    { label: 'Inventory value', value: formatCurrency(reports?.totalInventoryValue), detail: 'Current stock at cost' },
    { label: 'Low stock', value: reports?.statusCounts?.low || 0, detail: 'Products below threshold' },
    { label: 'Out of stock', value: reports?.statusCounts?.out || 0, detail: 'Products unavailable now' },
    isAdmin ? { label: 'Revenue', value: formatCurrency(analytics?.kpis?.totalRevenue), detail: 'Successful transactions' } : { label: 'Your spend', value: formatCurrency(personalSpend), detail: 'Successful purchases' },
  ];

  return (
    <section className="mt-6 space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => <StatCard key={stat.label} {...stat} loading={loading} />)}
      </div>
      <div className="grid gap-6 xl:grid-cols-[1.3fr_0.7fr]">
        <section className="sp-card p-6">
          <p className="text-sm font-medium text-primary">Recent activity</p>
          <p className="mt-1 text-sm text-secondary">Latest transaction events in the workspace.</p>
          <div className="mt-5 divide-y divide-border">
            {transactions.slice(0, 6).map((transaction) => <ActivityRow key={transaction._id} transaction={transaction} />)}
            {transactions.length === 0 ? <EmptyState title="No activity yet" detail="Transactions will appear here as products are purchased." /> : null}
          </div>
        </section>
        <section className="sp-card p-6">
          <p className="text-sm font-medium text-primary">Inventory health</p>
          <p className="mt-1 text-sm text-secondary">Quick stock coverage breakdown.</p>
          <div className="mt-6 space-y-4">
            <HealthRow label="Healthy stock" value={reports?.statusCounts?.healthy || 0} tone="success" />
            <HealthRow label="Low stock" value={reports?.statusCounts?.low || 0} tone="warning" />
            <HealthRow label="Out of stock" value={reports?.statusCounts?.out || 0} tone="danger" />
          </div>
        </section>
      </div>
    </section>
  );
}

function ProductCatalog({ products, isAdmin, quantities, setQuantities, purchaseBusy, onPurchase }) {
  return (
    <div>
      <div className="mb-5 flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <div><h2 className="text-2xl font-semibold tracking-tight text-primary">Products</h2><p className="mt-1 text-sm text-secondary">{isAdmin ? 'Live catalog and stock state.' : 'Available products to purchase.'}</p></div>
        <span className="text-sm text-secondary">{products.length} results</span>
      </div>
      {products.length === 0 ? <EmptyState title="No products found" detail="Try a different search or create a new product." /> : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{products.map((product) => {
        const status = stockStatus(product);
        return <article key={product._id} className="sp-card flex flex-col p-5"><div className="flex items-start justify-between gap-3"><div><p className="text-xs font-medium uppercase tracking-[0.14em] text-secondary">{product.category}</p><h3 className="mt-2 text-lg font-semibold text-primary">{product.name}</h3><p className="mt-1 font-mono text-xs text-secondary">{product.sku}</p></div><StatusBadge {...status} /></div><p className="mt-4 min-h-10 text-sm leading-5 text-secondary">{product.description || 'No description provided.'}</p><div className="mt-5 grid grid-cols-2 border-y border-border py-4"><Metric label="Price" value={formatCurrency(product.price)} /><Metric label="Available" value={`${product.stock} units`} align="right" /></div>{!isAdmin ? <div className="mt-4 flex gap-2"><input type="number" min="1" max={Math.max(product.stock, 1)} className="sp-input w-20" value={quantities[product._id] || 1} onChange={(event) => setQuantities((current) => ({ ...current, [product._id]: event.target.value }))} /><button type="button" disabled={product.stock === 0 || purchaseBusy[product._id]} onClick={() => onPurchase(product)} className="sp-button-primary flex-1">{purchaseBusy[product._id] ? 'Processing...' : 'Purchase'}</button></div> : <p className="mt-4 text-sm text-secondary">Threshold: {product.lowStockThreshold} units</p>}</article>;
      })}</div>}
    </div>
  );
}

function InventoryTable({ products, adjustments, setAdjustments, onAdjust, onHistory, busy }) {
  return <section className="sp-card overflow-hidden"><div className="border-b border-border px-6 py-5"><h2 className="text-xl font-semibold text-primary">Stock control</h2><p className="mt-1 text-sm text-secondary">Every adjustment creates an audit log entry.</p></div><div className="overflow-x-auto"><table className="min-w-full divide-y divide-border text-sm"><thead className="bg-surface-muted text-left text-xs uppercase tracking-[0.14em] text-secondary"><tr><th className="px-6 py-3 font-medium">Product</th><th className="px-6 py-3 font-medium">Status</th><th className="px-6 py-3 font-medium">Stock</th><th className="px-6 py-3 font-medium">Adjustment</th><th className="px-6 py-3 font-medium">Audit</th></tr></thead><tbody className="divide-y divide-border">{products.map((product) => { const status = stockStatus(product); return <tr key={product._id}><td className="px-6 py-4"><p className="font-medium text-primary">{product.name}</p><p className="mt-1 font-mono text-xs text-secondary">{product.sku}</p></td><td className="px-6 py-4"><StatusBadge {...status} /></td><td className="px-6 py-4 text-secondary">{product.stock} <span className="text-xs">/ threshold {product.lowStockThreshold}</span></td><td className="px-6 py-4"><div className="flex gap-2"><input className="sp-input w-24" type="number" step="1" value={adjustments[product._id] || ''} placeholder="+/-" onChange={(event) => setAdjustments((current) => ({ ...current, [product._id]: event.target.value }))} /><button type="button" className="sp-button-primary" disabled={busy} onClick={() => onAdjust(product)}>Apply</button></div></td><td className="px-6 py-4"><button type="button" className="text-sm font-medium text-accent hover:opacity-80" onClick={() => onHistory(product._id)}>View history</button></td></tr>; })}</tbody></table></div></section>;
}

function StockLogPanel({ product, logs }) {
  return <section className="sp-card overflow-hidden"><div className="border-b border-border px-6 py-5"><h2 className="text-xl font-semibold text-primary">Stock history{product ? ` · ${product.name}` : ''}</h2></div><div className="divide-y divide-border">{logs.map((log) => <div key={log._id} className="flex flex-col gap-2 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-medium text-primary">{log.previousStock} → {log.newStock} units</p><p className="mt-1 text-sm text-secondary">{log.changeReason.replace('_', ' ')} · {log.changedBy?.name || 'System'}</p></div><p className="text-sm text-secondary">{formatDate(log.createdAt)}</p></div>)}{logs.length === 0 ? <EmptyState title="No stock history" detail="This product has no recorded changes yet." /> : null}</div></section>;
}

function PurchaseOrdersPanel({ products, orders, poForm, setPoForm, poLine, setPoLine, onAddLine, onCreate, onAction, onCheckout, busy, simulationEnabled }) {
  return <div className="grid gap-6 xl:grid-cols-[360px_1fr]"><section className="sp-card p-6"><h2 className="text-xl font-semibold text-primary">New purchase order</h2><p className="mt-1 text-sm text-secondary">Create a supplier order, then move it through draft, ordered, and received.</p><form onSubmit={onCreate} className="mt-6 space-y-4"><Field label="Supplier"><input className="sp-input" value={poForm.supplierName} onChange={(event) => setPoForm({ ...poForm, supplierName: event.target.value })} placeholder="Northstar Supplies" /></Field><Field label="Notes"><textarea className="min-h-20 w-full rounded-xl border border-border bg-surface p-3 text-sm text-primary outline-none focus:border-accent focus:ring-2 focus:ring-accent/20" value={poForm.notes} onChange={(event) => setPoForm({ ...poForm, notes: event.target.value })} placeholder="Optional order notes" /></Field><div className="rounded-xl bg-surface-muted p-4"><p className="text-sm font-medium text-primary">Add line item</p><div className="mt-3 space-y-3"><select className="sp-input" value={poLine.productId} onChange={(event) => setPoLine({ ...poLine, productId: event.target.value })}><option value="">Select product</option>{products.map((product) => <option key={product._id} value={product._id}>{product.name} · {product.sku}</option>)}</select><div className="grid grid-cols-2 gap-2"><input className="sp-input" type="number" min="1" value={poLine.quantity} onChange={(event) => setPoLine({ ...poLine, quantity: event.target.value })} placeholder="Units" /><input className="sp-input" type="number" min="0" step="0.01" value={poLine.unitCost} onChange={(event) => setPoLine({ ...poLine, unitCost: event.target.value })} placeholder="Unit cost" /></div><button type="button" className="sp-button-secondary w-full" onClick={onAddLine}>Add line</button></div></div>{poForm.lineItems.length > 0 ? <div className="space-y-2">{poForm.lineItems.map((item, index) => <div key={`${item.productId}-${index}`} className="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-sm"><span className="text-primary">{item.name} × {item.quantity}</span><button type="button" className="text-danger" onClick={() => setPoForm({ ...poForm, lineItems: poForm.lineItems.filter((_, itemIndex) => itemIndex !== index) })}>Remove</button></div>)}</div> : null}<button type="submit" className="sp-button-primary w-full" disabled={busy === 'create'}>{busy === 'create' ? 'Creating...' : 'Create draft'}</button></form></section><section className="space-y-4"><div><h2 className="text-2xl font-semibold tracking-tight text-primary">Purchase orders</h2><p className="mt-1 text-sm text-secondary">Supplier orders only increase stock when they are received.</p></div>{orders.length === 0 ? <EmptyState title="No purchase orders" detail="Create a draft to start restocking inventory." /> : orders.map((order) => <PurchaseOrderCard key={order._id} order={order} busy={busy} onAction={onAction} onCheckout={onCheckout} simulationEnabled={simulationEnabled} />)}</section></div>;
}

function PurchaseOrderCard({ order, busy, onAction, onCheckout, simulationEnabled }) {
  const total = order.lineItems.reduce((sum, item) => sum + item.quantity * item.unitCost, 0);
  return <article className="sp-card p-5"><div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between"><div><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold text-primary">{order.reference}</h3><OrderStatus status={order.status} /></div><p className="mt-2 text-sm text-secondary">{order.supplierName} · {order.lineItems.length} line item{order.lineItems.length !== 1 ? 's' : ''}</p></div><p className="text-lg font-semibold text-primary">{formatCurrency(total)}</p></div><div className="mt-4 divide-y divide-border rounded-xl border border-border">{order.lineItems.map((item, index) => <div key={`${item.productId?._id || index}`} className="flex items-center justify-between px-4 py-3 text-sm"><span className="text-primary">{item.productId?.name || 'Archived product'}</span><span className="text-secondary">{item.quantity} × {formatCurrency(item.unitCost)}</span></div>)}</div><div className="mt-4 flex flex-wrap gap-2">{order.status === 'draft' ? <><button type="button" className="sp-button-secondary" disabled={busy === `${order._id}-order`} onClick={() => onAction(order, 'order')}>Mark ordered</button><button type="button" className="sp-button-primary" disabled={busy.startsWith(order._id)} onClick={() => onCheckout(order)}>Checkout with Stripe</button>{simulationEnabled ? <><button type="button" className="sp-button-secondary" disabled={busy.startsWith(order._id)} onClick={() => onCheckout(order, 'success')}>Force success</button><button type="button" className="sp-button-secondary" disabled={busy.startsWith(order._id)} onClick={() => onCheckout(order, 'failed')}>Force failure</button></> : null}</> : null}{order.status === 'ordered' ? <button type="button" className="sp-button-primary" disabled={busy === `${order._id}-receive`} onClick={() => onAction(order, 'receive')}>Receive stock</button> : null}{order.status === 'received' ? <span className="text-sm text-secondary">Received {formatDate(order.receivedAt)}</span> : null}</div></article>;
}

function TransactionsPanel({ transactions, filter, setFilter, isAdmin }) {
  const filtered = filter === 'all' ? transactions : transactions.filter((transaction) => transaction.status === filter);
  return <section className="sp-card overflow-hidden"><div className="flex flex-col gap-4 border-b border-border p-6 lg:flex-row lg:items-center lg:justify-between"><div><h2 className="text-xl font-semibold text-primary">Transaction ledger</h2><p className="mt-1 text-sm text-secondary">Payment outcomes and completed inventory movements.</p></div><div className="flex flex-wrap gap-2">{['all', 'success', 'failed', 'pending'].map((item) => <button key={item} type="button" onClick={() => setFilter(item)} className={cn('rounded-xl px-3 py-2 text-sm font-medium', filter === item ? 'bg-accent text-accent-foreground' : 'bg-surface-muted text-secondary')}>{item === 'all' ? 'All' : item}</button>)}</div></div><div className="overflow-x-auto"><table className="min-w-full divide-y divide-border text-sm"><thead className="bg-surface-muted text-left text-xs uppercase tracking-[0.14em] text-secondary"><tr><th className="px-6 py-3 font-medium">Product</th>{isAdmin ? <th className="px-6 py-3 font-medium">Customer</th> : null}<th className="px-6 py-3 font-medium">Amount</th><th className="px-6 py-3 font-medium">Status</th><th className="px-6 py-3 font-medium">Time</th></tr></thead><tbody className="divide-y divide-border">{filtered.map((transaction) => <tr key={transaction._id}><td className="px-6 py-4"><p className="font-medium text-primary">{transaction.productId?.name || 'Archived product'}</p><p className="mt-1 font-mono text-xs text-secondary">{transaction.paymentReference}</p></td>{isAdmin ? <td className="px-6 py-4 text-secondary">{transaction.userId?.email || 'Unknown'}</td> : null}<td className="px-6 py-4 text-primary">{formatCurrency(transaction.amount)}</td><td className="px-6 py-4"><TransactionStatus status={transaction.status} /></td><td className="px-6 py-4 text-secondary">{formatDate(transaction.createdAt)}</td></tr>)}{filtered.length === 0 ? <tr><td colSpan={isAdmin ? 5 : 4} className="px-6 py-8"><EmptyState title="No transactions" detail="No transactions match this filter." /></td></tr> : null}</tbody></table></div></section>;
}

function AlertsPanel({ alerts, onUpdate }) {
  return <section className="sp-card p-6"><div><h2 className="text-xl font-semibold text-primary">Inventory alerts</h2><p className="mt-1 text-sm text-secondary">Items that need attention based on configured thresholds.</p></div><div className="mt-6 space-y-3">{alerts.map((alert) => <article key={alert._id} className="rounded-xl border border-border bg-surface-muted p-4"><div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"><div><div className="flex items-center gap-2"><StatusBadge label={alert.severity === 'high' ? 'High priority' : 'Low stock'} tone={alert.severity === 'high' ? 'danger' : 'warning'} /><span className="text-xs text-secondary">{alert.status}</span></div><h3 className="mt-3 font-semibold text-primary">{alert.title}</h3><p className="mt-1 text-sm leading-6 text-secondary">{alert.message}</p></div><div className="flex gap-2"><button type="button" className="sp-button-secondary" onClick={() => onUpdate(alert, 'read')}>Mark read</button><button type="button" className="sp-button-primary" onClick={() => onUpdate(alert, 'resolved')}>Resolve</button></div></div></article>)}{alerts.length === 0 ? <EmptyState title="No active alerts" detail="All monitored stock levels are healthy." /> : null}</div></section>;
}

function Field({ label, children }) { return <label className="block"><span className="sp-label">{label}</span>{children}</label>; }
function MiniFeature({ label, detail }) { return <div className="rounded-xl border border-border bg-surface p-4"><p className="text-sm font-semibold text-primary">{label}</p><p className="mt-1 text-xs text-secondary">{detail}</p></div>; }
function StatCard({ label, value, detail, loading }) { return <div className="sp-card p-5"><p className="text-sm text-secondary">{label}</p><p className={cn('mt-3 text-3xl font-semibold tracking-tight text-primary', loading && 'animate-pulse')}>{value}</p><p className="mt-2 text-sm text-secondary">{detail}</p></div>; }
function Metric({ label, value, align }) { return <div className={cn(align === 'right' && 'text-right')}><p className="text-xs text-secondary">{label}</p><p className="mt-1 text-sm font-semibold text-primary">{value}</p></div>; }
function ActivityRow({ transaction }) { return <div className="flex items-center justify-between gap-4 py-4"><div><p className="font-medium text-primary">{transaction.productId?.name || 'Archived product'}</p><p className="mt-1 text-sm text-secondary">{formatDate(transaction.createdAt)}</p></div><div className="text-right"><p className="font-medium text-primary">{formatCurrency(transaction.amount)}</p><TransactionStatus status={transaction.status} /></div></div>; }
function HealthRow({ label, value, tone }) { return <div className="flex items-center justify-between rounded-xl bg-surface-muted px-4 py-3"><StatusBadge label={label} tone={tone} /><span className="text-lg font-semibold text-primary">{value}</span></div>; }
function StatusBadge({ label, tone }) { const colors = { success: 'bg-success/15 text-success', warning: 'bg-warning/15 text-warning', danger: 'bg-danger/15 text-danger' }; return <span className={cn('inline-flex rounded-lg px-2.5 py-1 text-xs font-medium', colors[tone])}>{label}</span>; }
function TransactionStatus({ status }) { const values = { success: ['Success', 'success'], failed: ['Failed', 'danger'], pending: ['Pending', 'warning'] }; const [label, tone] = values[status] || [status, 'warning']; return <span className="mt-1 inline-block"><StatusBadge label={label} tone={tone} /></span>; }
function OrderStatus({ status }) { const values = { draft: ['Draft', 'warning'], ordered: ['Ordered', 'warning'], received: ['Received', 'success'] }; const [label, tone] = values[status] || [status, 'warning']; return <StatusBadge label={label} tone={tone} />; }
function EmptyState({ title, detail }) { return <div className="rounded-xl border border-dashed border-border bg-surface-muted px-5 py-8 text-center"><p className="font-medium text-primary">{title}</p><p className="mt-1 text-sm text-secondary">{detail}</p></div>; }
function LoadingScreen() { return <main className="flex min-h-screen items-center justify-center bg-background p-6"><div className="sp-card w-full max-w-sm p-8 text-center"><div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-border border-t-accent" /><p className="mt-4 text-sm text-secondary">Loading StockPilot...</p></div></main>; }
