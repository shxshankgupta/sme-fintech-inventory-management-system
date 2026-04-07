'use client';

import { useCallback, useEffect, useState } from 'react';
import AddProductForm from '@/components/AddProductForm';
import { useTheme } from '@/components/providers/ThemeProvider';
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
  { id: 'catalog', label: 'Catalog' },
  { id: 'transactions', label: 'Transactions' },
];

const ADMIN_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'catalog', label: 'Catalog' },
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

export default function FintechPlatform() {
  const { resolvedTheme, toggleTheme } = useTheme();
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
      const endpoint =
        authMode === 'login' ? '/api/auth/login' : '/api/auth/register';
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
        description: `Welcome back, ${data.user.name}.`,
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
      title: 'Logged out',
      description: 'Your secure session has been cleared.',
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
        description: `${payload.name} is now available in inventory.`,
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
        title: 'No inventory changes',
        description: `Nothing new to save for ${product.name}.`,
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
        description: `${product.name} has been updated.`,
        tone: 'success',
      });
      setInventoryDrafts((currentDrafts) => ({
        ...currentDrafts,
        [product._id]: {
          price: String(product.price),
          stockAdjustment: '0',
          lowStockThreshold: String(product.lowStockThreshold),
          isActive: product.isActive,
        },
      }));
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
        description: 'Choose at least one unit before processing a purchase.',
        tone: 'error',
      });
      return;
    }

    setProcessingPurchases((currentPurchases) => ({
      ...currentPurchases,
      [product._id]: true,
    }));

    try {
      const data = await requestJson('/api/transactions', {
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
        description: `${quantity} unit${quantity > 1 ? 's were' : ' was'} charged to the mock processor.`,
        tone: 'success',
      });
      setPurchaseQuantities((currentQuantities) => ({
        ...currentQuantities,
        [product._id]: 1,
      }));
      await Promise.all([loadCoreData(session), loadTransactions(session, transactionFilter)]);
      return data;
    } catch (error) {
      if (error.status === 402 && error.payload?.transaction) {
        pushToast({
          title: 'Payment declined',
          description: error.payload.transaction.failureReason || error.message,
          tone: 'error',
        });
        await loadTransactions(session, transactionFilter);
        return;
      }

      pushToast({
        title: 'Purchase failed',
        description: error.message,
        tone: 'error',
      });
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
        description: `Alert marked as ${status}.`,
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
      <div className="flex min-h-screen items-center justify-center bg-background px-6">
        <div className="w-full max-w-md rounded-[32px] border border-border bg-card/90 p-10 text-center shadow-soft backdrop-blur">
          <div className="mx-auto h-14 w-14 animate-spin rounded-full border-4 border-primary/20 border-t-primary" />
          <h1 className="mt-6 text-2xl font-semibold text-foreground">
            Booting merchant control center
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Verifying session, loading analytics surfaces, and preparing secure controls.
          </p>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="relative min-h-screen overflow-hidden bg-background text-foreground">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,_rgba(34,197,94,0.18),_transparent_28%),radial-gradient(circle_at_top_right,_rgba(59,130,246,0.16),_transparent_30%),linear-gradient(180deg,rgba(15,23,42,0.04),transparent_60%)] dark:bg-[radial-gradient(circle_at_top_left,_rgba(34,197,94,0.18),_transparent_28%),radial-gradient(circle_at_top_right,_rgba(56,189,248,0.16),_transparent_30%),linear-gradient(180deg,rgba(15,23,42,0.82),rgba(2,6,23,1)_65%)]" />
        <div className="relative mx-auto flex min-h-screen max-w-7xl flex-col px-6 py-10 lg:px-8">
          <header className="flex items-center justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card/80 px-4 py-2 text-xs font-semibold uppercase tracking-[0.28em] text-muted-foreground shadow-soft">
                Commerce Treasury OS
              </div>
              <h1 className="mt-6 max-w-2xl text-4xl font-semibold tracking-tight text-foreground sm:text-6xl">
                Inventory operations with payment-grade control.
              </h1>
              <p className="mt-5 max-w-2xl text-lg text-muted-foreground">
                A recruiter-ready SME fintech console with transaction-safe purchasing,
                role-aware operations, analytics, low-stock alerting, and premium
                dashboard polish.
              </p>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-full border border-border bg-card/80 px-4 py-2 text-sm font-medium text-foreground shadow-soft transition hover:-translate-y-0.5"
            >
              {resolvedTheme === 'dark' ? 'Switch to light' : 'Switch to dark'}
            </button>
          </header>

          <div className="mt-12 grid gap-8 lg:grid-cols-[1.15fr_0.85fr]">
            <div className="space-y-6">
              <div className="grid gap-5 md:grid-cols-3">
                <ShowcaseCard
                  eyebrow="Revenue"
                  title="$184.2K"
                  description="Merchant GMV processed across product-led inventory transactions."
                />
                <ShowcaseCard
                  eyebrow="Reliability"
                  title="Atomic"
                  description="Concurrent purchase protection with transactional stock updates."
                />
                <ShowcaseCard
                  eyebrow="Alerts"
                  title="Live"
                  description="Low-stock notifications with resolution workflows for operators."
                />
              </div>
              <div className="rounded-[32px] border border-border bg-card/85 p-6 shadow-soft backdrop-blur">
                <p className="text-xs font-semibold uppercase tracking-[0.28em] text-muted-foreground">
                  Included in the upgraded app
                </p>
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  {[
                    'JWT auth with admin and user roles',
                    'MongoDB-backed transaction history',
                    'Atomic inventory deduction with $inc',
                    'Low-stock alert collection and workflows',
                    'Admin analytics and top-seller views',
                    'Dark and light themes with premium surfaces',
                  ].map((item) => (
                    <div
                      key={item}
                      className="rounded-2xl border border-border bg-background/70 px-4 py-4 text-sm text-foreground"
                    >
                      {item}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="rounded-[32px] border border-border bg-card/90 p-6 shadow-soft backdrop-blur">
              <div className="mb-6 flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.28em] text-muted-foreground">
                    Secure Access
                  </p>
                  <h2 className="mt-2 text-2xl font-semibold text-foreground">
                    {authMode === 'login' ? 'Sign in to continue' : 'Create an account'}
                  </h2>
                </div>
                <div className="rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                  {authMode === 'login' ? 'Existing user' : 'New user'}
                </div>
              </div>

              <form onSubmit={handleAuthSubmit} className="space-y-4">
                {authMode === 'register' ? (
                  <label className="block">
                    <span className="mb-2 block text-sm font-medium text-foreground">Name</span>
                    <input
                      type="text"
                      value={authForm.name}
                      onChange={(event) =>
                        setAuthForm({ ...authForm, name: event.target.value })
                      }
                      required
                      className="w-full rounded-2xl border border-border bg-background/70 px-4 py-3 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
                    />
                  </label>
                ) : null}

                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-foreground">Email</span>
                  <input
                    type="email"
                    value={authForm.email}
                    onChange={(event) =>
                      setAuthForm({ ...authForm, email: event.target.value })
                    }
                    required
                    className="w-full rounded-2xl border border-border bg-background/70 px-4 py-3 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
                  />
                </label>

                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-foreground">Password</span>
                  <input
                    type="password"
                    value={authForm.password}
                    onChange={(event) =>
                      setAuthForm({ ...authForm, password: event.target.value })
                    }
                    required
                    className="w-full rounded-2xl border border-border bg-background/70 px-4 py-3 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
                  />
                </label>

                {authMode === 'register' ? (
                  <>
                    <label className="block">
                      <span className="mb-2 block text-sm font-medium text-foreground">Role</span>
                      <select
                        value={authForm.role}
                        onChange={(event) =>
                          setAuthForm({ ...authForm, role: event.target.value })
                        }
                        className="w-full rounded-2xl border border-border bg-background/70 px-4 py-3 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
                      >
                        <option value="user">User</option>
                        <option value="admin">Admin</option>
                      </select>
                    </label>

                    {authForm.role === 'admin' ? (
                      <label className="block">
                        <span className="mb-2 block text-sm font-medium text-foreground">
                          Admin registration key
                        </span>
                        <input
                          type="password"
                          value={authForm.adminRegistrationKey}
                          onChange={(event) =>
                            setAuthForm({
                              ...authForm,
                              adminRegistrationKey: event.target.value,
                            })
                          }
                          className="w-full rounded-2xl border border-border bg-background/70 px-4 py-3 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
                        />
                      </label>
                    ) : null}
                  </>
                ) : null}

                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="w-full rounded-2xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/20 transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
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
                className="mt-5 text-sm font-medium text-primary transition hover:text-primary/80"
              >
                {authMode === 'login'
                  ? 'Need a new account? Register here'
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
      <div className="absolute inset-x-0 top-0 h-[32rem] bg-[radial-gradient(circle_at_top,_rgba(59,130,246,0.16),_transparent_38%),radial-gradient(circle_at_top_left,_rgba(34,197,94,0.14),_transparent_26%)] dark:bg-[radial-gradient(circle_at_top,_rgba(14,165,233,0.14),_transparent_38%),radial-gradient(circle_at_top_left,_rgba(16,185,129,0.1),_transparent_24%)]" />
      <div className="relative mx-auto max-w-7xl px-5 py-6 sm:px-6 lg:px-8">
        <header className="rounded-[30px] border border-border bg-card/85 p-5 shadow-soft backdrop-blur">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-border bg-background/70 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.28em] text-muted-foreground">
                Merchant Treasury Control
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <h1 className="text-3xl font-semibold tracking-tight text-foreground">
                  {session.role === 'admin'
                    ? 'Operations command center'
                    : 'Merchant purchase workspace'}
                </h1>
                <RolePill role={session.role} />
              </div>
              <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
                {session.role === 'admin'
                  ? 'Monitor revenue, control inventory, resolve alerts, and keep purchase flows concurrency-safe.'
                  : 'Browse inventory, place protected purchases, and track your transaction history in real time.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={toggleTheme}
                className="rounded-full border border-border bg-background/70 px-4 py-2 text-sm font-medium text-foreground transition hover:-translate-y-0.5"
              >
                {resolvedTheme === 'dark' ? 'Light mode' : 'Dark mode'}
              </button>
              <div className="rounded-full border border-border bg-background/70 px-4 py-2 text-sm text-foreground">
                {session.name}
                <span className="ml-2 text-muted-foreground">{session.email}</span>
              </div>
              <button
                type="button"
                onClick={() => Promise.all([loadCoreData(session), loadTransactions(session)])}
                className="rounded-full border border-border bg-background/70 px-4 py-2 text-sm font-medium text-foreground transition hover:-translate-y-0.5"
              >
                Refresh
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-full bg-foreground px-4 py-2 text-sm font-semibold text-background transition hover:-translate-y-0.5"
              >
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
                className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                  activeTab === tab.id
                    ? 'bg-primary text-primary-foreground shadow-lg shadow-primary/20'
                    : 'border border-border bg-background/70 text-muted-foreground hover:text-foreground'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </header>

        {screenError ? (
          <div className="mt-6 rounded-[24px] border border-rose-500/20 bg-rose-500/10 px-5 py-4 text-sm text-rose-700 dark:text-rose-200">
            {screenError}
          </div>
        ) : null}

        {activeTab === 'overview' ? (
          <section className="mt-6 space-y-6">
            {session.role === 'admin' ? (
              <>
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
                  <MetricCard
                    label="Total revenue"
                    value={formatCurrency(analytics?.kpis?.totalRevenue || 0)}
                    description="Successful transaction volume"
                    tone="primary"
                  />
                  <MetricCard
                    label="Transactions"
                    value={formatCompactNumber(analytics?.kpis?.totalTransactions || 0)}
                    description="All recorded payment attempts"
                  />
                  <MetricCard
                    label="Successful"
                    value={formatCompactNumber(analytics?.kpis?.successfulTransactions || 0)}
                    description="Captured and applied purchases"
                    tone="success"
                  />
                  <MetricCard
                    label="Failed"
                    value={formatCompactNumber(analytics?.kpis?.failedTransactions || 0)}
                    description="Declined or rolled-back attempts"
                    tone="danger"
                  />
                  <MetricCard
                    label="Low stock"
                    value={formatCompactNumber(analytics?.kpis?.lowStockCount || 0)}
                    description="Products requiring action"
                    tone="warning"
                  />
                </div>

                <div className="grid gap-6 xl:grid-cols-[1.45fr_0.95fr]">
                  <SurfaceCard
                    eyebrow="Revenue overview"
                    title="Last 7 days"
                    description="Daily captured revenue with transaction count context."
                  >
                    <RevenueChart data={analytics?.dailyRevenue || []} />
                  </SurfaceCard>
                  <SurfaceCard
                    eyebrow="Inventory health"
                    title="Operational snapshot"
                    description="Live coverage of products, active SKUs, and stock exposure."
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
                        label="Units on hand"
                        value={analytics?.inventorySummary?.totalUnits || 0}
                      />
                      <MiniStat
                        label="Inventory value"
                        value={formatCurrency(analytics?.inventorySummary?.inventoryValue || 0)}
                      />
                    </div>
                  </SurfaceCard>
                </div>

                <div className="grid gap-6 xl:grid-cols-[1.25fr_0.75fr]">
                  <SurfaceCard
                    eyebrow="Recent transactions"
                    title="Merchant activity"
                    description="The most recent purchase attempts across all users."
                  >
                    <TransactionTable transactions={recentTransactions} isAdmin />
                  </SurfaceCard>
                  <SurfaceCard
                    eyebrow="Top sellers"
                    title="Best performing products"
                    description="Products ranked by units sold and revenue contribution."
                  >
                    <TopSellingList items={analytics?.topSellingProducts || []} />
                  </SurfaceCard>
                </div>

                <SurfaceCard
                  eyebrow="Low-stock alerts"
                  title="Action queue"
                  description="Alerts generated from live inventory thresholds."
                >
                  <AlertList
                    alerts={alerts}
                    isLoading={loadingState.alerts}
                    onUpdate={handleAlertStatus}
                  />
                </SurfaceCard>
              </>
            ) : (
              <>
                <div className="grid gap-4 md:grid-cols-3">
                  <MetricCard
                    label="Successful purchases"
                    value={userSuccessfulTransactions.length}
                    description="Completed checkout attempts"
                    tone="success"
                  />
                  <MetricCard
                    label="Failed purchases"
                    value={userFailedTransactions.length}
                    description="Declined or out-of-stock attempts"
                    tone="danger"
                  />
                  <MetricCard
                    label="Total spend"
                    value={formatCurrency(personalSpend)}
                    description="Captured mock payment volume"
                    tone="primary"
                  />
                </div>
                <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
                  <SurfaceCard
                    eyebrow="Recent purchases"
                    title="Your transaction feed"
                    description="Track the most recent purchase outcomes and timestamps."
                  >
                    <TransactionTable transactions={recentTransactions} />
                  </SurfaceCard>
                  <SurfaceCard
                    eyebrow="Ready to buy"
                    title="Inventory availability"
                    description="Product status across healthy, low-stock, and unavailable items."
                  >
                    <div className="grid gap-3">
                      <MiniStat
                        label="Available products"
                        value={products.filter((product) => product.stock > 0).length}
                      />
                      <MiniStat
                        label="Low-stock products"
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
                  </SurfaceCard>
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
            <SurfaceCard
              eyebrow="Inventory controls"
              title="Stock, threshold, and listing management"
              description="Adjust sellable stock, rebalance thresholds, and pause SKUs when needed."
            >
              <InventoryTable
                products={products}
                drafts={inventoryDrafts}
                onDraftChange={setInventoryDrafts}
                onSave={handleInventorySave}
                loadingId={loadingState.inventory}
              />
            </SurfaceCard>
          </section>
        ) : null}

        {activeTab === 'catalog' ? (
          <section className="mt-6 space-y-6">
            <div className="grid gap-6 lg:grid-cols-[1fr_3fr]">
              <SurfaceCard
                eyebrow="Purchase mode"
                title="Mock processor controls"
                description="Use automatic outcomes by default, or force specific payment states for demos."
              >
                <div className="space-y-3">
                  {[
                    { value: 'auto', label: 'Auto', detail: 'Uses the configured mock failure rate.' },
                    { value: 'success', label: 'Force success', detail: 'Always captures payment.' },
                    { value: 'failed', label: 'Force failure', detail: 'Always returns a decline.' },
                  ].map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setPaymentMode(option.value)}
                      className={`w-full rounded-2xl border px-4 py-3 text-left transition ${
                        paymentMode === option.value
                          ? 'border-primary bg-primary/10'
                          : 'border-border bg-background/70'
                      }`}
                    >
                      <p className="text-sm font-semibold text-foreground">{option.label}</p>
                      <p className="mt-1 text-sm text-muted-foreground">{option.detail}</p>
                    </button>
                  ))}
                </div>
              </SurfaceCard>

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
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-[28px] border border-border bg-card/85 px-5 py-4 shadow-soft backdrop-blur">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.28em] text-muted-foreground">
                  Transaction history
                </p>
                <h2 className="mt-2 text-2xl font-semibold text-foreground">
                  {session.role === 'admin' ? 'All payment attempts' : 'Your purchase history'}
                </h2>
              </div>
              <div className="flex flex-wrap gap-2">
                {TRANSACTION_FILTERS.map((filter) => (
                  <button
                    key={filter}
                    type="button"
                    onClick={() => setTransactionFilter(filter)}
                    className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                      transactionFilter === filter
                        ? 'bg-primary text-primary-foreground'
                        : 'border border-border bg-background/70 text-muted-foreground'
                    }`}
                  >
                    {filter === 'all'
                      ? 'All'
                      : filter.charAt(0).toUpperCase() + filter.slice(1)}
                  </button>
                ))}
              </div>
            </div>
            <SurfaceCard
              eyebrow="Detailed ledger"
              title="Transaction timeline"
              description="Status, amount, reference, and actor context in one table."
            >
              {loadingState.transactions ? (
                <TableSkeleton />
              ) : (
                <TransactionTable
                  transactions={transactions}
                  isAdmin={session.role === 'admin'}
                />
              )}
            </SurfaceCard>
          </section>
        ) : null}

        {activeTab === 'alerts' && session.role === 'admin' ? (
          <section className="mt-6">
            <SurfaceCard
              eyebrow="Alert center"
              title="Inventory exception management"
              description="Review alerts, acknowledge them, or mark them resolved once stock has recovered."
            >
              <AlertList
                alerts={alerts}
                isLoading={loadingState.alerts}
                onUpdate={handleAlertStatus}
              />
            </SurfaceCard>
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

function ShowcaseCard({ eyebrow, title, description }) {
  return (
    <div className="rounded-[28px] border border-border bg-card/80 p-5 shadow-soft backdrop-blur">
      <p className="text-xs font-semibold uppercase tracking-[0.28em] text-muted-foreground">
        {eyebrow}
      </p>
      <h3 className="mt-3 text-3xl font-semibold text-foreground">{title}</h3>
      <p className="mt-2 text-sm text-muted-foreground">{description}</p>
    </div>
  );
}

function SurfaceCard({ eyebrow, title, description, children }) {
  return (
    <div className="rounded-[30px] border border-border bg-card/85 p-6 shadow-soft backdrop-blur">
      <div className="mb-5">
        <p className="text-xs font-semibold uppercase tracking-[0.28em] text-muted-foreground">
          {eyebrow}
        </p>
        <h3 className="mt-2 text-2xl font-semibold text-foreground">{title}</h3>
        <p className="mt-2 text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </div>
  );
}

function MetricCard({ label, value, description, tone = 'default' }) {
  const toneClasses =
    tone === 'success'
      ? 'from-emerald-500/20 to-emerald-500/5 border-emerald-500/20'
      : tone === 'danger'
        ? 'from-rose-500/20 to-rose-500/5 border-rose-500/20'
        : tone === 'warning'
          ? 'from-amber-500/20 to-amber-500/5 border-amber-500/20'
          : tone === 'primary'
            ? 'from-sky-500/20 to-sky-500/5 border-sky-500/20'
            : 'from-card to-card border-border';

  return (
    <div
      className={`rounded-[28px] border bg-gradient-to-br p-5 shadow-soft ${toneClasses}`}
    >
      <p className="text-sm font-medium text-muted-foreground">{label}</p>
      <p className="mt-4 text-3xl font-semibold tracking-tight text-foreground">{value}</p>
      <p className="mt-2 text-sm text-muted-foreground">{description}</p>
    </div>
  );
}

function MiniStat({ label, value }) {
  return (
    <div className="rounded-2xl border border-border bg-background/70 p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-foreground">{value}</p>
    </div>
  );
}

function RevenueChart({ data }) {
  if (!data.length) {
    return <EmptyState title="No revenue yet" description="Successful transactions will animate this chart." />;
  }

  const maxRevenue = Math.max(...data.map((item) => item.revenue), 1);

  return (
    <div className="grid gap-6">
      <div className="flex h-64 items-end gap-3 rounded-[26px] border border-border bg-background/70 p-5">
        {data.map((item) => (
          <div key={item.label} className="flex flex-1 flex-col items-center gap-3">
            <div className="relative flex h-full w-full items-end rounded-2xl bg-slate-200/70 p-2 dark:bg-slate-800/70">
              <div
                className="w-full rounded-xl bg-gradient-to-t from-primary to-emerald-400 shadow-lg shadow-primary/20 transition-all"
                style={{
                  height: `${Math.max((item.revenue / maxRevenue) * 100, item.revenue > 0 ? 10 : 0)}%`,
                }}
              />
            </div>
            <div className="text-center">
              <p className="text-sm font-semibold text-foreground">
                {formatCurrency(item.revenue)}
              </p>
              <p className="text-xs text-muted-foreground">
                {item.label} • {item.count} txns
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
        description="Successful purchases will surface your top-selling products here."
      />
    );
  }

  return (
    <div className="space-y-3">
      {items.map((item, index) => (
        <div
          key={item.productId || item.sku}
          className="flex items-center justify-between rounded-2xl border border-border bg-background/70 px-4 py-4"
        >
          <div>
            <p className="text-sm font-semibold text-foreground">
              {index + 1}. {item.name}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {item.sku} • {item.category}
            </p>
          </div>
          <div className="text-right">
            <p className="text-sm font-semibold text-foreground">{item.unitsSold} units</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {formatCurrency(item.revenue)}
            </p>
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
      <SurfaceCard
        eyebrow="Product catalog"
        title="No active products"
        description="Create inventory items to unlock customer purchasing."
      >
        <EmptyState
          title="Catalog is empty"
          description="Admin inventory entries appear here once they are created."
        />
      </SurfaceCard>
    );
  }

  return (
    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
      {products.map((product) => {
        const status = getInventoryStatus(product);

        return (
          <div
            key={product._id}
            className="rounded-[28px] border border-border bg-card/85 p-5 shadow-soft backdrop-blur"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.28em] text-muted-foreground">
                  {product.category}
                </p>
                <h3 className="mt-3 text-xl font-semibold text-foreground">
                  {product.name}
                </h3>
                <p className="mt-2 text-sm text-muted-foreground">{product.description}</p>
              </div>
              <InventoryBadge status={status} />
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <MiniStat label="Price" value={formatCurrency(product.price)} />
              <MiniStat label="Stock" value={`${product.stock} units`} />
            </div>

            <div className="mt-5 rounded-2xl border border-border bg-background/70 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-foreground">Quantity</p>
                  <p className="text-xs text-muted-foreground">
                    Threshold {product.lowStockThreshold} • SKU {product.sku}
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
                  className="w-24 rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
                />
              </div>
              <button
                type="button"
                disabled={product.stock === 0 || processingPurchases[product._id]}
                onClick={() => onPurchase(product)}
                className="mt-4 w-full rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/20 transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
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
        description="Use the product composer above to create the first product."
      />
    );
  }

  return (
    <div className="overflow-hidden rounded-[24px] border border-border">
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-border">
          <thead className="bg-background/80">
            <tr className="text-left text-xs uppercase tracking-[0.24em] text-muted-foreground">
              <th className="px-4 py-4">Product</th>
              <th className="px-4 py-4">Status</th>
              <th className="px-4 py-4">Price</th>
              <th className="px-4 py-4">Stock</th>
              <th className="px-4 py-4">Threshold</th>
              <th className="px-4 py-4">Active</th>
              <th className="px-4 py-4">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border bg-card/50">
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
                    <p className="font-semibold text-foreground">{product.name}</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {product.sku} • {product.category}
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
                      className="w-28 rounded-xl border border-border bg-background/70 px-3 py-2 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
                    />
                  </td>
                  <td className="px-4 py-4 align-top">
                    <p className="mb-2 text-sm font-medium text-foreground">
                      {product.stock} on hand
                    </p>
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
                      className="w-28 rounded-xl border border-border bg-background/70 px-3 py-2 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
                    />
                    <p className="mt-1 text-xs text-muted-foreground">
                      Use positive values to restock and negative values to decrement.
                    </p>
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
                      className="w-24 rounded-xl border border-border bg-background/70 px-3 py-2 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
                    />
                  </td>
                  <td className="px-4 py-4 align-top">
                    <label className="inline-flex items-center gap-2 text-sm text-foreground">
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
                        className="h-4 w-4 rounded border-border text-primary focus:ring-primary"
                      />
                      Listed
                    </label>
                  </td>
                  <td className="px-4 py-4 align-top">
                    <button
                      type="button"
                      onClick={() => onSave(product)}
                      disabled={loadingId === product._id}
                      className="rounded-2xl bg-foreground px-4 py-2 text-sm font-semibold text-background transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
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
        description="Completed or failed purchase attempts will appear in this ledger."
      />
    );
  }

  return (
    <div className="overflow-hidden rounded-[24px] border border-border">
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-border">
          <thead className="bg-background/80">
            <tr className="text-left text-xs uppercase tracking-[0.24em] text-muted-foreground">
              <th className="px-4 py-4">Reference</th>
              <th className="px-4 py-4">Product</th>
              {isAdmin ? <th className="px-4 py-4">User</th> : null}
              <th className="px-4 py-4">Quantity</th>
              <th className="px-4 py-4">Amount</th>
              <th className="px-4 py-4">Status</th>
              <th className="px-4 py-4">Time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border bg-card/50">
            {transactions.map((transaction) => (
              <tr key={transaction._id}>
                <td className="px-4 py-4 align-top">
                  <p className="font-mono text-xs text-foreground">
                    {transaction.paymentReference}
                  </p>
                  {transaction.failureReason ? (
                    <p className="mt-1 text-xs text-rose-500">{transaction.failureReason}</p>
                  ) : null}
                </td>
                <td className="px-4 py-4 align-top">
                  <p className="font-semibold text-foreground">
                    {transaction.productId?.name || 'Archived product'}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {transaction.productId?.sku || 'No SKU'}
                  </p>
                </td>
                {isAdmin ? (
                  <td className="px-4 py-4 align-top">
                    <p className="font-medium text-foreground">
                      {transaction.userId?.name || 'Unknown user'}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {transaction.userId?.email || 'No email'}
                    </p>
                  </td>
                ) : null}
                <td className="px-4 py-4 align-top text-sm text-foreground">
                  {transaction.quantity}
                </td>
                <td className="px-4 py-4 align-top text-sm font-semibold text-foreground">
                  {formatCurrency(transaction.amount)}
                </td>
                <td className="px-4 py-4 align-top">
                  <StatusBadge status={transaction.status} />
                </td>
                <td className="px-4 py-4 align-top text-sm text-muted-foreground">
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
        description="When product stock falls below configured thresholds, alerts will appear here."
      />
    );
  }

  return (
    <div className="space-y-3">
      {alerts.map((alert) => (
        <div
          key={alert._id}
          className="flex flex-col gap-4 rounded-2xl border border-border bg-background/70 p-4 lg:flex-row lg:items-center lg:justify-between"
        >
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={alert.status} />
              <InventoryBadge status={alert.severity === 'high' ? 'out' : 'low'} />
            </div>
            <h4 className="mt-3 text-lg font-semibold text-foreground">{alert.title}</h4>
            <p className="mt-2 text-sm text-muted-foreground">{alert.message}</p>
            {alert.productId ? (
              <p className="mt-2 text-xs text-muted-foreground">
                {alert.productId.name} • {alert.productId.sku} • {alert.currentStock} current /
                {alert.threshold} threshold
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={isLoading === alert._id}
              onClick={() => onUpdate(alert._id, 'read')}
              className="rounded-full border border-border bg-card px-4 py-2 text-sm font-medium text-foreground transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
            >
              Mark read
            </button>
            <button
              type="button"
              disabled={isLoading === alert._id}
              onClick={() => onUpdate(alert._id, 'resolved')}
              className="rounded-full bg-foreground px-4 py-2 text-sm font-semibold text-background transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
            >
              Resolve
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

function TableSkeleton() {
  return (
    <div className="rounded-[28px] border border-border bg-card/85 p-6 shadow-soft backdrop-blur">
      <div className="animate-pulse space-y-4">
        {Array.from({ length: 5 }).map((_, index) => (
          <div
            key={index}
            className="h-16 rounded-2xl bg-slate-200/70 dark:bg-slate-800/70"
          />
        ))}
      </div>
    </div>
  );
}

function EmptyState({ title, description }) {
  return (
    <div className="rounded-[24px] border border-dashed border-border bg-background/60 px-6 py-10 text-center">
      <p className="text-lg font-semibold text-foreground">{title}</p>
      <p className="mt-2 text-sm text-muted-foreground">{description}</p>
    </div>
  );
}

function StatusBadge({ status }) {
  const palette =
    status === 'success'
      ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
      : status === 'failed'
        ? 'border-rose-500/20 bg-rose-500/10 text-rose-600 dark:text-rose-300'
        : status === 'pending'
          ? 'border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-300'
          : status === 'resolved'
            ? 'border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-300'
            : 'border-border bg-background/70 text-foreground';

  return (
    <span className={`rounded-full border px-3 py-1 text-xs font-semibold capitalize ${palette}`}>
      {status}
    </span>
  );
}

function InventoryBadge({ status }) {
  const palette =
    status === 'healthy'
      ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
      : status === 'low'
        ? 'border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-300'
        : 'border-rose-500/20 bg-rose-500/10 text-rose-600 dark:text-rose-300';

  const label =
    status === 'healthy' ? 'Healthy' : status === 'low' ? 'Low stock' : 'Out of stock';

  return (
    <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${palette}`}>
      {label}
    </span>
  );
}

function RolePill({ role }) {
  return (
    <span className="rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-primary">
      {role}
    </span>
  );
}
