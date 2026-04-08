'use client';

import { useCallback, useEffect, useState } from 'react';
import AddProductForm from '@/components/AddProductForm';
import { useToast } from '@/components/providers/ToastProvider';

const AUTH_INITIAL_STATE = {
  name: '',
  email: '',
  password: '',
  role: 'user',
  adminRegistrationKey: '',
};

const PERSONAL_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'catalog', label: 'Products' },
  { id: 'transactions', label: 'Transactions' },
];

const ADMIN_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'catalog', label: 'Products' },
  { id: 'transactions', label: 'Transactions' },
  { id: 'alerts', label: 'Alerts' },
];

const TRANSACTION_FILTERS = ['all', 'success', 'failed', 'pending'];

function formatCurrency(value) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 2,
  }).format(value || 0);
}

function formatCompactNumber(value) {
  return new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value || 0);
}

function formatDate(value) {
  if (!value) {
    return 'N/A';
  }

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value));
}

function createPaymentReference() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `PAY-${crypto.randomUUID()}`;
  }

  return `PAY-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
}

async function requestJson(url, options = {}) {
  const headers = { ...(options.headers || {}) };

  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(url, {
    cache: 'no-store',
    ...options,
    headers,
  });

  let payload = {};

  try {
    payload = await response.json();
  } catch (error) {
    payload = {};
  }

  if (!response.ok) {
    const requestError = new Error(payload.error || 'Request failed');
    requestError.status = response.status;
    requestError.details = payload.details;
    requestError.payload = payload.data;
    throw requestError;
  }

  return payload.data;
}

function getInventoryStatus(product) {
  if (product.stock === 0) {
    return 'out';
  }

  if (product.stock < product.lowStockThreshold) {
    return 'low';
  }

  return 'healthy';
}

function cn(...values) {
  return values.filter(Boolean).join(' ');
}

export default function FintechPlatform() {
  const { pushToast } = useToast();

  const [session, setSession] = useState(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [authMode, setAuthMode] = useState('login');
  const [authForm, setAuthForm] = useState(AUTH_INITIAL_STATE);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [activeTab, setActiveTab] = useState('overview');
  const [transactionFilter, setTransactionFilter] = useState('all');
  const [paymentMode, setPaymentMode] = useState('auto');

  const [products, setProducts] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [alerts, setAlerts] = useState([]);
  const [inventoryDrafts, setInventoryDrafts] = useState({});
  const [purchaseQuantities, setPurchaseQuantities] = useState({});

  const [loadingState, setLoadingState] = useState({
    core: false,
    transactions: false,
    createProduct: false,
    inventory: '',
    alerts: '',
  });
  const [processingPurchases, setProcessingPurchases] = useState({});
  const [screenError, setScreenError] = useState('');

  const loadSession = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setSessionLoading(true);
    }

    try {
      const data = await requestJson('/api/auth/me');
      setSession(data.user);
      setActiveTab(data.user.role === 'admin' ? 'overview' : 'catalog');
    } catch (error) {
      setSession(null);
    } finally {
      if (!silent) {
        setSessionLoading(false);
      }
    }
  }, []);

  const loadCoreData = useCallback(async (currentUser) => {
    if (!currentUser) {
      return;
    }

    setLoadingState((currentState) => ({ ...currentState, core: true }));
    setScreenError('');

    try {
      const requests = [requestJson('/api/products')];

      if (currentUser.role === 'admin') {
        requests.push(requestJson('/api/analytics'));
        requests.push(requestJson('/api/alerts?limit=12'));
      }

      const [productsResponse, analyticsResponse, alertsResponse] = await Promise.all(requests);

      setProducts(productsResponse.items || []);
      setAnalytics(analyticsResponse || null);
      setAlerts(alertsResponse?.items || analyticsResponse?.alerts || []);
      setInventoryDrafts({});
      setPurchaseQuantities({});
    } catch (error) {
      setScreenError(error.message || 'Unable to load dashboard data');
    } finally {
      setLoadingState((currentState) => ({ ...currentState, core: false }));
    }
  }, []);

  const loadTransactions = useCallback(async (currentUser, nextFilter = 'all') => {
    if (!currentUser) {
      return;
    }

    setLoadingState((currentState) => ({ ...currentState, transactions: true }));

    try {
      const search = new URLSearchParams();

      if (nextFilter !== 'all') {
        search.set('status', nextFilter);
      }

      search.set('limit', currentUser.role === 'admin' ? '20' : '12');

      const data = await requestJson(`/api/transactions?${search.toString()}`);
      setTransactions(data.items || []);
    } catch (error) {
      setScreenError(error.message || 'Unable to load transactions');
    } finally {
      setLoadingState((currentState) => ({ ...currentState, transactions: false }));
    }
  }, []);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  useEffect(() => {
    if (!session?._id) {
      return;
    }

    loadCoreData(session);
  }, [loadCoreData, session]);

  useEffect(() => {
    if (!session?._id) {
      return;
    }

    loadTransactions(session, transactionFilter);
  }, [loadTransactions, session, transactionFilter]);

  async function handleAuthSubmit(event) {
    event.preventDefault();
    setAuthSubmitting(true);

    try {
      const endpoint = authMode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const payload =
        authMode === 'login'
          ? {
              email: authForm.email,
              password: authForm.password,
            }
          : {
              name: authForm.name,
              email: authForm.email,
              password: authForm.password,
              role: authForm.role,
              adminRegistrationKey: authForm.adminRegistrationKey || undefined,
            };

      const data = await requestJson(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      setSession(data.user);
      setAuthForm(AUTH_INITIAL_STATE);
      setActiveTab(data.user.role === 'admin' ? 'overview' : 'catalog');
      pushToast({
        title: authMode === 'login' ? 'Signed in' : 'Account created',
        description: `Welcome ${data.user.name}`,
        tone: 'success',
      });
    } catch (error) {
      pushToast({
        title: 'Authentication failed',
        description: error.message,
        tone: 'error',
      });
    } finally {
      setAuthSubmitting(false);
      setSessionLoading(false);
    }
  }

  async function handleLogout() {
    await requestJson('/api/auth/logout', { method: 'POST' });
    setSession(null);
    setProducts([]);
    setTransactions([]);
    setAnalytics(null);
    setAlerts([]);
    setScreenError('');
    pushToast({
      title: 'Signed out',
      description: 'Session cleared successfully',
      tone: 'success',
    });
  }

  async function handleCreateProduct(payload) {
    setLoadingState((currentState) => ({ ...currentState, createProduct: true }));

    try {
      await requestJson('/api/products', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      pushToast({
        title: 'Product created',
        description: `${payload.name} is now available`,
        tone: 'success',
      });
      await Promise.all([loadCoreData(session), loadTransactions(session, transactionFilter)]);
    } catch (error) {
      pushToast({
        title: 'Product creation failed',
        description: error.message,
        tone: 'error',
      });
      throw error;
    } finally {
      setLoadingState((currentState) => ({ ...currentState, createProduct: false }));
    }
  }

  async function handleInventorySave(product) {
    const draft = inventoryDrafts[product._id] || {};
    const payload = {};

    if (draft.price !== undefined && Number(draft.price) !== Number(product.price)) {
      payload.price = Number(draft.price);
    }

    if (
      draft.lowStockThreshold !== undefined &&
      Number(draft.lowStockThreshold) !== Number(product.lowStockThreshold)
    ) {
      payload.lowStockThreshold = Number(draft.lowStockThreshold);
    }

    if (draft.isActive !== undefined && draft.isActive !== product.isActive) {
      payload.isActive = draft.isActive;
    }

    if (draft.stockAdjustment !== undefined && Number(draft.stockAdjustment) !== 0) {
      payload.stockAdjustment = Number(draft.stockAdjustment);
    }

    if (Object.keys(payload).length === 0) {
      pushToast({
        title: 'No changes to save',
        description: product.name,
      });
      return;
    }

    setLoadingState((currentState) => ({ ...currentState, inventory: product._id }));

    try {
      await requestJson(`/api/products/${product._id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      pushToast({
        title: 'Inventory updated',
        description: product.name,
        tone: 'success',
      });
      await loadCoreData(session);
    } catch (error) {
      pushToast({
        title: 'Inventory update failed',
        description: error.message,
        tone: 'error',
      });
    } finally {
      setLoadingState((currentState) => ({ ...currentState, inventory: '' }));
    }
  }

  async function handlePurchase(product) {
    const quantity = Number(purchaseQuantities[product._id] || 1);

    if (!quantity || quantity < 1) {
      pushToast({
        title: 'Invalid quantity',
        description: 'Choose at least one unit',
        tone: 'error',
      });
      return;
    }

    setProcessingPurchases((currentPurchases) => ({
      ...currentPurchases,
      [product._id]: true,
    }));

    try {
      await requestJson('/api/transactions', {
        method: 'POST',
        body: JSON.stringify({
          productId: product._id,
          quantity,
          paymentReference: createPaymentReference(),
          paymentOutcome: paymentMode,
        }),
      });

      pushToast({
        title: 'Purchase successful',
        description: `${quantity} unit${quantity > 1 ? 's' : ''} processed`,
        tone: 'success',
      });
      setPurchaseQuantities((currentQuantities) => ({
        ...currentQuantities,
        [product._id]: 1,
      }));
      await Promise.all([loadCoreData(session), loadTransactions(session, transactionFilter)]);
    } catch (error) {
      pushToast({
        title: error.status === 402 ? 'Payment declined' : 'Purchase failed',
        description: error.message,
        tone: 'error',
      });
      await loadTransactions(session, transactionFilter);
    } finally {
      setProcessingPurchases((currentPurchases) => ({
        ...currentPurchases,
        [product._id]: false,
      }));
    }
  }

  async function handleAlertStatus(alertId, status) {
    setLoadingState((currentState) => ({ ...currentState, alerts: alertId }));

    try {
      await requestJson(`/api/alerts/${alertId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      pushToast({
        title: 'Alert updated',
        description: `Marked as ${status}`,
        tone: 'success',
      });
      await loadCoreData(session);
    } catch (error) {
      pushToast({
        title: 'Alert update failed',
        description: error.message,
        tone: 'error',
      });
    } finally {
      setLoadingState((currentState) => ({ ...currentState, alerts: '' }));
    }
  }

  const tabs = session?.role === 'admin' ? ADMIN_TABS : PERSONAL_TABS;
  const recentTransactions =
    session?.role === 'admin' ? analytics?.recentTransactions || [] : transactions.slice(0, 5);
  const userSuccessfulTransactions = transactions.filter(
    (transaction) => transaction.status === 'success'
  );
  const userFailedTransactions = transactions.filter(
    (transaction) => transaction.status === 'failed'
  );
  const personalSpend = userSuccessfulTransactions.reduce(
    (total, transaction) => total + transaction.amount,
    0
  );

  if (sessionLoading) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <div className="mx-auto flex min-h-screen max-w-7xl items-center justify-center px-6 py-8">
          <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-8 text-center">
            <div className="mx-auto h-10 w-10 rounded-full border border-border border-t-primary animate-spin" />
            <p className="mt-6 text-sm text-secondary">Loading workspace</p>
          </div>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <div className="mx-auto max-w-7xl px-6 py-8 lg:px-8">
          <div className="grid min-h-[calc(100vh-4rem)] gap-8 lg:grid-cols-[1.15fr_0.85fr]">
            <div className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-8">
              <div>
                <div className="inline-flex rounded-full border border-border bg-card px-3 py-1 text-xs font-normal uppercase tracking-[0.2em] text-secondary">
                  Inventory Platform
                </div>
                <h1 className="mt-8 max-w-2xl text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
                  Merchant operations in a minimal black control panel.
                </h1>
                <p className="mt-6 max-w-xl text-base font-normal leading-7 text-secondary">
                  Secure inventory workflows, transaction-safe purchasing, role-aware access,
                  alerts, and analytics in a clean interface built for real product demos.
                </p>
              </div>

              <div className="grid gap-4 pt-10 sm:grid-cols-3">
                <FeatureCard
                  title="Atomic"
                  description="Inventory deductions with transaction safety."
                />
                <FeatureCard
                  title="Role-based"
                  description="Separate admin and user workflows."
                />
                <FeatureCard
                  title="Actionable"
                  description="Alerts, analytics, and recent activity."
                />
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-surface p-8">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-normal text-secondary">Secure access</p>
                  <h2 className="mt-2 text-2xl font-semibold text-foreground">
                    {authMode === 'login' ? 'Sign in' : 'Create account'}
                  </h2>
                </div>
                <span className="rounded-full border border-border bg-card px-3 py-1 text-xs font-normal text-secondary">
                  {authMode === 'login' ? 'Login' : 'Register'}
                </span>
              </div>

              <form onSubmit={handleAuthSubmit} className="mt-8 space-y-5">
                {authMode === 'register' ? (
                  <Field label="Name">
                    <input
                      type="text"
                      value={authForm.name}
                      onChange={(event) =>
                        setAuthForm({ ...authForm, name: event.target.value })
                      }
                      required
                      className="input"
                      placeholder="Ava Merchant"
                    />
                  </Field>
                ) : null}

                <Field label="Email">
                  <input
                    type="email"
                    value={authForm.email}
                    onChange={(event) =>
                      setAuthForm({ ...authForm, email: event.target.value })
                    }
                    required
                    className="input"
                    placeholder="merchant@company.com"
                  />
                </Field>

                <Field label="Password">
                  <input
                    type="password"
                    value={authForm.password}
                    onChange={(event) =>
                      setAuthForm({ ...authForm, password: event.target.value })
                    }
                    required
                    className="input"
                    placeholder="••••••••"
                  />
                </Field>

                {authMode === 'register' ? (
                  <>
                    <Field label="Role">
                      <select
                        value={authForm.role}
                        onChange={(event) =>
                          setAuthForm({ ...authForm, role: event.target.value })
                        }
                        className="input"
                      >
                        <option value="user">User</option>
                        <option value="admin">Admin</option>
                      </select>
                    </Field>

                    {authForm.role === 'admin' ? (
                      <Field label="Admin registration key">
                        <input
                          type="password"
                          value={authForm.adminRegistrationKey}
                          onChange={(event) =>
                            setAuthForm({
                              ...authForm,
                              adminRegistrationKey: event.target.value,
                            })
                          }
                          className="input"
                          placeholder="Admin key"
                        />
                      </Field>
                    ) : null}
                  </>
                ) : null}

                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="btn-primary w-full"
                >
                  {authSubmitting
                    ? authMode === 'login'
                      ? 'Signing in...'
                      : 'Creating account...'
                    : authMode === 'login'
                      ? 'Sign in'
                      : 'Create account'}
                </button>
              </form>

              <button
                type="button"
                onClick={() => setAuthMode(authMode === 'login' ? 'register' : 'login')}
                className="mt-6 text-sm font-normal text-secondary transition hover:text-foreground"
              >
                {authMode === 'login'
                  ? 'Need an account? Register'
                  : 'Already have an account? Sign in'}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-7xl px-6 py-8 lg:px-8">
        <header className="rounded-2xl border border-border bg-surface p-6">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <div className="inline-flex rounded-full border border-border bg-card px-3 py-1 text-xs font-normal uppercase tracking-[0.2em] text-secondary">
                Merchant Treasury OS
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <h1 className="text-3xl font-semibold tracking-tight text-foreground">
                  {session.role === 'admin' ? 'Operations dashboard' : 'Merchant workspace'}
                </h1>
                <RolePill role={session.role} />
              </div>
              <p className="mt-3 text-sm font-normal text-secondary">
                {session.role === 'admin'
                  ? 'Monitor inventory, payments, analytics, and low-stock alerts.'
                  : 'Browse products, submit purchases, and review transaction history.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="rounded-xl border border-border bg-card px-4 py-3 text-sm font-normal text-foreground">
                <span>{session.name}</span>
                <span className="ml-2 text-secondary">{session.email}</span>
              </div>
              <button
                type="button"
                onClick={() => Promise.all([loadCoreData(session), loadTransactions(session)])}
                className="btn-secondary"
              >
                Refresh
              </button>
              <button type="button" onClick={handleLogout} className="btn-secondary">
                Sign out
              </button>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-2">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'rounded-xl px-4 py-2 text-sm font-normal transition',
                  activeTab === tab.id
                    ? 'bg-foreground text-background'
                    : 'border border-border bg-card text-secondary hover:text-foreground'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </header>

        {screenError ? (
          <div className="mt-6 rounded-2xl border border-error bg-surface px-5 py-4 text-sm font-normal text-error">
            {screenError}
          </div>
        ) : null}

        {activeTab === 'overview' ? (
          <section className="mt-6 space-y-6">
            {session.role === 'admin' ? (
              <>
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
                  <StatCard
                    label="Revenue"
                    value={formatCurrency(analytics?.kpis?.totalRevenue || 0)}
                    detail="Successful payments"
                  />
                  <StatCard
                    label="Transactions"
                    value={formatCompactNumber(analytics?.kpis?.totalTransactions || 0)}
                    detail="All purchase attempts"
                  />
                  <StatCard
                    label="Successful"
                    value={formatCompactNumber(analytics?.kpis?.successfulTransactions || 0)}
                    detail="Captured orders"
                  />
                  <StatCard
                    label="Failed"
                    value={formatCompactNumber(analytics?.kpis?.failedTransactions || 0)}
                    detail="Declined attempts"
                  />
                  <StatCard
                    label="Low stock"
                    value={formatCompactNumber(analytics?.kpis?.lowStockCount || 0)}
                    detail="Needs review"
                  />
                </div>

                <div className="grid gap-6 xl:grid-cols-[1.35fr_0.95fr]">
                  <Panel
                    title="Revenue overview"
                    subtitle="Last 7 days of successful transaction activity"
                  >
                    <RevenueChart data={analytics?.dailyRevenue || []} />
                  </Panel>
                  <Panel
                    title="Inventory summary"
                    subtitle="Current operational snapshot"
                  >
                    <div className="grid gap-4 sm:grid-cols-2">
                      <MiniStat
                        label="Products"
                        value={analytics?.inventorySummary?.totalProducts || 0}
                      />
                      <MiniStat
                        label="Active SKUs"
                        value={analytics?.inventorySummary?.activeProducts || 0}
                      />
                      <MiniStat
                        label="Units"
                        value={analytics?.inventorySummary?.totalUnits || 0}
                      />
                      <MiniStat
                        label="Inventory value"
                        value={formatCurrency(analytics?.inventorySummary?.inventoryValue || 0)}
                      />
                    </div>
                  </Panel>
                </div>

                <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
                  <Panel
                    title="Recent transactions"
                    subtitle="Latest payment attempts across the platform"
                  >
                    <TransactionTable transactions={recentTransactions} isAdmin />
                  </Panel>
                  <Panel
                    title="Top selling products"
                    subtitle="Products ranked by completed volume"
                  >
                    <TopSellingList items={analytics?.topSellingProducts || []} />
                  </Panel>
                </div>
              </>
            ) : (
              <>
                <div className="grid gap-4 md:grid-cols-3">
                  <StatCard
                    label="Completed"
                    value={userSuccessfulTransactions.length}
                    detail="Successful purchases"
                  />
                  <StatCard
                    label="Failed"
                    value={userFailedTransactions.length}
                    detail="Declined or rejected"
                  />
                  <StatCard
                    label="Spend"
                    value={formatCurrency(personalSpend)}
                    detail="Captured payment volume"
                  />
                </div>

                <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
                  <Panel
                    title="Recent purchases"
                    subtitle="Your latest transaction activity"
                  >
                    <TransactionTable transactions={recentTransactions} />
                  </Panel>
                  <Panel
                    title="Inventory state"
                    subtitle="Availability across the catalog"
                  >
                    <div className="grid gap-4">
                      <MiniStat
                        label="Available products"
                        value={products.filter((product) => product.stock > 0).length}
                      />
                      <MiniStat
                        label="Low stock"
                        value={
                          products.filter((product) => getInventoryStatus(product) === 'low')
                            .length
                        }
                      />
                      <MiniStat
                        label="Out of stock"
                        value={products.filter((product) => product.stock === 0).length}
                      />
                    </div>
                  </Panel>
                </div>
              </>
            )}
          </section>
        ) : null}

        {activeTab === 'inventory' && session.role === 'admin' ? (
          <section className="mt-6 space-y-6">
            <AddProductForm
              onSubmit={handleCreateProduct}
              loading={loadingState.createProduct}
            />
            <Panel
              title="Inventory management"
              subtitle="Update stock, thresholds, pricing, and product status"
            >
              <InventoryTable
                products={products}
                drafts={inventoryDrafts}
                onDraftChange={setInventoryDrafts}
                onSave={handleInventorySave}
                loadingId={loadingState.inventory}
              />
            </Panel>
          </section>
        ) : null}

        {activeTab === 'catalog' ? (
          <section className="mt-6 space-y-6">
            <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
              <Panel
                title="Purchase controls"
                subtitle="Select payment simulation mode"
              >
                <div className="space-y-3">
                  {[
                    { value: 'auto', label: 'Auto', description: 'Uses configured failure rate' },
                    { value: 'success', label: 'Force success', description: 'Always succeed' },
                    { value: 'failed', label: 'Force failure', description: 'Always decline' },
                  ].map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setPaymentMode(option.value)}
                      className={cn(
                        'w-full rounded-2xl border px-4 py-4 text-left transition',
                        paymentMode === option.value
                          ? 'border-foreground bg-card text-foreground'
                          : 'border-border bg-surface text-secondary hover:text-foreground'
                      )}
                    >
                      <p className="text-sm font-semibold">{option.label}</p>
                      <p className="mt-1 text-sm font-normal text-secondary">
                        {option.description}
                      </p>
                    </button>
                  ))}
                </div>
              </Panel>

              <ProductCatalog
                products={products.filter((product) => product.isActive)}
                purchaseQuantities={purchaseQuantities}
                onQuantityChange={setPurchaseQuantities}
                onPurchase={handlePurchase}
                processingPurchases={processingPurchases}
              />
            </div>
          </section>
        ) : null}

        {activeTab === 'transactions' ? (
          <section className="mt-6 space-y-6">
            <div className="rounded-2xl border border-border bg-surface p-6">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <h2 className="text-2xl font-semibold text-foreground">
                    Transaction history
                  </h2>
                  <p className="mt-2 text-sm font-normal text-secondary">
                    {session.role === 'admin'
                      ? 'All payment attempts across the platform'
                      : 'Your purchase history'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {TRANSACTION_FILTERS.map((filter) => (
                    <button
                      key={filter}
                      type="button"
                      onClick={() => setTransactionFilter(filter)}
                      className={cn(
                        'rounded-xl px-4 py-2 text-sm font-normal transition',
                        transactionFilter === filter
                          ? 'bg-foreground text-background'
                          : 'border border-border bg-card text-secondary hover:text-foreground'
                      )}
                    >
                      {filter === 'all'
                        ? 'All'
                        : filter.charAt(0).toUpperCase() + filter.slice(1)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <Panel
              title="Ledger"
              subtitle="Status, amounts, references, and timestamps"
            >
              {loadingState.transactions ? (
                <TableSkeleton />
              ) : (
                <TransactionTable
                  transactions={transactions}
                  isAdmin={session.role === 'admin'}
                />
              )}
            </Panel>
          </section>
        ) : null}

        {activeTab === 'alerts' && session.role === 'admin' ? (
          <section className="mt-6">
            <Panel title="Low-stock alerts" subtitle="Open issues that require attention">
              <AlertList
                alerts={alerts}
                isLoading={loadingState.alerts}
                onUpdate={handleAlertStatus}
              />
            </Panel>
          </section>
        ) : null}

        {loadingState.core && activeTab !== 'transactions' ? (
          <div className="mt-6">
            <TableSkeleton />
          </div>
        ) : null}
      </div>
    </div>
  );
}

function FeatureCard({ title, description }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-6">
      <p className="text-lg font-semibold text-foreground">{title}</p>
      <p className="mt-2 text-sm font-normal leading-6 text-secondary">{description}</p>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-normal text-secondary">{label}</span>
      {children}
    </label>
  );
}

function Panel({ title, subtitle, children }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-6">
      <div className="mb-6">
        <h3 className="text-xl font-semibold text-foreground">{title}</h3>
        <p className="mt-2 text-sm font-normal text-secondary">{subtitle}</p>
      </div>
      {children}
    </div>
  );
}

function StatCard({ label, value, detail }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-6">
      <p className="text-sm font-normal text-secondary">{label}</p>
      <p className="mt-4 text-3xl font-semibold tracking-tight text-foreground">{value}</p>
      <p className="mt-2 text-sm font-normal text-secondary">{detail}</p>
    </div>
  );
}

function MiniStat({ label, value }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-5">
      <p className="text-sm font-normal text-secondary">{label}</p>
      <p className="mt-3 text-2xl font-semibold text-foreground">{value}</p>
    </div>
  );
}

function RevenueChart({ data }) {
  if (!data.length) {
    return <EmptyState title="No revenue data" description="Successful transactions will appear here." />;
  }

  const maxRevenue = Math.max(...data.map((item) => item.revenue), 1);

  return (
    <div className="rounded-2xl border border-border bg-card p-5">
      <div className="flex h-64 items-end gap-3">
        {data.map((item) => (
          <div key={item.label} className="flex flex-1 flex-col items-center gap-3">
            <div className="flex h-full w-full items-end rounded-xl bg-surface p-2">
              <div
                className="w-full rounded-lg bg-white"
                style={{
                  height: `${Math.max((item.revenue / maxRevenue) * 100, item.revenue > 0 ? 8 : 0)}%`,
                }}
              />
            </div>
            <div className="text-center">
              <p className="text-sm font-normal text-foreground">
                {formatCurrency(item.revenue)}
              </p>
              <p className="mt-1 text-xs font-normal text-secondary">
                {item.label} · {item.count} txns
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function TopSellingList({ items }) {
  if (!items.length) {
    return (
      <EmptyState
        title="No completed sales"
        description="Successful purchases will populate this list."
      />
    );
  }

  return (
    <div className="space-y-3">
      {items.map((item, index) => (
        <div
          key={item.productId || item.sku}
          className="rounded-2xl border border-border bg-card p-5"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-foreground">
                {index + 1}. {item.name}
              </p>
              <p className="mt-2 text-sm font-normal text-secondary">
                {item.sku} · {item.category}
              </p>
            </div>
            <div className="text-right">
              <p className="text-sm font-semibold text-foreground">{item.unitsSold} units</p>
              <p className="mt-2 text-sm font-normal text-secondary">
                {formatCurrency(item.revenue)}
              </p>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function ProductCatalog({
  products,
  purchaseQuantities,
  onQuantityChange,
  onPurchase,
  processingPurchases,
}) {
  if (!products.length) {
    return (
      <Panel title="Products" subtitle="No active products available">
        <EmptyState
          title="Catalog is empty"
          description="Products created by admins will appear here."
        />
      </Panel>
    );
  }

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {products.map((product) => {
        const status = getInventoryStatus(product);

        return (
          <div key={product._id} className="rounded-2xl border border-border bg-surface p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-normal uppercase tracking-[0.16em] text-secondary">
                  {product.category}
                </p>
                <h3 className="mt-3 text-xl font-semibold text-foreground">{product.name}</h3>
              </div>
              <InventoryBadge status={status} />
            </div>

            <p className="mt-4 min-h-[48px] text-sm font-normal leading-6 text-secondary">
              {product.description || 'No description available.'}
            </p>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <MiniStat label="Price" value={formatCurrency(product.price)} />
              <MiniStat label="Stock" value={`${product.stock} units`} />
            </div>

            <div className="mt-5 rounded-2xl border border-border bg-card p-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-normal text-foreground">Quantity</p>
                  <p className="mt-1 text-xs font-normal text-secondary">
                    Threshold {product.lowStockThreshold} · SKU {product.sku}
                  </p>
                </div>
                <input
                  type="number"
                  min="1"
                  max={Math.max(product.stock, 1)}
                  value={purchaseQuantities[product._id] || 1}
                  onChange={(event) =>
                    onQuantityChange((currentQuantities) => ({
                      ...currentQuantities,
                      [product._id]: event.target.value,
                    }))
                  }
                  className="input h-11 w-24 px-3 py-2"
                />
              </div>

              <button
                type="button"
                disabled={product.stock === 0 || processingPurchases[product._id]}
                onClick={() => onPurchase(product)}
                className="btn-primary mt-4 w-full"
              >
                {processingPurchases[product._id] ? 'Processing...' : 'Process purchase'}
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function InventoryTable({ products, drafts, onDraftChange, onSave, loadingId }) {
  if (!products.length) {
    return (
      <EmptyState
        title="No inventory records"
        description="Create a product to start managing inventory."
      />
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-border">
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-border">
          <thead className="bg-card">
            <tr className="text-left text-xs uppercase tracking-[0.16em] text-secondary">
              <th className="px-4 py-4 font-normal">Product</th>
              <th className="px-4 py-4 font-normal">Status</th>
              <th className="px-4 py-4 font-normal">Price</th>
              <th className="px-4 py-4 font-normal">Stock</th>
              <th className="px-4 py-4 font-normal">Threshold</th>
              <th className="px-4 py-4 font-normal">Listed</th>
              <th className="px-4 py-4 font-normal">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border bg-surface">
            {products.map((product) => {
              const draft = drafts[product._id] || {
                price: String(product.price),
                stockAdjustment: '0',
                lowStockThreshold: String(product.lowStockThreshold),
                isActive: product.isActive,
              };

              return (
                <tr key={product._id}>
                  <td className="px-4 py-4 align-top">
                    <p className="text-sm font-semibold text-foreground">{product.name}</p>
                    <p className="mt-1 text-sm font-normal text-secondary">
                      {product.sku} · {product.category}
                    </p>
                  </td>
                  <td className="px-4 py-4 align-top">
                    <InventoryBadge status={getInventoryStatus(product)} />
                  </td>
                  <td className="px-4 py-4 align-top">
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={draft.price}
                      onChange={(event) =>
                        onDraftChange((currentDrafts) => ({
                          ...currentDrafts,
                          [product._id]: {
                            ...draft,
                            price: event.target.value,
                          },
                        }))
                      }
                      className="input h-11 w-28 px-3 py-2"
                    />
                  </td>
                  <td className="px-4 py-4 align-top">
                    <p className="mb-2 text-sm font-normal text-foreground">{product.stock} on hand</p>
                    <input
                      type="number"
                      step="1"
                      value={draft.stockAdjustment}
                      onChange={(event) =>
                        onDraftChange((currentDrafts) => ({
                          ...currentDrafts,
                          [product._id]: {
                            ...draft,
                            stockAdjustment: event.target.value,
                          },
                        }))
                      }
                      className="input h-11 w-28 px-3 py-2"
                    />
                  </td>
                  <td className="px-4 py-4 align-top">
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={draft.lowStockThreshold}
                      onChange={(event) =>
                        onDraftChange((currentDrafts) => ({
                          ...currentDrafts,
                          [product._id]: {
                            ...draft,
                            lowStockThreshold: event.target.value,
                          },
                        }))
                      }
                      className="input h-11 w-24 px-3 py-2"
                    />
                  </td>
                  <td className="px-4 py-4 align-top">
                    <label className="inline-flex items-center gap-2 text-sm font-normal text-secondary">
                      <input
                        type="checkbox"
                        checked={draft.isActive}
                        onChange={(event) =>
                          onDraftChange((currentDrafts) => ({
                            ...currentDrafts,
                            [product._id]: {
                              ...draft,
                              isActive: event.target.checked,
                            },
                          }))
                        }
                        className="h-4 w-4 rounded border-border bg-card text-primary focus:ring-primary/25"
                      />
                      Active
                    </label>
                  </td>
                  <td className="px-4 py-4 align-top">
                    <button
                      type="button"
                      onClick={() => onSave(product)}
                      disabled={loadingId === product._id}
                      className="btn-primary h-11 px-4 py-2"
                    >
                      {loadingId === product._id ? 'Saving...' : 'Save'}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TransactionTable({ transactions, isAdmin = false }) {
  if (!transactions.length) {
    return (
      <EmptyState
        title="No transactions found"
        description="Purchase attempts will appear in this panel."
      />
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-border">
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-border">
          <thead className="bg-card">
            <tr className="text-left text-xs uppercase tracking-[0.16em] text-secondary">
              <th className="px-4 py-4 font-normal">Reference</th>
              <th className="px-4 py-4 font-normal">Product</th>
              {isAdmin ? <th className="px-4 py-4 font-normal">User</th> : null}
              <th className="px-4 py-4 font-normal">Quantity</th>
              <th className="px-4 py-4 font-normal">Amount</th>
              <th className="px-4 py-4 font-normal">Status</th>
              <th className="px-4 py-4 font-normal">Time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border bg-surface">
            {transactions.map((transaction) => (
              <tr key={transaction._id}>
                <td className="px-4 py-4 align-top">
                  <p className="font-mono text-xs text-foreground">{transaction.paymentReference}</p>
                  {transaction.failureReason ? (
                    <p className="mt-2 text-xs font-normal text-error">{transaction.failureReason}</p>
                  ) : null}
                </td>
                <td className="px-4 py-4 align-top">
                  <p className="text-sm font-semibold text-foreground">
                    {transaction.productId?.name || 'Archived product'}
                  </p>
                  <p className="mt-1 text-sm font-normal text-secondary">
                    {transaction.productId?.sku || 'No SKU'}
                  </p>
                </td>
                {isAdmin ? (
                  <td className="px-4 py-4 align-top">
                    <p className="text-sm font-normal text-foreground">
                      {transaction.userId?.name || 'Unknown user'}
                    </p>
                    <p className="mt-1 text-sm font-normal text-secondary">
                      {transaction.userId?.email || 'No email'}
                    </p>
                  </td>
                ) : null}
                <td className="px-4 py-4 align-top text-sm font-normal text-foreground">
                  {transaction.quantity}
                </td>
                <td className="px-4 py-4 align-top text-sm font-normal text-foreground">
                  {formatCurrency(transaction.amount)}
                </td>
                <td className="px-4 py-4 align-top">
                  <StatusBadge status={transaction.status} />
                </td>
                <td className="px-4 py-4 align-top text-sm font-normal text-secondary">
                  {formatDate(transaction.createdAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AlertList({ alerts, isLoading, onUpdate }) {
  if (!alerts.length) {
    return (
      <EmptyState
        title="No active alerts"
        description="Low-stock alerts will appear here when inventory crosses thresholds."
      />
    );
  }

  return (
    <div className="space-y-4">
      {alerts.map((alert) => (
        <div
          key={alert._id}
          className="rounded-2xl border border-border bg-card p-6"
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={alert.status} />
                <InventoryBadge status={alert.severity === 'high' ? 'out' : 'low'} />
              </div>
              <h4 className="mt-4 text-lg font-semibold text-foreground">{alert.title}</h4>
              <p className="mt-2 text-sm font-normal leading-6 text-secondary">{alert.message}</p>
              {alert.productId ? (
                <p className="mt-3 text-xs font-normal text-secondary">
                  {alert.productId.name} · {alert.productId.sku} · {alert.currentStock} current /
                  {alert.threshold} threshold
                </p>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={isLoading === alert._id}
                onClick={() => onUpdate(alert._id, 'read')}
                className="btn-secondary"
              >
                Mark read
              </button>
              <button
                type="button"
                disabled={isLoading === alert._id}
                onClick={() => onUpdate(alert._id, 'resolved')}
                className="btn-primary"
              >
                Resolve
              </button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function TableSkeleton() {
  return (
    <div className="rounded-2xl border border-border bg-surface p-6">
      <div className="space-y-4 animate-pulse">
        {Array.from({ length: 5 }).map((_, index) => (
          <div key={index} className="h-16 rounded-2xl bg-card" />
        ))}
      </div>
    </div>
  );
}

function EmptyState({ title, description }) {
  return (
    <div className="rounded-2xl border border-border bg-card px-6 py-10 text-center">
      <p className="text-lg font-semibold text-foreground">{title}</p>
      <p className="mt-2 text-sm font-normal text-secondary">{description}</p>
    </div>
  );
}

function StatusBadge({ status }) {
  const classes =
    status === 'success'
      ? 'border-primary/30 text-primary'
      : status === 'failed'
        ? 'border-error/30 text-error'
        : status === 'pending'
          ? 'border-border text-secondary'
          : status === 'resolved'
            ? 'border-border text-foreground'
            : 'border-border text-secondary';

  return (
    <span className={cn('rounded-full border bg-surface px-3 py-1 text-xs font-normal capitalize', classes)}>
      {status}
    </span>
  );
}

function InventoryBadge({ status }) {
  const classes =
    status === 'healthy'
      ? 'border-primary/30 text-primary'
      : status === 'low'
        ? 'border-border text-secondary'
        : 'border-error/30 text-error';

  const label =
    status === 'healthy' ? 'Healthy' : status === 'low' ? 'Low stock' : 'Out of stock';

  return (
    <span className={cn('rounded-full border bg-card px-3 py-1 text-xs font-normal', classes)}>
      {label}
    </span>
  );
}

function RolePill({ role }) {
  return (
    <span className="rounded-full border border-border bg-card px-3 py-1 text-xs font-normal uppercase tracking-[0.16em] text-secondary">
      {role}
    </span>
  );
}
