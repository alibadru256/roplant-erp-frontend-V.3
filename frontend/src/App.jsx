import React, { useState, useMemo, useEffect, useRef, useContext, createContext } from 'react';
import {
  LayoutDashboard, Package, ShoppingCart, Truck, Users, Building2, RotateCcw,
  BarChart3, ShieldCheck, Settings as SettingsIcon, Search, Sun, Moon, Bell,
  ChevronDown, Plus, Pencil, Trash2, AlertTriangle, QrCode, X, Download,
  ArrowUpRight, ArrowDownRight, CheckCircle2, History, Printer, Wallet,
  FileText, Minus, LogOut, Menu, TrendingUp, TrendingDown, ClipboardList,
  Warehouse, ArrowDownCircle, ArrowUpCircle, Boxes, PackageX, Camera, MessageCircle, Send
} from 'lucide-react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, BarChart, Bar
} from 'recharts';

/* ============================== THEME TOKENS ============================== */
const THEMES = {
  dark: {
    bg: '#14181C', surface: '#1B2126', surfaceAlt: '#20272D', surfaceHover: '#242C33',
    border: '#2A323A', text: '#EDEFF1', textMuted: '#8B95A0', textFaint: '#5C6670',
    accent: '#E8622C', accentHover: '#D9531F', accentSoft: 'rgba(232,98,44,0.15)',
    steel: '#5A9BC4', steelSoft: 'rgba(90,155,196,0.15)',
    success: '#4FAE74', successSoft: 'rgba(79,174,116,0.15)',
    warning: '#D9A441', warningSoft: 'rgba(217,164,65,0.15)',
    danger: '#D9614F', dangerSoft: 'rgba(217,97,79,0.15)',
    chartGrid: '#2A323A'
  },
  light: {
    bg: '#F3F4F5', surface: '#FFFFFF', surfaceAlt: '#F0F1F2', surfaceHover: '#E9EBED',
    border: '#DEE2E5', text: '#1B2126', textMuted: '#5C666D', textFaint: '#8B95A0',
    accent: '#D9531F', accentHover: '#C1461A', accentSoft: 'rgba(217,83,31,0.10)',
    steel: '#2F6690', steelSoft: 'rgba(47,102,144,0.10)',
    success: '#2F8A57', successSoft: 'rgba(47,138,87,0.10)',
    warning: '#B9832A', warningSoft: 'rgba(185,131,42,0.10)',
    danger: '#B9432F', dangerSoft: 'rgba(185,67,47,0.10)',
    chartGrid: '#E3E6E8'
  }
};

const FONT_IMPORT = `@import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap');`;

/* ============================== API CLIENT ============================== */
/**
 * Single centralized gateway to the real backend — no component below calls fetch() directly.
 * Points at API_BASE (override with window.__ROPLANT_API_BASE__ if you deploy the backend
 * somewhere other than localhost:4000). Tokens live in localStorage — that's a session
 * credential, not permanent business data, so it doesn't violate "localStorage must not be
 * the ERP database": every actual business record still comes from a fetch() call here, never
 * from a value read out of storage.
 *
 * NOTE ON THIS PREVIEW: clicking around in Claude's artifact preview cannot reach a backend
 * running on your machine or Codespace — there is no network path from this sandboxed iframe
 * to localhost:4000. Every API call below will correctly fail with a network error here. Run
 * this same file with `npm run dev` in the frontend project (see backend/README.md) alongside
 * the real backend for it to actually work — the code is identical either way.
 */
const API_BASE = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL) || 'http://localhost:4000/api';

function getToken() { return typeof localStorage !== 'undefined' ? localStorage.getItem('roplant_token') : null; }
function getRefreshToken() { return typeof localStorage !== 'undefined' ? localStorage.getItem('roplant_refresh') : null; }
function setTokens(token, refreshToken) {
  if (typeof localStorage === 'undefined') return;
  if (token) localStorage.setItem('roplant_token', token); else localStorage.removeItem('roplant_token');
  if (refreshToken) localStorage.setItem('roplant_refresh', refreshToken); else localStorage.removeItem('roplant_refresh');
}

let refreshInFlight = null;
// Extra options (all optional, used only by the product list and product photos):
//   ifNoneMatch  — send the ETag of the data the caller currently holds; a 304 comes back as
//                  { notModified: true } and the caller keeps what it has.
//   withEtag     — return { data, etag } so the caller can remember the ETag ONLY once it has
//                  actually applied that data.
//   asBlob       — return the response body as a Blob (product photos).
async function apiRequest(path, { method = 'GET', body, auth = true, retry = true, ifNoneMatch, withEtag, asBlob, idempotencyKey, cache } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey; // double-tap / retry protection (server replays the first result)
  if (auth) { const t = getToken(); if (t) headers.Authorization = `Bearer ${t}`; }
  if (ifNoneMatch) headers['If-None-Match'] = ifNoneMatch;

  let res;
  try {
    // cache: 'no-store' for conditional calls — the app does its own ETag handling, so the browser
    // must not also answer from (or silently revalidate) its own cache.
    res = await fetch(`${API_BASE}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined, ...(cache || withEtag ? { cache: cache || 'no-store' } : {}) });
  } catch (networkErr) {
    throw new Error('Cannot reach the backend API. Is it running, and is API_BASE correct? (See the note in the API client.)');
  }

  // Access token expired — try the refresh token once before giving up, per Phase 3's
  // "refresh page, keep working" requirement (a 15-minute access token would otherwise log
  // someone out mid-task).
  if (res.status === 401 && auth && retry && getRefreshToken()) {
    if (!refreshInFlight) {
      refreshInFlight = apiRequest('/auth/refresh', { method: 'POST', body: { refreshToken: getRefreshToken() }, auth: false })
        .then((data) => { setTokens(data.token, data.refreshToken); return true; })
        .catch(() => { setTokens(null, null); return false; })
        .finally(() => { refreshInFlight = null; });
    }
    const refreshed = await refreshInFlight;
    if (refreshed) return apiRequest(path, { method, body, auth, retry: false, ifNoneMatch, withEtag, asBlob, idempotencyKey });
  }

  if (res.status === 304) return { notModified: true };
  if (asBlob && res.ok) return res.blob();

  let data = null;
  try { data = await res.json(); } catch { /* empty body, e.g. 204 */ }
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    // Carries the HTTP status and (for a 409 optimistic-concurrency conflict) the server's
    // current row, so a caller can silently refresh and retry the same edit instead of just
    // failing — see resolveConflictAndRetry below.
    err.status = res.status;
    if (data?.current) err.current = data.current;
    throw err;
  }
  return withEtag ? { data, etag: res.headers.get('ETag') } : data;
}

// A 409 here means the record's updated_at moved since the form was loaded — usually because
// something else (a stock receipt, another edit) touched the SAME row a moment ago, not a real
// simultaneous edit. Without this, the user's retry keeps sending the same stale
// expectedUpdatedAt and fails forever, which is exactly the "try again — still fails" bug this
// fixes: reload the fresh row from the conflict response, resend the same intended changes
// against it, and only surface an error if that second attempt also fails.
// Bounded to 3 total attempts (the original call plus up to 2 retries here) — under normal
// use one retry is always enough, but if something is actively touching the same row (a busy
// stock receipt, another person editing at the same instant), a single retry can itself lose
// the race. Backing off after a fixed number of tries avoids ever retrying forever.
async function resolveConflictAndRetry(err, retryFn, attempt = 1) {
  if (err.status !== 409 || !err.current) throw err;
  try {
    return await retryFn(err.current);
  } catch (retryErr) {
    if (attempt < 3 && retryErr.status === 409 && retryErr.current) {
      return resolveConflictAndRetry(retryErr, retryFn, attempt + 1);
    }
    throw retryErr;
  }
}

function userFromApi(row) {
  return {
    id: row.id, name: row.name, email: row.email, role: row.role, status: row.status,
    isOwner: row.is_owner, canBackdate: !!row.can_backdate, lastLogin: row.last_login_at ? row.last_login_at.replace('T', ' ').slice(0, 16) : 'Never',
  };
}

function auditLogFromApi(row) {
  return {
    id: row.id, date: (row.created_at || '').replace('T', ' ').slice(0, 19), user: row.user_name || '—',
    role: row.role || '—', action: row.action, module: row.module,
    before: row.before_value || '', after: row.after_value || '',
  };
}

function quotationFromApi(row) {
  return {
    id: row.id, docNo: row.doc_no, customerId: row.customer_id, customerName: row.customer_name,
    subject: row.subject || '', account: row.account || '', yourReference: row.your_reference || '',
    signatoryName: row.signatory_name || '',
    taxExempt: row.tax_exempt,
    date: String(row.document_date || row.created_at || '').slice(0, 10),
    items: (row.items || []).map(i => ({ code: i.code, description: i.description, qty: i.qty, unitPrice: Number(i.unitPrice), discPct: Number(i.discPct || 0) })),
    subtotal: Number(row.subtotal), tax: Number(row.tax), total: Number(row.total),
  };
}

function returnFromApi(row) {
  return {
    id: row.id, refNo: row.ref_no, type: row.type, productId: row.product_id, productName: row.product_name,
    partyName: row.party_name, qty: row.qty, reason: row.reason, condition: row.condition,
    ...dateInfo(row), creditNoteNo: row.credit_note_no, debitNoteNo: row.debit_note_no,
  };
}

function movementFromApi(row) {
  return {
    id: row.id, ...dateInfo(row), productId: row.product_id,
    productName: row.product_name, type: row.type, qtyChange: row.qty_change,
    balanceBefore: row.balance_before, balanceAfter: row.balance_after,
    reference: row.reference || '', reason: row.reason || '', userName: row.user_name,
    location: row.location || '',
  };
}

function customerFromApi(row) {
  return {
    id: row.id, customerCode: row.customer_code, name: row.name, phone: row.phone || '',
    email: row.email || '', address: row.address || '', creditLimit: Number(row.credit_limit),
    balance: Number(row.balance), openingBalance: Number(row.opening_balance), isActive: row.is_active,
    updatedAt: row.updated_at, createdAt: row.created_at,
  };
}

function supplierFromApi(row) {
  return {
    id: row.id, supplierCode: row.supplier_code, name: row.name, phone: row.phone || '',
    email: row.email || '', address: row.address || '', balance: Number(row.balance),
    openingBalance: Number(row.opening_balance), isActive: row.is_active,
    updatedAt: row.updated_at, createdAt: row.created_at,
  };
}

function purchaseOrderFromApi(row) {
  return {
    id: row.id, poNo: row.po_no, supplierId: row.supplier_id, supplierName: row.supplier_name,
    status: row.status, total: Number(row.total), grnNo: row.grn_no,
    items: (row.items || []).map(i => ({ id: i.id, productId: i.productId, qtyOrdered: i.qtyOrdered, qtyReceived: i.qtyReceived, unitCost: Number(i.unitCost) })),
    createdAt: row.created_at, receivedAt: row.received_at, ...dateInfo(row), receivedDate: row.received_date || '',
  };
}

function saleFromApi(row) {
  return {
    id: row.id, invoiceNo: row.invoice_no, ...dateInfo(row),
    customerId: row.customer_id, customerName: row.customer_name,
    items: (row.items || []).map(i => ({ productId: i.productId, sku: i.sku, name: i.name, qty: i.qty, price: Number(i.unitPrice), cost: Number(i.unitCost) })),
    subtotal: Number(row.subtotal), discount: Number(row.discount), tax: Number(row.tax), total: Number(row.total),
    paymentMethod: row.payment_method, status: row.status, servedBy: row.served_by, createdAt: row.created_at,
    amountPaid: Number(row.amount_paid || 0),
  };
}

function productFromApi(row) {
  return {
    id: row.id, sku: row.sku, partNumber: row.part_number || '', barcode: row.barcode || '',
    name: row.name, category: row.category, brand: row.brand || '', compatibility: row.compatibility || '',
    costPrice: Number(row.cost_price), sellPrice: Number(row.sell_price), stockQty: row.stock_qty,
    reorderLevel: row.reorder_level, maxStock: row.max_stock, primarySupplierId: row.primary_supplier_id,
    rack: row.rack || '', shelfBin: row.shelf_bin || '', location: row.rack || '', image: row.image || '', active: row.active,
    // Uploaded photos are no longer inside the product list: this says one exists and which version
    // to fetch (see loadProductPhoto). `image` above is only ever a pasted URL now.
    hasInlineImage: !!row.has_inline_image, imageVersion: row.image_v || '',
    updatedAt: row.updated_at, createdAt: row.created_at,
    // Per-location stock. stockQty above is the TOTAL on hand (warehouse + shop + unallocated);
    // the POS sells shopQty only; inTransitQty is goods dispatched but not yet received.
    warehouseQty: row.warehouse_qty ?? 0, shopQty: row.shop_qty ?? 0,
    unallocatedQty: row.unallocated_qty ?? 0, inTransitQty: row.in_transit_qty ?? 0,
  };
}

function settingsFromApi(row) {
  return {
    name: row.company_name, tagline: row.tagline || '', shopLocation: row.shop_location || '',
    poBox: row.po_box || '', cityCountry: row.city_country || '', address: row.address || '',
    phone: row.phone || '', phone2: row.phone2 || '', email: row.email || '', currency: row.currency,
    taxRate: Number(row.tax_rate), invoicePrefix: row.invoice_prefix, receiptFooter: row.receipt_footer || '',
    logo: row.logo || '',
  };
}
function settingsToApi(ci) {
  return {
    companyName: ci.name, tagline: ci.tagline, shopLocation: ci.shopLocation, poBox: ci.poBox,
    cityCountry: ci.cityCountry, address: ci.address, phone: ci.phone, phone2: ci.phone2,
    email: ci.email, currency: ci.currency, taxRate: ci.taxRate, invoicePrefix: ci.invoicePrefix,
    receiptFooter: ci.receiptFooter, logo: ci.logo,
  };
}

const api = {
  login: (username, password) => apiRequest('/auth/login', { method: 'POST', body: { email: username, password }, auth: false }),
  logout: (refreshToken) => apiRequest('/auth/logout', { method: 'POST', body: { refreshToken } }).catch(() => {}),
  logoutAllDevices: () => apiRequest('/auth/logout-all', { method: 'POST' }),
  me: () => apiRequest('/auth/me'),

  dashboard: () => apiRequest('/dashboard'),

  listProducts: (params = {}) => apiRequest(`/products?${new URLSearchParams(params)}`),
  // Conditional version used by the background refresh: resolves { notModified: true } or { data, etag }.
  listProductsIfChanged: (params = {}, etag) => apiRequest(`/products?${new URLSearchParams(params)}`, { ifNoneMatch: etag || undefined, withEtag: true }),
  getProductPhoto: (id, version) => apiRequest(`/products/${id}/image?v=${encodeURIComponent(version || '')}`, { asBlob: true }),
  createProduct: (product) => apiRequest('/products', { method: 'POST', body: product }),
  updateProduct: (id, product) => apiRequest(`/products/${id}`, { method: 'PUT', body: product }),
  adjustStock: (id, body, key) => apiRequest(`/products/${id}/adjust`, { method: 'POST', body, idempotencyKey: key }),
  listMovements: (params = {}) => apiRequest(`/products/movements/all?${new URLSearchParams(params)}`),
  getProductQr: (id) => apiRequest(`/barcode/${id}/qr`),
  setProductStatus: (id, active) => apiRequest(`/products/${id}/status`, { method: 'PUT', body: { active } }),

  listReturns: (params = {}) => apiRequest(`/returns?${new URLSearchParams(params)}`),
  createReturn: (body, key) => apiRequest('/returns', { method: 'POST', body, idempotencyKey: key }),

  listQuotations: (params = {}) => apiRequest(`/quotations?${new URLSearchParams(params)}`),
  nextQuotationNumber: () => apiRequest('/quotations/next-number'),
  createQuotation: (body) => apiRequest('/quotations', { method: 'POST', body }),
  fetchQuotationPdf: async (id) => { const el = document.getElementById('whatsapp-proforma-print-area') || document.getElementById('print-area'); if (!el) throw new Error('Open the saved proforma preview before creating its PDF.'); return renderDocumentPdfBlob(el); },
  downloadQuotationPdf: async (id) => { const el = document.getElementById('print-area') || document.getElementById('whatsapp-proforma-print-area'); if (!el) throw new Error('Open the saved proforma preview before downloading its PDF.'); const blob = await renderDocumentPdfBlob(el); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = `proforma-${id}.pdf`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 30000); },

  listUsers: () => apiRequest('/users'),
  getRolePermissions: () => apiRequest('/users/permissions', { cache: 'no-store' }),
  updateRolePermissions: (role, modules) => apiRequest(`/users/permissions/${encodeURIComponent(role)}`, { method: 'PUT', body: { modules }, cache: 'no-store' }),
  createUser: (body) => apiRequest('/users', { method: 'POST', body }),
  updateUser: (id, body) => apiRequest(`/users/${id}`, { method: 'PUT', body }),
  setUserStatus: (id, status) => apiRequest(`/users/${id}/status`, { method: 'PUT', body: { status } }),
  setUserBackdate: (id, allowed) => apiRequest(`/users/${id}/backdate`, { method: 'PUT', body: { allowed } }),
  setPeriodLock: (closedThrough) => apiRequest('/settings/period-lock', { method: 'PUT', body: { closedThrough } }),

  listAuditLog: (params = {}) => apiRequest(`/audit?${new URLSearchParams(params)}`),
  clearAuditLog: () => apiRequest('/audit', { method: 'DELETE' }),

  listSales: (params = {}) => apiRequest(`/sales?${new URLSearchParams(params)}`),
  createSale: (sale, key) => apiRequest('/sales', { method: 'POST', body: sale, idempotencyKey: key }),
  correctSaleStatus: (id, status) => apiRequest(`/sales/${id}/status`, { method: 'PUT', body: { status } }),

  listCategories: () => apiRequest('/categories'),

  // Warehouse / shop stock locations and transfers (backend: transfers.routes.js, inventory.routes.js)
  inventoryOverview: () => apiRequest('/inventory/overview'),
  allocateOpening: (allocations) => apiRequest('/inventory/allocate-opening', { method: 'POST', body: { allocations } }),
  listTransfers: (params = {}) => apiRequest(`/transfers?${new URLSearchParams(params)}`),
  getTransfer: (id) => apiRequest(`/transfers/${id}`),
  createTransfer: (body, key) => apiRequest('/transfers', { method: 'POST', body, idempotencyKey: key }),
  dispatchTransfer: (id, body, key) => apiRequest(`/transfers/${id}/dispatch`, { method: 'POST', body: body || {}, idempotencyKey: key }),
  receiveTransfer: (id, lines, extra, key) => apiRequest(`/transfers/${id}/receive`, { method: 'POST', body: { lines, ...(extra || {}) }, idempotencyKey: key }),
  resolveTransfer: (id, note, extra, key) => apiRequest(`/transfers/${id}/resolve`, { method: 'POST', body: { note, ...(extra || {}) }, idempotencyKey: key }),
  cancelTransfer: (id) => apiRequest(`/transfers/${id}/cancel`, { method: 'POST' }),

  getSettings: () => apiRequest('/settings'),
  updateSettings: (settings) => apiRequest('/settings', { method: 'PUT', body: settings }),

  listCustomers: (params = {}) => apiRequest(`/customers?${new URLSearchParams(params)}`),
  createCustomer: (customer) => apiRequest('/customers', { method: 'POST', body: customer }),
  updateCustomer: (id, customer) => apiRequest(`/customers/${id}`, { method: 'PUT', body: customer }),
  deleteCustomer: (id) => apiRequest(`/customers/${id}`, { method: 'DELETE' }),
  payCustomer: (id, body, key) => apiRequest(`/customers/${id}/pay`, { method: 'POST', body, idempotencyKey: key }),
  resolveCustomer: (name, phone) => apiRequest('/customers/resolve', { method: 'POST', body: { name, phone } }),
  setCustomerPhone: (id, phone) => apiRequest(`/customers/${id}/phone`, { method: 'PUT', body: { phone } }),
  customerStatement: (id) => apiRequest(`/customers/${id}/statement`),
  recordSalePayment: (saleId, body, key) => apiRequest(`/sales/${saleId}/payments`, { method: 'POST', body, idempotencyKey: key }),
  lookupProducts: (q) => apiRequest(`/products/lookup?${new URLSearchParams({ q })}`),
  listDuplicates: () => apiRequest('/duplicates'),
  setProductStatusQuick: (id, active) => apiRequest(`/products/${id}/status`, { method: 'PUT', body: { active } }),

  listSuppliers: (params = {}) => apiRequest(`/suppliers?${new URLSearchParams(params)}`),
  createSupplier: (supplier) => apiRequest('/suppliers', { method: 'POST', body: supplier }),
  updateSupplier: (id, supplier) => apiRequest(`/suppliers/${id}`, { method: 'PUT', body: supplier }),
  deleteSupplier: (id) => apiRequest(`/suppliers/${id}`, { method: 'DELETE' }),
  resolveSupplier: (name) => apiRequest('/suppliers/resolve', { method: 'POST', body: { name } }),
  paySupplier: (id, body, key) => apiRequest(`/suppliers/${id}/pay`, { method: 'POST', body, idempotencyKey: key }),

  listPurchaseOrders: (params = {}) => apiRequest(`/purchasing?${new URLSearchParams(params)}`),
  createPurchaseOrder: (po, key) => apiRequest('/purchasing', { method: 'POST', body: po, idempotencyKey: key }),
  receivePurchaseOrder: (id, body, key) => apiRequest(`/purchasing/${id}/receive`, { method: 'POST', body, idempotencyKey: key }),

  listBackups: () => apiRequest('/backups'),
  createBackup: (label) => apiRequest('/backups', { method: 'POST', body: label ? { label } : {} }),
  restoreBackup: (id) => apiRequest(`/backups/${id}/restore`, { method: 'POST', body: { confirm: 'RESTORE' } }),
  // Not a plain apiRequest — download needs the raw file with auth headers attached, since it's
  // not a plain link the browser can just navigate to (the API requires a Bearer token).
  // Report -> branded PDF (company logo, table with header row on every page), opened/saved by the browser.
  downloadReportPdf: async ({ title, subtitle, columns, rows, summary, filename }) => {
    const token = getToken();
    const res = await fetch(`${API_BASE}/reports/pdf`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ title, subtitle, columns, rows, summary }) });
    if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || `PDF failed (${res.status})`); }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename || `${title}.pdf`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  },
  downloadBackup: async (id, filenameHint) => {
    const token = getToken();
    const res = await fetch(`${API_BASE}/backups/${id}/download`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || `Download failed (${res.status})`); }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filenameHint || `roplant-backup-${id}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  },

  // Production reset (owner-only) — see backend/src/routes/reset.routes.js. `status` reports
  // whether the deployment has actually switched this on (ALLOW_PRODUCTION_RESET) — on Roplant's
  // own live deployment this stays permanently off, so the UI below shows it as unavailable.
  getResetStatus: () => apiRequest('/production-reset/status'),
  runProductionReset: (confirmText) => apiRequest('/production-reset', { method: 'POST', body: { confirm: confirmText } }),
};

/* ============================== MOCK DATA ============================== */
const CATEGORIES = ['Engine Parts', 'Hydraulics', 'Filters', 'Electrical', 'Transmission', 'Brakes', 'Tyres & Wheels', 'Belts & Chains'];
const BRANDS = ['Massey Ferguson', 'John Deere', 'New Holland', 'Case IH', 'Generic/Aftermarket'];
const LOCATIONS = ['Warehouse A - Rack 1', 'Warehouse A - Rack 2', 'Warehouse B - Rack 1', 'Shopfront Shelf'];

let idCounter = 1000;
const nextId = () => ++idCounter;

const CATEGORY_ICON_COLORS = {
  'Engine Parts': '#D9531F', 'Hydraulics': '#2F6690', 'Filters': '#2F8A57', 'Electrical': '#B9832A',
  'Transmission': '#6B5FB0', 'Brakes': '#B9432F', 'Tyres & Wheels': '#5C666D', 'Belts & Chains': '#2F8A9C',
};
const CATEGORY_ICON_MARKUP = {
  'Engine Parts': `<circle cx="150" cy="150" r="90" fill="none" stroke="#fff" stroke-width="10"/><circle cx="150" cy="150" r="38" fill="none" stroke="#fff" stroke-width="10"/><circle cx="150" cy="70" r="9" fill="#fff"/><circle cx="150" cy="230" r="9" fill="#fff"/><circle cx="70" cy="150" r="9" fill="#fff"/><circle cx="230" cy="150" r="9" fill="#fff"/><circle cx="99" cy="99" r="9" fill="#fff"/><circle cx="201" cy="201" r="9" fill="#fff"/><circle cx="99" cy="201" r="9" fill="#fff"/><circle cx="201" cy="99" r="9" fill="#fff"/>`,
  'Hydraulics': `<rect x="85" y="120" width="130" height="70" rx="10" fill="none" stroke="#fff" stroke-width="10"/><rect x="55" y="140" width="32" height="30" rx="6" fill="#fff"/><line x1="150" y1="120" x2="150" y2="70" stroke="#fff" stroke-width="10"/><circle cx="150" cy="58" r="13" fill="#fff"/><line x1="120" y1="190" x2="120" y2="235" stroke="#fff" stroke-width="10"/><line x1="180" y1="190" x2="180" y2="235" stroke="#fff" stroke-width="10"/>`,
  'Filters': `<rect x="108" y="55" width="84" height="190" rx="16" fill="none" stroke="#fff" stroke-width="10"/><line x1="130" y1="78" x2="130" y2="222" stroke="#fff" stroke-width="6"/><line x1="150" y1="78" x2="150" y2="222" stroke="#fff" stroke-width="6"/><line x1="170" y1="78" x2="170" y2="222" stroke="#fff" stroke-width="6"/><ellipse cx="150" cy="55" rx="42" ry="14" fill="#fff"/>`,
  'Electrical': `<rect x="88" y="98" width="124" height="124" rx="14" fill="none" stroke="#fff" stroke-width="10"/><rect x="128" y="76" width="44" height="22" rx="4" fill="#fff"/><path d="M168 128 L134 178 L156 178 L132 224 L188 164 L163 164 Z" fill="#fff"/>`,
  'Transmission': `<circle cx="150" cy="150" r="55" fill="none" stroke="#fff" stroke-width="12"/><circle cx="150" cy="150" r="18" fill="#fff"/><g stroke="#fff" stroke-width="15" stroke-linecap="round"><line x1="150" y1="78" x2="150" y2="58"/><line x1="150" y1="222" x2="150" y2="242"/><line x1="78" y1="150" x2="58" y2="150"/><line x1="222" y1="150" x2="242" y2="150"/><line x1="97" y1="97" x2="82" y2="82"/><line x1="203" y1="203" x2="218" y2="218"/><line x1="97" y1="203" x2="82" y2="218"/><line x1="203" y1="97" x2="218" y2="82"/></g>`,
  'Brakes': `<circle cx="150" cy="150" r="90" fill="none" stroke="#fff" stroke-width="10"/><circle cx="150" cy="150" r="26" fill="none" stroke="#fff" stroke-width="8"/><circle cx="150" cy="88" r="8" fill="#fff"/><circle cx="150" cy="212" r="8" fill="#fff"/><circle cx="88" cy="150" r="8" fill="#fff"/><circle cx="212" cy="150" r="8" fill="#fff"/><circle cx="107" cy="107" r="8" fill="#fff"/><circle cx="193" cy="193" r="8" fill="#fff"/><circle cx="107" cy="193" r="8" fill="#fff"/><circle cx="193" cy="107" r="8" fill="#fff"/>`,
  'Tyres & Wheels': `<circle cx="150" cy="150" r="96" fill="none" stroke="#fff" stroke-width="18"/><circle cx="150" cy="150" r="56" fill="none" stroke="#fff" stroke-width="9"/><circle cx="150" cy="150" r="15" fill="#fff"/>`,
  'Belts & Chains': `<circle cx="102" cy="150" r="36" fill="none" stroke="#fff" stroke-width="10"/><circle cx="198" cy="150" r="36" fill="none" stroke="#fff" stroke-width="10"/><line x1="102" y1="113" x2="198" y2="113" stroke="#fff" stroke-width="8"/><line x1="102" y1="187" x2="198" y2="187" stroke="#fff" stroke-width="8"/>`,
};
function categoryIconDataUri(category) {
  const bg = CATEGORY_ICON_COLORS[category] || '#5C666D';
  const icon = CATEGORY_ICON_MARKUP[category] || CATEGORY_ICON_MARKUP['Engine Parts'];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300"><rect width="300" height="300" rx="28" fill="${bg}"/>${icon}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

// Real state for every one of these is loaded from the backend below (see the refetch*
// functions) the moment a user is authenticated. They start empty — not filled with sample
// business records — so that if a fetch ever fails (backend down, network issue), the app
// shows an empty state plus the error toast rather than silently displaying fake data that
// looks real. A production ERP must never let a connection failure be mistaken for "no data
// entered yet" or, worse, for genuine business records.
const initialProducts = [];
const initialCustomers = [];
const initialSuppliers = [];
const initialUsers = [];

const DEFAULT_PERMISSIONS = {
  Admin: ['dashboard', 'inventory', 'locations', 'icc', 'stockmgmt', 'pos', 'purchasing', 'customers', 'suppliers', 'returns', 'reports', 'documents', 'whatsapp', 'users', 'settings'],
  Manager: ['dashboard', 'inventory', 'locations', 'icc', 'stockmgmt', 'pos', 'purchasing', 'customers', 'suppliers', 'returns', 'reports', 'documents', 'whatsapp', 'settings'],
  Sales: ['dashboard', 'locations', 'stockmgmt', 'pos', 'customers', 'returns', 'documents', 'whatsapp'],
  Inventory: ['dashboard', 'inventory', 'locations', 'icc', 'stockmgmt', 'purchasing', 'returns'],
  Accountant: ['dashboard', 'locations', 'icc', 'stockmgmt', 'reports', 'customers', 'suppliers', 'documents', 'whatsapp'],
  Warehouse: ['dashboard', 'inventory', 'locations', 'icc', 'stockmgmt'],
};

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'inventory', label: 'Products & Inventory', icon: Package },
  { id: 'locations', label: 'Warehouse & Shop', icon: Boxes },
  { id: 'icc', label: 'Inventory Control Center', icon: Warehouse },
  { id: 'stockmgmt', label: 'Stock Management', icon: ClipboardList },
  { id: 'pos', label: 'Sales / POS', icon: ShoppingCart },
  { id: 'documents', label: 'Quotations & Invoices', icon: FileText },
  { id: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
  { id: 'purchasing', label: 'Purchasing', icon: Truck },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'suppliers', label: 'Suppliers', icon: Building2 },
  { id: 'returns', label: 'Returns', icon: RotateCcw },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'users', label: 'Users & Security', icon: ShieldCheck },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
];

/* ============================== HELPERS ============================== */
const fmt = (n) => new Intl.NumberFormat('en-UG', { maximumFractionDigits: 0 }).format(Math.round(n || 0));
const money = (n, cur) => `${cur} ${fmt(n)}`;
const todayStr = () => new Date().toISOString().slice(0, 10);
// The business day in Kampala (UTC+3). The server is the authority; this is only used to limit the date picker.
const bizToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Kampala' });
const bizDayOf = (ts) => (ts ? new Date(ts).toLocaleDateString('en-CA', { timeZone: 'Africa/Kampala' }) : '');
const dayAfter = (d) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };

/* ---------- Backdated transactions: who may pick a date, the date picker, and double-submit keys ---------- */
const TxnCtx = createContext({ canBackdate: false, closedThrough: null, refresh: () => {} });
const newIdemKey = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
// One key per submission attempt. Kept across failures/retries of the SAME attempt (the server replays the first
// success and ignores a duplicate); call reset() after a success so the next entry gets a fresh key.
function useIdem() {
  const ref = useRef(null);
  return { key: () => (ref.current = ref.current || newIdemKey()), reset: () => { ref.current = null; } };
}
// Sent only when an authorized user actually picked a past date; otherwise the server uses today.
const txnBody = (ctx, date) => (ctx.canBackdate && date && date < bizToday() ? { transactionDate: date } : {});
function TxnDateField({ t, value, onChange, label = 'Transaction date' }) {
  const ctx = useContext(TxnCtx);
  if (!ctx.canBackdate) return null;
  const today = bizToday();
  const min = ctx.closedThrough ? dayAfter(ctx.closedThrough) : undefined;
  const backdated = !!value && value < today;
  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-medium" style={{ color: t.textMuted }}>{label}</label>
      <div className="flex items-center gap-2 flex-wrap">
        <input type="date" value={value || today} max={today} min={min}
          onChange={e => onChange(e.target.value >= today ? '' : e.target.value)}
          className="px-3 py-2 rounded-md text-sm outline-none" style={{ background: t.surfaceAlt, border: `1px solid ${backdated ? t.warning : t.border}`, color: t.text }} />
        {backdated && <button type="button" className="text-xs underline" style={{ color: t.accent }} onClick={() => onChange('')}>Use today</button>}
      </div>
      {backdated
        ? <div className="text-xs" style={{ color: t.warning }}>Backdated: will be recorded as {value} (entered today, {today}). This is saved in the audit trail.</div>
        : <div className="text-xs" style={{ color: t.textFaint }}>Today. Pick an earlier day only to record something that really happened then.{ctx.closedThrough ? ` Periods up to ${ctx.closedThrough} are closed.` : ''}</div>}
    </div>
  );
}
// A date cell that also shows when a record was entered if it was backdated.
function DateCell({ t, r }) {
  return (
    <span>
      {r.date}
      {r.backdated && <span className="ml-1 px-1.5 py-0.5 rounded text-[10px] font-semibold align-middle" style={{ background: t.warningSoft || t.surfaceAlt, color: t.warning, border: `1px solid ${t.warning}` }} title={`Entered on ${r.recordedDate}`}>Backdated</span>}
      {r.backdated && <div className="text-[10px]" style={{ color: t.textFaint }}>entered {r.recordedDate}</div>}
    </span>
  );
}
// Shared by the mappers below: the business date comes from transaction_date, the recording time from created_at.
const dateInfo = (row) => {
  const date = (row.transaction_date || row.created_at || '').slice(0, 10);
  const recordedDate = bizDayOf(row.created_at);
  return { date, recordedAt: row.created_at, recordedDate, backdated: !!row.transaction_date && !!recordedDate && date < recordedDate };
};
const nowStr = () => new Date().toISOString().slice(0, 16).replace('T', ' ');

function computeNotifications(products, customers, purchaseOrders) {
  const list = [];
  products.filter(p => p.stockQty > 0 && p.stockQty <= p.reorderLevel).forEach(p =>
    list.push({ id: `low-${p.id}`, severity: 'warning', message: `${p.name} is low: ${p.stockQty} left (reorder at ${p.reorderLevel}).`, module: 'icc' }));
  products.filter(p => p.stockQty === 0).forEach(p =>
    list.push({ id: `out-${p.id}`, severity: 'danger', message: `${p.name} is out of stock.`, module: 'icc' }));
  customers.filter(c => c.creditLimit > 0 && c.balance > c.creditLimit).forEach(c =>
    list.push({ id: `credit-${c.id}`, severity: 'danger', message: `${c.name} owes ${fmt(c.balance)}, over their credit limit of ${fmt(c.creditLimit)}.`, module: 'customers' }));
  purchaseOrders.filter(po => po.status === 'Pending').forEach(po =>
    list.push({ id: `po-${po.id}`, severity: 'steel', message: `${po.poNo} to ${po.supplierName} is still awaiting receipt.`, module: 'purchasing' }));
  return list;
}

function NotificationBell({ t, products, customers, purchaseOrders, setActiveModule }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const notifications = computeNotifications(products, customers, purchaseOrders);

  useEffect(() => {
    const onClickOutside = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const toneColor = (sev) => ({ warning: t.warning, danger: t.danger, steel: t.steel }[sev] || t.textMuted);

  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(v => !v)} className="p-2 rounded-md relative" style={{ background: t.surfaceAlt, border: `1px solid ${t.border}` }}>
        <Bell size={16} />
        {notifications.length > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full flex items-center justify-center text-[10px] font-semibold" style={{ background: t.danger, color: '#fff' }}>
            {notifications.length > 9 ? '9+' : notifications.length}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-80 rounded-lg shadow-lg z-50 overflow-hidden" style={{ background: t.surface, border: `1px solid ${t.border}` }}>
          <div className="px-4 py-3 flex items-center justify-between" style={{ borderBottom: `1px solid ${t.border}` }}>
            <span className="text-sm font-semibold">Notifications</span>
            <Badge t={t} tone={notifications.length ? 'danger' : 'success'}>{notifications.length}</Badge>
          </div>
          <div className="max-h-80 overflow-y-auto">
            {notifications.length === 0 && <p className="px-4 py-6 text-sm text-center" style={{ color: t.textFaint }}>All clear — nothing needs attention.</p>}
            {notifications.map(n => (
              <button key={n.id} onClick={() => { setActiveModule(n.module); setOpen(false); }}
                className="w-full text-left px-4 py-2.5 flex items-start gap-2 text-xs" style={{ borderBottom: `1px solid ${t.border}` }}
                onMouseEnter={e => e.currentTarget.style.background = t.surfaceAlt} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                <span className="w-1.5 h-1.5 rounded-full mt-1 shrink-0" style={{ background: toneColor(n.severity) }} />
                <span style={{ color: t.text }}>{n.message}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function productStatus(p) {
  if (p.stockQty === 0) return 'Out of Stock';
  if (p.stockQty <= p.reorderLevel) return 'Low Stock';
  if (p.maxStock && p.stockQty > p.maxStock) return 'Overstock';
  return 'Normal';
}
function statusTone(s) {
  return { 'Out of Stock': 'danger', 'Low Stock': 'warning', 'Overstock': 'steel', 'Normal': 'success' }[s] || 'muted';
}

function numberToWords(num) {
  num = Math.round(Math.abs(num || 0));
  if (num === 0) return 'Zero';
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const scales = ['', 'Thousand', 'Million', 'Billion', 'Trillion'];

  const chunkToWords = (n) => {
    let str = '';
    if (n >= 100) { str += ones[Math.floor(n / 100)] + ' Hundred '; n %= 100; }
    if (n >= 20) { str += tens[Math.floor(n / 10)] + ' '; n %= 10; }
    if (n > 0) str += ones[n] + ' ';
    return str.trim();
  };

  let result = '';
  let scaleIndex = 0;
  let n = num;
  while (n > 0) {
    const chunk = n % 1000;
    if (chunk > 0) result = `${chunkToWords(chunk)}${scales[scaleIndex] ? ' ' + scales[scaleIndex] : ''} ${result}`;
    n = Math.floor(n / 1000);
    scaleIndex++;
  }
  return result.trim();
}

function downloadCSV(filename, rows) {
  const csv = rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

// Exports any on-screen table as a branded PDF (company logo + name, table, totals) made by the server.
const NUMERIC_CELL = /^[-+()\d,.\s%]*$/;
function exportTablePdf({ title, subtitle, head, rows, footer, filename }, notify) {
  const columns = head.map((h, i) => {
    const vals = rows.map(r => r[i]).filter(v => v !== '' && v != null);
    const numeric = vals.length > 0 && vals.filter(v => typeof v === 'number' || NUMERIC_CELL.test(String(v))).length >= vals.length * 0.8;
    return { key: `c${i}`, label: h, align: numeric ? 'right' : 'left' };
  });
  const body = rows.map(r => Object.fromEntries(r.map((v, i) => [`c${i}`, v ?? ''])));
  let summary = [];
  if (footer) { const k = String(footer).indexOf(': '); summary = [k > 0 ? { label: footer.slice(0, k), value: footer.slice(k + 2) } : { label: '', value: footer }]; }
  return api.downloadReportPdf({ title, subtitle, columns, rows: body, summary, filename: filename || `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf` })
    .then(() => notify && notify('PDF downloaded.'))
    .catch(err => notify ? notify(err.message, 'error') : window.alert(err.message));
}

/**
 * Builds a real, valid PDF file from scratch — no PDF library available in this environment,
 * so this constructs the raw PDF object structure (objects, content stream, xref table)
 * directly. It's a genuinely different artifact from "Print" (which opens the browser's
 * print dialog): this downloads an actual .pdf file immediately, no dialog involved.
 * Layout is simpler than the on-screen letterhead (no boxes/borders, just clean text and
 * rule lines) since drawing precise tables needs real coordinate work without a layout engine.
 */
function pdfSafeText(str) {
  return String(str ?? '')
    .replace(/[—–]/g, '-').replace(/[•]/g, '-').replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/×/g, 'x')
    .replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function buildProformaPdfString({ companyInfo, docTitle, docNo, date, customerLines, items, subtotal, vat, total, footer }) {
  const pageW = 595, marginL = 50, marginR = 545;
  const colQty = 50, colPart = 105, colRate = 360, colAmt = 470;
  const ops = [];
  let y = 780;

  const text = (x, yy, size, str, bold) => ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x} ${yy} Td (${pdfSafeText(str)}) Tj ET`);
  const centerText = (yy, size, str, bold) => text(Math.max(marginL, (pageW - String(str).length * size * (bold ? 0.58 : 0.48)) / 2), yy, size, str, bold);
  const hLine = (yy) => ops.push(`${marginL} ${yy} m ${marginR} ${yy} l S`);

  centerText(y, 18, companyInfo.name, true); y -= 16;
  if (companyInfo.tagline) { centerText(y, 8, companyInfo.tagline, false); y -= 11; }
  if (companyInfo.shopLocation) { centerText(y, 8, companyInfo.shopLocation, false); y -= 14; }
  text(marginL, y, 8, `${companyInfo.poBox || ''}  ${companyInfo.cityCountry || ''}`, false);
  text(300, y, 8, `Email: ${companyInfo.email || ''}`, false);
  y -= 11;
  text(marginL, y, 8, `Tel: ${companyInfo.phone || ''}  ${companyInfo.phone2 || ''}`, false);
  y -= 8;
  hLine(y); y -= 16;

  text(marginL, y, 9, docTitle, true);
  text(400, y, 9, `No: ${docNo}`, false);
  y -= 12;
  text(400, y, 9, `Date: ${date}`, false);
  y -= 14;
  (customerLines || []).forEach(line => { text(marginL, y, 9, line, false); y -= 12; });
  y -= 4;
  hLine(y); y -= 6;

  text(colQty, y, 9, 'QTY', true); text(colPart, y, 9, 'PARTICULARS', true); text(colRate, y, 9, 'RATE', true); text(colAmt, y, 9, 'AMOUNT', true);
  y -= 6; hLine(y); y -= 12;

  items.forEach(it => {
    if (y < 130) return; // simple overflow guard — very long carts are truncated on this quick-download PDF; use Print for full multi-page output
    text(colQty, y, 9, String(it.qty), false);
    text(colPart, y, 9, String(it.particulars).slice(0, 42), false);
    text(colRate, y, 9, fmt(it.rate), false);
    text(colAmt, y, 9, fmt(it.amount), false);
    y -= 14;
  });
  hLine(y + 4); y -= 6;

  text(colRate, y, 9, 'Sub Total', true); text(colAmt, y, 9, fmt(subtotal), false); y -= 13;
  text(colRate, y, 9, `VAT ${companyInfo.taxRate}%`, true); text(colAmt, y, 9, fmt(vat), false); y -= 13;
  text(colRate, y, 10, 'Total', true); text(colAmt, y, 10, fmt(total), true); y -= 22;

  centerText(y, 9, footer || 'All accounts are due on demand', true); y -= 18;
  text(marginL, y, 8, `Amount in words: ${numberToWords(total)} ${companyInfo.currency} Only`, false); y -= 40;
  text(380, y, 8, 'Signature: ________________________', false); y -= 12;
  text(380, y, 8, `For: ${companyInfo.name}`, true);

  const contentStream = ops.join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /MediaBox [0 0 595 842] /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
    `<< /Length ${contentStream.length} >>\nstream\n${contentStream}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((obj, i) => { offsets.push(pdf.length); pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`; });
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
  return pdf;
}

async function renderDocumentPdfBlob(element) {
  if (!element) throw new Error('Printable document is not available.');

  // Export a stable snapshot of the exact document selected by the caller.
  // This avoids html2canvas capturing a live/off-screen React tree in different
  // layout states for Download and WhatsApp.
  if (document.fonts?.ready) {
    try { await document.fonts.ready; } catch { /* continue with browser fallback fonts */ }
  }

  const sourceRect = element.getBoundingClientRect();
  const renderWidth = Math.max(1, Math.ceil(sourceRect.width || element.scrollWidth || 794));
  const renderNode = element.cloneNode(true);
  renderNode.removeAttribute('id');

  // cloneNode does not reliably preserve live form-control values.
  const sourceControls = element.querySelectorAll('input, textarea, select');
  const clonedControls = renderNode.querySelectorAll('input, textarea, select');
  sourceControls.forEach((source, index) => {
    const clone = clonedControls[index];
    if (!clone) return;
    if (source instanceof HTMLInputElement) {
      clone.value = source.value;
      clone.setAttribute('value', source.value);
      if (source.type === 'checkbox' || source.type === 'radio') {
        clone.checked = source.checked;
        if (source.checked) clone.setAttribute('checked', '');
        else clone.removeAttribute('checked');
      }
    } else if (source instanceof HTMLTextAreaElement) {
      clone.value = source.value;
      clone.textContent = source.value;
    } else if (source instanceof HTMLSelectElement) {
      clone.value = source.value;
      Array.from(clone.options).forEach((option, optionIndex) => {
        option.selected = !!source.options[optionIndex]?.selected;
      });
    }
  });

  // Copy canvas pixels if a document ever contains a canvas-based element.
  const sourceCanvases = element.querySelectorAll('canvas');
  const clonedCanvases = renderNode.querySelectorAll('canvas');
  sourceCanvases.forEach((canvas, index) => {
    const target = clonedCanvases[index];
    if (!target) return;
    target.width = canvas.width;
    target.height = canvas.height;
    try { target.getContext('2d')?.drawImage(canvas, 0, 0); } catch { /* tainted canvas: leave clone unchanged */ }
  });

  const temporaryHost = document.createElement('div');
  temporaryHost.setAttribute('aria-hidden', 'true');
  Object.assign(temporaryHost.style, {
    position: 'fixed', left: '0', top: '0', width: `${renderWidth}px`,
    background: '#fff', zIndex: '2147483647', pointerEvents: 'none',
    overflow: 'visible', margin: '0', padding: '0',
  });
  Object.assign(renderNode.style, {
    width: `${renderWidth}px`, maxWidth: 'none', boxSizing: 'border-box',
    backgroundColor: '#fff',
  });
  temporaryHost.appendChild(renderNode);
  document.body.appendChild(temporaryHost);

  try {
    // Wait for cloned images to finish loading/decoding before rasterization.
    const images = Array.from(renderNode.querySelectorAll('img'));
    await Promise.all(images.map(async (img) => {
      if (!img.complete) {
        await new Promise(resolve => {
          const finish = () => { clearTimeout(timeout); resolve(); };
          const timeout = setTimeout(finish, 10000);
          img.addEventListener('load', finish, { once: true });
          img.addEventListener('error', finish, { once: true });
        });
      }
      if (typeof img.decode === 'function') {
        try { await img.decode(); } catch { /* retain browser's loaded image state */ }
      }
    }));

    // Allow layout and computed styles to settle after the clone is mounted.
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    const html2pdfModule = await import('html2pdf.js');
    const html2pdf = html2pdfModule.default || html2pdfModule;
    return await html2pdf().set({
      margin: 0,
      filename: 'roplant-document.pdf',
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: {
        scale: 2, useCORS: true, backgroundColor: '#ffffff', logging: false,
        scrollX: 0, scrollY: 0, windowWidth: renderWidth,
      },
      jsPDF: { unit: 'mm', format: 'letter', orientation: 'portrait' },
      pagebreak: { mode: ['css', 'legacy'] },
    }).from(renderNode).outputPdf('blob');
  } finally {
    temporaryHost.remove();
  }
}

function downloadPdf(filename, pdfDataProps) {
  const pdfString = buildProformaPdfString(pdfDataProps);
  const bytes = new Uint8Array(pdfString.length);
  for (let i = 0; i < pdfString.length; i++) bytes[i] = pdfString.charCodeAt(i) & 0xFF;
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

// Download the exact rendered document used by the on-screen preview and Print action.
// This keeps invoice PDFs in sync with the visible letterhead and supports long invoices.
async function downloadRenderedDocumentPdf(elementId, filename) {
  const element = document.getElementById(elementId);
  if (!element) throw new Error('The invoice preview is not available. Close and reopen it, then try again.');
  const blob = await renderDocumentPdfBlob(element);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/* ---- Product photos -----------------------------------------------------------------------
 * Uploaded photos are NOT part of the product list any more (they were ~99% of its bytes and were
 * re-downloaded on every refresh). Each photo is fetched once from /products/:id/image?v=<version>
 * — with the normal login token — and kept (a) in memory for this session and (b) in the browser's
 * Cache Storage, keyed by that versioned URL. Editing a product changes its version, so a replaced
 * photo is fetched again and the old copy is discarded; stock/price refreshes never touch photos.
 * Thumbnails only load once they scroll into view, and at most 6 load at a time. */
const productPhotoMemory = new Map();   // versioned path -> Promise<objectURL | null>
let photoSlotsInUse = 0; const photoQueue = [];
const withPhotoSlot = (task) => new Promise((resolve) => {
  const run = () => { photoSlotsInUse += 1; task().then(resolve, () => resolve(null)).finally(() => { photoSlotsInUse -= 1; photoQueue.shift()?.(); }); };
  if (photoSlotsInUse < 6) run(); else photoQueue.push(run);
});
function loadProductPhoto(id, version) {
  const key = `/products/${id}/image?v=${encodeURIComponent(version || '')}`;
  if (productPhotoMemory.has(key)) return productPhotoMemory.get(key);
  const promise = withPhotoSlot(async () => {
    let cache = null;
    try { if (typeof caches !== 'undefined') cache = await caches.open('roplant-product-photos-v1'); } catch { cache = null; }
    let blob = null;
    try { const hit = cache && await cache.match(`${API_BASE}${key}`); if (hit) blob = await hit.blob(); } catch { blob = null; }
    if (!blob) {
      blob = await api.getProductPhoto(id, version);
      try {
        if (cache) {
          await cache.put(`${API_BASE}${key}`, new Response(blob, { headers: { 'Content-Type': blob.type || 'image/jpeg' } }));
          // drop older versions of this same product's photo
          for (const req of await cache.keys()) { if (req.url.includes(`/products/${id}/image?`) && !req.url.endsWith(key)) await cache.delete(req); }
        }
      } catch { /* storage full/blocked: the in-memory copy still works */ }
    }
    return URL.createObjectURL(blob);
  }).then((url) => { if (!url) productPhotoMemory.delete(key); return url; });
  productPhotoMemory.set(key, promise);
  return promise;
}

function ProductThumb({ t, product, size = 36, rounded = 'rounded-md' }) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const [iconFailed, setIconFailed] = useState(false);
  const holderRef = useRef(null);
  const [visible, setVisible] = useState(typeof IntersectionObserver === 'undefined');
  const [loadedPhoto, setLoadedPhoto] = useState(null);

  // A photo that still has to be fetched: the product has an uploaded one, and the form isn't
  // currently showing a freshly chosen/pasted/cleared one.
  const needsFetch = !!(product?.id && product?.hasInlineImage && !product?.imageChanged && !product?.image);
  useEffect(() => {
    if (visible || !holderRef.current) return undefined;
    const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { setVisible(true); io.disconnect(); } }, { rootMargin: '200px' });
    io.observe(holderRef.current);
    return () => io.disconnect();
  }, [visible]);
  useEffect(() => {
    let alive = true;
    setLoadedPhoto(null); setPhotoFailed(false);
    if (needsFetch && visible) loadProductPhoto(product.id, product.imageVersion).then((u) => { if (alive) setLoadedPhoto(u); });
    return () => { alive = false; };
  }, [needsFetch, visible, product?.id, product?.imageVersion]);

  const photoSrc = product?.image || loadedPhoto;
  const showRealPhoto = photoSrc && !photoFailed;
  const showCategoryIcon = !showRealPhoto && product?.category && !iconFailed;

  if (showRealPhoto) {
    return (
      <img ref={holderRef} src={photoSrc} alt={product.name} onError={() => setPhotoFailed(true)}
        className={`${rounded} object-cover shrink-0`} style={{ width: size, height: size, background: t.surfaceAlt }} />
    );
  }
  if (showCategoryIcon) {
    return (
      <img ref={holderRef} src={categoryIconDataUri(product.category)} alt={product.name} onError={() => setIconFailed(true)}
        className={`${rounded} object-cover shrink-0`} style={{ width: size, height: size, background: t.surfaceAlt }} />
    );
  }
  return (
    <div ref={holderRef} className={`${rounded} flex items-center justify-center shrink-0`} style={{ width: size, height: size, background: t.surfaceAlt }}>
      <Package size={Math.round(size * 0.45)} style={{ color: t.textFaint }} />
    </div>
  );
}

const cellStyle = { border: '1px solid #000', padding: '5px 8px', textAlign: 'center', verticalAlign: 'top' };

/**
 * Renders the exact layout of Roplant Service Ltd's real printed proforma/invoice pad:
 * big centered letterhead, P.O Box / email / phone strip, M/s customer box beside a
 * PROFORMA/INVOICE No./Date box, a QTY | PARTICULARS | RATE | AMOUNT ruled table,
 * Sub Total / VAT / Total with "E&O.E", the "All accounts are due on demand" line,
 * an auto-computed "Amount in words", and a signature line. Used for both quotations
 * and sale invoices — they're the same physical pad in real use.
 */
function ProformaDocument({ companyInfo, docTitle, docNo, date, customerLines, items, subtotal, vat, total, footer, signatoryName = '', showDefaultSignature = false, printId = 'print-area', editor = null }) {
  const editInput = (value, onChange, ariaLabel, extra = {}) => (
    <input aria-label={ariaLabel} list={ariaLabel === 'Customer / organisation' ? 'quote-customer-suggestions' : (ariaLabel.startsWith('Description') ? 'quote-product-suggestions' : undefined)} value={value ?? ''} onChange={e => onChange?.(e.target.value)}
      style={{ width: '100%', minWidth: 0, border: 0, outline: 'none', background: 'transparent', color: '#000', font: 'inherit', padding: 0, ...extra }} />
  );
  return (
    <div id={printId} style={{ background: '#fff', color: '#000', padding: 56, fontFamily: "Georgia, 'Times New Roman', serif" }}>
      <div className="text-center">
        {companyInfo.logo && <img src={companyInfo.logo} alt="Company logo" style={{ height: 56, margin: '0 auto 6px', display: 'block' }} />}
        <div style={{ fontSize: 32, fontWeight: 800, letterSpacing: 1 }}>{companyInfo.name}</div>
        {companyInfo.tagline && <div style={{ fontSize: 12, marginTop: 2 }}>{companyInfo.tagline}</div>}
        {companyInfo.shopLocation && <div style={{ fontSize: 12 }}>{companyInfo.shopLocation}</div>}
      </div>
      <div className="flex justify-between items-start mt-2 flex-wrap gap-2" style={{ fontSize: 11 }}>
        <div>
          <div>{companyInfo.poBox}</div>
          <div>{companyInfo.cityCountry}</div>
        </div>
        <div style={{ textAlign: 'center' }}>Email: <span style={{ textDecoration: 'underline' }}>{companyInfo.email}</span></div>
        <div style={{ textAlign: 'right' }}>
          <div>Tel: {companyInfo.phone}</div>
          <div>{companyInfo.phone2}</div>
        </div>
      </div>
      <div style={{ borderTop: '2px solid #000', marginTop: 8, marginBottom: 10 }} />

      <div className="flex gap-3 flex-wrap">
        <div style={{ flex: '1.3 1 260px', border: '1px solid #000', padding: 8, minHeight: 66, fontSize: 12 }}>
          <div>M/s: {editor ? editInput(editor.customerName, editor.setCustomerName, 'Customer / organisation') : (customerLines[0] || '')}</div>
          {editor && <datalist id="quote-customer-suggestions">{editor.customers.map(customer => <option key={customer.id} value={customer.name} />)}</datalist>}
          {editor ? <>
            <div>Subject: {editInput(editor.subject, editor.setSubject, 'Subject')}</div>
            <div>Ref: {editInput(editor.yourReference, editor.setYourReference, 'Reference')}</div>
          </> : customerLines.slice(1).map((l, i) => <div key={i}>{l}</div>)}
        </div>
        <div style={{ flex: '1 1 200px', border: '1px solid #000' }}>
          <div style={{ background: '#000', color: '#fff', textAlign: 'center', padding: '4px 0', fontWeight: 700, fontSize: 13 }}>{docTitle}</div>
          <div className="flex" style={{ borderTop: '1px solid #000' }}>
            <div style={{ padding: '4px 8px', fontSize: 12, borderRight: '1px solid #000', width: 70 }}>No.</div>
            <div style={{ padding: '4px 8px', fontSize: 12, flex: 1 }}>{editor ? editInput(editor.docNo, editor.setDocNo, 'Document number') : docNo}</div>
          </div>
          <div className="flex" style={{ borderTop: '1px solid #000' }}>
            <div style={{ padding: '4px 8px', fontSize: 12, borderRight: '1px solid #000', width: 70 }}>Date</div>
            <div style={{ padding: '4px 8px', fontSize: 12, flex: 1 }}>{editor ? <input aria-label="Document date" type="date" value={editor.documentDate} onChange={e => editor.setDocumentDate(e.target.value)} style={{ width: '100%', border: 0, outline: 'none', background: 'transparent', color: '#000', font: 'inherit', padding: 0 }} /> : date}</div>
          </div>
        </div>
      </div>

      {editor && <datalist id="quote-product-suggestions">{editor.products.map(product => <option key={product.id} value={product.name}>{product.partNumber || product.sku}</option>)}</datalist>}
      <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 10, fontSize: 12 }}>
        <thead>
          <tr>
            <th style={{ ...cellStyle, fontWeight: 700, width: 60 }}>QTY</th>
            <th style={{ ...cellStyle, fontWeight: 700, textAlign: 'left' }}>PARTICULARS</th>
            <th style={{ ...cellStyle, fontWeight: 700, width: 100 }}>RATE</th>
            <th style={{ ...cellStyle, fontWeight: 700, width: 110 }}>AMOUNT</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it, idx) => (
            <tr key={idx}>
              <td style={cellStyle}>{editor ? editInput(editor.items[idx]?.qty, v => editor.updateLine(idx, { qty: v }), `Quantity ${idx + 1}`, { textAlign: 'center' }) : it.qty}</td>
              <td style={{ ...cellStyle, textAlign: 'left' }}>{editor ? editInput(editor.items[idx]?.description, v => editor.updateDescription(idx, v), `Description ${idx + 1}`) : it.particulars}</td>
              <td style={{ ...cellStyle, textAlign: 'right' }}>{editor ? editInput(editor.items[idx]?.unitPrice, v => editor.updateLine(idx, { unitPrice: v }), `Rate ${idx + 1}`, { textAlign: 'right' }) : fmt(it.rate)}</td>
              <td style={{ ...cellStyle, textAlign: 'right' }}>{fmt(it.amount)}{editor && <button type="button" aria-label={`Remove line ${idx + 1}`} onClick={() => editor.removeLine(idx)} style={{ marginLeft: 6, color: '#900' }}>×</button>}</td>
            </tr>
          ))}
          {items.length === 0 && <tr><td style={cellStyle} colSpan={4}>&nbsp;</td></tr>}
        </tbody>
      </table>
      {editor && <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, padding: '5px 0' }}>
        <button type="button" onClick={editor.addLine} style={{ border: '1px solid #777', padding: '3px 8px', borderRadius: 3 }}>+ Add line</button>
        <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}><input type="checkbox" checked={editor.taxExempt} onChange={e => editor.setTaxExempt(e.target.checked)} /> Tax exempt</label>
      </div>}
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
        <tbody>
          <tr>
            <td style={{ ...cellStyle, borderTop: 'none', textAlign: 'left', width: 60 }}></td>
            <td style={{ ...cellStyle, borderTop: 'none', textAlign: 'right' }}>Sub Total</td>
            <td style={{ ...cellStyle, borderTop: 'none', textAlign: 'right', width: 110 }}>{fmt(subtotal)}</td>
          </tr>
          <tr>
            <td style={{ ...cellStyle, borderTop: 'none', textAlign: 'left' }}></td>
            <td style={{ ...cellStyle, borderTop: 'none', textAlign: 'right' }}>VAT {companyInfo.taxRate}%</td>
            <td style={{ ...cellStyle, borderTop: 'none', textAlign: 'right' }}>{fmt(vat)}</td>
          </tr>
          <tr>
            <td style={{ ...cellStyle, borderTop: 'none', textAlign: 'left', fontWeight: 700 }}>E&amp;O.E</td>
            <td style={{ ...cellStyle, borderTop: 'none', textAlign: 'right', fontWeight: 700 }}>Total</td>
            <td style={{ ...cellStyle, borderTop: 'none', textAlign: 'right', fontWeight: 700 }}>{fmt(total)}</td>
          </tr>
        </tbody>
      </table>

      <div className="text-center" style={{ fontWeight: 700, marginTop: 14, fontSize: 12 }}>{footer || 'All accounts are due on demand'}</div>
      <div style={{ marginTop: 16, fontSize: 12 }}>Amount in words: <i>{numberToWords(total)} {companyInfo.currency} Only</i></div>

      <div className="flex justify-end mt-8" style={{ fontSize: 12 }}>
        <div style={{ textAlign: 'right' }}>
          {showDefaultSignature ? (
            <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'flex-end', gap: 4 }}>
              <span>Signature:</span>
              <div style={{ width: 118, height: 38, borderBottom: '1px solid #000', position: 'relative', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
                {!((editor?.signatoryName || signatoryName || '').trim()) && (
                  <img src="/images/roplant-default-signature.png" alt="" style={{ position: 'absolute', width: 83, height: 51, objectFit: 'contain', objectPosition: 'bottom center', bottom: 1, left: '50%', transform: 'translateX(-50%)', pointerEvents: 'none' }} />
                )}
                {editor ? (
                  <input aria-label="Signature name" value={editor.signatoryName || ''} onChange={e => editor.setSignatoryName(e.target.value)}
                    style={{ position: 'relative', zIndex: 1, width: '100%', height: '100%', border: 0, outline: 'none', background: 'transparent', color: '#000', font: 'italic 13px Georgia, serif', textAlign: 'center', padding: '0 2px 2px' }} />
                ) : signatoryName ? (
                  <span style={{ position: 'relative', zIndex: 1, font: 'italic 13px Georgia, serif', paddingBottom: 2 }}>{signatoryName}</span>
                ) : null}
              </div>
            </div>
          ) : (
            <div>Signature: ______________________</div>
          )}
          <div style={{ fontWeight: 700, marginTop: 4 }}>For: {companyInfo.name}</div>
        </div>
      </div>
    </div>
  );
}

function InvoicePrintable({ sale, companyInfo, docTitle = 'INVOICE', printId = 'print-area' }) {
  return (
    <ProformaDocument
      companyInfo={companyInfo}
      docTitle={docTitle}
      docNo={sale.invoiceNo}
      date={sale.date}
      customerLines={[sale.customerName, `Payment: ${sale.paymentMethod} (${sale.status}) · Served by ${sale.servedBy}`]}
      items={sale.items.map(i => ({ qty: i.qty, particulars: `${i.name} (${i.sku})`, rate: i.price, amount: i.price * i.qty }))}
      subtotal={sale.subtotal - sale.discount}
      vat={sale.tax}
      total={sale.total}
      footer={companyInfo.receiptFooter}
      printId={printId}
    />
  );
}

/* ============================== SEARCH + TYPE-TO-FIND HELPERS ============================== */
// Part numbers are matched ignoring case, spaces and dashes: "pl 420", "PL-420" and "PL420" are the same.
const normPart = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const normText = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

function productMatches(p, q) {
  const raw = normText(q);
  if (!raw) return true;
  const hay = `${p.name} ${p.sku} ${p.partNumber || ''} ${p.barcode || ''} ${p.brand || ''} ${p.compatibility || ''}`.toLowerCase();
  if (raw.split(' ').every(term => hay.includes(term))) return true;
  const c = normPart(raw);
  return c.length >= 2 && (normPart(p.partNumber).includes(c) || normPart(p.sku).includes(c) || normPart(p.barcode).includes(c));
}
// Lower = better: exact part number first, then part number starts-with, then everything else.
function productRank(p, q) {
  const c = normPart(q);
  if (!c) return 3;
  const pn = normPart(p.partNumber), sk = normPart(p.sku), bc = normPart(p.barcode);
  if (pn === c || sk === c || bc === c) return 0;
  if (pn.startsWith(c) || sk.startsWith(c)) return 1;
  if (pn.includes(c)) return 2;
  return 3;
}
function searchProducts(products, q) {
  if (!normText(q)) return products;
  return products.filter(p => productMatches(p, q)).sort((a, b) => productRank(a, q) - productRank(b, q));
}
// Exact identification of one product from a scanned/typed code (part number, SKU or barcode).
function findProductByCode(products, code) {
  const c = normPart(code);
  if (!c) return null;
  return products.find(p => normPart(p.partNumber) === c)
    || products.find(p => normPart(p.sku) === c)
    || products.find(p => normPart(p.barcode) === c)
    || null;
}

/**
 * A search box for customers or suppliers. Matching names appear in a list directly BELOW the box
 * (never over what is being typed); tap one to choose it. If what was typed matches nobody, the last
 * row says it will be saved as new — the parent saves it automatically (api.resolve…) so the same
 * person is never created twice.
 */
function PartyCombobox({ t, items, selectedId, text, onText, onPick, onClear, placeholder, noun = 'customer', disabled, autoFocus }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  useEffect(() => {
    const close = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false); };
    // 'click' (not mousedown/touchstart): closing the list earlier would shift the page under the finger and the tap would miss its target.
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);
  const q = normText(text);
  const digits = String(text || '').replace(/\D/g, '');
  const matches = q ? items.filter(c => normText(c.name).includes(q) || (digits.length >= 3 && String(c.phone || '').replace(/\D/g, '').includes(digits))).slice(0, 6) : items.slice(0, 6);
  const exact = items.find(c => normText(c.name) === q);
  const selected = selectedId != null;
  return (
    <div ref={wrapRef} className="relative">
      <div className="flex items-center gap-2 px-3 py-2 rounded-md" style={{ ...inputStyle(t), borderColor: selected ? t.success : t.border }}>
        <Search size={14} style={{ color: t.textFaint }} />
        <input value={text} disabled={disabled} autoFocus={autoFocus} placeholder={placeholder}
          onChange={e => { onText(e.target.value); if (selected && onClear) onClear(); setOpen(true); }}
          onFocus={() => setOpen(true)}
          className="bg-transparent outline-none text-sm w-full" style={{ color: t.text }} autoComplete="off" />
        {selected && <CheckCircle2 size={15} style={{ color: t.success }} />}
        {text && !disabled && <button type="button" aria-label="Clear" onClick={() => { onText(''); if (onClear) onClear(); setOpen(true); }}><X size={14} style={{ color: t.textFaint }} /></button>}
      </div>
      {open && !selected && (
        <div className="mt-1 rounded-md overflow-hidden max-h-60 overflow-y-auto" style={{ background: t.surface, border: `1px solid ${t.border}`, boxShadow: '0 6px 18px rgba(0,0,0,0.18)' }}>
          {matches.map(c => (
            <button type="button" key={c.id} onClick={() => { onPick(c); setOpen(false); }} className="w-full text-left px-3 py-2 text-sm flex items-center justify-between gap-2" style={{ borderBottom: `1px solid ${t.border}` }}>
              <span className="min-w-0 truncate">{c.name}</span>
              <span className="text-xs shrink-0" style={{ color: t.textFaint }}>{c.phone || ''}{c.balance > 0 ? ` · owes ${fmt(c.balance)}` : ''}</span>
            </button>
          ))}
          {q && !exact && (
            <div className="px-3 py-2 text-xs" style={{ color: t.accent, background: t.accentSoft }}>
              “{String(text).trim()}” is not in the {noun} list yet — it will be saved as a new {noun} automatically.
            </div>
          )}
          {!q && matches.length === 0 && <div className="px-3 py-2 text-xs" style={{ color: t.textFaint }}>Start typing a {noun} name.</div>}
        </div>
      )}
    </div>
  );
}

/**
 * A drop-in replacement for a <select> that you can TYPE into: matching options appear right below the box.
 * options: [{ id, label, sub?, extra? }] — part numbers in `sub` are matched loosely (spaces/dashes ignored).
 */
function SearchSelect({ t, label, options, value, onChange, placeholder = 'Type to search…', disabled, style, emptyText = 'No match.' }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const wrapRef = useRef(null);
  const sel = options.find(o => String(o.id) === String(value));
  useEffect(() => {
    const close = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) { setOpen(false); setText(''); } };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);
  const q = normText(text); const c = normPart(text);
  const list = (q ? options.filter(o => {
    const hay = `${o.label} ${o.sub || ''} ${o.extra || ''}`.toLowerCase();
    return q.split(' ').every(term => hay.includes(term)) || (c.length >= 2 && normPart(o.sub).includes(c));
  }) : options).slice(0, 30);
  return (
    <div ref={wrapRef} className="flex flex-col gap-1.5 text-sm relative" style={style}>
      {label ? <span style={{ color: t.textMuted }}>{label}</span> : null}
      <div className="flex items-center gap-2 px-3 py-2 rounded-md" style={{ ...inputStyle(t), opacity: disabled ? 0.6 : 1 }}>
        <Search size={14} style={{ color: t.textFaint }} />
        <input disabled={disabled} autoComplete="off" value={open ? text : (sel ? sel.label : '')} placeholder={sel ? sel.label : placeholder}
          onFocus={() => { setOpen(true); setText(''); }} onChange={e => { setText(e.target.value); setOpen(true); }}
          className="bg-transparent outline-none text-sm w-full" style={{ color: t.text }} />
      </div>
      {open && !disabled && (
        <div className="rounded-md overflow-y-auto max-h-56" style={{ background: t.surface, border: `1px solid ${t.border}`, boxShadow: '0 6px 18px rgba(0,0,0,0.18)' }}>
          {list.map(o => (
            <button type="button" key={o.id} onClick={() => { onChange(String(o.id)); setOpen(false); setText(''); }}
              className="w-full text-left px-3 py-2 text-sm flex items-center justify-between gap-2" style={{ borderBottom: `1px solid ${t.border}`, background: String(o.id) === String(value) ? t.accentSoft : 'transparent' }}>
              <span className="min-w-0 truncate">{o.label}</span>
              {o.sub || o.extra ? <span className="text-xs shrink-0" style={{ color: t.textFaint }}>{[o.sub, o.extra].filter(Boolean).join(' · ')}</span> : null}
            </button>
          ))}
          {list.length === 0 && <div className="px-3 py-2 text-xs" style={{ color: t.textFaint }}>{emptyText}</div>}
        </div>
      )}
    </div>
  );
}
const productOptions = (arr, extraFn) => arr.map(p => ({ id: p.id, label: p.name, sub: p.partNumber || p.sku, extra: extraFn ? extraFn(p) : undefined }));

/* ============================== SHARED UI PRIMITIVES ============================== */
function Card({ t, children, style, className = '' }) {
  return (
    <div className={`rounded-lg ${className}`} style={{ background: t.surface, border: `1px solid ${t.border}`, ...style }}>
      {children}
    </div>
  );
}

function Btn({ t, children, onClick, variant = 'secondary', icon: Icon, disabled, type = 'button', title }) {
  const styles = {
    primary: { background: t.accent, color: '#fff', border: `1px solid ${t.accent}` },
    secondary: { background: t.surfaceAlt, color: t.text, border: `1px solid ${t.border}` },
    ghost: { background: 'transparent', color: t.textMuted, border: `1px solid transparent` },
    danger: { background: t.dangerSoft, color: t.danger, border: `1px solid ${t.danger}33` },
  };
  return (
    <button type={type} title={title} disabled={disabled} onClick={onClick}
      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-sm font-medium transition-opacity"
      style={{ ...styles[variant], opacity: disabled ? 0.5 : 1, cursor: disabled ? 'not-allowed' : 'pointer', fontFamily: "'Inter',sans-serif" }}
      onMouseEnter={e => { if (!disabled) e.currentTarget.style.filter = 'brightness(1.08)'; }}
      onMouseLeave={e => { e.currentTarget.style.filter = 'none'; }}>
      {Icon && <Icon size={15} />}{children}
    </button>
  );
}

function Badge({ t, tone = 'muted', children }) {
  const map = {
    success: { bg: t.successSoft, c: t.success }, warning: { bg: t.warningSoft, c: t.warning },
    danger: { bg: t.dangerSoft, c: t.danger }, steel: { bg: t.steelSoft, c: t.steel },
    accent: { bg: t.accentSoft, c: t.accent }, muted: { bg: t.surfaceAlt, c: t.textMuted },
  };
  const s = map[tone];
  return <span className="px-2 py-0.5 rounded text-xs font-medium" style={{ background: s.bg, color: s.c }}>{children}</span>;
}

function Field({ t, label, children }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span style={{ color: t.textMuted }}>{label}</span>
      {children}
    </label>
  );
}

function inputStyle(t) {
  return { background: t.surfaceAlt, color: t.text, border: `1px solid ${t.border}`, fontFamily: "'Inter',sans-serif" };
}

function TInput(props) {
  const { t, ...rest } = props;
  return <input {...rest} className="px-3 py-2 rounded-md text-sm outline-none w-full" style={inputStyle(t)} />;
}
function TSelect({ t, children, ...rest }) {
  return <select {...rest} className="px-3 py-2 rounded-md text-sm outline-none w-full" style={inputStyle(t)}>{children}</select>;
}

function Modal({ t, title, onClose, children, wide, footer }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.55)' }} onClick={onClose}>
      <div onClick={e => e.stopPropagation()} className={`w-full ${wide ? 'max-w-3xl' : 'max-w-md'} rounded-lg flex flex-col`}
        style={{ background: t.surface, border: `1px solid ${t.border}`, maxHeight: '90vh' }}>
        <div className="flex items-center justify-between px-5 py-4 shrink-0" style={{ borderBottom: `1px solid ${t.border}` }}>
          <h3 className="font-semibold" style={{ color: t.text, fontFamily: "'Space Grotesk',sans-serif" }}>{title}</h3>
          <button onClick={onClose}><X size={18} style={{ color: t.textMuted }} /></button>
        </div>
        <div className="p-5 overflow-y-auto" style={{ flex: '1 1 auto', minHeight: 0 }}>{children}</div>
        {footer && (
          <div className="px-5 py-4 shrink-0 flex justify-end gap-2 flex-wrap" style={{ borderTop: `1px solid ${t.border}` }}>
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

function ConfirmDialog({ t, data, onClose }) {
  if (!data) return null;
  return (
    <Modal t={t} title={data.title || 'Confirm action'} onClose={onClose}
      footer={<>
        <Btn t={t} variant="secondary" onClick={onClose}>Cancel</Btn>
        <Btn t={t} variant="danger" onClick={() => { data.onConfirm(); onClose(); }}>{data.confirmLabel || 'Confirm'}</Btn>
      </>}>
      <p className="text-sm" style={{ color: t.textMuted }}>{data.message}</p>
    </Modal>
  );
}

function Toast({ t, toast }) {
  if (!toast) return null;
  const tone = toast.type === 'error' ? t.danger : t.success;
  return (
    <div className="fixed bottom-5 right-5 z-50 px-4 py-3 rounded-lg shadow-lg flex items-center gap-2 text-sm"
      style={{ background: t.surface, border: `1px solid ${tone}`, color: t.text }}>
      <CheckCircle2 size={16} style={{ color: tone }} /> {toast.msg}
    </div>
  );
}

function StatCard({ t, label, value, sub, tone = 'steel', icon: Icon, trend }) {
  const toneColor = { steel: t.steel, accent: t.accent, success: t.success, warning: t.warning, danger: t.danger }[tone];
  return (
    <Card t={t} className="p-4">
      <div className="flex items-start justify-between">
        <span className="text-xs font-medium uppercase tracking-wide" style={{ color: t.textFaint, letterSpacing: '0.04em' }}>{label}</span>
        <div className="p-1.5 rounded-md" style={{ background: `${toneColor}22` }}><Icon size={15} style={{ color: toneColor }} /></div>
      </div>
      <div className="mt-2 text-2xl font-semibold" style={{ color: t.text, fontFamily: "'Space Grotesk',sans-serif" }}>{value}</div>
      {sub && (
        <div className="mt-1 flex items-center gap-1 text-xs" style={{ color: trend === 'down' ? t.danger : t.success }}>
          {trend === 'down' ? <ArrowDownRight size={13} /> : <ArrowUpRight size={13} />} {sub}
        </div>
      )}
    </Card>
  );
}

function LoginScreen({ t, onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    setError('');
    setLoading(true);
    try {
      const { token, refreshToken, user, permissions } = await api.login(username, password);
      setTokens(token, refreshToken);
      onLogin({ ...user, permissions: permissions || [] });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full flex items-center justify-center" style={{ minHeight: '600px', background: t.bg, fontFamily: "'Inter',sans-serif" }}>
      <div className="w-full max-w-sm p-8 rounded-xl" style={{ background: t.surface, border: `1px solid ${t.border}` }}>
        <div className="text-center mb-6">
          <div className="w-12 h-12 rounded-lg flex items-center justify-center font-bold mx-auto mb-3" style={{ background: t.accent, color: '#fff', fontFamily: "'Space Grotesk',sans-serif" }}>RS</div>
          <div className="text-lg font-semibold" style={{ color: t.text, fontFamily: "'Space Grotesk',sans-serif" }}>ROPLANT SERVICE LTD</div>
          <div className="text-xs" style={{ color: t.textFaint }}>Sign in to the inventory & business system</div>
        </div>
        <div className="flex flex-col gap-3">
          <Field t={t} label="Username (name or email)"><TInput t={t} autoFocus value={username} onChange={e => setUsername(e.target.value)} onKeyDown={e => e.key === 'Enter' && submit()} placeholder="e.g. Ronald Mukasa" /></Field>
          <Field t={t} label="Password"><TInput t={t} type="password" value={password} onChange={e => setPassword(e.target.value)} onKeyDown={e => e.key === 'Enter' && submit()} placeholder="••••••••" /></Field>
          {error && <div className="text-xs px-3 py-2 rounded-md" style={{ background: t.dangerSoft, color: t.danger }}>{error}</div>}
          <Btn t={t} onClick={submit} variant="primary" disabled={loading}>{loading ? 'Signing in…' : 'Sign In'}</Btn>
        </div>
      </div>
    </div>
  );
}

/* ============================== APP ============================== */
export default function App() {
  // Keep the user's appearance choice across refreshes and new sessions.
  // Light is the default for first-time users; invalid or unavailable storage is safe.
  const [theme, setTheme] = useState(() => {
    try {
      const savedTheme = typeof localStorage !== 'undefined' ? localStorage.getItem('roplant_theme') : null;
      return savedTheme === 'dark' || savedTheme === 'light' ? savedTheme : 'light';
    } catch {
      return 'light';
    }
  });
  useEffect(() => {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem('roplant_theme', theme);
    } catch {
      // Appearance still works for this session if browser storage is unavailable.
    }
  }, [theme]);
  const t = THEMES[theme];
  const [currentUser, setCurrentUser] = useState(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const role = currentUser?.role || null;
  const [permissions, setPermissions] = useState(DEFAULT_PERMISSIONS);
  const effectiveRoleModules = Array.isArray(currentUser?.permissions) ? currentUser.permissions : (permissions[role] || []);
  const canAccessAny = (moduleIds) => !!currentUser?.isOwner || moduleIds.some(moduleId => effectiveRoleModules.includes(moduleId));
  useEffect(() => {
    if (!currentUser || currentUser.isOwner || !Array.isArray(currentUser.permissions)) return;
    setPermissions(prev => {
      const old = prev[currentUser.role] || [];
      return old.length === currentUser.permissions.length && old.every((value, index) => value === currentUser.permissions[index])
        ? prev : { ...prev, [currentUser.role]: currentUser.permissions };
    });
  }, [currentUser?.id, currentUser?.role, currentUser?.permissions]);
  const [activeModule, setActiveModule] = useState('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  useEffect(() => {
    if (!mobileNavOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setMobileNavOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileNavOpen]);
  const [desktopNavHidden, setDesktopNavHidden] = useState(false); // desktop: sidebar can be hidden/shown like on the phone
  const toggleNav = () => {
    if (typeof window !== 'undefined' && window.innerWidth >= 768) setDesktopNavHidden(v => !v);
    else setMobileNavOpen(v => !v);
  };
  const [toast, setToast] = useState(null);
  const [confirm, setConfirm] = useState(null);

  const [companyInfo, setCompanyInfo] = useState({
    name: 'ROPLANT SERVICE LTD', tagline: 'For: Heavy Machines Spare Parts, Cat, Cummins Komatish, Perkins and Others',
    shopLocation: 'Shop No. 071, Second Floor, Original Shauriyako', poBox: 'P.O Box 137555', cityCountry: 'Kampala-Uganda',
    address: 'Shop No. 071, Second Floor, Original Shauriyako, Kampala-Uganda',
    phone: '+256 0772 916056', phone2: '+256 753 916056', email: 'mukasaronald2@gmail.com', currency: 'UGX',
    taxRate: 18, invoicePrefix: 'RPL-INV', receiptFooter: 'All accounts are due on demand', logo: '',
  });

  const [products, setProducts] = useState(initialProducts);
  const [customers, setCustomers] = useState(initialCustomers);
  const [suppliers, setSuppliers] = useState(initialSuppliers);
  // Real category list from the categories table — the CATEGORIES constant further down is only
  // a starter suggestion list for the product-add dropdown, never the source of truth for what
  // categories actually exist. Any category the owner has actually used (including ones typed
  // freehand on the product form) must show up in the dashboard chart, filters, and valuation
  // export, so those all read from this fetched list instead.
  const [categories, setCategories] = useState([]);
  const [users, setUsers] = useState(initialUsers);
  const [movements, setMovements] = useState(() =>
    initialProducts.map(p => ({ id: nextId(), productId: p.id, type: 'Opening Stock', qtyChange: p.stockQty, balanceAfter: p.stockQty, reference: 'OPEN-0001', user: 'System', date: '2026-01-01 00:00' }))
  );
  const [sales, setSales] = useState([]);
  // Was previously seeded with 3 fake purchase orders — same reasoning as the empty
  // initial*/auditLog arrays above: real data replaces this immediately on load, and this way
  // a failed fetch shows nothing rather than fabricated purchase orders.
  const [txnInfo, setTxnInfo] = useState({ canBackdate: false, closedThrough: null });
  const refreshTxnInfo = () => api.me().then((d) => {
    setTxnInfo({ canBackdate: !!d.user?.canBackdate, closedThrough: d.booksClosedThrough ? String(d.booksClosedThrough).slice(0, 10) : null });
    if (d.user && Array.isArray(d.permissions)) {
      setPermissions(prev => {
        const old = prev[d.user.role] || [];
        return old.length === d.permissions.length && old.every((value, index) => value === d.permissions[index]) ? prev : { ...prev, [d.user.role]: d.permissions };
      });
      setCurrentUser(prev => {
        if (!prev) return prev;
        const samePermissions = Array.isArray(prev.permissions) && prev.permissions.length === d.permissions.length && prev.permissions.every((value, index) => value === d.permissions[index]);
        if (prev.role === d.user.role && prev.isOwner === d.user.isOwner && prev.canBackdate === d.user.canBackdate && samePermissions) return prev;
        return { ...prev, ...d.user, permissions: d.permissions };
      });
    }
  }).catch(() => {});
  useEffect(() => {
    if (!currentUser) { setTxnInfo({ canBackdate: false, closedThrough: null }); return undefined; }
    refreshTxnInfo();
    const interval = setInterval(refreshTxnInfo, 10000);
    const onFocus = () => refreshTxnInfo();
    window.addEventListener('focus', onFocus);
    return () => { clearInterval(interval); window.removeEventListener('focus', onFocus); };
  }, [currentUser?.id]); // eslint-disable-line
  const txnCtx = useMemo(() => ({ ...txnInfo, refresh: refreshTxnInfo }), [txnInfo]); // eslint-disable-line
  const [purchaseOrders, setPurchaseOrders] = useState([]);
  const [returns, setReturns] = useState([]);
  const [quotations, setQuotations] = useState([]);
  const [auditLog, setAuditLog] = useState([]);

  useEffect(() => {
    if (!getToken()) { setSessionChecked(true); return; }
    api.me()
      .then((data) => {
        setCurrentUser({ ...data.user, permissions: data.permissions || [] });
        if (Array.isArray(data.permissions)) setPermissions(prev => ({ ...prev, [data.user.role]: data.permissions }));
      })
      .catch(() => setTokens(null, null))
      .finally(() => setSessionChecked(true));
  }, []);

  // Real settings persistence (Phase 20): once logged in, load the actual backend row instead
  // of trusting the hardcoded defaults above — this is what makes Settings survive refresh,
  // logout/login, and a backend restart, not just the lifetime of this component.
  useEffect(() => {
    if (!currentUser) return;
    api.getSettings().then((data) => setCompanyInfo(settingsFromApi(data.settings))).catch(() => {});
  }, [currentUser]);

  const [productsLoading, setProductsLoading] = useState(true);
  // Conditional refresh. The server answers "304 Not Modified" (no body) when nothing in the product
  // list has changed since the ETag we hold. Two safety rules:
  //  1. the ETag is remembered ONLY when its data was actually applied to the screen, so we can never
  //     hold an ETag for data we threw away (that would make a later 304 leave the screen stale);
  //  2. responses are applied in the order the requests were STARTED: a response is ignored only if a
  //     LATER request has already been applied, so a slow, older request can't overwrite newer stock
  //     numbers — but a response is never thrown away just because another request is also running.
  const productsEtagRef = useRef(null);
  const productsSeqRef = useRef(0);
  const productsAppliedSeqRef = useRef(0);
  const refetchProducts = (opts) => {
    if (!canAccessAny(['inventory', 'pos', 'purchasing', 'stockmgmt', 'returns', 'documents', 'reports'])) return Promise.resolve();
    const background = opts?.background === true;
    const full = opts?.full === true;
    const seq = ++productsSeqRef.current;
    if (!background) setProductsLoading(true);
    return api.listProductsIfChanged({ pageSize: 200 }, full ? null : productsEtagRef.current)
      .then((res) => {
        if (seq < productsAppliedSeqRef.current) return;  // a later request was already applied
        if (res.notModified) return;                       // nothing changed: keep what is on screen
        productsAppliedSeqRef.current = seq;
        setProducts(res.data.products.map(productFromApi));
        productsEtagRef.current = res.etag || null;
      })
      .catch((err) => { if (!background) notify(err.message, 'error'); })
      .finally(() => { if (!background) setProductsLoading(false); });
  };
  useEffect(() => {
    if (!currentUser) return;
    if (canAccessAny(['inventory', 'pos', 'purchasing', 'stockmgmt', 'returns', 'documents', 'reports'])) refetchProducts({ full: true });
    else { setProducts([]); productsEtagRef.current = null; setProductsLoading(false); }
  }, [currentUser?.id, permissions]);

  const refetchSales = () => { if (!canAccessAny(['pos', 'reports'])) return Promise.resolve(); return api.listSales({ pageSize: 200 }).then((data) => setSales(data.sales.map(saleFromApi))).catch((err) => notify(err.message, 'error')); };
  useEffect(() => { if (!currentUser) return; if (canAccessAny(['pos', 'reports'])) refetchSales(); else setSales([]); }, [currentUser?.id, permissions]);

  const refetchCustomers = () => { if (!canAccessAny(['customers', 'pos', 'documents', 'whatsapp', 'reports'])) return Promise.resolve(); return api.listCustomers({ pageSize: 200 }).then((data) => setCustomers(data.customers.map(customerFromApi))).catch((err) => notify(err.message, 'error')); };
  useEffect(() => { if (!currentUser) return; if (canAccessAny(['customers', 'pos', 'documents', 'whatsapp', 'reports'])) refetchCustomers(); else setCustomers([]); }, [currentUser?.id, permissions]);

  const refetchSuppliers = () => { if (!canAccessAny(['suppliers', 'purchasing'])) return Promise.resolve(); return api.listSuppliers({ pageSize: 200 }).then((data) => setSuppliers(data.suppliers.map(supplierFromApi))).catch((err) => notify(err.message, 'error')); };
  useEffect(() => { if (!currentUser) return; if (canAccessAny(['suppliers', 'purchasing'])) refetchSuppliers(); else setSuppliers([]); }, [currentUser?.id, permissions]);

  const refetchCategories = () => { if (!canAccessAny(['inventory', 'pos', 'purchasing'])) return Promise.resolve(); return api.listCategories().then((data) => setCategories((data.categories || []).map((c) => c.name))).catch((err) => notify(err.message, 'error')); };
  useEffect(() => { if (!currentUser) return; if (canAccessAny(['inventory', 'pos', 'purchasing'])) refetchCategories(); else setCategories([]); }, [currentUser?.id, permissions]);

  const refetchPurchaseOrders = () => { if (!canAccessAny(['purchasing', 'reports'])) return Promise.resolve(); return api.listPurchaseOrders({ pageSize: 200 }).then((data) => setPurchaseOrders(data.purchaseOrders.map(purchaseOrderFromApi))).catch((err) => notify(err.message, 'error')); };
  useEffect(() => { if (!currentUser) return; if (canAccessAny(['purchasing', 'reports'])) refetchPurchaseOrders(); else setPurchaseOrders([]); }, [currentUser?.id, permissions]);

  const refetchMovements = () => { if (!canAccessAny(['inventory', 'stockmgmt', 'reports'])) return Promise.resolve(); return api.listMovements({ pageSize: 300 }).then((data) => setMovements(data.movements.map(movementFromApi))).catch((err) => notify(err.message, 'error')); };
  useEffect(() => { if (!currentUser) return; if (canAccessAny(['inventory', 'stockmgmt', 'reports'])) refetchMovements(); else setMovements([]); }, [currentUser?.id, permissions]);

  const refetchReturns = () => { if (!canAccessAny(['returns', 'reports'])) return Promise.resolve(); return api.listReturns({ pageSize: 200 }).then((data) => setReturns(data.returns.map(returnFromApi))).catch((err) => notify(err.message, 'error')); };
  useEffect(() => { if (!currentUser) return; if (canAccessAny(['returns', 'reports'])) refetchReturns(); else setReturns([]); }, [currentUser?.id, permissions]);

  const refetchQuotations = () => { if (!canAccessAny(['documents', 'reports'])) return Promise.resolve(); return api.listQuotations({ pageSize: 200 }).then((data) => setQuotations(data.quotations.map(quotationFromApi))).catch((err) => notify(err.message, 'error')); };
  useEffect(() => { if (!currentUser) return; if (canAccessAny(['documents', 'reports'])) refetchQuotations(); else setQuotations([]); }, [currentUser?.id, permissions]);

  const refetchUsers = () => { if (role !== 'Admin' || !canAccessAny(['users'])) return; return api.listUsers().then((data) => setUsers(data.users.map(userFromApi))).catch((err) => notify(err.message, 'error')); };
  useEffect(() => { if (!currentUser) return; if (role === 'Admin' && canAccessAny(['users'])) refetchUsers(); else setUsers([]); }, [currentUser?.id, permissions]);

  const refetchAuditLog = () => { if (!['Admin', 'Manager'].includes(role) || !canAccessAny(['users'])) return; return api.listAuditLog().then((data) => setAuditLog(data.auditLog.map(auditLogFromApi))).catch((err) => notify(err.message, 'error')); };
  useEffect(() => { if (!currentUser) return; if (['Admin', 'Manager'].includes(role) && canAccessAny(['users'])) refetchAuditLog(); else setAuditLog([]); }, [currentUser?.id, permissions]);

  /**
   * Multi-user consistency: without this, two people logged in at the same time would each
   * be looking at a snapshot from whenever THEY logged in — so User A selling the last unit
   * of a product wouldn't be visible to User B until B happened to refresh, creating a real
   * overselling risk. Two mechanisms, both standard practice for this without building full
   * real-time infrastructure: refetch the moment a tab regains focus (covers "switched away
   * and came back"), and poll stock levels every 20 seconds in the background (covers "left
   * the tab open and someone else sold the last unit while I was looking at it"). Products
   * poll fastest since that's the actual overselling risk; the rest refresh on focus only,
   * which is enough for data that isn't checked unit-by-unit before an action.
   */
  // TRANSFER FIX: this used to poll the FULL product list (incl. product photos) every 20 seconds
  // for as long as the tab was open — even hidden, overnight, or on screens that don't show stock.
  // Every poll is a database read that Neon counts as network transfer. Now it only polls while
  // the tab is VISIBLE and the user is on a stock-related screen, every 60s, never overlaps itself,
  // and refreshes immediately when you come back to the tab or open a stock screen. Overselling is
  // still impossible regardless of polling: the server re-checks shop stock on every sale.
  const STOCK_POLL_MODULES = ['pos', 'inventory', 'locations', 'icc', 'returns', 'purchasing'];
  const activeModuleRef = useRef(activeModule);
  activeModuleRef.current = activeModule;
  const lastProductsFetchRef = useRef(0);
  const productsInFlightRef = useRef(false);
  const refreshProductsThrottled = (minGapMs) => {
    if (productsInFlightRef.current) return;
    if (Date.now() - lastProductsFetchRef.current < minGapMs) return;
    productsInFlightRef.current = true;
    lastProductsFetchRef.current = Date.now();
    Promise.resolve(refetchProducts({ background: true })).finally(() => { productsInFlightRef.current = false; });
  };
  useEffect(() => {
    if (!currentUser) return;
    lastProductsFetchRef.current = Date.now(); // the initial load above just fetched them
    let lastFocusRefresh = 0;
    const onFocus = () => {
      if (Date.now() - lastFocusRefresh < 30000) return; // alt-tabbing quickly must not re-download everything each time
      lastFocusRefresh = Date.now();
      refreshProductsThrottled(0); refetchSales(); refetchCustomers(); refetchSuppliers(); refetchPurchaseOrders(); refetchMovements();
    };
    window.addEventListener('focus', onFocus);
    const stockPoll = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (!STOCK_POLL_MODULES.includes(activeModuleRef.current)) return;
      refreshProductsThrottled(55000);
    }, 60000);
    return () => { window.removeEventListener('focus', onFocus); clearInterval(stockPoll); };
  }, [currentUser]);

  // Opening a stock screen after being elsewhere for a while shows fresh numbers right away.
  useEffect(() => {
    if (currentUser && STOCK_POLL_MODULES.includes(activeModule)) refreshProductsThrottled(30000);
  }, [activeModule]); // eslint-disable-line

  useEffect(() => {
    if (role && !permissions[role]?.includes(activeModule) && !(currentUser?.isOwner && activeModule === 'users')) setActiveModule('dashboard');
  }, [role]); // eslint-disable-line

  useEffect(() => {
    if (toast) { const tm = setTimeout(() => setToast(null), 3200); return () => clearTimeout(tm); }
  }, [toast]);

  // Keep every hook above the session/login early returns.
  useEffect(() => {
    if (!currentUser || currentUser.isOwner) return;
    if (!effectiveRoleModules.includes(activeModule)) setActiveModule(effectiveRoleModules[0] || 'dashboard');
  }, [currentUser?.id, currentUser?.isOwner, role, currentUser?.permissions, permissions, activeModule]);

  if (!sessionChecked) return null; // avoid a flash of the login screen while restoring a session
  if (!currentUser) return <LoginScreen t={t} onLogin={setCurrentUser} />;

  const notify = (msg, type = 'success') => setToast({ msg, type });
  const logAudit = (entry) => setAuditLog(prev => [{ id: nextId(), date: nowStr(), user: currentUser.name, role, ...entry }, ...prev]);

  const addMovement = (productId, type, qtyChange, reference) => {
    setMovements(prev => {
      const product = products.find(p => p.id === productId);
      const balanceAfter = (product?.stockQty || 0) + qtyChange;
      return [{ id: nextId(), productId, type, qtyChange, balanceAfter, reference, user: currentUser.name, date: nowStr() }, ...prev];
    });
  };

  const visibleNav = NAV_ITEMS.filter(n => currentUser?.isOwner || effectiveRoleModules.includes(n.id));

  const logout = () => {
    logAudit({ action: 'Logged out', module: 'Auth' });
    api.logout(getRefreshToken());
    setTokens(null, null);
    setCurrentUser(null);
    setActiveModule('dashboard');
  };

  const ctx = { t, theme, role, currentUser, companyInfo, notify, setConfirm, logAudit, addMovement, setActiveModule, permissions, setPermissions, users, setUsers, logout, categories, refetchCategories };

  return (
    <TxnCtx.Provider value={txnCtx}>
    <div style={{ fontFamily: "'Inter',sans-serif", background: t.bg, color: t.text, minHeight: '600px' }} className="w-full flex rounded-xl overflow-hidden">
      <style>{`${FONT_IMPORT} * { box-sizing: border-box; } ::-webkit-scrollbar{width:8px;height:8px;} ::-webkit-scrollbar-thumb{background:${t.border};border-radius:4px;}
        /* Data tables (Products, Customers, Quotations, Invoices, etc.) get column separators
           to match the row separators they already had — a proper grid, not just stripes.
           Printable documents (quotations/invoices) set their own inline cell borders, which
           always win over this, so the letterhead layout is unaffected. */
        table td, table th { border-right: 1px solid ${t.border}; }
        table td:last-child, table th:last-child { border-right: none; }
        @page { size: letter; margin: 0; }
        @media print {
          html, body { margin: 0 !important; padding: 0 !important; }
          body * { visibility: hidden !important; }
          #print-area, #print-area * { visibility: visible !important; }
          #print-area { position: absolute; left: 0; top: 0; width: 8.5in; box-sizing: border-box; }
        }`}</style>

      {/* SIDEBAR — on a phone, tapping anywhere outside the open menu closes it (no need to tap inside it first) */}
      {mobileNavOpen && (
        <div className="md:hidden fixed inset-0 z-30" style={{ background: 'rgba(0,0,0,0.45)' }}
          onPointerDown={() => setMobileNavOpen(false)} onClick={() => setMobileNavOpen(false)} aria-hidden="true" />
      )}
      <aside className={`flex-col shrink-0 ${mobileNavOpen ? 'flex absolute z-40 h-full' : 'hidden'} ${desktopNavHidden ? 'md:hidden' : 'md:flex md:static'}`}
        style={{ width: '236px', background: t.surface, borderRight: `1px solid ${t.border}` }}>
        <div className="px-5 py-5 flex items-center gap-2.5" style={{ borderBottom: `1px solid ${t.border}` }}>
          {companyInfo.logo
            ? <img src={companyInfo.logo} alt="Logo" className="w-9 h-9 rounded-md object-contain" style={{ background: '#fff' }} />
            : <div className="w-9 h-9 rounded-md flex items-center justify-center font-bold text-sm" style={{ background: t.accent, color: '#fff', fontFamily: "'Space Grotesk',sans-serif" }}>RS</div>}
          <div>
            <div className="text-sm font-semibold leading-tight" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Roplant Services</div>
            <div className="text-xs" style={{ color: t.textFaint }}>Inventory & Business System</div>
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto py-3 px-3 flex flex-col gap-1">
          {visibleNav.map(item => {
            const Icon = item.icon; const active = activeModule === item.id;
            return (
              <button key={item.id} onClick={() => { setActiveModule(item.id); setMobileNavOpen(false); }}
                className="flex items-center gap-2.5 px-3 py-2.5 rounded-md text-sm font-medium text-left"
                style={{ background: active ? t.accentSoft : 'transparent', color: active ? t.accent : t.textMuted }}>
                <Icon size={17} />{item.label}
              </button>
            );
          })}
          <button onClick={logout} className="flex items-center gap-2.5 px-3 py-2.5 rounded-md text-sm font-medium text-left mt-1"
            style={{ background: 'transparent', color: t.danger }}>
            <LogOut size={17} />Log Out
          </button>
        </nav>
        <div className="p-3 text-xs" style={{ color: t.textFaint, borderTop: `1px solid ${t.border}` }}>
          Signed in as {currentUser.name} ({role}{currentUser.isOwner ? ' · Owner' : ''})
        </div>
      </aside>

      {/* MAIN */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* TOPBAR */}
        <header className="flex items-center gap-3 px-4 md:px-6 py-3 shrink-0" style={{ borderBottom: `1px solid ${t.border}`, background: t.surface }}>
          <button title="Show / hide menu" onClick={toggleNav}><Menu size={20} /></button>
          <div className="hidden md:flex items-center gap-2 px-3 py-2 rounded-md flex-1 max-w-sm" style={{ background: t.surfaceAlt, border: `1px solid ${t.border}` }}>
            <Search size={15} style={{ color: t.textFaint }} />
            <input placeholder="Search parts, customers, invoices…" className="bg-transparent outline-none text-sm w-full" style={{ color: t.text }} />
          </div>
          <div className="flex-1 md:hidden" />
          <div className="flex items-center gap-2">
            <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} className="p-2 rounded-md" style={{ background: t.surfaceAlt, border: `1px solid ${t.border}` }}>
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <NotificationBell t={t} products={products} customers={customers} purchaseOrders={purchaseOrders} setActiveModule={setActiveModule} />
            <div className="hidden sm:flex items-center gap-2 pl-2" style={{ borderLeft: `1px solid ${t.border}` }}>
              <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold" style={{ background: t.steelSoft, color: t.steel }}>
                {currentUser.name.split(' ').map(w => w[0]).join('').slice(0, 2)}
              </div>
              <div className="text-xs leading-tight">
                <div className="font-medium">{currentUser.name}</div>
                <div style={{ color: t.textFaint }}>{role}{currentUser.isOwner ? ' · Owner' : ''}</div>
              </div>
            </div>
          </div>
        </header>

        {/* CONTENT */}
        <main className="flex-1 overflow-y-auto p-4 md:p-6" style={{ background: t.bg }}>
          {activeModule === 'dashboard' && <Dashboard {...ctx} products={products} sales={sales} customers={customers} suppliers={suppliers} />}
          {activeModule === 'inventory' && <Inventory {...ctx} products={products} setProducts={setProducts} productsLoading={productsLoading} refetchProducts={refetchProducts} movements={movements} />}
          {activeModule === 'locations' && <WarehouseShop {...ctx} products={products} refetchProducts={refetchProducts} refetchMovements={refetchMovements} />}
          {activeModule === 'icc' && <InventoryControlCenter {...ctx} products={products} refetchProducts={refetchProducts} movements={movements} refetchMovements={refetchMovements} sales={sales} purchaseOrders={purchaseOrders} suppliers={suppliers} customers={customers} returns={returns} />}
          {activeModule === 'stockmgmt' && <StockManagement {...ctx} products={products} setProducts={setProducts} movements={movements} />}
          {activeModule === 'pos' && <POS {...ctx} products={products} setProducts={setProducts} refetchProducts={refetchProducts} refetchMovements={refetchMovements} customers={customers} setCustomers={setCustomers} refetchCustomers={refetchCustomers} sales={sales} setSales={setSales} />}
          {activeModule === 'documents' && <Documents {...ctx} sales={sales} customers={customers} products={products} quotations={quotations} refetchQuotations={refetchQuotations} />}
          {activeModule === 'whatsapp' && <WhatsAppModule {...ctx} customers={customers} setCustomers={setCustomers} refetchCustomers={refetchCustomers} sales={sales} products={products} quotations={quotations} refetchQuotations={refetchQuotations} />}
          {activeModule === 'purchasing' && <Purchasing {...ctx} suppliers={suppliers} products={products} purchaseOrders={purchaseOrders} refetchPurchaseOrders={refetchPurchaseOrders} refetchProducts={refetchProducts} refetchSuppliers={refetchSuppliers} refetchMovements={refetchMovements} />}
          {activeModule === 'customers' && <Customers {...ctx} customers={customers} setCustomers={setCustomers} refetchCustomers={refetchCustomers} sales={sales} setSales={setSales} refetchSales={refetchSales} />}
          {activeModule === 'suppliers' && <Suppliers {...ctx} suppliers={suppliers} refetchSuppliers={refetchSuppliers} purchaseOrders={purchaseOrders} />}
          {activeModule === 'returns' && <ReturnsModule {...ctx} products={products} refetchProducts={refetchProducts} refetchMovements={refetchMovements} sales={sales} customers={customers} refetchCustomers={refetchCustomers} suppliers={suppliers} refetchSuppliers={refetchSuppliers} returns={returns} refetchReturns={refetchReturns} />}
          {activeModule === 'reports' && <Reports {...ctx} products={products} sales={sales} purchaseOrders={purchaseOrders} customers={customers} suppliers={suppliers} movements={movements} returns={returns} />}
          {activeModule === 'users' && <UsersSecurity {...ctx} users={users} refetchUsers={refetchUsers} permissions={permissions} setPermissions={setPermissions} auditLog={auditLog} setAuditLog={setAuditLog} refetchAuditLog={refetchAuditLog} />}
          {activeModule === 'settings' && <SettingsPage {...ctx} companyInfo={companyInfo} setCompanyInfo={setCompanyInfo} />}
        </main>
      </div>

      <Toast t={t} toast={toast} />
      <ConfirmDialog t={t} data={confirm} onClose={() => setConfirm(null)} />
    </div>
    </TxnCtx.Provider>
  );
}

/* ============================== DASHBOARD ============================== */
function Dashboard({ t, role, companyInfo, products, sales, customers, suppliers, setActiveModule, categories }) {
  const FINANCE_ROLES = ['Admin', 'Manager', 'Accountant'];
  const canSeeFinancials = FINANCE_ROLES.includes(role);
  const canSeeStockValue = ['Admin', 'Manager', 'Accountant', 'Inventory'].includes(role);
  const inventoryValue = products.reduce((s, p) => s + p.stockQty * p.costPrice, 0);
  const lowStock = products.filter(p => p.stockQty > 0 && p.stockQty <= p.reorderLevel);
  const outOfStockCount = products.filter(p => p.stockQty === 0).length;
  const receivables = customers.reduce((s, c) => s + c.balance, 0);
  const payables = suppliers.reduce((s, sup) => s + sup.balance, 0);
  const today = todayStr();
  const salesToday = sales.filter(x => x.date === today);
  const revenueToday = salesToday.reduce((s, x) => s + x.total, 0);
  // Real month-to-date figures — purely from actual sales records, no synthetic numbers mixed in.
  const monthKey = today.slice(0, 7);
  const salesThisMonth = sales.filter(x => (x.date || '').slice(0, 7) === monthKey);
  const monthRevenue = salesThisMonth.reduce((s, x) => s + x.total, 0);
  const monthProfit = salesThisMonth.reduce((s, x) => s + (x.total - x.items.reduce((a, i) => a + (i.cost || 0) * i.qty, 0)), 0);
  // Real trend, computed from actual sales — granularity is user-selectable (Daily/Weekly/Monthly).
  const [trendView, setTrendView] = useState('daily');
  const cogsOf = (sale) => sale.items.reduce((a, i) => a + (i.cost || 0) * i.qty, 0);
  const revenueTrend = (() => {
    if (trendView === 'daily') {
      return Array.from({ length: 14 }, (_, i) => {
        const d = new Date(); d.setDate(d.getDate() - (13 - i));
        const key = d.toISOString().slice(0, 10);
        const daySales = sales.filter(x => x.date === key);
        return { label: key.slice(5), revenue: daySales.reduce((s, x) => s + x.total, 0), profit: daySales.reduce((s, x) => s + (x.total - cogsOf(x)), 0) };
      });
    }
    if (trendView === 'weekly') {
      return Array.from({ length: 12 }, (_, i) => {
        const end = new Date(); end.setDate(end.getDate() - (11 - i) * 7);
        const start = new Date(end); start.setDate(start.getDate() - 6);
        const startKey = start.toISOString().slice(0, 10), endKey = end.toISOString().slice(0, 10);
        const weekSales = sales.filter(x => x.date >= startKey && x.date <= endKey);
        return { label: startKey.slice(5), revenue: weekSales.reduce((s, x) => s + x.total, 0), profit: weekSales.reduce((s, x) => s + (x.total - cogsOf(x)), 0) };
      });
    }
    // monthly
    return Array.from({ length: 12 }, (_, i) => {
      const d = new Date(); d.setMonth(d.getMonth() - (11 - i)); d.setDate(1);
      const key = d.toISOString().slice(0, 7);
      const monthSales = sales.filter(x => (x.date || '').slice(0, 7) === key);
      return { label: key, revenue: monthSales.reduce((s, x) => s + x.total, 0), profit: monthSales.reduce((s, x) => s + (x.total - cogsOf(x)), 0) };
    });
  })();
  // Real categories from the categories table, unioned with whatever's actually on a product
  // right now (covers the moment right after login before the fetch resolves) — never the
  // static CATEGORIES starter list, which would silently hide any category the owner added.
  const realCategories = [...new Set([...(categories || []), ...products.map(p => p.category).filter(Boolean)])].sort();
  const categoryData = realCategories.map(c => ({ name: c, value: products.filter(p => p.category === c).reduce((s, p) => s + p.stockQty * p.costPrice, 0) })).filter(d => d.value > 0);
  const pieColors = [t.accent, t.steel, t.success, t.warning, t.danger, '#8B7FD9', '#4FBFB0', '#C97FB0'];

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-xl font-semibold" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Dashboard</h1>
        <p className="text-sm" style={{ color: t.textMuted }}>Overview for {companyInfo.name} — {new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</p>
      </div>

      <button onClick={() => setActiveModule('icc')} className="w-full text-left rounded-xl p-5 md:p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4"
        style={{ background: `linear-gradient(135deg, ${t.accentSoft}, ${t.steelSoft})`, border: `1px solid ${t.accent}55` }}
        onMouseEnter={e => e.currentTarget.style.filter = 'brightness(1.05)'} onMouseLeave={e => e.currentTarget.style.filter = 'none'}>
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-lg flex items-center justify-center shrink-0" style={{ background: t.accent }}>
            <Warehouse size={22} color="#fff" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-semibold" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Inventory Management</h2>
              <span className="flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded" style={{ background: t.successSoft, color: t.success }}>
                <span className="w-1.5 h-1.5 rounded-full" style={{ background: t.success }} /> Live
              </span>
            </div>
            <p className="text-sm mt-0.5" style={{ color: t.textMuted }}>
              Real-time stock position — {products.length} products{canSeeStockValue ? `, ${money(inventoryValue, companyInfo.currency)} in value` : ''}
              {(lowStock.length || outOfStockCount) ? `, ${lowStock.length} low stock, ${outOfStockCount} out of stock` : ', all levels healthy'}.
            </p>
          </div>
        </div>
        <span className="flex items-center gap-1.5 text-sm font-medium shrink-0" style={{ color: t.accent }}>Open Inventory Control Center <ArrowUpRight size={16} /></span>
      </button>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {canSeeFinancials ? (
          <>
            <StatCard t={t} label="Sales Today" value={money(revenueToday, companyInfo.currency)} sub={`${salesToday.length} transaction${salesToday.length === 1 ? '' : 's'}`} icon={TrendingUp} tone="accent" />
            <StatCard t={t} label="Gross Profit (MTD)" value={money(monthProfit, companyInfo.currency)} sub={`${salesThisMonth.length} sales this month`} icon={Wallet} tone="success" />
          </>
        ) : (
          <>
            <StatCard t={t} label="Sales Today" value={salesToday.length} sub="Transactions completed" icon={TrendingUp} tone="accent" />
            <StatCard t={t} label="Total Customers" value={customers.length} sub="On file" icon={Users} tone="success" />
          </>
        )}
        {canSeeStockValue ? (
          <StatCard t={t} label="Inventory Value" value={money(inventoryValue, companyInfo.currency)} sub={`${products.length} SKUs tracked`} icon={Package} tone="steel" trend="up" />
        ) : (
          <StatCard t={t} label="Products In Stock" value={products.filter(p => p.stockQty > 0).length} sub={`of ${products.length} total SKUs`} icon={Package} tone="steel" />
        )}
        <StatCard t={t} label="Low Stock Alerts" value={lowStock.length} sub={lowStock.length ? 'Needs reordering' : 'All stock healthy'} icon={AlertTriangle} tone={lowStock.length ? 'danger' : 'success'} trend={lowStock.length ? 'down' : 'up'} />
      </div>

      {canSeeFinancials && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard t={t} label="Receivables" value={money(receivables, companyInfo.currency)} sub={`${customers.filter(c => c.balance > 0).length} customers owing`} icon={ArrowUpRight} tone="warning" />
          <StatCard t={t} label="Payables" value={money(payables, companyInfo.currency)} sub={`${suppliers.filter(s => s.balance > 0).length} suppliers owed`} icon={ArrowDownRight} tone="danger" />
          <StatCard t={t} label="Total Products" value={products.length} sub={`${realCategories.length} categories`} icon={ClipboardList} tone="steel" />
          <StatCard t={t} label="Total Customers" value={customers.length} sub={`${sales.length} sales on record`} icon={Users} tone="accent" />
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card t={t} className="p-4 lg:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold text-sm" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Revenue & Profit Trend</h3>
            <div className="flex gap-1">
              {[{ id: 'daily', label: 'Daily' }, { id: 'weekly', label: 'Weekly' }, { id: 'monthly', label: 'Monthly' }].map(opt => (
                <button key={opt.id} onClick={() => setTrendView(opt.id)}
                  className="px-2.5 py-1 rounded-md text-xs font-medium"
                  style={{ background: trendView === opt.id ? t.accent : t.surfaceAlt, color: trendView === opt.id ? '#fff' : t.textMuted }}>
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <ResponsiveContainer width="100%" height={230}>
            <LineChart data={revenueTrend}>
              <CartesianGrid stroke={t.chartGrid} strokeDasharray="3 3" />
              <XAxis dataKey="label" stroke={t.textFaint} fontSize={12} />
              <YAxis stroke={t.textFaint} fontSize={11} tickFormatter={v => `${(v / 1000000).toFixed(1)}M`} />
              <Tooltip contentStyle={{ background: t.surface, border: `1px solid ${t.border}`, borderRadius: 8, fontSize: 12 }} formatter={v => fmt(v)} />
              <Line type="monotone" dataKey="revenue" stroke={t.accent} strokeWidth={2.5} dot={false} name="Revenue" />
              <Line type="monotone" dataKey="profit" stroke={t.steel} strokeWidth={2.5} dot={false} name="Profit" />
            </LineChart>
          </ResponsiveContainer>
        </Card>
        <Card t={t} className="p-4">
          <h3 className="font-semibold text-sm mb-3" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Stock Value by Category</h3>
          <ResponsiveContainer width="100%" height={230}>
            <PieChart>
              <Pie data={categoryData} dataKey="value" nameKey="name" innerRadius={45} outerRadius={80} paddingAngle={2}>
                {categoryData.map((_, i) => <Cell key={i} fill={pieColors[i % pieColors.length]} />)}
              </Pie>
              <Tooltip contentStyle={{ background: t.surface, border: `1px solid ${t.border}`, borderRadius: 8, fontSize: 12 }} formatter={v => fmt(v)} />
            </PieChart>
          </ResponsiveContainer>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card t={t} className="p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold text-sm" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Stock Alerts</h3>
            <Badge t={t} tone="danger">{lowStock.length} items</Badge>
          </div>
          <div className="flex flex-col gap-2 max-h-64 overflow-y-auto">
            {lowStock.length === 0 && <p className="text-sm" style={{ color: t.textFaint }}>No products below reorder level.</p>}
            {lowStock.map(p => (
              <div key={p.id} className="flex items-center justify-between px-3 py-2 rounded-md" style={{ background: t.surfaceAlt }}>
                <div>
                  <div className="text-sm font-medium">{p.name}</div>
                  <div className="text-xs" style={{ color: t.textFaint, fontFamily: "'JetBrains Mono',monospace" }}>{p.sku} · {p.location}</div>
                </div>
                <Badge t={t} tone="danger">{p.stockQty} / {p.reorderLevel}</Badge>
              </div>
            ))}
          </div>
        </Card>
        <Card t={t} className="p-4">
          <h3 className="font-semibold text-sm mb-3" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Recent Sales</h3>
          <div className="flex flex-col gap-2 max-h-64 overflow-y-auto">
            {sales.length === 0 && <p className="text-sm" style={{ color: t.textFaint }}>No sales recorded yet this session — try the POS module.</p>}
            {sales.slice(0, 6).map(s => (
              <div key={s.id} className="flex items-center justify-between px-3 py-2 rounded-md" style={{ background: t.surfaceAlt }}>
                <div>
                  <div className="text-sm font-medium">{s.customerName}</div>
                  <div className="text-xs" style={{ color: t.textFaint }}>{s.invoiceNo} · {s.date}</div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-semibold">{money(s.total, companyInfo.currency)}</div>
                  <Badge t={t} tone={s.status === 'Paid' ? 'success' : 'warning'}>{s.status}</Badge>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

/* ============================== INVENTORY ============================== */
function Inventory({ t, products, setProducts, productsLoading, refetchProducts, movements, companyInfo, notify, logAudit, addMovement, role, currentUser, setConfirm, categories }) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const realCategories = [...new Set([...(categories || []), ...products.map(p => p.category).filter(Boolean)])].sort();
  const [modal, setModal] = useState(null); // 'add' | product for edit
  const [historyProduct, setHistoryProduct] = useState(null);
  const [qrProduct, setQrProduct] = useState(null);
  const [qrData, setQrData] = useState(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [showInactive, setShowInactive] = useState(false);
  const [inactiveProducts, setInactiveProducts] = useState([]);
  const [dupOpen, setDupOpen] = useState(false);
  const [invScanOpen, setInvScanOpen] = useState(false);
  const [statusChangingId, setStatusChangingId] = useState(null);
  const canEdit = ['Admin', 'Manager', 'Inventory'].includes(role);
  const isOwner = !!currentUser?.isOwner;

  // Deactivated products are kept OUT of the shared `products` state (which POS, Purchasing,
  // Dashboard, etc. all read) so they can never accidentally show up or be sold anywhere else
  // in the app. "Show deactivated" only loads them into a separate, Inventory-local list —
  // hidden by default, one click to reveal, and it never touches the active data other
  // screens are using.
  useEffect(() => {
    if (!showInactive) { setInactiveProducts([]); return; }
    api.listProducts({ pageSize: 200, includeInactive: 'true' })
      .then((data) => setInactiveProducts(data.products.map(productFromApi).filter(p => p.active === false)))
      .catch((err) => notify(err.message, 'error'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showInactive]);

  const toggleProductStatus = async (p) => {
    setStatusChangingId(p.id);
    try {
      const nextActive = !p.active;
      const { product } = await api.setProductStatus(p.id, nextActive);
      const mapped = productFromApi(product);
      if (nextActive) {
        // Reactivated: move it back into the shared active list, drop it from the local inactive list.
        setProducts(prev => prev.some(row => row.id === mapped.id) ? prev.map(row => row.id === mapped.id ? mapped : row) : [...prev, mapped]);
        setInactiveProducts(prev => prev.filter(row => row.id !== mapped.id));
      } else {
        // Deactivated: pull it out of the shared active list immediately so POS/Purchasing/etc.
        // can no longer see or sell it, and (if the toggle is on) show it in the local inactive list.
        setProducts(prev => prev.filter(row => row.id !== mapped.id));
        setInactiveProducts(prev => showInactive ? [...prev.filter(row => row.id !== mapped.id), mapped] : prev);
      }
      logAudit({ action: `${nextActive ? 'Reactivated' : 'Deactivated'} product ${mapped.name}`, module: 'Products & Inventory' });
      notify(`"${mapped.name}" ${nextActive ? 'reactivated' : 'deactivated'}.`);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setStatusChangingId(null);
    }
  };

  const openQr = async (p) => {
    setQrProduct(p);
    setQrData(null);
    setQrLoading(true);
    try {
      const data = await api.getProductQr(p.id);
      setQrData(data);
    } catch (err) {
      notify(err.message, 'error');
      setQrProduct(null);
    } finally {
      setQrLoading(false);
    }
  };

  const filtered = searchProducts([...products, ...(showInactive ? inactiveProducts : [])].filter(p => category === 'All' || p.category === category), search);

  const saveProduct = async (data, isNew) => {
    if (!data.name || !data.category || !data.brand || data.sellPrice <= 0 || data.costPrice < 0 || data.stockQty < 0) {
      notify('Please complete all required fields with valid values.', 'error'); return;
    }
    try {
      if (isNew) {
        // The server picks the next free SKU and refuses a part number that already exists.
        const { product } = await api.createProduct({ ...data, rack: data.location });
        const mapped = productFromApi(product);
        setProducts(prev => [...prev, mapped]);
        logAudit({ action: `Created product ${mapped.name}`, module: 'Products & Inventory', before: '-', after: `Stock: ${mapped.stockQty}` });
        notify(`Product "${mapped.name}" added with SKU ${mapped.sku}.`);
      } else {
        let product;
        try {
          ({ product } = await api.updateProduct(data.id, { ...data, rack: data.location, expectedUpdatedAt: data.updatedAt }));
        } catch (err) {
          // Someone/something else (e.g. a purchase receipt touching this same product) bumped
          // updated_at after the form loaded. Retry once against the fresh row instead of making
          // the user close and reopen the modal — the edit they typed is still applied.
          ({ product } = await resolveConflictAndRetry(err, (current) =>
            api.updateProduct(data.id, { ...data, rack: data.location, expectedUpdatedAt: current.updated_at })
          ));
        }
        const mapped = productFromApi(product);
        setProducts(prev => prev.map(p => p.id === mapped.id ? mapped : p));
        logAudit({ action: `Edited ${mapped.name}`, module: 'Products & Inventory', before: `Sell: ${companyInfo.currency} ${fmt(data.sellPrice)}`, after: `Sell: ${companyInfo.currency} ${fmt(mapped.sellPrice)}` });
        notify(`Product "${mapped.name}" updated.`);
      }
      setModal(null);
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Products & Inventory</h1>
          <p className="text-sm" style={{ color: t.textMuted }}>{products.length} products · {money(products.reduce((s, p) => s + p.stockQty * p.costPrice, 0), companyInfo.currency)} stock value</p>
        </div>
        <div className="flex gap-2">
          {canEdit && <Btn t={t} variant="secondary" icon={Search} onClick={() => setDupOpen(true)}>Check duplicates</Btn>}
          {canEdit && <Btn t={t} variant="primary" icon={Plus} onClick={() => setModal('add')}>Add Product</Btn>}
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="flex items-center gap-2 px-3 py-2 rounded-md flex-1 min-w-[220px]" style={{ background: t.surfaceAlt, border: `1px solid ${t.border}` }}>
          <Search size={15} style={{ color: t.textFaint }} />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search part number, name or SKU…" className="bg-transparent outline-none text-sm w-full" style={{ color: t.text }} />
          <button type="button" title="Scan a barcode or part number" onClick={() => setInvScanOpen(true)}><Camera size={16} style={{ color: t.textFaint }} /></button>
        </div>
        <TSelect t={t} value={category} onChange={e => setCategory(e.target.value)} style={{ width: 200 }}>
          <option>All</option>{realCategories.map(c => <option key={c}>{c}</option>)}
        </TSelect>
        {isOwner && (
          <label className="flex items-center gap-2 px-3 py-2 rounded-md text-sm" style={{ background: t.surfaceAlt, border: `1px solid ${t.border}`, color: t.textMuted }}>
            <input type="checkbox" checked={showInactive} onChange={e => setShowInactive(e.target.checked)} />
            Show deactivated
          </label>
        )}
      </div>

      <Card t={t} className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr style={{ borderBottom: `1px solid ${t.border}` }}>
              {['Part', 'SKU / Part#', 'Category', 'Brand', 'Stock', 'Cost', 'Sell Price', 'Value', 'Location', ''].map(h => (
                <th key={h} className="text-left px-4 py-3 font-medium" style={{ color: t.textFaint, fontSize: 12 }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map(p => {
              const low = p.stockQty <= p.reorderLevel;
              return (
                <tr key={p.id} style={{ borderBottom: `1px solid ${t.border}` }}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <ProductThumb t={t} product={p} size={36} />
                      <div>
                        <div className="font-medium flex items-center gap-1.5">{p.name}{p.active === false && <Badge t={t} tone="danger">Inactive</Badge>}</div>
                        <div className="text-xs" style={{ color: t.textFaint }}>{p.compatibility}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3" style={{ fontFamily: "'JetBrains Mono',monospace", fontSize: 12.5 }}>{p.sku}<br /><span style={{ color: t.textFaint }}>{p.partNumber}</span></td>
                  <td className="px-4 py-3">{p.category}</td>
                  <td className="px-4 py-3">{p.brand}</td>
                  <td className="px-4 py-3"><Badge t={t} tone={low ? 'danger' : 'success'}>{p.stockQty} units</Badge></td>
                  <td className="px-4 py-3">{fmt(p.costPrice)}</td>
                  <td className="px-4 py-3 font-medium">{fmt(p.sellPrice)}</td>
                  <td className="px-4 py-3">{fmt(p.stockQty * p.costPrice)}</td>
                  <td className="px-4 py-3 text-xs" style={{ color: t.textMuted }}>{p.location}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <button title="Stock history" onClick={() => setHistoryProduct(p)}><History size={15} style={{ color: t.textFaint }} /></button>
                      <button title="QR / barcode label" onClick={() => openQr(p)}><QrCode size={15} style={{ color: t.textFaint }} /></button>
                      {canEdit && <button title="Edit" onClick={() => setModal(p)}><Pencil size={15} style={{ color: t.textFaint }} /></button>}
                      {isOwner && (
                        <button
                          title={p.active === false ? 'Reactivate' : 'Deactivate'}
                          disabled={statusChangingId === p.id}
                          onClick={() => setConfirm({
                            title: p.active === false ? 'Reactivate product' : 'Deactivate product',
                            message: p.active === false
                              ? `"${p.name}" will become visible again in Inventory, POS and reports.`
                              : `"${p.name}" will be hidden from Inventory, POS and new transactions. Its sales/purchase history is kept intact. You can reactivate it any time from "Show deactivated".`,
                            confirmLabel: p.active === false ? 'Reactivate' : 'Deactivate',
                            onConfirm: () => toggleProductStatus(p),
                          })}
                        >
                          {p.active === false
                            ? <CheckCircle2 size={15} style={{ color: t.success }} />
                            : <Trash2 size={15} style={{ color: t.danger }} />}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && <tr><td colSpan={10} className="px-4 py-8 text-center text-sm" style={{ color: t.textFaint }}>No products match your search.</td></tr>}
          </tbody>
        </table>
      </Card>

      {modal && (
        <ProductModal t={t} initial={modal === 'add' ? null : modal} onClose={() => setModal(null)} onSave={saveProduct} isNew={modal === 'add'} products={products} />
      )}
      {dupOpen && <DuplicatesModal t={t} onClose={() => setDupOpen(false)} />}
      {invScanOpen && <ScanModal t={t} products={[...products, ...inactiveProducts]} title="Scan to find a product" confirmLabel="Show this product" onClose={() => setInvScanOpen(false)} onConfirm={(p) => { setSearch(p.partNumber || p.sku); setInvScanOpen(false); }} />}

      {qrProduct && (
        <Modal t={t} title={`QR / Barcode — ${qrProduct.name}`} onClose={() => { setQrProduct(null); setQrData(null); }}>
          <div id="print-area" className="flex flex-col items-center gap-3 py-2">
            {qrLoading && <div className="text-sm" style={{ color: t.textFaint }}>Generating…</div>}
            {qrData && (
              <>
                <div className="p-3 rounded-md bg-white" dangerouslySetInnerHTML={{ __html: qrData.qrSvg }} />
                <div className="text-center">
                  <div className="font-medium">{qrData.name}</div>
                  <div className="text-xs" style={{ color: t.textFaint, fontFamily: "'JetBrains Mono',monospace" }}>SKU: {qrData.sku}{qrData.barcode ? ` · ${qrData.barcode}` : ''}</div>
                </div>
              </>
            )}
          </div>
          {qrData && (
            <div className="flex justify-end mt-4">
              <Btn t={t} variant="primary" icon={Printer} onClick={() => window.print()}>Print Label</Btn>
            </div>
          )}
        </Modal>
      )}

      {historyProduct && (
        <Modal t={t} title={`Stock Movement — ${historyProduct.name}`} onClose={() => setHistoryProduct(null)} wide>
          <div className="flex items-center gap-3 mb-4 text-xs" style={{ color: t.textFaint }}>
            <span style={{ fontFamily: "'JetBrains Mono',monospace" }}>{historyProduct.sku}</span> · Current stock: <Badge t={t} tone="steel">{historyProduct.stockQty} units</Badge>
          </div>
          <div className="overflow-y-auto max-h-96">
            <table className="w-full text-sm">
              <thead><tr style={{ borderBottom: `1px solid ${t.border}` }}>{['Date', 'Type', 'Qty Change', 'Balance After', 'Reference', 'User'].map(h => <th key={h} className="text-left px-3 py-2 font-medium" style={{ color: t.textFaint, fontSize: 12 }}>{h}</th>)}</tr></thead>
              <tbody>
                {movements.filter(m => m.productId === historyProduct.id).map(m => (
                  <tr key={m.id} style={{ borderBottom: `1px solid ${t.border}` }}>
                    <td className="px-3 py-2 text-xs"><DateCell t={t} r={m} /></td>
                    <td className="px-3 py-2"><Badge t={t} tone={m.qtyChange >= 0 ? 'success' : 'danger'}>{m.type}</Badge></td>
                    <td className="px-3 py-2" style={{ color: m.qtyChange >= 0 ? t.success : t.danger }}>{m.qtyChange >= 0 ? '+' : ''}{m.qtyChange}</td>
                    <td className="px-3 py-2">{m.balanceAfter}</td>
                    <td className="px-3 py-2 text-xs" style={{ fontFamily: "'JetBrains Mono',monospace" }}>{m.reference}</td>
                    <td className="px-3 py-2 text-xs">{m.user}</td>
                  </tr>
                ))}
                {movements.filter(m => m.productId === historyProduct.id).length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-sm" style={{ color: t.textFaint }}>No movements recorded.</td></tr>}
              </tbody>
            </table>
          </div>
        </Modal>
      )}
    </div>
  );
}

/** Shows products that already use (or nearly use) the part number being typed — including deactivated ones. */
function PartNumberHint({ t, value, excludeId, onUse }) {
  const [found, setFound] = useState({ exact: [], products: [] });
  useEffect(() => {
    const v = String(value || '').trim();
    if (normPart(v).length < 2) { setFound({ exact: [], products: [] }); return undefined; }
    let live = true;
    const h = setTimeout(() => {
      api.lookupProducts(v).then(r => { if (live) setFound({ exact: (r.exact || []).filter(p => p.id !== excludeId), products: (r.products || []).filter(p => p.id !== excludeId) }); }).catch(() => {});
    }, 300);
    return () => { live = false; clearTimeout(h); };
  }, [value, excludeId]);
  const exactIds = new Set(found.exact.map(p => p.id));
  const similar = found.products.filter(p => !exactIds.has(p.id)).slice(0, 4);
  if (!found.exact.length && !similar.length) return null;
  const row = (p, warn) => (
    <div key={p.id} className="flex items-center justify-between gap-2 text-xs py-1">
      <span className="min-w-0 truncate"><b>{p.part_number || p.sku}</b> · {p.name}{!p.active && <span style={{ color: t.danger }}> (deactivated)</span>} · {p.stock_qty} in stock</span>
      {onUse && p.active && <button type="button" className="shrink-0 px-2 py-0.5 rounded" style={{ background: t.accent, color: '#fff' }} onClick={() => onUse(p)}>Use this</button>}
    </div>
  );
  return (
    <div className="mt-1 p-2 rounded-md" style={{ background: found.exact.length ? t.dangerSoft : t.surfaceAlt, border: `1px solid ${found.exact.length ? t.danger : t.border}` }}>
      {found.exact.length > 0 && <div className="text-xs font-medium mb-1" style={{ color: t.danger }}>This part number already exists — do not add it again{found.exact.some(p => !p.active) ? ' (reactivate the deactivated one instead)' : ''}:</div>}
      {found.exact.map(p => row(p, true))}
      {similar.length > 0 && <div className="text-xs mt-1 mb-0.5" style={{ color: t.textFaint }}>Similar:</div>}
      {similar.map(p => row(p, false))}
    </div>
  );
}

function ProductModal({ t, initial, onClose, onSave, isNew, products }) {
  const [form, setForm] = useState(initial || {
    name: '', category: '', brand: '', compatibility: '', costPrice: 0, sellPrice: 0, stockQty: 0, reorderLevel: 5, maxStock: 30, location: LOCATIONS[0], partNumber: '', image: '',
  });
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  // Any change to the photo (upload, pasted URL, Clear) is flagged, so the server knows the photo is meant to change.
  // Leaving the photo alone sends no such flag and the stored photo is kept exactly as it is.
  const setImage = (v) => setForm(f => ({ ...f, image: v, imageChanged: true }));

  // Free-text Category/Brand (so a new one can always be typed) that still suggests every
  // value already used across real inventory, like an autocomplete — combined with the
  // starter constants so the list isn't empty before any products exist.
  const categoryOptions = [...new Set([...CATEGORIES, ...(products || []).map(p => p.category).filter(Boolean)])].sort();
  const brandOptions = [...new Set([...BRANDS, ...(products || []).map(p => p.brand).filter(Boolean)])].sort();
  return (
    <Modal t={t} title={isNew ? 'Add Product' : `Edit — ${form.name}`} onClose={onClose} wide
      footer={<>
        <Btn t={t} variant="secondary" onClick={onClose}>Cancel</Btn>
        <Btn t={t} variant="primary" onClick={() => onSave(form, isNew)}>{isNew ? 'Add Product' : 'Save Changes'}</Btn>
      </>}>
      <div className="flex items-center gap-4 mb-5 p-3 rounded-md" style={{ background: t.surfaceAlt }}>
        <ProductThumb t={t} product={form} size={80} rounded="rounded-lg" />
        <div className="flex-1 flex flex-col gap-2 min-w-[200px]">
          <div className="text-sm font-medium" style={{ color: t.text }}>Product Photo <span className="font-normal" style={{ color: t.textFaint }}>(optional)</span></div>
          <div className="flex items-center gap-2 flex-wrap">
            <label className="px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer" style={{ background: t.accent, color: '#fff' }}>
              Upload from device
              <input type="file" accept="image/*" className="hidden" onChange={e => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => setImage(reader.result);
                reader.readAsDataURL(file);
              }} />
            </label>
            {(form.image || (form.hasInlineImage && !form.imageChanged)) && <button type="button" onClick={() => setImage('')} className="text-xs underline" style={{ color: t.textFaint }}>Clear</button>}
          </div>
          <TInput t={t} value={form.image} onChange={e => setImage(e.target.value)} placeholder="…or paste an image URL" />
          <p className="text-xs" style={{ color: t.textFaint }}>No photo needed — products without one get an automatic category icon instead.</p>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field t={t} label="Product Name *"><TInput t={t} value={form.name} onChange={e => set('name', e.target.value)} placeholder="e.g. Cylinder Head Gasket" /></Field>
        <div className="flex flex-col"><Field t={t} label="Manufacturer Part Number"><TInput t={t} value={form.partNumber} onChange={e => set('partNumber', e.target.value)} placeholder="e.g. MF-3610245" /></Field><PartNumberHint t={t} value={form.partNumber} excludeId={isNew ? undefined : form.id} /></div>
        <Field t={t} label="Category *">
          <TInput t={t} list="category-options" value={form.category} onChange={e => set('category', e.target.value)} placeholder="Type or pick a category" />
          <datalist id="category-options">{categoryOptions.map(c => <option key={c} value={c} />)}</datalist>
        </Field>
        <Field t={t} label="Brand *">
          <TInput t={t} list="brand-options" value={form.brand} onChange={e => set('brand', e.target.value)} placeholder="Type or pick a brand" />
          <datalist id="brand-options">{brandOptions.map(b => <option key={b} value={b} />)}</datalist>
        </Field>
        <Field t={t} label="Compatibility"><TInput t={t} value={form.compatibility} onChange={e => set('compatibility', e.target.value)} placeholder="e.g. MF 240, MF 375" /></Field>
        <Field t={t} label="Storage Location"><TSelect t={t} value={form.location} onChange={e => set('location', e.target.value)}>{LOCATIONS.map(l => <option key={l}>{l}</option>)}</TSelect></Field>
        <Field t={t} label="Cost Price *"><TInput t={t} type="number" value={form.costPrice} onChange={e => set('costPrice', +e.target.value)} /></Field>
        <Field t={t} label="Sell Price *"><TInput t={t} type="number" value={form.sellPrice} onChange={e => set('sellPrice', +e.target.value)} /></Field>
        <Field t={t} label={isNew ? 'Opening Stock Qty *' : 'Current Stock (view stock movements to adjust)'}><TInput t={t} type="number" disabled={!isNew} value={form.stockQty} onChange={e => set('stockQty', +e.target.value)} /></Field>
        {isNew && (
          <Field t={t} label="Opening Stock Location">
            <TSelect t={t} value={form.openingLocation || 'warehouse'} onChange={e => set('openingLocation', e.target.value)}>
              <option value="warehouse">Warehouse (not sellable until transferred to the shop)</option>
              <option value="shop">Shop (sellable at the POS now)</option>
            </TSelect>
          </Field>
        )}
        <Field t={t} label="Reorder Level (Min Stock) *"><TInput t={t} type="number" value={form.reorderLevel} onChange={e => set('reorderLevel', +e.target.value)} /></Field>
        <Field t={t} label="Maximum Stock *"><TInput t={t} type="number" value={form.maxStock} onChange={e => set('maxStock', +e.target.value)} /></Field>
      </div>
      <div className="mt-4 p-3 rounded-md flex items-center gap-2 text-xs" style={{ background: t.surfaceAlt, color: t.textMuted }}>
        <QrCode size={15} /> Barcode & QR code will be auto-generated on save and are printable from the product list.
      </div>
    </Modal>
  );
}

/* ============================== POS ============================== */
function POS({ t, products, setProducts, refetchProducts, refetchMovements, customers, setCustomers, refetchCustomers, sales, setSales, companyInfo, notify, logAudit, addMovement, role, categories }) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const realCategories = [...new Set([...(categories || []), ...products.map(p => p.category).filter(Boolean)])].sort();
  const [cart, setCart] = useState([]);
  const [customerId, setCustomerId] = useState(null);
  const [customerText, setCustomerText] = useState('');
  const [applyTax, setApplyTax] = useState(true);
  const [amountPaid, setAmountPaid] = useState('');
  const [paidMethod, setPaidMethod] = useState('Cash');
  const [discount, setDiscount] = useState(0);
  const [discountMode, setDiscountMode] = useState('percent'); // 'percent' (%) or 'amount' (fixed UGX)
  const [payment, setPayment] = useState('Cash');
  const [receipt, setReceipt] = useState(null);
  const [scanOpen, setScanOpen] = useState(false);

  // Add/edit a customer without leaving POS — so a cashier mid-sale doesn't have to abandon the
  // cart, go to Customers, add them, then come back. Shares the same api + setCustomers state as
  // the Customers page, so a customer added or fixed here shows up there immediately, and vice versa.
  const [customerModal, setCustomerModal] = useState(null); // null | 'add' | customer object being edited
  const [customerForm, setCustomerForm] = useState({ name: '', phone: '', email: '', creditLimit: 0 });
  const [savingCustomer, setSavingCustomer] = useState(false);
  const openAddCustomer = () => { setCustomerForm({ name: '', phone: '', email: '', creditLimit: 0 }); setCustomerModal('add'); };
  const openEditCustomer = () => {
    const c = customers.find(x => x.id === customerId);
    if (!c) return;
    setCustomerForm({ name: c.name, phone: c.phone, email: c.email, creditLimit: c.creditLimit });
    setCustomerModal(c);
  };
  const saveCustomerInline = async () => {
    if (!customerForm.name?.trim()) { notify('Customer name is required.', 'error'); return; }
    setSavingCustomer(true);
    try {
      if (customerModal === 'add') {
        const { customer } = await api.createCustomer(customerForm);
        const mapped = customerFromApi(customer);
        setCustomers(prev => [...prev, mapped]);
        logAudit({ action: `Added customer ${mapped.name}`, module: 'POS', before: '-', after: mapped.name });
        notify(`Customer "${mapped.name}" added.`);
        setCustomerId(mapped.id);
      } else {
        const editing = customerModal;
        let customer;
        try {
          ({ customer } = await api.updateCustomer(editing.id, { ...customerForm, expectedUpdatedAt: editing.updatedAt }));
        } catch (err) {
          ({ customer } = await resolveConflictAndRetry(err, (current) =>
            api.updateCustomer(editing.id, { ...customerForm, expectedUpdatedAt: current.updated_at })
          ));
        }
        const mapped = customerFromApi(customer);
        setCustomers(prev => prev.map(c => c.id === mapped.id ? mapped : c));
        logAudit({ action: `Edited customer ${mapped.name}`, module: 'POS', before: editing.name, after: mapped.name });
        notify(`${mapped.name} updated.`);
      }
      if (refetchCustomers) refetchCustomers();
      setCustomerModal(null);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSavingCustomer(false);
    }
  };

  // Starts from the FULL product list — every item in inventory is browsable here, active
  // or out of stock alike (out-of-stock items still show, just dimmed and unclickable).
  const filtered = searchProducts(products.filter(p => categoryFilter === 'All' || p.category === categoryFilter), search);
  // The POS sells SHOP stock only (p.shopQty). Warehouse stock and goods in transit are never
  // sellable here — the server enforces this too, so this is just the friendly front door.
  const outOfShopMessage = (p) => p.warehouseQty > 0
    ? `Out of stock at shop. Available in warehouse: ${p.warehouseQty} units. Transfer required.`
    : p.unallocatedQty > 0
      ? `${p.unallocatedQty} units of existing stock haven't been placed at the shop yet — a manager needs to allocate it (Warehouse & Shop).`
      : `${p.name} is out of stock at the shop.`;
  const addToCart = (p) => {
    if (p.shopQty <= 0) { notify(`${p.name}: ${outOfShopMessage(p)}`, 'error'); return; }
    setCart(prev => {
      const existing = prev.find(i => i.productId === p.id);
      if (existing) {
        if (existing.qty >= p.shopQty) { notify('Not enough stock available at the shop.', 'error'); return prev; }
        return prev.map(i => i.productId === p.id ? { ...i, qty: i.qty + 1 } : i);
      }
      return [...prev, { productId: p.id, sku: p.sku, name: p.name, price: p.sellPrice, cost: p.costPrice, qty: 1, maxQty: p.shopQty }];
    });
  };
  const findByCode = (code) => findProductByCode(products, code);
  const changeQty = (id, delta) => setCart(prev => prev.map(i => i.productId === id ? { ...i, qty: Math.max(1, Math.min(i.maxQty, i.qty + delta)) } : i));
  const removeItem = (id) => setCart(prev => prev.filter(i => i.productId !== id));

  const subtotal = cart.reduce((s, i) => s + i.price * i.qty, 0);
  const discountAmt = discountMode === 'amount'
    ? Math.min(Math.max(Number(discount) || 0, 0), subtotal)
    : subtotal * (discount / 100);
  const taxable = subtotal - discountAmt;
  const tax = applyTax ? taxable * (companyInfo.taxRate / 100) : 0;
  const total = taxable + tax;
  const paidNow = payment === 'Credit' ? Math.max(0, Number(amountPaid) || 0) : 0;
  const owedNow = Math.max(0, total - paidNow);

  // The customer box is a search box. If a name was typed but not tapped, it is looked up (or saved
  // as new) on the server — which never creates a second copy of an existing name.
  const ensureCustomerId = async () => {
    if (customerId) return customerId;
    const name = customerText.trim();
    if (!name) {
      const walkIn = customers.find(c => /walk[\s-]?in/i.test(c.name));
      if (walkIn) return walkIn.id;
      throw new Error('Type or tap a customer name first.');
    }
    const { customer, created } = await api.resolveCustomer(name);
    const mapped = customerFromApi(customer);
    setCustomers(prev => prev.some(c => c.id === mapped.id) ? prev.map(c => c.id === mapped.id ? mapped : c) : [...prev, mapped]);
    setCustomerId(mapped.id); setCustomerText(mapped.name);
    if (created) notify(`New customer "${mapped.name}" saved.`);
    return mapped.id;
  };

  const [checkingOut, setCheckingOut] = useState(false);
  const txn = useContext(TxnCtx);
  const [saleDate, setSaleDate] = useState('');
  const idem = useIdem();
  const completeSale = async () => {
    if (cart.length === 0) { notify('Cart is empty.', 'error'); return; }
    if (payment === 'Credit' && paidNow >= total && total > 0) { notify('Amount paid now must be less than the total. Choose Cash/Card/Mobile Money instead.', 'error'); return; }
    setCheckingOut(true);
    try {
      const cid = await ensureCustomerId();
      const customer = customers.find(c => c.id === cid) || { name: customerText };
      const { sale } = await api.createSale({
        customerId: cid,
        applyTax,
        amountPaid: paidNow,
        amountPaidMethod: paidMethod,
        items: cart.map(i => ({ productId: i.productId, qty: i.qty })),
        discountPct: discountMode === 'percent' ? discount : 0,
        discountAmount: discountMode === 'amount' ? discount : 0,
        paymentMethod: payment,
        ...txnBody(txn, saleDate),
      }, idem.key());
      idem.reset();
      // The backend is authoritative for prices/totals — it recomputes everything from the
      // real DB rather than trusting whatever the cart said, so the receipt uses its numbers,
      // not the locally-estimated ones the cart was showing a moment ago.
      const receiptData = {
        id: sale.id, invoiceNo: sale.invoice_no, date: (sale.transaction_date || sale.created_at || '').slice(0, 10) || todayStr(),
        customerId: cid, customerName: sale.customerName || customer.name,
        items: cart.map(i => ({ productId: i.productId, sku: i.sku, name: i.name, price: i.price, qty: i.qty })),
        subtotal: Number(sale.subtotal), discount: Number(sale.discount), tax: Number(sale.tax), total: Number(sale.total),
        paymentMethod: sale.payment_method, status: sale.status, servedBy: sale.servedBy, amountPaid: Number(sale.amount_paid || 0),
      };
      setSales(prev => [receiptData, ...prev]);
      await Promise.all([refetchProducts(), refetchMovements()]); // stock was deducted server-side; reload real quantities/ledger rather than guessing locally
      logAudit({ action: `Completed sale ${sale.invoice_no}`, module: 'POS', before: '-', after: money(Number(sale.total), companyInfo.currency) });
      notify(`Sale ${sale.invoice_no} completed successfully.`);
      setReceipt(receiptData);
      setCart([]); setDiscount(0); setDiscountMode('percent'); setPayment('Cash'); setAmountPaid(''); setPaidMethod('Cash'); setSaleDate('');
      if (refetchCustomers) refetchCustomers();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setCheckingOut(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Sales / POS</h1>
        <p className="text-sm" style={{ color: t.textMuted }}>Search or scan a part to start a sale.</p>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 flex flex-col gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-2 px-3 py-2 rounded-md flex-1 min-w-[160px]" style={{ background: t.surface, border: `1px solid ${t.border}` }}>
              <Search size={15} style={{ color: t.textFaint }} />
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search part number, name or SKU…" className="bg-transparent outline-none text-sm w-full" style={{ color: t.text }}
                onKeyDown={e => { if (e.key === 'Enter') { const hit = findProductByCode(products, search) || (filtered.length === 1 ? filtered[0] : null); if (hit) { addToCart(hit); setSearch(''); } } }} />
            </div>
            <TSelect t={t} value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)} style={{ width: 170 }}>
              <option>All</option>{realCategories.map(c => <option key={c}>{c}</option>)}
            </TSelect>
            <Btn t={t} variant="secondary" icon={Camera} onClick={() => setScanOpen(true)}>Scan</Btn>
          </div>
          <p className="text-xs" style={{ color: t.textFaint }}>Showing {filtered.length} of {products.length} products{categoryFilter !== 'All' ? ` in ${categoryFilter}` : ''}.</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[520px] overflow-y-auto pr-1">
            {filtered.map(p => {
              const inCart = cart.find(i => i.productId === p.id);
              return (
                <Card key={p.id} t={t} className="p-3 cursor-pointer relative transition-all"
                  style={{
                    opacity: p.shopQty <= 0 ? 0.5 : 1,
                    outline: inCart ? `2px solid ${t.accent}` : '2px solid transparent',
                    background: inCart ? (t.accentSoft || t.surfaceAlt) : undefined,
                  }}>
                  {inCart && (
                    <div className="absolute top-2 right-2 z-10 flex items-center justify-center rounded-full text-xs font-bold"
                      style={{ background: t.accent, color: '#fff', width: 20, height: 20 }}>{inCart.qty}</div>
                  )}
                  <div onClick={() => addToCart(p)}>
                    <div className="w-full aspect-square rounded-md overflow-hidden mb-2 relative" style={{ background: t.surfaceAlt }}>
                      <ProductThumb t={t} product={p} size="100%" rounded="" />
                      {inCart && (
                        <div className="absolute inset-0 flex items-center justify-center" style={{ background: 'rgba(0,0,0,0.25)' }}>
                          <CheckCircle2 size={28} style={{ color: '#fff' }} />
                        </div>
                      )}
                    </div>
                    <div className="text-sm font-medium leading-tight">{p.name}{inCart && <span className="ml-1.5 font-normal" style={{ color: t.accent }}>· In cart</span>}</div>
                    <div className="text-xs mb-1" style={{ color: t.textFaint, fontFamily: "'JetBrains Mono',monospace" }}>{p.sku}</div>
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold">{fmt(p.sellPrice)}</span>
                      <Badge t={t} tone={p.shopQty <= p.reorderLevel ? 'danger' : 'success'}>{p.shopQty} left</Badge>
                    </div>
                    {p.shopQty <= 0 && p.warehouseQty > 0 && (
                      <div className="text-xs mt-1" style={{ color: t.warning || t.textMuted }}>Out of stock at shop · {p.warehouseQty} in warehouse — transfer required</div>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </div>

        <Card t={t} className="p-4 flex flex-col gap-3 h-fit sticky top-0">
          <h3 className="font-semibold text-sm" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Cart ({cart.length})</h3>
          <div className="flex flex-col gap-2 max-h-56 overflow-y-auto">
            {cart.length === 0 && <p className="text-sm" style={{ color: t.textFaint }}>No items yet — click a product to add it.</p>}
            {cart.map(i => (
              <div key={i.productId} className="flex items-center justify-between gap-2 text-sm">
                <div className="flex items-center gap-2 min-w-0">
                  <ProductThumb t={t} product={products.find(p => p.id === i.productId)} size={30} />
                  <div className="min-w-0"><div className="font-medium truncate">{i.name}</div><div className="text-xs" style={{ color: t.textFaint }}>{fmt(i.price)} each</div></div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button onClick={() => changeQty(i.productId, -1)} className="p-1 rounded" style={{ background: t.surfaceAlt }}><Minus size={12} /></button>
                  <span className="w-5 text-center">{i.qty}</span>
                  <button onClick={() => changeQty(i.productId, 1)} className="p-1 rounded" style={{ background: t.surfaceAlt }}><Plus size={12} /></button>
                  <button onClick={() => removeItem(i.productId)}><X size={14} style={{ color: t.danger }} /></button>
                </div>
              </div>
            ))}
          </div>
          <div style={{ borderTop: `1px solid ${t.border}` }} className="pt-3 flex flex-col gap-2">
            <div className="flex flex-col gap-1.5 text-sm">
              <span style={{ color: t.textMuted }}>Customer — type a name or phone</span>
              <div className="flex items-start gap-1.5">
                <div className="flex-1 min-w-0">
                  <PartyCombobox t={t} items={customers} selectedId={customerId} text={customerText} onText={setCustomerText}
                    onPick={c => { setCustomerId(c.id); setCustomerText(c.name); }} onClear={() => setCustomerId(null)}
                    placeholder="Walk-in customer (or type a name)" noun="customer" />
                </div>
                <button type="button" title="Edit selected customer" onClick={openEditCustomer} disabled={!customerId} className="p-2.5 rounded-md shrink-0" style={{ background: t.surfaceAlt, border: `1px solid ${t.border}`, opacity: customerId ? 1 : 0.5 }}><Pencil size={14} style={{ color: t.textFaint }} /></button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field t={t} label={discountMode === 'amount' ? `Discount (${companyInfo.currency})` : 'Discount %'}>
                <div className="flex items-center gap-1.5">
                  <div className="flex-1 min-w-0"><TInput t={t} type="number" value={discount} onChange={e => setDiscount(+e.target.value)} /></div>
                  <div className="w-20 shrink-0">
                    <TSelect t={t} value={discountMode} onChange={e => { setDiscountMode(e.target.value); setDiscount(0); }}>
                      <option value="percent">%</option>
                      <option value="amount">Amount</option>
                    </TSelect>
                  </div>
                </div>
              </Field>
              <Field t={t} label="Payment"><TSelect t={t} value={payment} onChange={e => setPayment(e.target.value)}><option>Cash</option><option>Card</option><option>Mobile Money</option><option>Credit</option></TSelect></Field>
              <div className="col-span-2"><TxnDateField t={t} label="Sale date" value={saleDate} onChange={setSaleDate} /></div>
            </div>
          </div>
          {payment === 'Credit' && (
            <div className="grid grid-cols-2 gap-2 p-2 rounded-md" style={{ background: t.surfaceAlt }}>
              <Field t={t} label="Paid now (optional)"><TInput t={t} type="number" inputMode="numeric" min="0" value={amountPaid} onChange={e => setAmountPaid(e.target.value)} placeholder="0" /></Field>
              <Field t={t} label="Received by"><TSelect t={t} value={paidMethod} onChange={e => setPaidMethod(e.target.value)}><option>Cash</option><option>Mobile Money</option><option>Card</option></TSelect></Field>
              <p className="col-span-2 text-xs" style={{ color: t.textMuted }}>Customer will still owe <b>{fmt(owedNow)}</b> — it is tracked on their account and you can record further payments later.</p>
            </div>
          )}
          <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
            <input type="checkbox" checked={applyTax} onChange={e => setApplyTax(e.target.checked)} style={{ width: 16, height: 16 }} />
            <span>Add tax ({companyInfo.taxRate}%) to this sale</span>
          </label>
          <div className="text-sm flex flex-col gap-1" style={{ borderTop: `1px solid ${t.border}`, paddingTop: 10 }}>
            <div className="flex justify-between"><span style={{ color: t.textMuted }}>Subtotal</span><span>{fmt(subtotal)}</span></div>
            <div className="flex justify-between"><span style={{ color: t.textMuted }}>Discount</span><span>-{fmt(discountAmt)}</span></div>
            <div className="flex justify-between"><span style={{ color: t.textMuted }}>Tax {applyTax ? `(${companyInfo.taxRate}%)` : '(none)'}</span><span>{fmt(tax)}</span></div>
            <div className="flex justify-between font-semibold text-base pt-1"><span>Total</span><span>{fmt(total)} {companyInfo.currency}</span></div>
            {payment === 'Credit' && paidNow > 0 && <div className="flex justify-between"><span style={{ color: t.textMuted }}>Balance owed</span><span style={{ color: t.warning }}>{fmt(owedNow)}</span></div>}
          </div>
          <Btn t={t} variant="primary" onClick={completeSale} disabled={checkingOut}>{checkingOut ? 'Processing…' : 'Complete Sale'}</Btn>
        </Card>
      </div>

      {receipt && (
        <Modal t={t} title="Sale Complete" onClose={() => setReceipt(null)} wide
          footer={<>
            <Btn t={t} variant="secondary" icon={Download} onClick={() => downloadRenderedDocumentPdf('receipt-invoice-print-area', `${receipt.invoiceNo}.pdf`).catch(err => notify(err.message, 'error'))}>PDF</Btn>
            <Btn t={t} variant="primary" icon={Printer} onClick={() => window.print()}>Print</Btn>
          </>}>
          <InvoicePrintable sale={receipt} companyInfo={companyInfo} printId="receipt-invoice-print-area" />
        </Modal>
      )}

      {scanOpen && <ScanModal t={t} onClose={() => setScanOpen(false)} onConfirm={(p) => { addToCart(p); notify(`${p.name} verified and added to cart.`); setScanOpen(false); }} products={products} />}

      {customerModal && (
        <Modal t={t} title={customerModal === 'add' ? 'Add Customer' : `Edit ${customerModal.name}`} onClose={() => setCustomerModal(null)}
          footer={<>
            <Btn t={t} variant="secondary" onClick={() => setCustomerModal(null)}>Cancel</Btn>
            <Btn t={t} variant="primary" onClick={saveCustomerInline} disabled={savingCustomer}>{savingCustomer ? 'Saving…' : (customerModal === 'add' ? 'Add Customer' : 'Save Changes')}</Btn>
          </>}>
          <div className="flex flex-col gap-3">
            <Field t={t} label="Full Name *"><TInput t={t} value={customerForm.name} onChange={e => setCustomerForm(f => ({ ...f, name: e.target.value }))} /></Field>
            <Field t={t} label="Phone"><TInput t={t} value={customerForm.phone} onChange={e => setCustomerForm(f => ({ ...f, phone: e.target.value }))} /></Field>
            <Field t={t} label="Email"><TInput t={t} value={customerForm.email} onChange={e => setCustomerForm(f => ({ ...f, email: e.target.value }))} /></Field>
            <Field t={t} label="Credit Limit"><TInput t={t} type="number" value={customerForm.creditLimit} onChange={e => setCustomerForm(f => ({ ...f, creditLimit: +e.target.value }))} /></Field>
          </div>
        </Modal>
      )}
    </div>
  );
}

/**
 * Camera scanner. Point it at a barcode OR at a printed part number — it reads both, finds the product
 * by part number / SKU / barcode, and shows it. A green line sweeps the frame while it is really working.
 *  - Barcodes: the browser's BarcodeDetector when present, otherwise the ZXing library (loaded on demand).
 *  - Printed numbers: OCR (Tesseract, hosted with the app under /scanner so it works without outside servers).
 * A code that is read but is not in the system says so plainly ("Code not available").
 */
const OCR_CONFUSION = (s) => normPart(s).replace(/O/g, '0').replace(/[IL]/g, '1').replace(/S/g, '5').replace(/B/g, '8').replace(/Z/g, '2');
function ocrCandidates(text) {
  const out = new Set();
  String(text || '').split(/\n+/).forEach((line) => {
    const toks = line.split(/\s+/).map(x => x.replace(/[^A-Za-z0-9\-./]/g, '')).filter(Boolean);
    toks.forEach((tk, i) => {
      out.add(tk);
      if (toks[i + 1]) out.add(tk + toks[i + 1]);
      if (toks[i + 1] && toks[i + 2]) out.add(tk + toks[i + 1] + toks[i + 2]);
    });
    if (toks.length) out.add(toks.join(''));
  });
  return [...out].filter(c => normPart(c).length >= 3);
}
function matchOcr(products, text) {
  const cands = ocrCandidates(text);
  for (const c of cands) { const p = findProductByCode(products, c); if (p) return { product: p, token: c, exact: true }; }
  // OCR commonly swaps O/0, I/1, S/5, B/8 — accept those on longer codes, flagged as "approximate"
  for (const c of cands) {
    const k = OCR_CONFUSION(c);
    if (k.length < 5) continue;
    const p = products.find(x => OCR_CONFUSION(x.partNumber).length >= 5 && OCR_CONFUSION(x.partNumber) === k)
      || products.find(x => OCR_CONFUSION(x.sku) === k);
    if (p) return { product: p, token: c, exact: false };
  }
  const guess = cands.filter(c => /\d/.test(c) && normPart(c).length >= 4).sort((a, b) => normPart(b).length - normPart(a).length)[0];
  return { product: null, guess: guess || null };
}

function ScanModal({ t, onClose, onConfirm, products, confirmLabel = 'Confirm & Add to Cart', title = 'Scan barcode or part number' }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const aliveRef = useRef(true);
  const productsRef = useRef(products);
  productsRef.current = products;
  const [phase, setPhase] = useState('starting'); // starting | scanning | found | missing | error
  const [message, setMessage] = useState('');
  const [matched, setMatched] = useState(null);
  const [approx, setApprox] = useState(false);
  const [missingCode, setMissingCode] = useState('');
  const [ocrState, setOcrState] = useState('idle'); // idle | loading | ready | failed
  const [code, setCode] = useState('');
  const [lastRead, setLastRead] = useState('');
  const seenRef = useRef({});

  // After "scan again" the video element is new — hook the running camera stream back up to it.
  useEffect(() => {
    const v = videoRef.current;
    if (phase === 'scanning' && v && streamRef.current && v.srcObject !== streamRef.current) { v.srcObject = streamRef.current; v.play().catch(() => {}); }
  }, [phase]);

  const finishFound = (product, isApprox = false) => { aliveRef.current = false; setApprox(isApprox); setMatched(product); setPhase('found'); };
  const finishMissing = (raw) => { aliveRef.current = false; setMissingCode(raw); setPhase('missing'); };
  const restart = () => { seenRef.current = {}; setMatched(null); setMissingCode(''); setCode(''); setLastRead(''); aliveRef.current = true; setPhase('scanning'); loop(); };

  // Typed / handheld-scanner entry
  const submitTyped = (raw) => {
    const value = (raw ?? code).trim();
    if (!value) return;
    const p = findProductByCode(productsRef.current, value);
    if (p) finishFound(p); else finishMissing(value);
  };

  const grabFrame = (crop) => {
    const v = videoRef.current, c = canvasRef.current;
    if (!v || !c || v.readyState < 2 || !v.videoWidth) return null;
    const vw = v.videoWidth, vh = v.videoHeight;
    const sw = crop ? vw * 0.9 : vw, sh = crop ? vh * 0.45 : vh;
    const sx = (vw - sw) / 2, sy = (vh - sh) / 2;
    const scale = Math.min(1, 1100 / sw);
    c.width = Math.round(sw * scale); c.height = Math.round(sh * scale);
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(v, sx, sy, sw, sh, 0, 0, c.width, c.height);
    return c;
  };

  const stateRef = useRef({ detector: null, zxing: null, worker: null, busyOcr: false, busyBar: false });
  const loop = () => {
    const st = stateRef.current;
    const tick = async () => {
      if (!aliveRef.current) return;
      // ---- barcode pass (fast) ----
      if (!st.busyBar) {
        st.busyBar = true;
        try {
          let raw = null;
          if (st.detector) {
            const found = await st.detector.detect(videoRef.current);
            if (found.length && found[0].rawValue) raw = found[0].rawValue;
          } else if (st.zxing && grabFrame(false)) {
            try { raw = st.zxing.reader.decode(new st.zxing.BinaryBitmap(new st.zxing.HybridBinarizer(new st.zxing.HTMLCanvasElementLuminanceSource(canvasRef.current)))).getText(); } catch { /* nothing readable in this frame */ }
          }
          if (raw && aliveRef.current) {
            setLastRead(raw);
            const p = findProductByCode(productsRef.current, raw);
            if (p) { finishFound(p); st.busyBar = false; return; }
            const n = normPart(raw); seenRef.current[n] = (seenRef.current[n] || 0) + 1;
            if (seenRef.current[n] >= 2) { finishMissing(raw); st.busyBar = false; return; }
          }
        } catch { /* a single bad frame — try again */ }
        st.busyBar = false;
      }
      // ---- printed-number pass (OCR, slower) ----
      if (st.worker && !st.busyOcr && aliveRef.current) {
        st.busyOcr = true;
        (async () => {
          try {
            const cv = grabFrame(true);
            if (cv) {
              const ctx = cv.getContext('2d', { willReadFrequently: true });
              const img = ctx.getImageData(0, 0, cv.width, cv.height); const d = img.data;
              let min = 255, max = 0;
              for (let i = 0; i < d.length; i += 4) { const g = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11); d[i] = d[i + 1] = d[i + 2] = g; if (g < min) min = g; if (g > max) max = g; }
              const span = Math.max(40, max - min);
              for (let i = 0; i < d.length; i += 4) { const g = Math.max(0, Math.min(255, ((d[i] - min) / span) * 255)); d[i] = d[i + 1] = d[i + 2] = g; }
              ctx.putImageData(img, 0, 0);
              const { data } = await st.worker.recognize(cv);
              if (!aliveRef.current) return;
              const text = (data.text || '').trim();
              if (text) setLastRead(text.replace(/\s+/g, ' ').slice(0, 60));
              const r = matchOcr(productsRef.current, text);
              if (r.product) { finishFound(r.product, !r.exact); return; }
              if (r.guess) {
                const n = normPart(r.guess); seenRef.current[n] = (seenRef.current[n] || 0) + 1;
                if (seenRef.current[n] >= 3) finishMissing(r.guess);
              }
            }
          } catch { /* OCR hiccup — next cycle */ }
          finally { st.busyOcr = false; }
        })();
      }
      if (aliveRef.current) st.timer = setTimeout(tick, 350);
    };
    clearTimeout(st.timer);
    tick();
  };

  useEffect(() => {
    aliveRef.current = true;
    const st = stateRef.current;
    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
        if (!aliveRef.current) { stream.getTracks().forEach(tr => tr.stop()); return; }
        streamRef.current = stream;
        const v = videoRef.current; v.srcObject = stream; await v.play().catch(() => {});
        setPhase('scanning');
        if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
          try { st.detector = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'code_93', 'itf', 'codabar', 'qr_code', 'data_matrix'] }); } catch { st.detector = null; }
        }
        loop();
        if (!st.detector) {
          import('@zxing/library').then((z) => {
            const hints = new Map(); hints.set(z.DecodeHintType.TRY_HARDER, true);
            const reader = new z.MultiFormatReader(); reader.setHints(hints);
            st.zxing = { reader, BinaryBitmap: z.BinaryBitmap, HybridBinarizer: z.HybridBinarizer, HTMLCanvasElementLuminanceSource: z.HTMLCanvasElementLuminanceSource };
          }).catch(() => {});
        }
        // OCR engine (self-hosted under /scanner)
        setOcrState('loading');
        import('tesseract.js').then(async (mod) => {
          const T = mod.default || mod;
          const base = `${window.location.origin}/scanner`;
          const worker = await T.createWorker('eng', 1, { workerPath: `${base}/worker.min.js`, corePath: `${base}/`, langPath: base, gzip: true });
          await worker.setParameters({ tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-/. ', tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
          if (!aliveRef.current) { worker.terminate(); return; }
          st.worker = worker; setOcrState('ready');
        }).catch(() => setOcrState('failed'));
      } catch {
        setPhase('error');
        setMessage('The camera could not be opened. Allow camera access in the browser, or type the part number below.');
      }
    })();
    return () => {
      aliveRef.current = false;
      clearTimeout(st.timer);
      if (streamRef.current) streamRef.current.getTracks().forEach(tr => tr.stop());
      if (st.worker) st.worker.terminate();
    };
  }, []); // eslint-disable-line

  if (phase === 'found' && matched) {
    return (
      <Modal t={t} title="Product found" onClose={onClose}
        footer={<>
          <Btn t={t} variant="secondary" onClick={restart}>Not this item — scan again</Btn>
          <Btn t={t} variant="primary" onClick={() => onConfirm(matched)}>{confirmLabel}</Btn>
        </>}>
        {approx && <p className="text-xs mb-2" style={{ color: t.warning }}>The number was read approximately — please check the part number below matches the label.</p>}
        <div className="flex items-center gap-4 p-3 rounded-md" style={{ background: t.surfaceAlt }}>
          <ProductThumb t={t} product={matched} size={72} rounded="rounded-lg" />
          <div>
            <div className="font-semibold">{matched.name}</div>
            <div className="text-xs" style={{ color: t.textFaint, fontFamily: "'JetBrains Mono',monospace" }}>Part no: {matched.partNumber || '—'} · SKU {matched.sku}</div>
            <div className="text-sm font-medium mt-1">{fmt(matched.sellPrice)}</div>
            <Badge t={t} tone={(matched.shopQty ?? matched.stockQty) <= matched.reorderLevel ? 'danger' : 'success'}>{matched.shopQty ?? matched.stockQty} in stock{matched.shopQty != null ? ' at shop' : ''}</Badge>
          </div>
        </div>
      </Modal>
    );
  }

  if (phase === 'missing') {
    return (
      <Modal t={t} title="Product not available" onClose={onClose}
        footer={<><Btn t={t} variant="secondary" onClick={onClose}>Close</Btn><Btn t={t} variant="primary" onClick={restart}>Scan again</Btn></>}>
        <div className="p-3 rounded-md text-sm" style={{ background: t.dangerSoft, color: t.danger }}>
          <b>Code not available.</b> “{missingCode}” was read, but no product in the system has that part number, SKU or barcode.
        </div>
        <p className="text-xs mt-2" style={{ color: t.textFaint }}>If the number looks right, the product may not be in the system yet — add it from Purchasing or Products. If it looks wrong, scan again closer to the label.</p>
      </Modal>
    );
  }

  return (
    <Modal t={t} title={title} onClose={onClose}>
      <style>{`@keyframes roplantScanSweep { 0% { top: 6%; } 50% { top: 92%; } 100% { top: 6%; } }`}</style>
      <div className="rounded-md overflow-hidden mb-3 flex items-center justify-center relative" style={{ background: '#000', aspectRatio: '4/3' }}>
        {phase === 'error'
          ? <p className="text-xs text-center p-4" style={{ color: '#9AA5AD' }}>{message}</p>
          : <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" data-testid="scan-video" />}
        {phase === 'error' && <video ref={videoRef} className="hidden" />}
        <canvas ref={canvasRef} className="hidden" />
        {phase === 'scanning' && (
          <>
            <div className="absolute pointer-events-none" style={{ left: '5%', right: '5%', top: '27%', bottom: '27%', border: '2px solid rgba(79,224,116,0.9)', borderRadius: 8, boxShadow: '0 0 0 9999px rgba(0,0,0,0.25)' }} />
            <div data-testid="scan-line" className="absolute pointer-events-none" style={{ left: '4%', right: '4%', height: 3, background: '#39ff6a', boxShadow: '0 0 12px 3px rgba(57,255,106,0.85)', animation: 'roplantScanSweep 2s ease-in-out infinite' }} />
            <span className="absolute top-2 left-2 px-2 py-0.5 rounded text-[10px] font-medium flex items-center gap-1" style={{ background: 'rgba(79,174,116,0.92)', color: '#fff' }}>
              <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: '#fff' }} /> Scanning…
            </span>
          </>
        )}
        {phase === 'starting' && <span className="absolute text-xs" style={{ color: '#9AA5AD' }}>Opening camera…</span>}
      </div>
      <p className="text-xs mb-1" style={{ color: t.textMuted }}>Hold the barcode or the printed part number inside the green frame. It is read automatically.</p>
      <p className="text-[11px] mb-2" style={{ color: t.textFaint }}>
        {ocrState === 'loading' && 'Loading the number reader (first time only)…'}
        {ocrState === 'ready' && 'Number reader ready.'}
        {ocrState === 'failed' && 'Number reader could not load — barcodes and typing still work.'}
        {lastRead && <span data-testid="scan-lastread"> Last read: {lastRead}</span>}
      </p>
      <div className="flex gap-2">
        <TInput t={t} value={code} onChange={e => setCode(e.target.value)} onKeyDown={e => e.key === 'Enter' && submitTyped()} placeholder="Or type / scan the part number…" />
        <Btn t={t} variant="primary" onClick={() => submitTyped()}>Find</Btn>
      </div>
    </Modal>
  );
}


/* ============================== DOCUMENTS (QUOTATIONS & INVOICES) ============================== */
/**
 * Uses WhatsApp's official "click to chat" link (wa.me) — this is real and works with zero
 * setup or API credentials: it opens WhatsApp (app or web) with the message pre-typed into
 * the chat with that customer, and a person still taps Send themselves. It is NOT the same
 * as WhatsApp's paid Business API, which is what would be needed to send automatically from
 * the server with no human involved. Native file sharing is used for PDF attachments; the
 * fallback downloads the same PDF and opens the customer chat without prefilled invoice text.
 */
function buildWhatsAppLink(phone, message) {
  const digits = String(phone || '').replace(/\D/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

function WhatsAppModule({ t, customers, setCustomers, refetchCustomers, sales, products, quotations, refetchQuotations, companyInfo, notify, logAudit }) {
  const [customerId, setCustomerId] = useState(null);
  const [customerText, setCustomerText] = useState('');
  const [phoneText, setPhoneText] = useState('');
  const [messageType, setMessageType] = useState('statement');
  const [invoiceId, setInvoiceId] = useState('');
  const [customText, setCustomText] = useState('');
  const [proforma, setProforma] = useState(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [savingQuote, setSavingQuote] = useState(false);

  const customer = customers.find(c => c.id === customerId);
  const customerSales = sales.filter(s => s.customerId === customerId);
  const selectedSale = customerSales.find(s => s.id === +invoiceId);
  const displayName = customer?.name || customerText.trim();
  const phone = (customer?.phone || phoneText).trim();

  // Typed-but-not-tapped names are looked up (or saved as new) on the server — never duplicated.
  const ensureCustomer = async () => {
    if (customer) return customer;
    const name = customerText.trim();
    if (!name) throw new Error('Type or tap a customer name first.');
    const { customer: row, created } = await api.resolveCustomer(name, phoneText.trim() || undefined);
    const mapped = customerFromApi(row);
    setCustomers(prev => prev.some(c => c.id === mapped.id) ? prev.map(c => c.id === mapped.id ? mapped : c) : [...prev, mapped]);
    setCustomerId(mapped.id); setCustomerText(mapped.name);
    if (created) notify(`New customer "${mapped.name}" saved.`);
    return mapped;
  };

  const buildMessage = () => {
    if (!displayName) return '';
    if (messageType === 'custom') return customText;
    if (messageType === 'proforma') {
      if (!proforma) return '';
      const lines = proforma.items.map(i => `• ${i.qty} × ${i.description} — ${money(i.qty * i.unitPrice * (1 - (i.discPct || 0) / 100), companyInfo.currency)}`).join('\n');
      return `Hello ${displayName}, here is your pro forma invoice from ${companyInfo.name}.\n\nPro forma no: ${proforma.docNo}\nDate: ${proforma.date}\n\n${lines}\n\nTotal: ${money(proforma.total, companyInfo.currency)}\n\nThank you for your business.`;
    }
    if (messageType === 'invoice') {
      if (!selectedSale) return '';
      return `Hello ${displayName}, here is your invoice from ${companyInfo.name}.\n\nInvoice: ${selectedSale.invoiceNo}\nDate: ${selectedSale.date}\nTotal: ${money(selectedSale.total, companyInfo.currency)}${selectedSale.amountPaid > 0 && selectedSale.status !== 'Paid' ? `\nPaid so far: ${money(selectedSale.amountPaid, companyInfo.currency)}\nBalance due: ${money(selectedSale.total - selectedSale.amountPaid, companyInfo.currency)}` : ''}\nStatus: ${selectedSale.status}\n\n${companyInfo.receiptFooter}`;
    }
    return `Hello ${displayName}, this is a balance update from ${companyInfo.name}.\n\nCurrent balance: ${money(customer?.balance || 0, companyInfo.currency)}${customer?.creditLimit ? `\nCredit limit: ${money(customer.creditLimit, companyInfo.currency)}` : ''}\n\nPlease reach out if you have any questions — thank you for your business.`;
  };

  const message = buildMessage();

  const send = async () => {
    if (!phone) { notify('Type the customer\'s phone number first.', 'error'); return; }
    if (messageType === 'proforma') {
      if (!proforma?.id) { notify('Create and save the proforma before sharing its PDF.', 'error'); return; }
      try {
        const c = await ensureCustomer();
        const blob = await api.fetchQuotationPdf(proforma.id);
        const file = new File([blob], `Proforma-${proforma.docNo}.pdf`, { type: 'application/pdf' });
        if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
          await navigator.share({ files: [file], title: `Proforma ${proforma.docNo}` });
          logAudit({ action: `Shared proforma PDF #${proforma.docNo} for ${c.name}`, module: 'WhatsApp' });
          notify('PDF share sheet opened. Select WhatsApp and choose the customer chat.');
        } else {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a'); a.href = url; a.download = `Proforma-${proforma.docNo}.pdf`; a.click();
          setTimeout(() => URL.revokeObjectURL(url), 30000);
          window.open(buildWhatsAppLink(phone, ''), '_blank');
          notify('PDF downloaded and WhatsApp opened. Attach the downloaded PDF in the chat; no invoice details were sent as text.');
        }
      } catch (err) {
        if (err?.name === 'AbortError') return;
        notify(`Could not share proforma PDF: ${err.message}`, 'error');
      }
      return;
    }
    if (messageType === 'invoice') {
      if (!selectedSale) { notify('Select an invoice before sharing its PDF.', 'error'); return; }
      try {
        const c = await ensureCustomer();
        const element = document.getElementById('whatsapp-invoice-print-area');
        if (!element) throw new Error('The invoice document is not ready. Please select the invoice again.');
        const blob = await renderDocumentPdfBlob(element);
        const file = new File([blob], `Invoice-${selectedSale.invoiceNo}.pdf`, { type: 'application/pdf' });
        if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
          await navigator.share({ files: [file], title: `Invoice ${selectedSale.invoiceNo}`, text: message });
          logAudit({ action: `Shared invoice PDF ${selectedSale.invoiceNo} for ${c.name}`, module: 'WhatsApp' });
          notify('Invoice PDF share sheet opened. Select WhatsApp and choose the customer chat.');
        } else {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a'); a.href = url; a.download = `Invoice-${selectedSale.invoiceNo}.pdf`; a.click();
          setTimeout(() => URL.revokeObjectURL(url), 30000);
          window.open(buildWhatsAppLink(phone, message), '_blank');
          notify('Invoice PDF downloaded and WhatsApp opened. Attach the downloaded PDF in the chat, then send the message.');
        }
      } catch (err) {
        if (err?.name === 'AbortError') return;
        notify(`Could not share invoice PDF: ${err.message}`, 'error');
      }
      return;
    }
    if (!message.trim()) { notify('Nothing to send yet.', 'error'); return; }
    try {
      const c = await ensureCustomer();
      // A number typed here is kept on the customer — but only when they had none (never overwrites).
      if (!c.phone && phoneText.trim()) {
        try { const r = await api.setCustomerPhone(c.id, phoneText.trim()); setCustomers(prev => prev.map(x => x.id === c.id ? customerFromApi(r.customer) : x)); } catch { /* the message can still be sent */ }
      }
      window.open(buildWhatsAppLink(phone, message), '_blank');
      logAudit({ action: `Opened WhatsApp to ${c.name} (${messageType})`, module: 'WhatsApp', after: messageType === 'invoice' ? selectedSale?.invoiceNo : messageType });
      notify(`WhatsApp opened for ${c.name} — review the message and tap Send.`);
    } catch (err) { notify(err.message, 'error'); }
  };

  const openComposer = async () => {
    try { await ensureCustomer(); setComposerOpen(true); } catch (err) { notify(err.message, 'error'); }
  };
  const saveProforma = async (q) => {
    setSavingQuote(true);
    try {
      const matched = customers.find(c => normText(c.name) === normText(q.customerName));
      const { quotation } = await api.createQuotation({
        customerId: matched?.id, customerName: q.customerName, subject: q.subject, docNo: q.docNo, account: q.account,
        yourReference: q.yourReference, signatoryName: q.signatoryName, documentDate: q.documentDate, taxExempt: q.taxExempt, items: q.items,
      });
      const mapped = quotationFromApi(quotation);
      if (refetchQuotations) refetchQuotations();
      logAudit({ action: `Created pro forma #${mapped.docNo} for ${q.customerName}`, module: 'WhatsApp', before: '-', after: money(mapped.total, companyInfo.currency) });
      notify(`Pro forma #${mapped.docNo} created.`);
      setProforma(mapped); setComposerOpen(false);
    } catch (err) { notify(err.message, 'error'); }
    finally { setSavingQuote(false); }
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>WhatsApp</h1>
        <p className="text-sm" style={{ color: t.textMuted }}>Send invoices, pro formas, balances, and messages straight to a customer's WhatsApp.</p>
      </div>

      <Card t={t} className="p-4 flex flex-col gap-3 max-w-xl">
        <div className="flex flex-col gap-1.5 text-sm">
          <span style={{ color: t.textMuted }}>Customer — type a name or phone</span>
          <PartyCombobox t={t} items={customers} selectedId={customerId} text={customerText} onText={setCustomerText}
            onPick={c => { setCustomerId(c.id); setCustomerText(c.name); setInvoiceId(''); setProforma(null); }}
            onClear={() => { setCustomerId(null); setInvoiceId(''); setProforma(null); }}
            placeholder="Search or type a customer name" noun="customer" />
        </div>
        <Field t={t} label={customer?.phone ? 'Phone number (on file)' : 'Phone number — type it here'}>
          {customer?.phone
            ? <div className="px-3 py-2 rounded-md text-sm" style={{ ...inputStyle(t), fontFamily: "'JetBrains Mono',monospace" }}>{customer.phone}</div>
            : <TInput t={t} type="tel" inputMode="tel" value={phoneText} onChange={e => setPhoneText(e.target.value)} placeholder="e.g. 0772 123 456 or +256772123456" />}
        </Field>
        {customer && (
          <div className="flex items-center justify-between text-xs px-3 py-2 rounded-md" style={{ background: t.surfaceAlt }}>
            <span style={{ color: t.textMuted }}>{customer.name}</span>
            <Badge t={t} tone={customer.balance > 0 ? 'warning' : 'success'}>Balance: {fmt(customer.balance)}</Badge>
          </div>
        )}

        <Field t={t} label="Message Type">
          <TSelect t={t} value={messageType} onChange={e => setMessageType(e.target.value)}>
            <option value="statement">Balance / Statement Summary</option>
            <option value="invoice">Specific Invoice</option>
            <option value="proforma">Pro forma invoice (create new)</option>
            <option value="custom">Custom Message</option>
          </TSelect>
        </Field>

        {messageType === 'invoice' && (
          <Field t={t} label="Invoice">
            <SearchSelect t={t} options={customerSales.map(s => ({ id: s.id, label: s.invoiceNo, extra: `${fmt(s.total)} (${s.status})` }))} value={invoiceId} placeholder="Type or pick an invoice…" onChange={v => setInvoiceId(v)} />
            {!customer && <p className="text-xs mt-1" style={{ color: t.textFaint }}>Tap a customer above to see their invoices.</p>}
            {customer && customerSales.length === 0 && <p className="text-xs mt-1" style={{ color: t.textFaint }}>This customer has no invoices yet.</p>}
          </Field>
        )}

        {messageType === 'proforma' && (
          <div className="flex flex-col gap-2 p-3 rounded-md" style={{ background: t.surfaceAlt }}>
            {proforma
              ? <div className="text-sm">Pro forma <b>#{proforma.docNo}</b> ready — {fmt(proforma.total)} {companyInfo.currency}</div>
              : <div className="text-sm" style={{ color: t.textMuted }}>Create a pro forma for this customer, then send it.</div>}
            <div className="flex flex-wrap gap-2">
              <Btn t={t} variant="primary" icon={FileText} onClick={openComposer} disabled={!customerText.trim()}>{proforma ? 'Create another' : 'Create pro forma'}</Btn>
              {proforma && <Btn t={t} variant="secondary" icon={Download} onClick={() => api.downloadQuotationPdf(proforma.id).catch(err => notify(err.message, 'error'))}>Download PDF</Btn>}
            </div>
            {!customerText.trim() && <p className="text-xs" style={{ color: t.textFaint }}>Type the customer's name above first.</p>}
          </div>
        )}

        {messageType === 'custom' && (
          <Field t={t} label="Message">
            <textarea value={customText} onChange={e => setCustomText(e.target.value)} rows={4}
              className="w-full px-3 py-2 rounded-md text-sm outline-none" style={inputStyle(t)} placeholder="Type a message…" />
          </Field>
        )}

        <div>
          <p className="text-xs mb-1" style={{ color: t.textFaint }}>Preview</p>
          <div className="p-3 rounded-md text-sm whitespace-pre-wrap" style={{ background: t.surfaceAlt, border: `1px solid ${t.border}`, minHeight: 60, color: t.text }}>
            {messageType === 'proforma' && proforma
              ? <span>PDF attachment: <b>Proforma-{proforma.docNo}.pdf</b><br />Saved proforma for {proforma.customerName} · {money(proforma.total, companyInfo.currency)}. The invoice line items will be inside the PDF, not sent as a text summary.</span>
              : message || <span style={{ color: t.textFaint }}>Nothing to preview yet.</span>}
          </div>
        </div>

        <Btn t={t} variant="primary" icon={Send} onClick={send} disabled={!phone || (messageType === 'proforma' ? !proforma?.id : messageType === 'invoice' ? !selectedSale : !message.trim())}>{messageType === 'proforma' ? 'Share proforma PDF' : messageType === 'invoice' ? 'Share invoice PDF' : 'Open in WhatsApp'}</Btn>

        <div className="text-xs p-3 rounded-md" style={{ background: t.warningSoft, color: t.warning }}>
          Invoices and proformas are shared as PDF files using your device's share sheet. Select WhatsApp and the customer chat, then tap Send. If file sharing is unavailable, the PDF downloads and you attach it manually. Other message types open WhatsApp with text. Automatic sending without your confirmation requires WhatsApp Business API credentials.
        </div>
      </Card>

      {proforma && <div style={{ position: 'fixed', left: '-10000px', top: 0, width: '794px', background: '#fff' }} aria-hidden="true"><QuotationPrintable quote={proforma} companyInfo={companyInfo} printId="whatsapp-proforma-print-area" /></div>}
      {selectedSale && <div style={{ position: 'fixed', left: '-10000px', top: 0, width: '794px', background: '#fff' }} aria-hidden="true"><InvoicePrintable sale={selectedSale} companyInfo={companyInfo} printId="whatsapp-invoice-print-area" /></div>}
      {composerOpen && <QuotationComposer t={t} customers={customers} products={products} companyInfo={companyInfo} nextDocNo={4255}
        initialCustomerName={customer?.name || customerText.trim()} onClose={() => setComposerOpen(false)} onSave={saveProforma} notify={notify} saving={savingQuote} />}
    </div>
  );
}

function Documents({ t, sales, customers, products, quotations, refetchQuotations, companyInfo, notify, logAudit, role }) {
  const [tab, setTab] = useState('quotations');
  const [modal, setModal] = useState(false);
  const [viewQuote, setViewQuote] = useState(null);
  const [viewInvoice, setViewInvoice] = useState(null);
  const nextDocNo = 4255;

  const [creatingQuote, setCreatingQuote] = useState(false);
  const createQuotation = async (q) => {
    setCreatingQuote(true);
    try {
      const matchedCustomer = customers.find(c => c.name.toLowerCase() === q.customerName.trim().toLowerCase());
      const { quotation } = await api.createQuotation({
        customerId: matchedCustomer?.id, customerName: q.customerName, subject: q.subject, docNo: q.docNo,
        account: q.account, yourReference: q.yourReference, signatoryName: q.signatoryName, documentDate: q.documentDate, taxExempt: q.taxExempt,
        items: q.items,
      });
      await refetchQuotations();
      const mapped = quotationFromApi(quotation);
      logAudit({ action: `Created quotation #${mapped.docNo} for ${q.customerName}`, module: 'Documents', before: '-', after: money(mapped.total, companyInfo.currency) });
      notify(`Quotation #${mapped.docNo} created.`);
      setModal(false);
      setViewQuote(mapped); // show the finished letterhead immediately, ready to print
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setCreatingQuote(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Quotations & Invoices</h1>
          <p className="text-sm" style={{ color: t.textMuted }}>Create proforma quotations and print or reprint any invoice — use "Print" then "Save as PDF" in the print dialog for a PDF copy.</p>
        </div>
        {tab === 'quotations' && <Btn t={t} variant="primary" icon={Plus} onClick={() => setModal(true)}>New Quotation</Btn>}
      </div>

      <div className="flex gap-2">
        {[{ id: 'quotations', label: 'Quotations (Proforma)' }, { id: 'invoices', label: 'Invoices (Sales Receipts)' }].map(tb => (
          <button key={tb.id} onClick={() => setTab(tb.id)} className="px-4 py-2 rounded-md text-sm font-medium"
            style={{ background: tab === tb.id ? t.accentSoft : t.surface, border: `1px solid ${tab === tb.id ? t.accent : t.border}`, color: tab === tb.id ? t.accent : t.textMuted }}>
            {tb.label}
          </button>
        ))}
      </div>

      {tab === 'quotations' && (
        <Card t={t} className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr style={{ borderBottom: `1px solid ${t.border}` }}>{['Doc No', 'Date', 'Customer', 'Subject', 'Total', ''].map(h => <th key={h} className="text-left px-4 py-3 font-medium" style={{ color: t.textFaint, fontSize: 12 }}>{h}</th>)}</tr></thead>
            <tbody>
              {quotations.map(q => (
                <tr key={q.id} style={{ borderBottom: `1px solid ${t.border}` }}>
                  <td className="px-4 py-3" style={{ fontFamily: "'JetBrains Mono',monospace" }}>{q.docNo}</td>
                  <td className="px-4 py-3 text-xs">{q.date}</td>
                  <td className="px-4 py-3">{q.customerName}</td>
                  <td className="px-4 py-3 text-xs">{q.subject}</td>
                  <td className="px-4 py-3">{fmt(q.total)}</td>
                  <td className="px-4 py-3"><Btn t={t} variant="secondary" icon={Printer} onClick={() => setViewQuote(q)}>View / Print</Btn></td>
                </tr>
              ))}
              {quotations.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-sm" style={{ color: t.textFaint }}>No quotations yet — create one to send a proforma to a customer.</td></tr>}
            </tbody>
          </table>
        </Card>
      )}

      {tab === 'invoices' && (
        <Card t={t} className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr style={{ borderBottom: `1px solid ${t.border}` }}>{['Invoice No', 'Date', 'Customer', 'Total', 'Payment', 'Status', ''].map(h => <th key={h} className="text-left px-4 py-3 font-medium" style={{ color: t.textFaint, fontSize: 12 }}>{h}</th>)}</tr></thead>
            <tbody>
              {sales.map(s => (
                <tr key={s.id} style={{ borderBottom: `1px solid ${t.border}` }}>
                  <td className="px-4 py-3" style={{ fontFamily: "'JetBrains Mono',monospace" }}>{s.invoiceNo}</td>
                  <td className="px-4 py-3 text-xs"><DateCell t={t} r={s} /></td>
                  <td className="px-4 py-3">{s.customerName}</td>
                  <td className="px-4 py-3">{fmt(s.total)}</td>
                  <td className="px-4 py-3 text-xs">{s.paymentMethod}</td>
                  <td className="px-4 py-3"><Badge t={t} tone={s.status === 'Paid' ? 'success' : 'warning'}>{s.status}</Badge></td>
                  <td className="px-4 py-3"><Btn t={t} variant="secondary" icon={Printer} onClick={() => setViewInvoice(s)}>View / Print</Btn></td>
                </tr>
              ))}
              {sales.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-sm" style={{ color: t.textFaint }}>No sales recorded yet — completed POS sales will appear here for reprinting anytime.</td></tr>}
            </tbody>
          </table>
        </Card>
      )}

      {modal && <QuotationComposer t={t} customers={customers} products={products} companyInfo={companyInfo} nextDocNo={nextDocNo} onClose={() => setModal(false)} onSave={createQuotation} notify={notify} saving={creatingQuote} />}

      {viewQuote && (
        <Modal t={t} title={`Quotation #${viewQuote.docNo}`} onClose={() => setViewQuote(null)} wide
          footer={<>
            <Btn t={t} variant="secondary" icon={Download} onClick={() => api.downloadQuotationPdf(viewQuote.id).catch(err => notify(err.message, 'error'))}>PDF</Btn>
            <Btn t={t} variant="primary" icon={Printer} onClick={() => window.print()}>Print</Btn>
          </>}>
          <QuotationPrintable quote={viewQuote} companyInfo={companyInfo} />
        </Modal>
      )}

      {viewInvoice && (
        <Modal t={t} title={`Invoice ${viewInvoice.invoiceNo}`} onClose={() => setViewInvoice(null)} wide
          footer={<>
            <Btn t={t} variant="secondary" icon={Download} onClick={() => downloadRenderedDocumentPdf('view-invoice-print-area', `${viewInvoice.invoiceNo}.pdf`).catch(err => notify(err.message, 'error'))}>PDF</Btn>
            <Btn t={t} variant="primary" icon={Printer} onClick={() => window.print()}>Print</Btn>
          </>}>
          <InvoicePrintable sale={viewInvoice} companyInfo={companyInfo} printId="view-invoice-print-area" />
        </Modal>
      )}
    </div>
  );
}

/**
 * The actual letterhead, made editable — this is deliberately the SAME visual layout as
 * ProformaDocument (the printed version), so what you build here is exactly what prints.
 * Uses companyInfo.taxRate (not a hardcoded rate) so VAT always matches Settings.
 */
function QuotationComposer({ t, customers, products, companyInfo, nextDocNo, onClose, onSave, notify, saving, initialCustomerName = '' }) {
  const [customerName, setCustomerName] = useState(initialCustomerName);
  const [subject, setSubject] = useState('');
  const [docNo, setDocNo] = useState(String(nextDocNo || 4255));
  const [docNoEdited, setDocNoEdited] = useState(false);
  useEffect(() => { api.nextQuotationNumber().then(r => { if (!docNoEdited) setDocNo(String(r.nextNumber)); }).catch(() => {}); }, [docNoEdited]);
  const [yourReference, setYourReference] = useState('');
  const [signatoryName, setSignatoryName] = useState('');
  const [documentDate, setDocumentDate] = useState(() => bizToday());
  const [taxExempt, setTaxExempt] = useState(false);
  const [items, setItems] = useState([{ description: '', qty: 1, unitPrice: 0 }]);

  const addLine = () => setItems(prev => [...prev, { description: '', qty: 1, unitPrice: 0 }]);
  const updateLine = (idx, patch) => setItems(prev => prev.map((it, i) => i === idx ? { ...it, ...patch } : it));
  const removeLine = (idx) => setItems(prev => prev.filter((_, i) => i !== idx));
  const subtotal = items.reduce((sum, item) => sum + (Number(item.qty) || 0) * (Number(item.unitPrice) || 0), 0);
  const tax = taxExempt ? 0 : subtotal * (Number(companyInfo.taxRate) || 0) / 100;
  const total = subtotal + tax;
  const previewItems = items.map(item => ({
    qty: Number(item.qty) || 0,
    particulars: item.description,
    rate: Number(item.unitPrice) || 0,
    amount: (Number(item.qty) || 0) * (Number(item.unitPrice) || 0),
  }));

  const save = () => {
    if (!customerName.trim()) { notify('Enter a customer or organisation name.', 'error'); return; }
    if (!documentDate || !/^\d{4}-\d{2}-\d{2}$/.test(documentDate)) { notify('Choose a valid document date.', 'error'); return; }
    if (items.length === 0 || items.some(item => !item.description.trim() || !Number.isFinite(Number(item.qty)) || Number(item.qty) <= 0 || !Number.isFinite(Number(item.unitPrice)) || Number(item.unitPrice) < 0)) {
      notify('Every line item needs a description, a positive quantity, and a valid rate.', 'error'); return;
    }
    onSave({
      customerName: customerName.trim(), subject, docNo: docNoEdited ? docNo.trim() : null,
      yourReference, signatoryName: signatoryName.trim(), documentDate, taxExempt, account: 'N/A',
      items: items.map(item => ({ code: 'TECH', description: item.description.trim(), qty: Number(item.qty), unitPrice: Number(item.unitPrice), discPct: 0 })),
      subtotal, tax, total,
    });
  };

  return (
    <Modal t={t} title="New Quotation / Proforma" onClose={onClose} wide
      footer={<>
        <Btn t={t} variant="secondary" onClick={onClose}>Cancel</Btn>
        <Btn t={t} variant="primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save Quotation'}</Btn>
      </>}>
      <div className="overflow-x-auto rounded-lg" style={{ background: '#fff', border: `1px solid ${t.border}` }}>
        <div style={{ minWidth: 640, maxWidth: 794, margin: '0 auto' }}>
          <ProformaDocument
            companyInfo={companyInfo}
            docTitle="PROFORMA/INVOICE"
            docNo={docNo}
            date={documentDate}
            customerLines={[customerName, subject ? `Subject: ${subject}` : null, yourReference ? `Ref: ${yourReference}` : null].filter(Boolean)}
            items={previewItems}
            subtotal={subtotal}
            vat={tax}
            total={total}
            footer="All accounts are due on demand"
            showDefaultSignature
            printId="quotation-composer-preview"
            editor={{ customers, products, customerName, setCustomerName, subject, setSubject, yourReference, setYourReference,
              signatoryName, setSignatoryName, updateDescription: (idx, value) => { const product = products.find(candidate => candidate.name === value) || findProductByCode(products, value); updateLine(idx, { description: product ? product.name : value, ...(product ? { unitPrice: product.sellPrice } : {}) }); },
              docNo, setDocNo: value => { setDocNo(String(value).replace(/[^0-9]/g, '').slice(0, 10)); setDocNoEdited(true); },
              documentDate, setDocumentDate, items, updateLine, removeLine, addLine, taxExempt, setTaxExempt }}
          />
        </div>
      </div>
    </Modal>
  );
}

function QuotationPrintable({ quote, companyInfo, printId = 'print-area' }) {
  return (
    <div style={{ width: '100%', maxWidth: 794, margin: '0 auto' }}>
      <ProformaDocument
        companyInfo={companyInfo}
        docTitle="PROFORMA/INVOICE"
        docNo={quote.docNo}
        date={quote.date}
        customerLines={[
          quote.customerName,
          quote.subject ? `Subject: ${quote.subject}` : null,
          quote.yourReference ? `Ref: ${quote.yourReference}` : null,
        ].filter(Boolean)}
        items={quote.items.map(i => ({
          qty: i.qty, particulars: i.description,
          rate: i.unitPrice * (1 - i.discPct / 100), amount: i.qty * i.unitPrice * (1 - i.discPct / 100),
        }))}
        subtotal={quote.subtotal}
        vat={quote.tax}
        total={quote.total}
        footer="All accounts are due on demand"
        signatoryName={quote.signatoryName || ''}
        showDefaultSignature
        printId={printId}
      />
    </div>
  );
}

/* ============================== PURCHASING ============================== */
/**
 * One purchase line: a search box for the product (part number, name or SKU). Matches appear below it;
 * tap one to pick it. If nothing matches, the line becomes a NEW product — a few fields appear and the
 * product is saved automatically when the order is created (the server refuses a part number that exists).
 */
function PurchaseLine({ t, line, products, categoryOptions, onChange, onRemove, canRemove }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  useEffect(() => {
    const close = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);
  const picked = line.productId != null;
  const matches = line.text.trim() ? searchProducts(products, line.text).slice(0, 6) : [];
  const isNew = !picked && line.text.trim().length > 0 && matches.length === 0;
  const np = line.newProduct;
  const setNew = (patch) => onChange({ newProduct: { ...np, ...patch } });
  return (
    <div className="p-3 rounded-md flex flex-col gap-2" style={{ background: t.surfaceAlt, border: `1px solid ${picked ? t.success : t.border}` }}>
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0" ref={wrapRef}>
          <div className="text-xs mb-1" style={{ color: t.textMuted }}>Product — type a part number or name</div>
          <div className="flex items-center gap-2 px-3 py-2 rounded-md" style={inputStyle(t)}>
            <Search size={14} style={{ color: t.textFaint }} />
            <input value={line.text} placeholder="e.g. PL420 or brake pad" autoComplete="off"
              onChange={e => { onChange({ text: e.target.value, productId: null, newProduct: { ...np, name: e.target.value } }); setOpen(true); }}
              onFocus={() => setOpen(true)} className="bg-transparent outline-none text-sm w-full" style={{ color: t.text }} />
            {picked && <CheckCircle2 size={15} style={{ color: t.success }} />}
          </div>
          {open && !picked && matches.length > 0 && (
            <div className="mt-1 rounded-md overflow-hidden max-h-56 overflow-y-auto" style={{ background: t.surface, border: `1px solid ${t.border}`, boxShadow: '0 6px 18px rgba(0,0,0,0.18)' }}>
              {matches.map(p => (
                <button type="button" key={p.id} onClick={() => { onChange({ productId: p.id, text: p.name, unitCost: line.unitCost || p.costPrice || '' }); setOpen(false); }}
                  className="w-full text-left px-3 py-2 text-sm flex items-center justify-between gap-2" style={{ borderBottom: `1px solid ${t.border}` }}>
                  <span className="min-w-0 truncate">{p.name}</span>
                  <span className="text-xs shrink-0" style={{ color: t.textFaint, fontFamily: "'JetBrains Mono',monospace" }}>{p.partNumber || p.sku} · {p.stockQty} in stock</span>
                </button>
              ))}
            </div>
          )}
        </div>
        {canRemove && <button type="button" onClick={onRemove} className="mt-6"><X size={16} style={{ color: t.danger }} /></button>}
      </div>
      {isNew && (
        <div className="p-2 rounded-md flex flex-col gap-2" style={{ background: t.accentSoft }}>
          <div className="text-xs font-medium" style={{ color: t.accent }}>Not in the system — it will be saved as a new product when you create the order.</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Field t={t} label="Product name *"><TInput t={t} value={np.name} onChange={e => setNew({ name: e.target.value })} /></Field>
            <div>
              <Field t={t} label="Part number"><TInput t={t} value={np.partNumber} onChange={e => setNew({ partNumber: e.target.value })} placeholder="e.g. PL420" /></Field>
              <PartNumberHint t={t} value={np.partNumber} onUse={(p) => onChange({ productId: p.id, text: p.name, unitCost: line.unitCost || p.cost_price || '' })} />
            </div>
            <Field t={t} label="Category *"><TInput t={t} list="po-category-options" value={np.category} onChange={e => setNew({ category: e.target.value })} placeholder="Type or pick" /></Field>
            <Field t={t} label="Selling price *"><TInput t={t} type="number" inputMode="numeric" value={np.sellPrice} onChange={e => setNew({ sellPrice: e.target.value })} /></Field>
          </div>
          <datalist id="po-category-options">{categoryOptions.map(c => <option key={c} value={c} />)}</datalist>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Field t={t} label="Qty"><TInput t={t} type="number" inputMode="numeric" value={line.qty} onChange={e => onChange({ qty: e.target.value })} /></Field>
        <Field t={t} label="Unit cost"><TInput t={t} type="number" inputMode="numeric" value={line.unitCost} onChange={e => onChange({ unitCost: e.target.value })} /></Field>
      </div>
    </div>
  );
}

const blankPurchaseLine = () => ({ productId: null, text: '', qty: 1, unitCost: '', newProduct: { name: '', partNumber: '', category: '', sellPrice: '' } });

function Purchasing({ t, suppliers, products, purchaseOrders, refetchPurchaseOrders, refetchProducts, refetchSuppliers, refetchMovements, companyInfo, notify, logAudit }) {
  const [modal, setModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [receivingId, setReceivingId] = useState(null);
  const txn = useContext(TxnCtx);
  const [poDate, setPoDate] = useState('');
  const [receiveDate, setReceiveDate] = useState('');
  const idemCreate = useIdem();
  const idemReceive = useIdem();
  const [form, setForm] = useState({ supplierId: null, supplierText: '', items: [blankPurchaseLine()] });
  const categoryOptions = [...new Set([...CATEGORIES, ...products.map(p => p.category).filter(Boolean)])].sort();

  const addLine = () => setForm(f => ({ ...f, items: [...f.items, blankPurchaseLine()] }));
  const updateLine = (idx, patch) => setForm(f => ({ ...f, items: f.items.map((it, i) => i === idx ? { ...it, ...patch } : it) }));
  const removeLine = (idx) => setForm(f => ({ ...f, items: f.items.filter((_, i) => i !== idx) }));
  const total = form.items.reduce((s, i) => s + (Number(i.qty) || 0) * (Number(i.unitCost) || 0), 0);

  const createPO = async () => {
    if (!form.supplierId && !form.supplierText.trim()) { notify('Type or tap a supplier first.', 'error'); return; }
    for (const [n, i] of form.items.entries()) {
      if (!(Number(i.qty) > 0) || !(Number(i.unitCost) > 0)) { notify(`Line ${n + 1}: enter a quantity and a cost.`, 'error'); return; }
      if (i.productId == null) {
        if (!i.text.trim()) { notify(`Line ${n + 1}: choose or type a product.`, 'error'); return; }
        if (!i.newProduct.name.trim() || !i.newProduct.category.trim() || !(Number(i.newProduct.sellPrice) > 0)) { notify(`Line ${n + 1}: a new product needs a name, category and selling price.`, 'error'); return; }
      }
    }
    setSubmitting(true);
    try {
      // 1) supplier: tapped, or typed (found or saved as new — never duplicated)
      let supplierId = form.supplierId;
      if (!supplierId) {
        const { supplier, created } = await api.resolveSupplier(form.supplierText.trim());
        supplierId = supplier.id;
        setForm(f => ({ ...f, supplierId }));
        if (created) notify(`New supplier "${supplier.name}" saved.`);
        await refetchSuppliers();
      }
      // 2) new products: saved one by one; a part number that already exists is refused by the server
      const lines = [];
      let createdAny = false;
      for (const [n, i] of form.items.entries()) {
        let productId = i.productId;
        if (productId == null) {
          const np = i.newProduct;
          try {
            const { product } = await api.createProduct({
              name: np.name.trim(), partNumber: np.partNumber.trim() || null, category: np.category.trim(),
              costPrice: Number(i.unitCost), sellPrice: Number(np.sellPrice), stockQty: 0, reorderLevel: 0, primarySupplierId: supplierId,
            });
            productId = product.id; createdAny = true;
            updateLine(n, { productId, text: product.name }); // so a retry never creates it twice
            logAudit({ action: `Created product ${product.name} from a purchase order`, module: 'Purchasing', before: '-', after: product.sku });
          } catch (err) { throw new Error(`Line ${n + 1}: ${err.message}`); }
        }
        lines.push({ productId: +productId, qty: +i.qty, unitCost: +i.unitCost });
      }
      if (createdAny) await refetchProducts();
      const { purchaseOrder } = await api.createPurchaseOrder({ supplierId: +supplierId, items: lines, ...txnBody(txn, poDate) }, idemCreate.key());
      idemCreate.reset(); setPoDate('');
      await refetchPurchaseOrders();
      logAudit({ action: `Created ${purchaseOrder.po_no}`, module: 'Purchasing', before: '-', after: money(total, companyInfo.currency) });
      notify(`Purchase order ${purchaseOrder.po_no} created.`);
      setModal(false);
      setForm({ supplierId: null, supplierText: '', items: [blankPurchaseLine()] });
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Receives everything still outstanding on the order in one action — matches the existing
  // one-click "Receive" UX. Partial-line receiving would need its own line-by-line screen,
  // which this doesn't have yet.
  const receivePO = async (po) => {
    const lines = po.items.filter(i => i.qtyReceived < i.qtyOrdered).map(i => ({ poItemId: i.id, qty: i.qtyOrdered - i.qtyReceived }));
    if (lines.length === 0) { notify('Nothing outstanding to receive on this order.', 'error'); return; }
    setReceivingId(po.id);
    try {
      const { purchaseOrder } = await api.receivePurchaseOrder(po.id, { lines, ...txnBody(txn, receiveDate) }, idemReceive.key());
      idemReceive.reset();
      await Promise.all([refetchPurchaseOrders(), refetchProducts(), refetchSuppliers(), refetchMovements()]);
      logAudit({ action: `Received ${po.poNo} (${purchaseOrder.grn_no})`, module: 'Purchasing', before: po.status, after: purchaseOrder.status });
      notify(`${po.poNo} received and stock updated (${purchaseOrder.grn_no}).`);
      setReceiveDate('');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setReceivingId(null);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Purchasing</h1>
          <p className="text-sm" style={{ color: t.textMuted }}>{purchaseOrders.filter(p => p.status === 'Pending').length} pending orders</p>
        </div>
        <Btn t={t} variant="primary" icon={Plus} onClick={() => setModal(true)}>New Purchase Order</Btn>
      </div>

      {txn.canBackdate && (
        <Card t={t} className="p-3"><TxnDateField t={t} label="Date goods were received (used when you press Receive)" value={receiveDate} onChange={setReceiveDate} /></Card>
      )}

      <Card t={t} className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr style={{ borderBottom: `1px solid ${t.border}` }}>{['PO #', 'Supplier', 'Date', 'Items', 'QTY', 'Total', 'Status', 'GRN', ''].map(h => <th key={h} className="text-left px-4 py-3 font-medium" style={{ color: t.textFaint, fontSize: 12 }}>{h}</th>)}</tr></thead>
          <tbody>
            {purchaseOrders.map(po => (
              <tr key={po.id} style={{ borderBottom: `1px solid ${t.border}` }}>
                <td className="px-4 py-3 font-medium" style={{ fontFamily: "'JetBrains Mono',monospace" }}>{po.poNo}</td>
                <td className="px-4 py-3">{po.supplierName}</td>
                <td className="px-4 py-3 text-xs"><DateCell t={t} r={po} />{po.receivedDate && <div className="text-[10px]" style={{ color: t.textFaint }}>received {po.receivedDate}</div>}</td>
                <td className="px-4 py-3 text-xs">{po.items.map(i => products.find(p => p.id === i.productId)?.name || `#${i.productId}`).join(', ')}</td>
                <td className="px-4 py-3 font-medium">{po.items.reduce((s, i) => s + Number(i.qtyOrdered || 0), 0)}</td>
                <td className="px-4 py-3">{fmt(po.total)}</td>
                <td className="px-4 py-3"><Badge t={t} tone={po.status === 'Received' ? 'success' : 'warning'}>{po.status}</Badge></td>
                <td className="px-4 py-3 text-xs" style={{ fontFamily: "'JetBrains Mono',monospace" }}>{po.grnNo || '—'}</td>
                <td className="px-4 py-3">{po.status !== 'Received' && po.status !== 'Cancelled' && <Btn t={t} variant="secondary" onClick={() => receivePO(po)} disabled={receivingId === po.id}>{receivingId === po.id ? 'Receiving…' : 'Receive'}</Btn>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {modal && (
        <Modal t={t} title="New Purchase Order" onClose={() => setModal(false)} wide
          footer={<>
            <span className="font-semibold mr-auto">Total: {fmt(total)} {companyInfo.currency}</span>
            <Btn t={t} variant="secondary" onClick={() => setModal(false)}>Cancel</Btn>
            <Btn t={t} variant="primary" onClick={createPO} disabled={submitting}>{submitting ? 'Creating…' : 'Create Order'}</Btn>
          </>}>
          <div className="flex flex-col gap-1.5 text-sm">
            <span style={{ color: t.textMuted }}>Supplier — type a name</span>
            <PartyCombobox t={t} items={suppliers} selectedId={form.supplierId} text={form.supplierText}
              onText={v => setForm(f => ({ ...f, supplierText: v }))} onPick={sp => setForm(f => ({ ...f, supplierId: sp.id, supplierText: sp.name }))}
              onClear={() => setForm(f => ({ ...f, supplierId: null }))} placeholder="Search or type a new supplier" noun="supplier" />
          </div>
          <div className="mt-3 flex flex-col gap-3">
            {form.items.map((line, idx) => (
              <PurchaseLine key={idx} t={t} line={line} products={products} categoryOptions={categoryOptions}
                onChange={(patch) => updateLine(idx, patch)} onRemove={() => removeLine(idx)} canRemove={form.items.length > 1} />
            ))}
          </div>
          <button onClick={addLine} className="text-sm mt-2 flex items-center gap-1" style={{ color: t.steel }}><Plus size={14} /> Add line item</button>
          <div className="mt-3"><TxnDateField t={t} label="Order date" value={poDate} onChange={setPoDate} /></div>
        </Modal>
      )}
    </div>
  );
}

/* ============================== CUSTOMERS ============================== */
function Customers({ t, customers, setCustomers, refetchCustomers, sales, setSales, refetchSales, companyInfo, notify, role, currentUser, logAudit }) {
  const [modal, setModal] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(null);
  const [statementFor, setStatementFor] = useState(null);
  const [dupOpen, setDupOpen] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '', email: '', creditLimit: 0 });
  const isOwner = !!currentUser?.isOwner;
  const canEditStatement = isOwner || role === 'Manager';

  const addCustomer = async () => {
    if (!form.name?.trim()) { notify('Customer name is required.', 'error'); return; }
    try {
      await api.createCustomer(form);
      await refetchCustomers();
      logAudit({ action: `Added customer ${form.name}`, module: 'Customers', before: '-', after: form.name });
      notify(`Customer "${form.name}" added.`);
      setModal(false); setForm({ name: '', phone: '', email: '', creditLimit: 0 });
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const saveEdit = async () => {
    try {
      try {
        await api.updateCustomer(editingCustomer.id, { ...form, expectedUpdatedAt: editingCustomer.updatedAt });
      } catch (err) {
        // Same self-healing retry as products: a stale updated_at (e.g. a payment posted to
        // this customer moments ago) shouldn't force the user to reopen the edit form and retype.
        await resolveConflictAndRetry(err, (current) =>
          api.updateCustomer(editingCustomer.id, { ...form, expectedUpdatedAt: current.updated_at })
        );
      }
      await refetchCustomers();
      logAudit({ action: `Edited customer ${form.name}`, module: 'Customers', before: editingCustomer.name, after: form.name });
      notify(`${form.name} updated.`);
      setEditingCustomer(null);
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const removeCustomer = async (c) => {
    if (c.balance > 0) { notify(`Cannot remove ${c.name} — they still owe ${fmt(c.balance)}. Settle the balance first.`, 'error'); return; }
    try {
      await api.deleteCustomer(c.id);
      await refetchCustomers();
      logAudit({ action: `Removed customer ${c.name}`, module: 'Customers', before: c.name, after: '-' });
      notify(`${c.name} removed.`);
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const [correctingStatus, setCorrectingStatus] = useState(false);
  const setSaleStatus = async (sale, newStatus) => {
    setCorrectingStatus(true);
    try {
      await api.correctSaleStatus(sale.id, newStatus);
      await Promise.all([refetchSales(), refetchCustomers()]);
      logAudit({ action: `Corrected ${sale.invoiceNo} status`, module: 'Customers', before: sale.status, after: newStatus });
      notify(`${sale.invoiceNo} marked as ${newStatus} — customer balance and ledger updated.`);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setCorrectingStatus(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-xl font-semibold" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Customers</h1><p className="text-sm" style={{ color: t.textMuted }}>{customers.length} customers on file</p></div>
        <div className="flex gap-2">
          {(isOwner || role === 'Manager') && <Btn t={t} variant="secondary" icon={Search} onClick={() => setDupOpen(true)}>Check duplicates</Btn>}
          <Btn t={t} variant="primary" icon={Plus} onClick={() => setModal(true)}>Add Customer</Btn>
        </div>
      </div>
      <Card t={t} className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr style={{ borderBottom: `1px solid ${t.border}` }}>{['Customer', 'Phone', 'Credit Limit', 'Balance', 'Status', ''].map(h => <th key={h} className="text-left px-4 py-3 font-medium" style={{ color: t.textFaint, fontSize: 12 }}>{h}</th>)}</tr></thead>
          <tbody>
            {customers.map(c => {
              const over = c.creditLimit > 0 && c.balance > c.creditLimit;
              return (
                <tr key={c.id} style={{ borderBottom: `1px solid ${t.border}` }}>
                  <td className="px-4 py-3 font-medium">{c.name}<div className="text-xs font-normal" style={{ color: t.textFaint }}>{c.email}</div></td>
                  <td className="px-4 py-3">{c.phone}</td>
                  <td className="px-4 py-3">{c.creditLimit > 0 ? fmt(c.creditLimit) : '—'}</td>
                  <td className="px-4 py-3">{fmt(c.balance)}</td>
                  <td className="px-4 py-3"><Badge t={t} tone={over ? 'danger' : c.balance > 0 ? 'warning' : 'success'}>{over ? 'Over limit' : c.balance > 0 ? 'Owing' : 'Clear'}</Badge></td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <Btn t={t} variant="ghost" icon={FileText} onClick={() => setStatementFor(c)}>Statement</Btn>
                      {isOwner && <button title="Edit" onClick={() => { setEditingCustomer(c); setForm({ name: c.name, phone: c.phone, email: c.email, creditLimit: c.creditLimit }); }}><Pencil size={14} style={{ color: t.textFaint }} /></button>}
                      {isOwner && <button title="Remove" onClick={() => removeCustomer(c)}><Trash2 size={14} style={{ color: t.danger }} /></button>}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>

      {(modal || editingCustomer) && (
        <Modal t={t} title={editingCustomer ? `Edit ${editingCustomer.name}` : 'Add Customer'} onClose={() => { setModal(false); setEditingCustomer(null); }}
          footer={<>
            <Btn t={t} variant="secondary" onClick={() => { setModal(false); setEditingCustomer(null); }}>Cancel</Btn>
            <Btn t={t} variant="primary" onClick={editingCustomer ? saveEdit : addCustomer}>{editingCustomer ? 'Save Changes' : 'Add Customer'}</Btn>
          </>}>
          <div className="flex flex-col gap-3">
            <Field t={t} label="Full Name *"><TInput t={t} value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} /></Field>
            <Field t={t} label="Phone"><TInput t={t} value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} /></Field>
            <Field t={t} label="Email"><TInput t={t} value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} /></Field>
            <Field t={t} label="Credit Limit"><TInput t={t} type="number" value={form.creditLimit} onChange={e => setForm(f => ({ ...f, creditLimit: +e.target.value }))} /></Field>
          </div>
        </Modal>
      )}

      {statementFor && (
        <CustomerStatementModal t={t} customer={customers.find(c => c.id === statementFor.id) || statementFor} onClose={() => setStatementFor(null)}
          companyInfo={companyInfo} notify={notify} logAudit={logAudit} role={role} canEditStatement={canEditStatement}
          onChanged={() => Promise.all([refetchSales(), refetchCustomers()])} setSaleStatus={setSaleStatus} correctingStatus={correctingStatus} />
      )}
      {dupOpen && <DuplicatesModal t={t} onClose={() => setDupOpen(false)} />}
    </div>
  );
}

/** Per-invoice view of a customer's account: what was paid, what is still owed, and a way to record each payment. */
function CustomerStatementModal({ t, customer, onClose, companyInfo, notify, logAudit, role, canEditStatement, onChanged, setSaleStatus, correctingStatus }) {
  const [data, setData] = useState(null);
  const [payFor, setPayFor] = useState(null); // an invoice row, or 'account' for "any amount"
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('Cash');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const canReceive = ['Admin', 'Manager', 'Accountant', 'Sales'].includes(role);
  const txn = useContext(TxnCtx);
  const [payDate, setPayDate] = useState('');
  const idem = useIdem();
  const load = () => api.customerStatement(customer.id).then(setData).catch(err => notify(err.message, 'error'));
  useEffect(() => { load(); }, [customer.id, customer.balance]); // eslint-disable-line
  const sales = data?.sales || [];
  const dueOf = (s) => (['Credit', 'Partially Paid'].includes(s.status) ? Math.max(0, Number(s.total) - Number(s.amount_paid || 0)) : 0);
  const openPay = (target) => { setPayFor(target); setAmount(target === 'account' ? String(customer.balance) : String(dueOf(target))); setNote(''); setMethod('Cash'); };
  const submitPay = async () => {
    const amt = Number(amount);
    if (!(amt > 0)) { notify('Enter the amount received.', 'error'); return; }
    setSaving(true);
    try {
      if (payFor === 'account') await api.payCustomer(customer.id, { amount: amt, method, ...txnBody(txn, payDate) }, idem.key());
      else await api.recordSalePayment(payFor.id, { amount: amt, method, note: note || undefined, ...txnBody(txn, payDate) }, idem.key());
      idem.reset(); setPayDate('');
      logAudit({ action: `Recorded payment of ${amt} from ${customer.name}${payFor === 'account' ? '' : ` on ${payFor.invoice_no}`}`, module: 'Customers', before: '-', after: String(amt) });
      notify(`Payment of ${money(amt, companyInfo.currency)} recorded.`);
      setPayFor(null);
      await Promise.all([load(), onChanged()]);
    } catch (err) { notify(err.message, 'error'); }
    finally { setSaving(false); }
  };
  return (
    <Modal t={t} title={`Statement — ${customer.name}`} onClose={onClose} wide>
      <div className="flex flex-wrap justify-between items-center gap-2 text-sm mb-3">
        <span style={{ color: t.textMuted }}>Credit limit: {fmt(customer.creditLimit)}</span>
        <span className="font-semibold">Balance owed: {fmt(customer.balance)} {companyInfo.currency}</span>
        {canReceive && customer.balance > 0 && <Btn t={t} variant="primary" icon={Wallet} onClick={() => openPay('account')}>Receive payment</Btn>}
      </div>
      {payFor && (
        <div className="p-3 mb-3 rounded-md flex flex-col gap-2" style={{ background: t.surfaceAlt, border: `1px solid ${t.accent}` }}>
          <div className="text-sm font-medium">{payFor === 'account' ? 'Payment on account (applied to the oldest unpaid invoices first)' : `Payment for ${payFor.invoice_no} — still owed ${fmt(dueOf(payFor))}`}</div>
          <div className="grid grid-cols-2 gap-2">
            <Field t={t} label="Amount received"><TInput t={t} type="number" inputMode="numeric" autoFocus value={amount} onChange={e => setAmount(e.target.value)} /></Field>
            <Field t={t} label="Method"><TSelect t={t} value={method} onChange={e => setMethod(e.target.value)}><option>Cash</option><option>Mobile Money</option><option>Card</option></TSelect></Field>
          </div>
          <TxnDateField t={t} label="Payment date" value={payDate} onChange={setPayDate} />
          {payFor !== 'account' && <Field t={t} label="Note (optional)"><TInput t={t} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. promised the rest on Friday" /></Field>}
          <div className="flex gap-2 justify-end">
            <Btn t={t} variant="secondary" onClick={() => setPayFor(null)}>Cancel</Btn>
            <Btn t={t} variant="primary" onClick={submitPay} disabled={saving}>{saving ? 'Saving…' : 'Save payment'}</Btn>
          </div>
        </div>
      )}
      {canEditStatement && <p className="text-xs mb-2" style={{ color: t.textFaint }}>As {role}, you can also correct an invoice's status. Quantities and amounts stay locked to protect the stock ledger.</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr style={{ borderBottom: `1px solid ${t.border}` }}>{['Invoice', 'Date', 'Total', 'Paid', 'Still owed', 'Status', ''].map(h => <th key={h} className="text-left px-3 py-2 font-medium" style={{ color: t.textFaint, fontSize: 12 }}>{h}</th>)}</tr></thead>
          <tbody>
            {sales.map(s => (
              <tr key={s.id} style={{ borderBottom: `1px solid ${t.border}` }}>
                <td className="px-3 py-2" style={{ fontFamily: "'JetBrains Mono',monospace" }}>{s.invoice_no}</td>
                <td className="px-3 py-2 text-xs">{String(s.transaction_date || s.created_at).slice(0, 10)}</td>
                <td className="px-3 py-2">{fmt(s.total)}</td>
                <td className="px-3 py-2">{s.status === 'Paid' ? fmt(s.total) : fmt(s.amount_paid)}</td>
                <td className="px-3 py-2" style={{ color: dueOf(s) > 0 ? t.warning : t.textFaint }}>{dueOf(s) > 0 ? fmt(dueOf(s)) : '—'}</td>
                <td className="px-3 py-2"><Badge t={t} tone={s.status === 'Paid' ? 'success' : 'warning'}>{s.status}</Badge></td>
                <td className="px-3 py-2">
                  <div className="flex flex-wrap gap-1.5">
                    {canReceive && dueOf(s) > 0 && <Btn t={t} variant="primary" onClick={() => openPay(s)}>Record payment</Btn>}
                    {canEditStatement && ['Credit', 'Partially Paid'].includes(s.status) && <Btn t={t} variant="secondary" onClick={async () => { await setSaleStatus({ ...s, id: s.id, invoiceNo: s.invoice_no }, 'Paid'); load(); }} disabled={correctingStatus}>Mark fully paid</Btn>}
                    {canEditStatement && s.status === 'Paid' && Number(s.amount_paid) === 0 && <Btn t={t} variant="secondary" onClick={async () => { await setSaleStatus({ ...s, id: s.id, invoiceNo: s.invoice_no }, 'Credit'); load(); }} disabled={correctingStatus}>Mark Credit</Btn>}
                  </div>
                </td>
              </tr>
            ))}
            {data && sales.length === 0 && <tr><td colSpan={7} className="px-3 py-6 text-center text-sm" style={{ color: t.textFaint }}>No transactions yet.</td></tr>}
            {!data && <tr><td colSpan={7} className="px-3 py-6 text-center text-sm" style={{ color: t.textFaint }}>Loading…</td></tr>}
          </tbody>
        </table>
      </div>
      {(data?.payments?.length > 0) && (
        <div className="mt-4">
          <div className="text-xs font-medium mb-1" style={{ color: t.textMuted }}>Payments received</div>
          {data.payments.slice().reverse().map(p => (
            <div key={p.id} className="flex justify-between text-xs py-1" style={{ borderBottom: `1px solid ${t.border}` }}>
              <span>{String(p.transaction_date || p.created_at).slice(0, 10)} · {p.invoice_no} · {p.method}{p.note ? ` · ${p.note}` : ''}</span><b>{fmt(p.amount)}</b>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

/** Read-only list of products (same part number), customers and suppliers (same name) that appear more than once. */
function DuplicatesModal({ t, onClose }) {
  const [d, setD] = useState(null);
  useEffect(() => { api.listDuplicates().then(setD).catch(() => setD({ products: [], customers: [], suppliers: [], error: true })); }, []);
  const group = (rows) => rows.reduce((m, r) => { (m[r.key] = m[r.key] || []).push(r); return m; }, {});
  const none = d && !d.products.length && !d.customers.length && !d.suppliers.length;
  return (
    <Modal t={t} title="Duplicate check" onClose={onClose} wide>
      {!d && <p className="text-sm" style={{ color: t.textFaint }}>Checking…</p>}
      {d?.error && <p className="text-sm" style={{ color: t.danger }}>Could not run the check (your role may not have access).</p>}
      {none && <p className="text-sm" style={{ color: t.success }}>No duplicates found.</p>}
      {d && d.products.length > 0 && <div className="mb-4"><div className="text-sm font-semibold mb-1">Products sharing a part number</div>
        {Object.entries(group(d.products)).map(([k, rows]) => (
          <div key={k} className="p-2 mb-2 rounded-md text-xs" style={{ background: t.surfaceAlt }}>
            {rows.map(r => <div key={r.id}><b>{r.part_number}</b> · {r.name} · {r.sku} · {r.stock_qty} in stock{!r.active && <span style={{ color: t.danger }}> · deactivated</span>}</div>)}
          </div>))}
      </div>}
      {d && d.customers.length > 0 && <div className="mb-4"><div className="text-sm font-semibold mb-1">Customers with the same name</div>
        {Object.entries(group(d.customers)).map(([k, rows]) => (
          <div key={k} className="p-2 mb-2 rounded-md text-xs" style={{ background: t.surfaceAlt }}>
            {rows.map(r => <div key={r.id}><b>{r.name}</b> · {r.customer_code} · {r.phone || 'no phone'} · owes {fmt(r.balance)}{!r.is_active && ' · inactive'}</div>)}
          </div>))}
      </div>}
      {d && d.suppliers.length > 0 && <div className="mb-2"><div className="text-sm font-semibold mb-1">Suppliers with the same name</div>
        {Object.entries(group(d.suppliers)).map(([k, rows]) => (
          <div key={k} className="p-2 mb-2 rounded-md text-xs" style={{ background: t.surfaceAlt }}>
            {rows.map(r => <div key={r.id}><b>{r.name}</b> · {r.supplier_code} · owed {fmt(r.balance)}{!r.is_active && ' · inactive'}</div>)}
          </div>))}
      </div>}
      <p className="text-xs" style={{ color: t.textFaint }}>This list only shows duplicates — nothing is merged or deleted. New duplicates can no longer be created.</p>
    </Modal>
  );
}

/* ============================== SUPPLIERS ============================== */
function Suppliers({ t, suppliers, refetchSuppliers, purchaseOrders, companyInfo, notify, role, currentUser, logAudit }) {
  const [payFor, setPayFor] = useState(null);
  const [amount, setAmount] = useState(0);
  const [modal, setModal] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState(null);
  const [form, setForm] = useState({ name: '', phone: '', email: '' });
  const canManage = !!currentUser?.isOwner || role === 'Manager';
  const txn = useContext(TxnCtx);
  const [payDate, setPayDate] = useState('');
  const idem = useIdem();

  const recordPayment = async () => {
    if (amount <= 0 || amount > payFor.balance) { notify('Enter a valid amount up to the outstanding balance.', 'error'); return; }
    try {
      await api.paySupplier(payFor.id, { amount, ...txnBody(txn, payDate) }, idem.key());
      idem.reset(); setPayDate('');
      await refetchSuppliers();
      logAudit({ action: `Recorded payment of ${amount} to ${payFor.name}`, module: 'Suppliers', before: `Balance: ${payFor.balance}`, after: `Balance: ${payFor.balance - amount}` });
      notify(`Payment of ${money(amount, companyInfo.currency)} recorded for ${payFor.name}.`);
      setPayFor(null); setAmount(0);
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const addSupplier = async () => {
    if (!form.name.trim()) { notify('Supplier name is required.', 'error'); return; }
    try {
      await api.createSupplier(form);
      await refetchSuppliers();
      logAudit({ action: `Added supplier ${form.name}`, module: 'Suppliers', before: '-', after: form.name });
      notify(`${form.name} added.`);
      setModal(false); setForm({ name: '', phone: '', email: '' });
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const saveEdit = async () => {
    try {
      try {
        await api.updateSupplier(editingSupplier.id, { ...form, expectedUpdatedAt: editingSupplier.updatedAt });
      } catch (err) {
        await resolveConflictAndRetry(err, (current) =>
          api.updateSupplier(editingSupplier.id, { ...form, expectedUpdatedAt: current.updated_at })
        );
      }
      await refetchSuppliers();
      logAudit({ action: `Edited supplier ${form.name}`, module: 'Suppliers', before: editingSupplier.name, after: form.name });
      notify(`${form.name} updated.`);
      setEditingSupplier(null);
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const removeSupplier = async (s) => {
    if (s.balance > 0) { notify(`Cannot remove ${s.name} — outstanding balance of ${fmt(s.balance)}. Settle it first.`, 'error'); return; }
    try {
      await api.deleteSupplier(s.id);
      await refetchSuppliers();
      logAudit({ action: `Removed supplier ${s.name}`, module: 'Suppliers', before: s.name, after: '-' });
      notify(`${s.name} removed.`);
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-xl font-semibold" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Suppliers</h1><p className="text-sm" style={{ color: t.textMuted }}>{suppliers.length} active suppliers</p></div>
        {canManage && <Btn t={t} variant="primary" icon={Plus} onClick={() => setModal(true)}>Add Supplier</Btn>}
      </div>
      <Card t={t} className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr style={{ borderBottom: `1px solid ${t.border}` }}>{['Supplier', 'Contact', 'Purchase Orders', 'Balance Owed', ''].map(h => <th key={h} className="text-left px-4 py-3 font-medium" style={{ color: t.textFaint, fontSize: 12 }}>{h}</th>)}</tr></thead>
          <tbody>
            {suppliers.map(s => (
              <tr key={s.id} style={{ borderBottom: `1px solid ${t.border}` }}>
                <td className="px-4 py-3 font-medium">{s.name}</td>
                <td className="px-4 py-3 text-xs">{s.phone}<br />{s.email}</td>
                <td className="px-4 py-3">{purchaseOrders.filter(p => p.supplierId === s.id).length}</td>
                <td className="px-4 py-3"><Badge t={t} tone={s.balance > 0 ? 'warning' : 'success'}>{fmt(s.balance)}</Badge></td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1.5">
                    {s.balance > 0 && <Btn t={t} variant="secondary" onClick={() => { setPayFor(s); setAmount(s.balance); }}>Record Payment</Btn>}
                    {canManage && <button title="Edit" onClick={() => { setEditingSupplier(s); setForm({ name: s.name, phone: s.phone, email: s.email }); }}><Pencil size={14} style={{ color: t.textFaint }} /></button>}
                    {canManage && <button title="Remove" onClick={() => removeSupplier(s)}><Trash2 size={14} style={{ color: t.danger }} /></button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {payFor && (
        <Modal t={t} title={`Record Payment — ${payFor.name}`} onClose={() => setPayFor(null)}
          footer={<>
            <Btn t={t} variant="secondary" onClick={() => setPayFor(null)}>Cancel</Btn>
            <Btn t={t} variant="primary" onClick={recordPayment}>Confirm Payment</Btn>
          </>}>
          <p className="text-sm mb-3" style={{ color: t.textMuted }}>Outstanding balance: {fmt(payFor.balance)} {companyInfo.currency}</p>
          <Field t={t} label="Payment Amount"><TInput t={t} type="number" value={amount} onChange={e => setAmount(+e.target.value)} /></Field>
          <div className="mt-3"><TxnDateField t={t} label="Payment date" value={payDate} onChange={setPayDate} /></div>
        </Modal>
      )}
      {(modal || editingSupplier) && (
        <Modal t={t} title={editingSupplier ? `Edit ${editingSupplier.name}` : 'Add Supplier'} onClose={() => { setModal(false); setEditingSupplier(null); }}
          footer={<>
            <Btn t={t} variant="secondary" onClick={() => { setModal(false); setEditingSupplier(null); }}>Cancel</Btn>
            <Btn t={t} variant="primary" onClick={editingSupplier ? saveEdit : addSupplier}>{editingSupplier ? 'Save Changes' : 'Add Supplier'}</Btn>
          </>}>
          <div className="flex flex-col gap-3">
            <Field t={t} label="Supplier Name *"><TInput t={t} value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} /></Field>
            <Field t={t} label="Phone"><TInput t={t} value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} /></Field>
            <Field t={t} label="Email"><TInput t={t} value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} /></Field>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ============================== RETURNS ============================== */
function ReturnsModule({ t, products, refetchProducts, refetchMovements, sales, customers, refetchCustomers, suppliers, refetchSuppliers, returns, refetchReturns, companyInfo, notify, logAudit }) {
  const [tab, setTab] = useState('customer');
  const [submitting, setSubmitting] = useState(false);
  const txn = useContext(TxnCtx);
  const [retDate, setRetDate] = useState('');
  const idem = useIdem();
  const [form, setForm] = useState({ productId: products[0]?.id, qty: 1, reason: '', condition: 'Resellable', customerId: customers[0]?.id, supplierId: suppliers[0]?.id, custLocation: 'shop', suppLocation: 'warehouse' });

  const submitReturn = async () => {
    if (form.qty <= 0 || !form.reason) { notify('Enter a valid quantity and reason.', 'error'); return; }
    const product = products.find(p => p.id === +form.productId);
    setSubmitting(true);
    try {
      const { return: created } = await api.createReturn({
        type: tab === 'customer' ? 'Customer' : 'Supplier',
        productId: product.id, qty: +form.qty, reason: form.reason, condition: form.condition,
        customerId: tab === 'customer' ? +form.customerId : undefined,
        supplierId: tab === 'supplier' ? +form.supplierId : undefined,
        location: tab === 'customer' ? form.custLocation : form.suppLocation, // where the goods go back to / leave from
        ...txnBody(txn, retDate),
      }, idem.key());
      idem.reset(); setRetDate('');
      await Promise.all([refetchProducts(), refetchReturns(), refetchMovements(), tab === 'customer' ? refetchCustomers() : refetchSuppliers()]);
      logAudit({ action: `Processed ${tab} return ${created.ref_no}`, module: 'Returns', before: '-', after: `Qty: ${form.qty}` });
      notify(`${tab === 'customer' ? 'Customer' : 'Supplier'} return ${created.ref_no} processed.`);
      setForm(f => ({ ...f, qty: 1, reason: '' }));
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div><h1 className="text-xl font-semibold" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Returns</h1><p className="text-sm" style={{ color: t.textMuted }}>Customer and supplier returns with automatic stock & balance adjustment.</p></div>
      <div className="flex gap-2">
        {['customer', 'supplier'].map(k => (
          <button key={k} onClick={() => setTab(k)} className="px-4 py-2 rounded-md text-sm font-medium capitalize" style={{ background: tab === k ? THEMES_ACCENT_SOFT(t) : t.surfaceAlt, color: tab === k ? t.accent : t.textMuted }}>{k} Returns</button>
        ))}
      </div>
      <Card t={t} className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <SearchSelect t={t} label="Product" options={productOptions(products)} value={form.productId} placeholder="Type part number or name…" onChange={v => setForm(f => ({ ...f, productId: v }))} />
          <SearchSelect t={t} label={tab === 'customer' ? 'Customer' : 'Supplier'} placeholder="Type a name…" options={(tab === 'customer' ? customers : suppliers).map(x => ({ id: x.id, label: x.name, sub: x.phone }))}
            value={tab === 'customer' ? form.customerId : form.supplierId} onChange={v => setForm(f => ({ ...f, [tab === 'customer' ? 'customerId' : 'supplierId']: v }))} />
          <Field t={t} label="Quantity"><TInput t={t} type="number" value={form.qty} onChange={e => setForm(f => ({ ...f, qty: +e.target.value }))} /></Field>
          <Field t={t} label="Condition"><TSelect t={t} value={form.condition} onChange={e => setForm(f => ({ ...f, condition: e.target.value }))}><option>Resellable</option><option>Damaged</option></TSelect></Field>
          <Field t={t} label={tab === 'customer' ? 'Resellable goods go back to' : 'Goods are taken from'}>
            <TSelect t={t} value={tab === 'customer' ? form.custLocation : form.suppLocation} onChange={e => setForm(f => ({ ...f, [tab === 'customer' ? 'custLocation' : 'suppLocation']: e.target.value }))}>
              <option value="shop">Shop</option><option value="warehouse">Warehouse</option>
            </TSelect>
          </Field>
        </div>
        <div className="mt-3"><TxnDateField t={t} label="Return date" value={retDate} onChange={setRetDate} /></div>
        <div className="mt-3"><Field t={t} label="Reason"><TInput t={t} value={form.reason} onChange={e => setForm(f => ({ ...f, reason: e.target.value }))} placeholder="e.g. Wrong part ordered, defective unit…" /></Field></div>
        <div className="mt-3 flex justify-end"><Btn t={t} variant="primary" onClick={submitReturn}>Process {tab === 'customer' ? 'Customer' : 'Supplier'} Return</Btn></div>
      </Card>
      <Card t={t} className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr style={{ borderBottom: `1px solid ${t.border}` }}>{['Ref #', 'Type', 'Party', 'Product', 'Qty', 'Condition', 'Reason', 'Date'].map(h => <th key={h} className="text-left px-4 py-3 font-medium" style={{ color: t.textFaint, fontSize: 12 }}>{h}</th>)}</tr></thead>
          <tbody>
            {returns.map(r => (
              <tr key={r.id} style={{ borderBottom: `1px solid ${t.border}` }}>
                <td className="px-4 py-3" style={{ fontFamily: "'JetBrains Mono',monospace" }}>{r.refNo}</td>
                <td className="px-4 py-3"><Badge t={t} tone="steel">{r.type}</Badge></td>
                <td className="px-4 py-3">{r.partyName}</td>
                <td className="px-4 py-3">{r.productName}</td>
                <td className="px-4 py-3">{r.qty}</td>
                <td className="px-4 py-3">{r.condition}</td>
                <td className="px-4 py-3 text-xs">{r.reason}</td>
                <td className="px-4 py-3 text-xs"><DateCell t={t} r={r} /></td>
              </tr>
            ))}
            {returns.length === 0 && <tr><td colSpan={8} className="px-4 py-8 text-center text-sm" style={{ color: t.textFaint }}>No returns processed yet.</td></tr>}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
function THEMES_ACCENT_SOFT(t) { return t.accentSoft; }

/* ============================== REPORTS ============================== */
function Reports({ t, products, sales, purchaseOrders, customers, suppliers, movements, returns, companyInfo, notify }) {
  const [active, setActive] = useState('inventory');
  const reportList = [
    { id: 'inventory', label: 'Inventory Valuation', icon: Package },
    { id: 'movement', label: 'Stock Movement', icon: History },
    { id: 'lowstock', label: 'Low Stock', icon: AlertTriangle },
    { id: 'sales', label: 'Sales Report', icon: ShoppingCart },
    { id: 'profit', label: 'Profit & Loss', icon: Wallet },
    { id: 'purchases', label: 'Purchases', icon: Truck },
    { id: 'customers', label: 'Customer Balances', icon: Users },
    { id: 'suppliers', label: 'Supplier Balances', icon: Building2 },
    { id: 'returns', label: 'Returns Report', icon: RotateCcw },
    { id: 'movers', label: 'Fast/Slow Movers', icon: TrendingDown },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div><h1 className="text-xl font-semibold" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Reports</h1><p className="text-sm" style={{ color: t.textMuted }}>All figures calculated live from current inventory, sales and purchase data.</p></div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {reportList.map(r => {
          const Icon = r.icon; const isActive = active === r.id;
          return (
            <button key={r.id} onClick={() => setActive(r.id)} className="p-3 rounded-lg text-left flex flex-col gap-2" style={{ background: isActive ? t.accentSoft : t.surface, border: `1px solid ${isActive ? t.accent : t.border}` }}>
              <Icon size={16} style={{ color: isActive ? t.accent : t.textMuted }} />
              <span className="text-xs font-medium" style={{ color: isActive ? t.accent : t.text }}>{r.label}</span>
            </button>
          );
        })}
      </div>

      <Card t={t} className="p-4">
        {active === 'inventory' && (
          <ReportTable t={t} notify={notify} title="Inventory Valuation"
            head={['SKU', 'Name', 'Category', 'Stock', 'Cost Price', 'Value']}
            rows={products.map(p => [p.sku, p.name, p.category, p.stockQty, fmt(p.costPrice), fmt(p.stockQty * p.costPrice)])}
            footer={`Total Inventory Value: ${money(products.reduce((s, p) => s + p.stockQty * p.costPrice, 0), companyInfo.currency)}`} />
        )}
        {active === 'movement' && (
          <ReportTable t={t} notify={notify} title="Stock Movement Ledger"
            head={['Date', 'Product', 'Type', 'Qty Change', 'Balance After', 'Reference']}
            rows={movements.slice(0, 40).map(m => [m.date, products.find(p => p.id === m.productId)?.name, m.type, m.qtyChange, m.balanceAfter, m.reference])} />
        )}
        {active === 'lowstock' && (
          <ReportTable t={t} notify={notify} title="Low Stock Report"
            head={['SKU', 'Name', 'Stock', 'Reorder Level', 'Location']}
            rows={products.filter(p => p.stockQty <= p.reorderLevel).map(p => [p.sku, p.name, p.stockQty, p.reorderLevel, [p.rack, p.shelfBin].filter(Boolean).join(' - ') || '—'])} />
        )}
        {active === 'sales' && (
          <ReportTable t={t} notify={notify} title="Sales Report"
            head={['Invoice', 'Date', 'Customer', 'Total', 'Status']}
            rows={sales.map(s => [s.invoiceNo, s.date, s.customerName, fmt(s.total), s.status])}
            footer={`Total Revenue: ${money(sales.reduce((s, x) => s + x.total, 0), companyInfo.currency)}`} />
        )}
        {active === 'profit' && (
          <ReportTable t={t} notify={notify} title="Profit & Loss"
            head={['Invoice', 'Revenue', 'COGS', 'Gross Profit']}
            rows={sales.map(s => { const cogs = s.items.reduce((a, i) => a + (i.cost || 0) * i.qty, 0); return [s.invoiceNo, fmt(s.total), fmt(cogs), fmt(s.total - cogs)]; })}
            footer={`Gross Profit: ${money(sales.reduce((s, x) => s + (x.total - x.items.reduce((a, i) => a + (i.cost || 0) * i.qty, 0)), 0), companyInfo.currency)}`} />
        )}
        {active === 'purchases' && (
          <ReportTable t={t} notify={notify} title="Purchases Report"
            head={['PO #', 'Supplier', 'Date', 'Total', 'Status']}
            rows={purchaseOrders.map(p => [p.poNo, p.supplierName, (p.createdAt || '').slice(0, 10), fmt(p.total), p.status])} />
        )}
        {active === 'customers' && (
          <ReportTable t={t} notify={notify} title="Customer Balances"
            head={['Customer', 'Credit Limit', 'Balance']}
            rows={customers.map(c => [c.name, c.creditLimit ? fmt(c.creditLimit) : '—', fmt(c.balance)])}
            footer={`Total Receivables: ${money(customers.reduce((s, c) => s + c.balance, 0), companyInfo.currency)}`} />
        )}
        {active === 'suppliers' && (
          <ReportTable t={t} notify={notify} title="Supplier Balances"
            head={['Supplier', 'Balance Owed']}
            rows={suppliers.map(s => [s.name, fmt(s.balance)])}
            footer={`Total Payables: ${money(suppliers.reduce((s, x) => s + x.balance, 0), companyInfo.currency)}`} />
        )}
        {active === 'returns' && (
          <ReportTable t={t} notify={notify} title="Returns Report"
            head={['Ref #', 'Type', 'Product', 'Qty', 'Party', 'Condition', 'Reason', 'Date']}
            rows={returns.map(r => [r.refNo, r.type, r.productName, r.qty, r.partyName, r.condition, r.reason, r.date])}
            footer={`Total Returns: ${returns.length} (${returns.filter(r => r.type === 'Customer').length} customer, ${returns.filter(r => r.type === 'Supplier').length} supplier)`} />
        )}
        {active === 'movers' && (
          <ReportTable t={t} notify={notify} title="Fast / Slow Moving Products (by stock turnover proxy)"
            head={['Name', 'Stock', 'Reorder Level', 'Movement']}
            rows={products.map(p => [p.name, p.stockQty, p.reorderLevel, p.stockQty <= p.reorderLevel ? 'Fast-moving (reorder soon)' : 'Normal'])} />
        )}
      </Card>
    </div>
  );
}

function ReportTable({ t, title, head, rows, footer, notify }) {
  const [busy, setBusy] = useState(false);
  const exportCSV = async () => { setBusy(true); await exportTablePdf({ title, head, rows, footer }, notify); setBusy(false); };
  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-semibold text-sm" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>{title}</h3>
        <Btn t={t} variant="secondary" icon={Download} onClick={exportCSV} disabled={rows.length === 0 || busy}>{busy ? 'Preparing…' : 'Export PDF'}</Btn>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr style={{ borderBottom: `1px solid ${t.border}` }}>{head.map(h => <th key={h} className="text-left px-3 py-2 font-medium" style={{ color: t.textFaint, fontSize: 12 }}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((r, i) => <tr key={i} style={{ borderBottom: `1px solid ${t.border}` }}>{r.map((c, j) => <td key={j} className="px-3 py-2">{c}</td>)}</tr>)}
            {rows.length === 0 && <tr><td colSpan={head.length} className="px-3 py-6 text-center text-sm" style={{ color: t.textFaint }}>No data to display.</td></tr>}
          </tbody>
        </table>
      </div>
      {footer && <div className="text-right text-sm font-semibold mt-3 pt-3" style={{ borderTop: `1px solid ${t.border}` }}>{footer}</div>}
    </div>
  );
}

/* ============================== USERS & SECURITY ============================== */
function UsersSecurity({ t, users, refetchUsers, permissions, setPermissions, auditLog, setAuditLog, refetchAuditLog, currentUser, notify, logAudit, setConfirm }) {
  const roles = Object.keys(permissions);
  const isOwner = !!currentUser?.isOwner;
  const [clearingAudit, setClearingAudit] = useState(false);

  const clearAuditLog = async () => {
    setClearingAudit(true);
    try {
      await api.clearAuditLog();
      await refetchAuditLog();
      notify('Audit log cleared.');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setClearingAudit(false);
    }
  };
  const confirmClearAuditLog = () => setConfirm({
    title: 'Clear audit log',
    message: 'This permanently deletes every existing audit log entry from the database — not just from this screen. This cannot be undone. One new entry recording this clear (and who did it) will remain.',
    confirmLabel: 'Clear Permanently',
    onConfirm: clearAuditLog,
  });
  const [editingUser, setEditingUser] = useState(null); // null = closed, 'new' = create, or a user object = edit
  const [savingUser, setSavingUser] = useState(false);
  const VALID_ROLES = ['Admin', 'Manager', 'Sales', 'Inventory', 'Accountant', 'Warehouse'];

  const [savingPermission, setSavingPermission] = useState('');
  useEffect(() => {
    if (!isOwner) return;
    api.getRolePermissions().then(data => setPermissions(data.permissions)).catch(err => notify(`Could not load saved permissions: ${err.message}`, 'error'));
  }, [isOwner]);

  const togglePermission = async (r, moduleId) => {
    if (!isOwner || savingPermission) return;
    const before = permissions;
    const has = before[r]?.includes(moduleId);
    const modules = has ? before[r].filter(m => m !== moduleId) : [...(before[r] || []), moduleId];
    const updated = { ...before, [r]: modules };
    setSavingPermission(`${r}:${moduleId}`);
    setPermissions(updated);
    try {
      await api.updateRolePermissions(r, modules);
      notify(`${r}: ${moduleId} access ${has ? 'revoked' : 'granted'} and saved.`);
    } catch (err) {
      setPermissions(before);
      notify(`Permission change was not saved: ${err.message}`, 'error');
    } finally { setSavingPermission(''); }
  };

  const toggleBackdate = async (u) => {
    try {
      await api.setUserBackdate(u.id, !u.canBackdate);
      await refetchUsers();
      notify(`${u.name} ${u.canBackdate ? 'can no longer' : 'can now'} enter backdated transactions.`);
    } catch (err) { notify(err.message, 'error'); }
  };

  const toggleStatus = async (u) => {
    if (!isOwner) return;
    if (u.isOwner) { notify('The owner account cannot be deactivated.', 'error'); return; }
    const newStatus = u.status === 'Active' ? 'Inactive' : 'Active';
    try {
      await api.setUserStatus(u.id, newStatus);
      await refetchUsers();
      logAudit({ action: `Set ${u.name} to ${newStatus}`, module: 'Users & Security', before: u.status, after: newStatus });
      notify(`${u.name} is now ${newStatus}.`);
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const saveUser = async (form) => {
    if (!form.name.trim() || !form.email.trim() || (!form.id && !form.password.trim())) {
      notify(form.id ? 'Name and email are required.' : 'Name, email and password are all required.', 'error'); return;
    }
    setSavingUser(true);
    try {
      if (form.id) {
        const old = users.find(u => u.id === form.id);
        await api.updateUser(form.id, { name: form.name, email: form.email, role: form.role, password: form.password || undefined });
        await refetchUsers();
        logAudit({ action: `Edited user ${form.name}`, module: 'Users & Security', before: `Role: ${old.role}`, after: `Role: ${form.role}` });
        notify(`${form.name} updated.`);
      } else {
        await api.createUser({ name: form.name, email: form.email, password: form.password, role: form.role });
        await refetchUsers();
        logAudit({ action: `Created user ${form.name} (${form.role})`, module: 'Users & Security', before: '-', after: form.role });
        notify(`${form.name} added.`);
      }
      setEditingUser(null);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSavingUser(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Users & Security</h1>
          <p className="text-sm" style={{ color: t.textMuted }}>Role-based access control and a full audit trail of sensitive actions.</p>
        </div>
        {isOwner ? <Btn t={t} variant="primary" icon={Plus} onClick={() => setEditingUser('new')}>Add User</Btn>
          : <Badge t={t} tone="muted">Only the owner can edit users and permissions</Badge>}
      </div>

      <Card t={t} className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr style={{ borderBottom: `1px solid ${t.border}` }}>{['Name', 'Email', 'Role', 'Status', 'Backdating', 'Last Login', ''].map(h => <th key={h} className="text-left px-4 py-3 font-medium" style={{ color: t.textFaint, fontSize: 12 }}>{h}</th>)}</tr></thead>
          <tbody>
            {users.map(u => (
              <tr key={u.id} style={{ borderBottom: `1px solid ${t.border}` }}>
                <td className="px-4 py-3 font-medium">{u.name} {u.isOwner && <Badge t={t} tone="accent">Owner</Badge>}</td>
                <td className="px-4 py-3 text-xs">{u.email}</td>
                <td className="px-4 py-3"><Badge t={t} tone="steel">{u.role}</Badge></td>
                <td className="px-4 py-3">
                  {isOwner && !u.isOwner
                    ? <button onClick={() => toggleStatus(u)}><Badge t={t} tone={u.status === 'Active' ? 'success' : 'muted'}>{u.status}</Badge></button>
                    : <Badge t={t} tone={u.status === 'Active' ? 'success' : 'muted'}>{u.status}</Badge>}
                </td>
                <td className="px-4 py-3 text-xs">
                  {u.isOwner ? <Badge t={t} tone="muted">Always</Badge>
                    : currentUser?.role === 'Admin'
                      ? <label className="flex items-center gap-1.5 cursor-pointer" title="Allow this person to enter transactions dated before today. Every backdated entry is recorded in the audit trail."><input type="checkbox" checked={!!u.canBackdate} onChange={() => toggleBackdate(u)} />{u.canBackdate ? 'Allowed' : 'Not allowed'}</label>
                      : <Badge t={t} tone={u.canBackdate ? 'warning' : 'muted'}>{u.canBackdate ? 'Allowed' : 'No'}</Badge>}
                </td>
                <td className="px-4 py-3 text-xs">{u.lastLogin}</td>
                <td className="px-4 py-3">{isOwner && <button onClick={() => setEditingUser(u)}><Pencil size={14} style={{ color: t.textFaint }} /></button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card t={t} className="p-4 overflow-x-auto">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-semibold text-sm" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Permission Matrix</h3>
          {isOwner && <span className="text-xs" style={{ color: t.textFaint }}>Click a cell to toggle access</span>}
        </div>
        <table className="text-sm min-w-full">
          <thead><tr><th className="text-left px-3 py-2" style={{ color: t.textFaint, fontSize: 12 }}>Module</th>{roles.map(r => <th key={r} className="px-3 py-2 text-center" style={{ color: t.textFaint, fontSize: 12 }}>{r}</th>)}</tr></thead>
          <tbody>
            {NAV_ITEMS.map(n => (
              <tr key={n.id} style={{ borderTop: `1px solid ${t.border}` }}>
                <td className="px-3 py-2">{n.label}</td>
                {roles.map(r => {
                  const has = (permissions[r] || []).includes(n.id);
                  return (
                    <td key={r} className="px-3 py-2 text-center">
                      <button disabled={!isOwner || !!savingPermission} onClick={() => togglePermission(r, n.id)} style={{ cursor: isOwner ? 'pointer' : 'default' }}>
                        {has ? <CheckCircle2 size={15} style={{ color: t.success, margin: '0 auto' }} /> : <span style={{ color: t.textFaint }}>—</span>}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card t={t} className="p-4 overflow-x-auto">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-semibold text-sm" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Audit Log</h3>
          {isOwner && <Btn t={t} variant="danger" onClick={confirmClearAuditLog} disabled={clearingAudit}>{clearingAudit ? 'Clearing…' : 'Clear Audit Log'}</Btn>}
        </div>
        <table className="w-full text-sm">
          <thead><tr style={{ borderBottom: `1px solid ${t.border}` }}>{['Date/Time', 'User', 'Role', 'Action', 'Module', 'Before', 'After'].map(h => <th key={h} className="text-left px-3 py-2 font-medium" style={{ color: t.textFaint, fontSize: 12 }}>{h}</th>)}</tr></thead>
          <tbody>
            {auditLog.map(a => (
              <tr key={a.id} style={{ borderBottom: `1px solid ${t.border}` }}>
                <td className="px-3 py-2 text-xs">{a.date}</td>
                <td className="px-3 py-2">{a.user}</td>
                <td className="px-3 py-2"><Badge t={t} tone="steel">{a.role}</Badge></td>
                <td className="px-3 py-2">{a.action}</td>
                <td className="px-3 py-2 text-xs">{a.module}</td>
                <td className="px-3 py-2 text-xs" style={{ color: t.textFaint }}>{a.before}</td>
                <td className="px-3 py-2 text-xs">{a.after}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {editingUser && (
        <UserEditModal t={t} user={editingUser === 'new' ? null : editingUser} onClose={() => setEditingUser(null)} onSave={saveUser} validRoles={VALID_ROLES} saving={savingUser} />
      )}
    </div>
  );
}

function UserEditModal({ t, user, onClose, onSave, validRoles, saving }) {
  const [form, setForm] = useState(user
    ? { id: user.id, name: user.name, email: user.email, password: '', role: user.role, status: user.status }
    : { name: '', email: '', password: '', role: 'Sales', status: 'Active' });
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  return (
    <Modal t={t} title={user ? `Edit ${user.name}` : 'Add User'} onClose={onClose}
      footer={<>
        <Btn t={t} variant="secondary" onClick={onClose}>Cancel</Btn>
        <Btn t={t} variant="primary" onClick={() => onSave(form)} disabled={saving}>{saving ? 'Saving…' : (user ? 'Save Changes' : 'Add User')}</Btn>
      </>}>
      <div className="flex flex-col gap-3">
        <Field t={t} label="Full Name *"><TInput t={t} value={form.name} onChange={e => set('name', e.target.value)} /></Field>
        <Field t={t} label="Email *"><TInput t={t} type="email" value={form.email} onChange={e => set('email', e.target.value)} /></Field>
        <Field t={t} label={user ? 'Password' : 'Password *'}><TInput t={t} value={form.password} onChange={e => set('password', e.target.value)} placeholder={user ? 'Leave blank to keep the current password' : ''} /></Field>
        <Field t={t} label="Role"><TSelect t={t} value={form.role} onChange={e => set('role', e.target.value)}>{validRoles.map(r => <option key={r}>{r}</option>)}</TSelect></Field>
        <Field t={t} label="Status"><TSelect t={t} value={form.status} onChange={e => set('status', e.target.value)}><option>Active</option><option>Inactive</option></TSelect></Field>
      </div>
    </Modal>
  );
}

/* ============================== SETTINGS ============================== */
function PeriodLockCard({ t, notify }) {
  const ctx = useContext(TxnCtx);
  const [value, setValue] = useState(ctx.closedThrough || '');
  const [saving, setSaving] = useState(false);
  useEffect(() => setValue(ctx.closedThrough || ''), [ctx.closedThrough]);
  const save = async (v) => {
    setSaving(true);
    try { await api.setPeriodLock(v || null); await ctx.refresh(); notify(v ? `Books are now closed up to ${v}. Nothing can be dated on or before that day.` : 'All periods are open again.'); }
    catch (err) { notify(err.message, 'error'); }
    finally { setSaving(false); }
  };
  return (
    <Card t={t} className="p-5 flex flex-col gap-3">
      <div>
        <h3 className="font-semibold text-sm" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Closed accounting period</h3>
        <p className="text-xs mt-1" style={{ color: t.textFaint }}>After you close your books for a period (for example once a month has been reported), nobody — including you — can record anything dated on or before the closing day. This does not change any existing record.</p>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium" style={{ color: t.textMuted }}>Books closed up to (and including)</label>
          <input type="date" value={value} max={bizToday()} onChange={e => setValue(e.target.value)} className="px-3 py-2 rounded-md text-sm outline-none" style={{ background: t.surfaceAlt, border: `1px solid ${t.border}`, color: t.text }} />
        </div>
        <Btn t={t} variant="primary" disabled={saving || !value || value === (ctx.closedThrough || '')} onClick={() => save(value)}>Save</Btn>
        {ctx.closedThrough && <Btn t={t} variant="secondary" disabled={saving} onClick={() => save(null)}>Re-open all periods</Btn>}
      </div>
      <div className="text-xs" style={{ color: t.textMuted }}>{ctx.closedThrough ? `Currently closed through ${ctx.closedThrough}.` : 'No period is closed at the moment.'}</div>
    </Card>
  );
}

function SettingsPage({ t, companyInfo, setCompanyInfo, notify, role, logout, setConfirm, currentUser }) {
  const [form, setForm] = useState(companyInfo);
  const [saving, setSaving] = useState(false);
  const [clearing, setClearing] = useState(false);
  const canEdit = role === 'Admin';
  const isOwner = !!currentUser?.isOwner;
  useEffect(() => setForm(companyInfo), [companyInfo]); // keep the form in sync once the real fetch resolves
  const save = async () => {
    setSaving(true);
    try {
      const data = await api.updateSettings(settingsToApi(form));
      const updated = settingsFromApi(data.settings);
      setCompanyInfo(updated);
      setForm(updated);
      notify('Settings saved.');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  /**
   * This app doesn't use cookies at all — the login session lives in localStorage as a
   * token, not a cookie, so there's no "allow cookies" toggle that would do anything real.
   * What's genuinely useful for troubleshooting stale data or a misbehaving install is a
   * real reset: clear the PWA's offline cache, force the service worker to re-fetch a fresh
   * copy of the app on next load, and sign out cleanly. Real business data is never touched
   * by this — it all lives in Postgres, not the browser.
   */
  const clearCacheAndSignOut = async () => {
    setClearing(true);
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
    } catch { /* best effort — still sign out even if cache APIs aren't available */ }
    logout();
  };

  const confirmClearCache = () => setConfirm({
    title: 'Clear cache & sign out',
    message: "This clears the app's local offline cache on this device and signs you out. Your products, sales, customers and every other record are unaffected — they live in the database, not on this device.",
    confirmLabel: 'Clear & Sign Out',
    onConfirm: clearCacheAndSignOut,
  });

  const [signingOutAll, setSigningOutAll] = useState(false);
  const confirmLogoutAll = () => setConfirm({
    title: 'Sign out of all devices',
    message: 'This immediately ends every active login session for your account — this device, your phone, any other browser you left signed in. Genuinely useful if a device was lost or you suspect someone else has access. You will need to log in again here too.',
    confirmLabel: 'Sign Out Everywhere',
    onConfirm: async () => {
      setSigningOutAll(true);
      try {
        await api.logoutAllDevices();
      } catch { /* revoke on the server may have failed, but we still clear this device below */ }
      logout();
    },
  });

  // ---- Backups (owner-only): daily automatic snapshots kept ~30 days, plus manual backups
  // on demand. Restore is destructive — it replaces every business record with the snapshot's
  // — so it requires typing a confirmation phrase, not just a click, and the server always
  // takes a safety snapshot of the current state first.
  const [backups, setBackups] = useState([]);
  const [backupsLoading, setBackupsLoading] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [downloadingId, setDownloadingId] = useState(null);
  const [restoreTarget, setRestoreTarget] = useState(null);
  const [restoreText, setRestoreText] = useState('');
  const [restoring, setRestoring] = useState(false);

  const refetchBackups = async () => {
    if (!isOwner) return;
    setBackupsLoading(true);
    try {
      const data = await api.listBackups();
      setBackups(data.backups || []);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBackupsLoading(false);
    }
  };
  useEffect(() => { refetchBackups(); }, [isOwner]);

  const runBackupNow = async () => {
    setBackingUp(true);
    try {
      await api.createBackup();
      notify('Backup created.');
      await refetchBackups();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBackingUp(false);
    }
  };

  const downloadOne = async (b) => {
    setDownloadingId(b.id);
    try {
      await api.downloadBackup(b.id, `roplant-backup-${(b.created_at || '').slice(0, 10)}-${b.id}.json`);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setDownloadingId(null);
    }
  };

  const runRestore = async () => {
    if (!restoreTarget) return;
    setRestoring(true);
    try {
      await api.restoreBackup(restoreTarget.id);
      notify(`Restored to "${restoreTarget.label}". A safety backup of the previous data was created automatically.`);
      setRestoreTarget(null);
      setRestoreText('');
      await refetchBackups();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setRestoring(false);
    }
  };

  // ---- Production reset (owner-only): wipes every business record back to empty so this
  // installation can be handed to a brand-new company. Only does anything at all when the
  // server's own ALLOW_PRODUCTION_RESET environment variable is switched on — see
  // reset.routes.js. On Roplant's own deployment that variable is never set, so this section
  // below always shows the feature as unavailable rather than letting anyone attempt it.
  const [resetStatus, setResetStatus] = useState(null);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    if (!isOwner) return;
    api.getResetStatus().then(setResetStatus).catch(() => {});
  }, [isOwner]);

  const runProductionReset = async () => {
    if (!resetStatus || resetConfirmText !== resetStatus.confirmPhrase) return;
    setResetting(true);
    try {
      await api.runProductionReset(resetConfirmText);
      notify('Production reset complete. A safety backup of the previous data was created automatically.');
      setResetModalOpen(false);
      setResetConfirmText('');
      await refetchBackups();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="flex flex-col gap-4 max-w-2xl">
      <div><h1 className="text-xl font-semibold" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Settings</h1><p className="text-sm" style={{ color: t.textMuted }}>Company information, tax, currency and document numbering.</p></div>
      {!canEdit && (
        <div className="text-xs p-3 rounded-md" style={{ background: t.warningSoft, color: t.warning }}>
          Only the Admin can edit company settings. You can view the current configuration below.
        </div>
      )}
      <Card t={t} className="p-5 flex flex-col gap-4">
        <div className="flex items-center gap-4 p-3 rounded-md" style={{ background: t.surfaceAlt }}>
          {form.logo
            ? <img src={form.logo} alt="Company logo" className="rounded-lg object-contain" style={{ width: 80, height: 80, background: '#fff' }} />
            : <div className="rounded-lg flex items-center justify-center" style={{ width: 80, height: 80, background: t.accentSoft, color: t.accent, fontWeight: 700, fontFamily: "'Space Grotesk',sans-serif" }}>LOGO</div>}
          <div className="flex-1 flex flex-col gap-2 min-w-[200px]">
            <div className="text-sm font-medium" style={{ color: t.text }}>Company Logo <span className="font-normal" style={{ color: t.textFaint }}>(optional)</span></div>
            {canEdit ? (
              <>
                <div className="flex items-center gap-2 flex-wrap">
                  <label className="px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer" style={{ background: t.accent, color: '#fff' }}>
                    Upload from device
                    <input type="file" accept="image/*" className="hidden" onChange={e => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => set('logo', reader.result);
                      reader.readAsDataURL(file);
                    }} />
                  </label>
                  {form.logo && <button type="button" onClick={() => set('logo', '')} className="text-xs underline" style={{ color: t.textFaint }}>Clear</button>}
                </div>
                <p className="text-xs" style={{ color: t.textFaint }}>Shown on printed quotations and invoices. Leave blank to use the company name as plain text instead.</p>
              </>
            ) : (
              <p className="text-xs" style={{ color: t.textFaint }}>{form.logo ? 'A logo is set.' : 'No logo uploaded yet.'}</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field t={t} label="Company Name"><TInput t={t} disabled={!canEdit} value={form.name} onChange={e => set('name', e.target.value)} /></Field>
          <Field t={t} label="Currency"><TSelect t={t} disabled={!canEdit} value={form.currency} onChange={e => set('currency', e.target.value)}><option>UGX</option><option>USD</option><option>KES</option><option>TZS</option></TSelect></Field>
          <Field t={t} label="Phone (primary)"><TInput t={t} disabled={!canEdit} value={form.phone} onChange={e => set('phone', e.target.value)} /></Field>
          <Field t={t} label="Phone (secondary)"><TInput t={t} disabled={!canEdit} value={form.phone2} onChange={e => set('phone2', e.target.value)} /></Field>
          <Field t={t} label="Email"><TInput t={t} disabled={!canEdit} value={form.email} onChange={e => set('email', e.target.value)} /></Field>
          <Field t={t} label="Tax Rate (%)"><TInput t={t} type="number" disabled={!canEdit} value={form.taxRate} onChange={e => set('taxRate', +e.target.value)} /></Field>
          <Field t={t} label="P.O. Box"><TInput t={t} disabled={!canEdit} value={form.poBox} onChange={e => set('poBox', e.target.value)} /></Field>
          <Field t={t} label="City / Country"><TInput t={t} disabled={!canEdit} value={form.cityCountry} onChange={e => set('cityCountry', e.target.value)} /></Field>
          <Field t={t} label="Invoice Prefix"><TInput t={t} disabled={!canEdit} value={form.invoicePrefix} onChange={e => set('invoicePrefix', e.target.value)} /></Field>
        </div>
        <Field t={t} label="Tagline (shown under company name on printed documents)"><TInput t={t} disabled={!canEdit} value={form.tagline} onChange={e => set('tagline', e.target.value)} /></Field>
        <Field t={t} label="Shop / Office Location"><TInput t={t} disabled={!canEdit} value={form.shopLocation} onChange={e => set('shopLocation', e.target.value)} /></Field>
        <Field t={t} label="Address (general use)"><TInput t={t} disabled={!canEdit} value={form.address} onChange={e => set('address', e.target.value)} /></Field>
        <Field t={t} label="Document Footer (e.g. payment terms)"><TInput t={t} disabled={!canEdit} value={form.receiptFooter} onChange={e => set('receiptFooter', e.target.value)} /></Field>
        {canEdit && <div className="flex justify-end"><Btn t={t} variant="primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save Settings'}</Btn></div>}
      </Card>

      <Card t={t} className="p-5 flex flex-col gap-3">
        <div>
          <h3 className="font-semibold text-sm" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Data & Storage</h3>
          <p className="text-xs mt-1" style={{ color: t.textFaint }}>
            This app doesn't use cookies — signing in stores a token on this device instead, so there's no "allow cookies" setting that would do anything. If the app is showing something stale or acting oddly on a particular device, clearing its local cache below forces a completely fresh copy on next load.
          </p>
        </div>
        <div className="flex items-center justify-between p-3 rounded-md" style={{ background: t.surfaceAlt }}>
          <div>
            <div className="text-sm font-medium">Clear cache & sign out</div>
            <div className="text-xs" style={{ color: t.textFaint }}>Only affects this device. Your products, sales, and every business record stay exactly as they are — they live in the database, not the browser.</div>
          </div>
          <Btn t={t} variant="danger" onClick={confirmClearCache} disabled={clearing}>{clearing ? 'Clearing…' : 'Clear Cache'}</Btn>
        </div>
        <div className="flex items-center justify-between p-3 rounded-md" style={{ background: t.surfaceAlt }}>
          <div>
            <div className="text-sm font-medium">Sign out of all devices</div>
            <div className="text-xs" style={{ color: t.textFaint }}>Ends every active login for your account everywhere — a real security action, not just a local reset. Use this if a device was lost or shared.</div>
          </div>
          <Btn t={t} variant="danger" onClick={confirmLogoutAll} disabled={signingOutAll}>{signingOutAll ? 'Signing out…' : 'Sign Out Everywhere'}</Btn>
        </div>
      </Card>

      {isOwner && <PeriodLockCard t={t} notify={notify} />}

      {isOwner && (
        <Card t={t} className="p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h3 className="font-semibold text-sm" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Backup & Recovery</h3>
              <p className="text-xs mt-1" style={{ color: t.textFaint }}>
                A full snapshot of every product, customer, sale, purchase and other business record is taken automatically once a day and kept for about 30 days. Only you, as the owner, can download or restore one.
              </p>
            </div>
            <Btn t={t} variant="primary" onClick={runBackupNow} disabled={backingUp}>{backingUp ? 'Backing up…' : 'Back Up Now'}</Btn>
          </div>

          {backupsLoading ? (
            <p className="text-xs" style={{ color: t.textFaint }}>Loading backups…</p>
          ) : backups.length === 0 ? (
            <p className="text-xs" style={{ color: t.textFaint }}>No backups yet — the first daily backup is taken shortly after the server starts.</p>
          ) : (
            <div className="flex flex-col gap-2">
              {backups.map(b => (
                <div key={b.id} className="flex items-center justify-between p-3 rounded-md flex-wrap gap-2" style={{ background: t.surfaceAlt }}>
                  <div>
                    <div className="text-sm font-medium flex items-center gap-2">
                      {b.label}
                      <Badge t={t} tone={b.kind === 'daily' ? 'steel' : b.kind === 'manual' ? 'accent' : 'warning'}>{b.kind === 'pre_restore_safety' ? 'safety' : b.kind}</Badge>
                    </div>
                    <div className="text-xs" style={{ color: t.textFaint }}>
                      {(b.created_at || '').replace('T', ' ').slice(0, 16)} · {Object.values(b.row_counts || {}).reduce((s, n) => s + n, 0)} total records
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Btn t={t} variant="secondary" onClick={() => downloadOne(b)} disabled={downloadingId === b.id}>
                      {downloadingId === b.id ? 'Downloading…' : 'Download'}
                    </Btn>
                    <Btn t={t} variant="danger" onClick={() => { setRestoreTarget(b); setRestoreText(''); }}>Restore</Btn>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {isOwner && resetStatus && (
        <Card t={t} className="p-5 flex flex-col gap-3" style={{ borderColor: resetStatus.enabled ? t.danger : t.border }}>
          <div>
            <h3 className="font-semibold text-sm" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Production Reset</h3>
            <p className="text-xs mt-1" style={{ color: t.textFaint }}>
              Permanently erases every product, customer, supplier, sale, purchase, return, quotation, stocktake and journal entry — for handing this installation to a completely new business. Your login, company settings and the backup archive are never touched.
            </p>
          </div>
          {resetStatus.enabled ? (
            <div className="flex items-center justify-between p-3 rounded-md flex-wrap gap-2" style={{ background: t.dangerSoft || t.surfaceAlt }}>
              <div className="text-xs" style={{ color: t.danger }}>This is switched on for this deployment and cannot be undone by anything except the safety backup taken right before it runs.</div>
              <Btn t={t} variant="danger" onClick={() => { setResetModalOpen(true); setResetConfirmText(''); }}>Reset to Empty</Btn>
            </div>
          ) : (
            <div className="text-xs p-3 rounded-md" style={{ background: t.surfaceAlt, color: t.textFaint }}>
              Not available on this deployment — an administrator would need to switch it on in the server's own environment configuration first. This is intentional: it keeps a real, in-use system like this one from ever being reset by mistake.
            </div>
          )}
        </Card>
      )}

      {resetModalOpen && resetStatus && (
        <Modal t={t} title="Production reset" onClose={() => { setResetModalOpen(false); setResetConfirmText(''); }}
          footer={<>
            <Btn t={t} variant="secondary" onClick={() => { setResetModalOpen(false); setResetConfirmText(''); }}>Cancel</Btn>
            <Btn t={t} variant="danger" onClick={runProductionReset} disabled={resetConfirmText !== resetStatus.confirmPhrase || resetting}>
              {resetting ? 'Resetting…' : 'Erase Everything'}
            </Btn>
          </>}>
          <div className="flex flex-col gap-3 text-sm" style={{ color: t.textMuted }}>
            <p>
              This permanently erases <strong style={{ color: t.text }}>every</strong> product, customer, supplier, sale, purchase, return, quotation, stocktake and journal entry. Users, company settings and the backup archive are kept.
            </p>
            <p>A safety backup of the current data is taken automatically first, so this can itself be undone if needed.</p>
            <Field t={t} label={`Type "${resetStatus.confirmPhrase}" to confirm`}>
              <TInput t={t} value={resetConfirmText} onChange={e => setResetConfirmText(e.target.value)} placeholder={resetStatus.confirmPhrase} />
            </Field>
          </div>
        </Modal>
      )}

      {restoreTarget && (
        <Modal t={t} title="Restore from backup" onClose={() => { setRestoreTarget(null); setRestoreText(''); }}
          footer={<>
            <Btn t={t} variant="secondary" onClick={() => { setRestoreTarget(null); setRestoreText(''); }}>Cancel</Btn>
            <Btn t={t} variant="danger" onClick={runRestore} disabled={restoreText !== 'RESTORE' || restoring}>
              {restoring ? 'Restoring…' : 'Restore Database'}
            </Btn>
          </>}>
          <div className="flex flex-col gap-3 text-sm" style={{ color: t.textMuted }}>
            <p>
              This replaces <strong style={{ color: t.text }}>every</strong> product, customer, sale, purchase and other business record with what's in <strong style={{ color: t.text }}>"{restoreTarget.label}"</strong> ({(restoreTarget.created_at || '').replace('T', ' ').slice(0, 16)}). Anything added or changed since then will be lost.
            </p>
            <p>A safety backup of the current data is taken automatically first, so this can itself be undone if needed.</p>
            <Field t={t} label='Type "RESTORE" to confirm'>
              <TInput t={t} value={restoreText} onChange={e => setRestoreText(e.target.value)} placeholder="RESTORE" />
            </Field>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ============================== INVENTORY CONTROL CENTER ============================== */
/* ============================== WAREHOUSE & SHOP (locations + transfers) ============================== */
// Stock lives in two real places: the WAREHOUSE (the store) and the SHOP (the sales floor). Only
// shop stock can be sold at the POS; warehouse stock reaches the shop through a transfer that is
// dispatched, then received. Everything here is a thin screen over /api/transfers and
// /api/inventory — the server enforces every rule (stock limits, roles, no double dispatch/receipt).
const TRANSFER_TONE = { 'Pending': 'warning', 'In Transit': 'steel', 'Discrepancy': 'danger', 'Completed': 'success', 'Cancelled': 'muted' };
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

function WarehouseShop({ t, products, refetchProducts, refetchMovements, role, notify, logAudit, setConfirm }) {
  const [tab, setTab] = useState('overview');
  const [search, setSearch] = useState('');
  const [overview, setOverview] = useState(null);
  const [transfers, setTransfers] = useState([]);
  const [transferFilter, setTransferFilter] = useState('All');
  const [locMovements, setLocMovements] = useState([]);
  const [newOpen, setNewOpen] = useState(false);
  const [newPreset, setNewPreset] = useState(null);       // product id to pre-fill in the new-transfer form
  const [detail, setDetail] = useState(null);             // transfer being viewed
  const [receiving, setReceiving] = useState(null);       // transfer being received
  const [allocOpen, setAllocOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const canManage = ['Admin', 'Manager', 'Inventory', 'Warehouse'].includes(role);   // create / dispatch / cancel
  const canReceive = ['Admin', 'Manager', 'Inventory', 'Sales'].includes(role);      // confirm receipt
  const canResolve = ['Admin', 'Manager'].includes(role);                            // settle a shortfall

  const reload = async () => {
    try {
      const [ov, tr] = await Promise.all([api.inventoryOverview(), api.listTransfers()]);
      setOverview(ov); setTransfers(tr.transfers);
    } catch (err) { notify(err.message, 'error'); }
  };
  useEffect(() => { reload(); }, []);
  useEffect(() => {
    if (tab !== 'warehouse' && tab !== 'shop') return;
    api.listMovements({ location: tab, pageSize: 40 })
      .then(d => setLocMovements(d.movements.map(movementFromApi)))
      .catch(err => notify(err.message, 'error'));
  }, [tab, transfers]);

  // After ANY stock-changing action: refresh this screen AND the shared product list the POS reads.
  const afterChange = async () => { await Promise.all([reload(), refetchProducts(), refetchMovements()]); };

  const run = async (fn, okMsg) => {
    setBusy(true);
    try { await fn(); await afterChange(); if (okMsg) notify(okMsg); return true; }
    catch (err) { notify(err.message, 'error'); await afterChange().catch(() => {}); return false; }
    finally { setBusy(false); }
  };

  const q = search.trim().toLowerCase();
  const match = (p) => productMatches(p, search);
  const shopStatus = (p) => (p.shopQty === 0 ? 'out' : p.shopQty <= p.reorderLevel ? 'low' : 'ok');

  const [dateAction, setDateAction] = useState(null); // { kind: 'dispatch' | 'resolve', tr }
  const dispatch = (tr) => setDateAction({ kind: 'dispatch', tr });
  const cancel = (tr) => setConfirm({
    title: `Cancel ${tr.transfer_no}?`, message: 'No stock has moved yet, so nothing needs undoing. This transfer will be marked cancelled.', confirmLabel: 'Cancel transfer',
    onConfirm: () => run(() => api.cancelTransfer(tr.id), `${tr.transfer_no} cancelled.`),
  });
  const resolve = (tr) => setDateAction({ kind: 'resolve', tr });

  const TABS = [{ id: 'overview', label: 'Overview' }, { id: 'warehouse', label: 'Warehouse' }, { id: 'shop', label: 'Shop' }, { id: 'transfers', label: `Transfers${overview && overview.pendingTransfers + overview.inTransitTransfers + overview.discrepancyTransfers > 0 ? ` (${overview.pendingTransfers + overview.inTransitTransfers + overview.discrepancyTransfers})` : ''}` }];

  const MovementTable = ({ rows }) => (
    <Card t={t} className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr style={{ borderBottom: `1px solid ${t.border}` }}>{['Date', 'Product', 'Type', 'Change', 'Balance', 'Reference', 'By'].map(h => <th key={h} className="text-left px-4 py-3 font-medium" style={{ color: t.textFaint, fontSize: 12 }}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map(m => (
            <tr key={m.id} style={{ borderBottom: `1px solid ${t.border}` }}>
              <td className="px-4 py-2.5 text-xs"><DateCell t={t} r={m} /></td>
              <td className="px-4 py-2.5">{m.productName}</td>
              <td className="px-4 py-2.5"><Badge t={t} tone={m.type === 'Transfer-In' ? 'success' : m.type === 'Transfer-Out' ? 'steel' : 'muted'}>{m.type}</Badge></td>
              <td className="px-4 py-2.5 font-medium" style={{ color: m.qtyChange > 0 ? t.success : t.danger }}>{m.qtyChange > 0 ? '+' : ''}{m.qtyChange}</td>
              <td className="px-4 py-2.5">{m.balanceBefore} → {m.balanceAfter}</td>
              <td className="px-4 py-2.5 text-xs" style={{ fontFamily: "'JetBrains Mono',monospace" }}>{m.reference}</td>
              <td className="px-4 py-2.5 text-xs">{m.userName}</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-sm" style={{ color: t.textFaint }}>No stock movements recorded here yet.</td></tr>}
        </tbody>
      </table>
    </Card>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-xl font-semibold" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Warehouse &amp; Shop</h1>
          <p className="text-sm" style={{ color: t.textMuted }}>Stock held in the warehouse is not sellable until it is transferred to the shop and received there.</p>
        </div>
        {canManage && <Btn t={t} variant="primary" icon={Truck} onClick={() => { setNewPreset(null); setNewOpen(true); }}>New Transfer</Btn>}
      </div>

      <div className="flex gap-2 flex-wrap">
        {TABS.map(x => (
          <button key={x.id} onClick={() => setTab(x.id)} className="px-4 py-2 rounded-md text-sm font-medium"
            style={{ background: tab === x.id ? t.accentSoft : t.surfaceAlt, color: tab === x.id ? t.accent : t.textMuted }}>{x.label}</button>
        ))}
      </div>

      {/* ---------- OVERVIEW ---------- */}
      {tab === 'overview' && (
        <>
          {overview && overview.unallocatedUnits > 0 && (
            <Card t={t} className="p-4 flex items-center justify-between gap-3 flex-wrap" style={{ border: `1px solid ${t.warning}` }}>
              <div className="flex items-start gap-2 text-sm">
                <AlertTriangle size={16} style={{ color: t.warning, marginTop: 2 }} />
                <span><strong>{overview.unallocatedUnits} units of existing stock haven't been placed in a location yet.</strong> They can't be sold at the POS until an owner or manager says how many are in the warehouse and how many are at the shop.</span>
              </div>
              {['Admin', 'Manager'].includes(role) && <Btn t={t} variant="primary" onClick={() => setAllocOpen(true)}>Allocate existing stock</Btn>}
            </Card>
          )}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <StatCard t={t} label="Warehouse stock" value={overview ? fmt(overview.warehouseUnits) : '—'} icon={Warehouse} tone="steel" />
            <StatCard t={t} label="Shop stock (sellable)" value={overview ? fmt(overview.shopUnits) : '—'} icon={ShoppingCart} tone="success" />
            <StatCard t={t} label="In transit" value={overview ? fmt(overview.inTransitUnits) : '—'} icon={Truck} tone="warning" />
            <StatCard t={t} label="Pending transfers" value={overview ? overview.pendingTransfers : '—'} icon={ClipboardList} tone="accent" />
            <StatCard t={t} label="Company total" value={overview ? fmt(overview.companyUnits) : '—'} icon={Boxes} tone="steel" />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card t={t} className="p-4">
              <h3 className="font-semibold text-sm mb-1" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Out of stock at the shop — available in the warehouse</h3>
              <p className="text-xs mb-3" style={{ color: t.textFaint }}>These can't be sold until a transfer is made.</p>
              <div className="flex flex-col gap-1 max-h-72 overflow-y-auto">
                {(overview?.shopOutOfStockWarehouseAvailable || []).map(p => (
                  <div key={p.id} className="flex items-center justify-between gap-2 text-sm py-1.5" style={{ borderBottom: `1px solid ${t.border}` }}>
                    <span className="min-w-0 truncate">{p.name} <span className="text-xs" style={{ color: t.textFaint }}>{p.sku}</span></span>
                    <span className="flex items-center gap-2 shrink-0"><Badge t={t} tone="steel">{p.warehouse_qty} in warehouse</Badge>
                      {canManage && <Btn t={t} variant="ghost" onClick={() => { setNewPreset(p.id); setNewOpen(true); }}>Transfer</Btn>}</span>
                  </div>
                ))}
                {overview && overview.shopOutOfStockWarehouseAvailable.length === 0 && <p className="text-sm" style={{ color: t.textFaint }}>Nothing — every product with warehouse stock also has shop stock.</p>}
              </div>
            </Card>
            <Card t={t} className="p-4">
              <h3 className="font-semibold text-sm mb-1" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Running low at the shop</h3>
              <p className="text-xs mb-3" style={{ color: t.textFaint }}>At or below the reorder level, with stock in the warehouse to replenish from.</p>
              <div className="flex flex-col gap-1 max-h-72 overflow-y-auto">
                {(overview?.shopNeedsReplenishment || []).map(p => (
                  <div key={p.id} className="flex items-center justify-between gap-2 text-sm py-1.5" style={{ borderBottom: `1px solid ${t.border}` }}>
                    <span className="min-w-0 truncate">{p.name} <span className="text-xs" style={{ color: t.textFaint }}>{p.sku}</span></span>
                    <span className="flex items-center gap-2 shrink-0"><Badge t={t} tone="danger">{p.shop_qty} at shop</Badge><Badge t={t} tone="steel">{p.warehouse_qty} in warehouse</Badge>
                      {canManage && <Btn t={t} variant="ghost" onClick={() => { setNewPreset(p.id); setNewOpen(true); }}>Transfer</Btn>}</span>
                  </div>
                ))}
                {overview && overview.shopNeedsReplenishment.length === 0 && <p className="text-sm" style={{ color: t.textFaint }}>Nothing needs replenishing right now.</p>}
              </div>
            </Card>
          </div>
        </>
      )}

      {/* ---------- WAREHOUSE ---------- */}
      {tab === 'warehouse' && (
        <>
          <div className="flex items-center gap-2 px-3 py-2 rounded-md max-w-md" style={{ background: t.surface, border: `1px solid ${t.border}` }}>
            <Search size={15} style={{ color: t.textFaint }} />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search warehouse stock…" className="bg-transparent outline-none text-sm w-full" style={{ color: t.text }} />
          </div>
          <Card t={t} className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr style={{ borderBottom: `1px solid ${t.border}` }}>{['SKU', 'Product', 'In warehouse', 'At shop', 'In transit', ''].map(h => <th key={h} className="text-left px-4 py-3 font-medium" style={{ color: t.textFaint, fontSize: 12 }}>{h}</th>)}</tr></thead>
              <tbody>
                {products.filter(p => (p.warehouseQty > 0 || p.inTransitQty > 0) && match(p)).map(p => (
                  <tr key={p.id} style={{ borderBottom: `1px solid ${t.border}` }}>
                    <td className="px-4 py-2.5 text-xs" style={{ fontFamily: "'JetBrains Mono',monospace" }}>{p.sku}</td>
                    <td className="px-4 py-2.5">{p.name}</td>
                    <td className="px-4 py-2.5 font-semibold">{p.warehouseQty}</td>
                    <td className="px-4 py-2.5">{p.shopQty}</td>
                    <td className="px-4 py-2.5">{p.inTransitQty > 0 ? <Badge t={t} tone="warning">{p.inTransitQty}</Badge> : '—'}</td>
                    <td className="px-4 py-2.5 text-right">{canManage && p.warehouseQty > 0 && <Btn t={t} variant="ghost" onClick={() => { setNewPreset(p.id); setNewOpen(true); }}>Transfer to shop</Btn>}</td>
                  </tr>
                ))}
                {products.filter(p => (p.warehouseQty > 0 || p.inTransitQty > 0) && match(p)).length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-sm" style={{ color: t.textFaint }}>No warehouse stock found.</td></tr>}
              </tbody>
            </table>
          </Card>
          <h3 className="font-semibold text-sm" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Warehouse stock movement history</h3>
          <MovementTable rows={locMovements} />
        </>
      )}

      {/* ---------- SHOP ---------- */}
      {tab === 'shop' && (
        <>
          <div className="flex items-center gap-2 px-3 py-2 rounded-md max-w-md" style={{ background: t.surface, border: `1px solid ${t.border}` }}>
            <Search size={15} style={{ color: t.textFaint }} />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search shop stock…" className="bg-transparent outline-none text-sm w-full" style={{ color: t.text }} />
          </div>
          <Card t={t} className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr style={{ borderBottom: `1px solid ${t.border}` }}>{['SKU', 'Product', 'At shop (sellable)', 'Reorder level', 'Status', 'Warehouse has', ''].map(h => <th key={h} className="text-left px-4 py-3 font-medium" style={{ color: t.textFaint, fontSize: 12 }}>{h}</th>)}</tr></thead>
              <tbody>
                {products.filter(p => (p.shopQty > 0 || p.warehouseQty > 0) && match(p)).map(p => {
                  const st = shopStatus(p);
                  return (
                    <tr key={p.id} style={{ borderBottom: `1px solid ${t.border}` }}>
                      <td className="px-4 py-2.5 text-xs" style={{ fontFamily: "'JetBrains Mono',monospace" }}>{p.sku}</td>
                      <td className="px-4 py-2.5">{p.name}</td>
                      <td className="px-4 py-2.5 font-semibold">{p.shopQty}</td>
                      <td className="px-4 py-2.5">{p.reorderLevel}</td>
                      <td className="px-4 py-2.5"><Badge t={t} tone={st === 'out' ? 'danger' : st === 'low' ? 'warning' : 'success'}>{st === 'out' ? 'Out of stock at shop' : st === 'low' ? 'Needs replenishing' : 'OK'}</Badge></td>
                      <td className="px-4 py-2.5">{p.warehouseQty}</td>
                      <td className="px-4 py-2.5 text-right">{canManage && st !== 'ok' && p.warehouseQty > 0 && <Btn t={t} variant="ghost" onClick={() => { setNewPreset(p.id); setNewOpen(true); }}>Replenish</Btn>}</td>
                    </tr>
                  );
                })}
                {products.filter(p => (p.shopQty > 0 || p.warehouseQty > 0) && match(p)).length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-sm" style={{ color: t.textFaint }}>No shop stock found.</td></tr>}
              </tbody>
            </table>
          </Card>
          <h3 className="font-semibold text-sm" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Shop stock movement history (includes stock received from the warehouse)</h3>
          <MovementTable rows={locMovements} />
        </>
      )}

      {/* ---------- TRANSFERS ---------- */}
      {tab === 'transfers' && (
        <>
          <div className="flex gap-2 flex-wrap">
            {['All', 'Pending', 'In Transit', 'Discrepancy', 'Completed', 'Cancelled'].map(s => (
              <button key={s} onClick={() => setTransferFilter(s)} className="px-3 py-1.5 rounded-md text-xs font-medium"
                style={{ background: transferFilter === s ? t.accentSoft : t.surfaceAlt, color: transferFilter === s ? t.accent : t.textMuted }}>{s}</button>
            ))}
          </div>
          <Card t={t} className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr style={{ borderBottom: `1px solid ${t.border}` }}>{['Transfer #', 'Route', 'Items', 'Status', 'Created', 'By', 'Actions'].map(h => <th key={h} className="text-left px-4 py-3 font-medium" style={{ color: t.textFaint, fontSize: 12 }}>{h}</th>)}</tr></thead>
              <tbody>
                {transfers.filter(x => transferFilter === 'All' || x.status === transferFilter).map(x => (
                  <tr key={x.id} style={{ borderBottom: `1px solid ${t.border}` }}>
                    <td className="px-4 py-2.5"><button className="underline" style={{ fontFamily: "'JetBrains Mono',monospace" }} onClick={() => setDetail(x)}>{x.transfer_no}</button></td>
                    <td className="px-4 py-2.5 whitespace-nowrap">{cap(x.from_location)} → {cap(x.to_location)}</td>
                    <td className="px-4 py-2.5">{x.items.length} product{x.items.length === 1 ? '' : 's'} · {x.items.reduce((s, i) => s + i.qtyRequested, 0)} unit{x.items.reduce((s, i) => s + i.qtyRequested, 0) === 1 ? '' : 's'}</td>
                    <td className="px-4 py-2.5"><Badge t={t} tone={TRANSFER_TONE[x.status]}>{x.status}</Badge></td>
                    <td className="px-4 py-2.5 text-xs">{(x.created_at || '').slice(0, 10)}</td>
                    <td className="px-4 py-2.5 text-xs">{x.created_by_name}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex gap-1.5 flex-wrap">
                        {x.status === 'Pending' && canManage && <Btn t={t} variant="primary" disabled={busy} onClick={() => dispatch(x)}>Dispatch</Btn>}
                        {x.status === 'Pending' && canManage && <Btn t={t} variant="ghost" disabled={busy} onClick={() => cancel(x)}>Cancel</Btn>}
                        {x.status === 'In Transit' && canReceive && <Btn t={t} variant="primary" disabled={busy} onClick={() => setReceiving(x)}>Receive</Btn>}
                        {x.status === 'Discrepancy' && canResolve && <Btn t={t} variant="danger" disabled={busy} onClick={() => resolve(x)}>Resolve shortfall</Btn>}
                      </div>
                    </td>
                  </tr>
                ))}
                {transfers.filter(x => transferFilter === 'All' || x.status === transferFilter).length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-sm" style={{ color: t.textFaint }}>No transfers yet.</td></tr>}
              </tbody>
            </table>
          </Card>
        </>
      )}

      {newOpen && <NewTransferModal t={t} products={products} preset={newPreset} busy={busy} onClose={() => setNewOpen(false)}
        onSubmit={async (payload, dispatchNow, dateBody, idemKey) => {
          let created = null;
          const ok = await run(async () => {
            const res = await api.createTransfer({ ...payload, ...dateBody }, idemKey);
            created = res.transfer;
            logAudit({ action: `Created transfer ${created.transfer_no}`, module: 'Stock Transfers', before: '-', after: `${payload.fromLocation} → ${payload.toLocation}` });
            if (dispatchNow) await api.dispatchTransfer(created.id, dateBody);
          }, dispatchNow ? 'Transfer created and dispatched.' : 'Transfer created. Dispatch it when the goods leave.');
          if (ok) { setNewOpen(false); setTab('transfers'); }
        }} />}

      {receiving && <ReceiveTransferModal t={t} transfer={receiving} busy={busy} onClose={() => setReceiving(null)}
        onSubmit={async (lines, dateBody, idemKey) => {
          const ok = await run(async () => {
            await api.receiveTransfer(receiving.id, lines, dateBody, idemKey);
            logAudit({ action: `Received ${receiving.transfer_no}`, module: 'Stock Transfers', before: '-', after: lines.map(l => l.qtyReceived).join(', ') });
          }, `${receiving.transfer_no} received.`);
          if (ok) setReceiving(null);
        }} />}

      {dateAction && (() => {
        const { kind, tr } = dateAction;
        const isD = kind === 'dispatch';
        return <DateActionModal t={t} busy={busy} onClose={() => setDateAction(null)}
          title={isD ? `Dispatch ${tr.transfer_no}?` : `Resolve shortfall on ${tr.transfer_no}?`}
          message={isD ? `This removes the listed products from the ${tr.from_location} now. They stay "in transit" — not sellable anywhere — until the ${tr.to_location} confirms receipt.`
            : `The units that did not arrive will be put back in the ${tr.from_location}. If they are genuinely lost or damaged, record that afterwards with a stock adjustment.`}
          dateLabel={isD ? 'Dispatch date' : 'Resolution date'}
          confirmLabel={isD ? 'Dispatch' : `Return to ${tr.from_location}`}
          onConfirm={async (dateBody, key) => {
            const ok = isD
              ? await run(async () => { await api.dispatchTransfer(tr.id, dateBody, key); logAudit({ action: `Dispatched ${tr.transfer_no}`, module: 'Stock Transfers', before: '-', after: `${tr.from_location} → ${tr.to_location}` }); }, `${tr.transfer_no} dispatched.`)
              : await run(() => api.resolveTransfer(tr.id, 'Shortfall returned to source', dateBody, key), `Shortfall on ${tr.transfer_no} returned to the ${tr.from_location}.`);
            if (ok) setDateAction(null);
          }} />;
      })()}

      {detail && <TransferDetailModal t={t} transfer={transfers.find(x => x.id === detail.id) || detail} onClose={() => setDetail(null)} />}

      {allocOpen && <AllocateStockModal t={t} products={products.filter(p => p.unallocatedQty > 0)} busy={busy} onClose={() => setAllocOpen(false)}
        onSubmit={async (allocations) => {
          const ok = await run(async () => {
            await api.allocateOpening(allocations);
            logAudit({ action: `Allocated existing stock to warehouse/shop (${allocations.length} products)`, module: 'Stock Transfers', before: 'Unallocated', after: 'Warehouse / Shop' });
          }, 'Existing stock allocated.');
          if (ok) setAllocOpen(false);
        }} />}
    </div>
  );
}

function NewTransferModal({ t, products, preset, busy, onClose, onSubmit }) {
  const [from, setFrom] = useState('warehouse');
  const to = from === 'warehouse' ? 'shop' : 'warehouse';
  const qtyAt = (p, loc) => (loc === 'warehouse' ? p.warehouseQty : p.shopQty);
  const [lines, setLines] = useState(() => (preset ? [{ productId: preset, qty: 1 }] : [{ productId: '', qty: 1 }]));
  const [notes, setNotes] = useState('');
  const [dispatchNow, setDispatchNow] = useState(false);
  const txn = useContext(TxnCtx);
  const [trDate, setTrDate] = useState('');
  const idem = useIdem();
  const available = products.filter(p => qtyAt(p, from) > 0);
  const setLine = (i, patch) => setLines(ls => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  const problems = [];
  const seen = new Set();
  lines.forEach((l, i) => {
    const p = products.find(x => x.id === +l.productId);
    if (!p) { problems.push(`Line ${i + 1}: choose a product.`); return; }
    if (seen.has(p.id)) problems.push(`${p.name} is listed twice.`); seen.add(p.id);
    if (!Number.isInteger(+l.qty) || +l.qty <= 0) problems.push(`${p.name}: enter a whole quantity above zero.`);
    else if (+l.qty > qtyAt(p, from)) problems.push(`${p.name}: only ${qtyAt(p, from)} available in the ${from}.`);
  });
  return (
    <Modal t={t} wide title="New Stock Transfer" onClose={onClose}
      footer={<>
        <Btn t={t} variant="secondary" onClick={onClose}>Close</Btn>
        <Btn t={t} variant="primary" disabled={busy || problems.length > 0}
          onClick={() => onSubmit({ fromLocation: from, toLocation: to, notes: notes || undefined, items: lines.map(l => ({ productId: +l.productId, qty: +l.qty })) }, dispatchNow, txnBody(txn, trDate), idem.key())}>
          {busy ? 'Working…' : dispatchNow ? 'Create & Dispatch' : 'Create Transfer'}
        </Btn>
      </>}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
        <Field t={t} label="From (source)">
          <TSelect t={t} value={from} onChange={e => { setFrom(e.target.value); setLines([{ productId: '', qty: 1 }]); }}>
            <option value="warehouse">Warehouse</option><option value="shop">Shop</option>
          </TSelect>
        </Field>
        <Field t={t} label="To (destination)"><TInput t={t} value={cap(to)} disabled readOnly /></Field>
      </div>
      <div className="flex flex-col gap-2">
        {lines.map((l, i) => {
          const p = products.find(x => x.id === +l.productId);
          return (
            <div key={i} className="grid grid-cols-12 gap-2 items-end">
              <div className="col-span-7">
                <SearchSelect t={t} label={i === 0 ? 'Product' : ''} placeholder="Type part number or name…" emptyText={`No match with stock in the ${from}.`} options={productOptions(available, x => `${qtyAt(x, from)} in ${from}`)}
                  value={l.productId} onChange={v => setLine(i, { productId: v })} />
              </div>
              <div className="col-span-3">
                <Field t={t} label={i === 0 ? `Qty${p ? ` (max ${qtyAt(p, from)})` : ''}` : ''}>
                  <TInput t={t} type="number" min="1" value={l.qty} onChange={e => setLine(i, { qty: e.target.value })} />
                </Field>
              </div>
              <div className="col-span-2 pb-1">
                {lines.length > 1 && <Btn t={t} variant="ghost" icon={X} onClick={() => setLines(ls => ls.filter((_, idx) => idx !== i))} title="Remove line" />}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-2"><Btn t={t} variant="ghost" icon={Plus} onClick={() => setLines(ls => [...ls, { productId: '', qty: 1 }])}>Add another product</Btn></div>
      <div className="mt-4"><TxnDateField t={t} label="Transfer date" value={trDate} onChange={setTrDate} /></div>
      <div className="mt-4"><Field t={t} label="Notes (optional)"><TInput t={t} value={notes} onChange={e => setNotes(e.target.value)} placeholder="e.g. Weekly shop restock" /></Field></div>
      <label className="mt-4 flex items-center gap-2 text-sm" style={{ color: t.textMuted }}>
        <input type="checkbox" checked={dispatchNow} onChange={e => setDispatchNow(e.target.checked)} /> Dispatch immediately (the goods are leaving now)
      </label>
      {problems.length > 0 && lines.some(l => l.productId) && (
        <ul className="mt-3 text-xs flex flex-col gap-1" style={{ color: t.danger }}>{[...new Set(problems)].map(m => <li key={m}>• {m}</li>)}</ul>
      )}
    </Modal>
  );
}

function DateActionModal({ t, title, message, dateLabel, confirmLabel, busy, onClose, onConfirm }) {
  const txn = useContext(TxnCtx);
  const [date, setDate] = useState('');
  const idem = useIdem();
  return (
    <Modal t={t} title={title} onClose={onClose}
      footer={<>
        <Btn t={t} variant="secondary" onClick={onClose}>Cancel</Btn>
        <Btn t={t} variant="primary" disabled={busy} onClick={() => onConfirm(txnBody(txn, date), idem.key())}>{busy ? 'Working…' : confirmLabel}</Btn>
      </>}>
      <p className="text-sm mb-3" style={{ color: t.textMuted }}>{message}</p>
      <TxnDateField t={t} label={dateLabel} value={date} onChange={setDate} />
    </Modal>
  );
}

function ReceiveTransferModal({ t, transfer, busy, onClose, onSubmit }) {
  const txn = useContext(TxnCtx);
  const [rcDate, setRcDate] = useState('');
  const idem = useIdem();
  const [qtys, setQtys] = useState(() => Object.fromEntries(transfer.items.map(i => [i.id, i.qtyDispatched])));
  const shortfall = transfer.items.reduce((s, i) => s + Math.max(i.qtyDispatched - (+qtys[i.id] || 0), 0), 0);
  const invalid = transfer.items.some(i => !Number.isInteger(+qtys[i.id]) || +qtys[i.id] < 0 || +qtys[i.id] > i.qtyDispatched);
  return (
    <Modal t={t} wide title={`Receive ${transfer.transfer_no} at the ${transfer.to_location}`} onClose={onClose}
      footer={<>
        <Btn t={t} variant="secondary" onClick={onClose}>Close</Btn>
        <Btn t={t} variant="primary" disabled={busy || invalid}
          onClick={() => onSubmit(transfer.items.map(i => ({ itemId: i.id, qtyReceived: +qtys[i.id] })), txnBody(txn, rcDate), idem.key())}>
          {busy ? 'Working…' : shortfall > 0 ? 'Confirm receipt (with shortfall)' : 'Confirm receipt'}
        </Btn>
      </>}>
      <p className="text-sm mb-3" style={{ color: t.textMuted }}>Count what physically arrived. Anything that didn't arrive stays flagged as a shortfall (and unsellable) until a manager resolves it.</p>
      <table className="w-full text-sm">
        <thead><tr style={{ borderBottom: `1px solid ${t.border}` }}>{['Product', 'Dispatched', 'Received'].map(h => <th key={h} className="text-left px-2 py-2 font-medium" style={{ color: t.textFaint, fontSize: 12 }}>{h}</th>)}</tr></thead>
        <tbody>
          {transfer.items.map(i => (
            <tr key={i.id} style={{ borderBottom: `1px solid ${t.border}` }}>
              <td className="px-2 py-2">{i.name} <span className="text-xs" style={{ color: t.textFaint }}>{i.sku}</span></td>
              <td className="px-2 py-2">{i.qtyDispatched}</td>
              <td className="px-2 py-2 w-32"><TInput t={t} type="number" min="0" max={i.qtyDispatched} value={qtys[i.id]} onChange={e => setQtys(q => ({ ...q, [i.id]: e.target.value }))} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-3"><TxnDateField t={t} label="Date received" value={rcDate} onChange={setRcDate} /></div>
      {shortfall > 0 && !invalid && <p className="mt-3 text-sm" style={{ color: t.warning }}>{shortfall} unit(s) short — this transfer will be marked as having a discrepancy.</p>}
      {invalid && <p className="mt-3 text-sm" style={{ color: t.danger }}>Each quantity must be a whole number from 0 up to what was dispatched.</p>}
    </Modal>
  );
}

function TransferDetailModal({ t, transfer, onClose }) {
  const [movements, setMovements] = useState([]);
  useEffect(() => { api.getTransfer(transfer.id).then(d => setMovements(d.movements.map(movementFromApi))).catch(() => {}); }, [transfer.id, transfer.status]);
  const row = (label, value) => value ? <div className="flex justify-between gap-3 text-sm py-1" style={{ borderBottom: `1px solid ${t.border}` }}><span style={{ color: t.textMuted }}>{label}</span><span>{value}</span></div> : null;
  const when = (d) => (d ? new Date(d).toLocaleString() : null);
  return (
    <Modal t={t} wide title={`Transfer ${transfer.transfer_no}`} onClose={onClose} footer={<Btn t={t} variant="secondary" onClick={onClose}>Close</Btn>}>
      <div className="mb-3 flex items-center gap-2"><Badge t={t} tone={TRANSFER_TONE[transfer.status]}>{transfer.status}</Badge><span className="text-sm">{cap(transfer.from_location)} → {cap(transfer.to_location)}</span></div>
      {row('Created', transfer.created_by_name && `${transfer.created_by_name} · ${when(transfer.created_at)}`)}
      {row('Dispatched', transfer.dispatched_by_name && `${transfer.dispatched_by_name} · ${when(transfer.dispatched_at)}`)}
      {row('Received', transfer.received_by_name && `${transfer.received_by_name} · ${when(transfer.received_at)}`)}
      {row('Shortfall resolved', transfer.resolved_by_name && `${transfer.resolved_by_name} · ${when(transfer.resolved_at)}`)}
      {row('Notes', transfer.notes)}
      <table className="w-full text-sm mt-4">
        <thead><tr style={{ borderBottom: `1px solid ${t.border}` }}>{['Product', 'Requested', 'Dispatched', 'Received', 'Returned to source'].map(h => <th key={h} className="text-left px-2 py-2 font-medium" style={{ color: t.textFaint, fontSize: 12 }}>{h}</th>)}</tr></thead>
        <tbody>{transfer.items.map(i => (
          <tr key={i.id} style={{ borderBottom: `1px solid ${t.border}` }}>
            <td className="px-2 py-2">{i.name} <span className="text-xs" style={{ color: t.textFaint }}>{i.sku}</span></td>
            <td className="px-2 py-2">{i.qtyRequested}</td><td className="px-2 py-2">{i.qtyDispatched}</td><td className="px-2 py-2">{i.qtyReceived}</td><td className="px-2 py-2">{i.qtyReturned}</td>
          </tr>))}</tbody>
      </table>
      <h4 className="text-sm font-semibold mt-5 mb-2">Stock movements</h4>
      {movements.length === 0 ? <p className="text-sm" style={{ color: t.textFaint }}>No stock has moved yet.</p> : movements.map(m => (
        <div key={m.id} className="flex justify-between text-sm py-1" style={{ borderBottom: `1px solid ${t.border}` }}>
          <span>{m.productName} · {m.type} ({m.location})</span><span style={{ color: m.qtyChange > 0 ? t.success : t.danger }}>{m.qtyChange > 0 ? '+' : ''}{m.qtyChange}</span>
        </div>))}
    </Modal>
  );
}

function AllocateStockModal({ t, products, busy, onClose, onSubmit }) {
  const [vals, setVals] = useState({});
  const set = (id, k, v) => setVals(s => ({ ...s, [id]: { ...(s[id] || {}), [k]: v } }));
  const rows = products.map(p => {
    const v = vals[p.id] || {};
    const touched = v.warehouse !== undefined && v.warehouse !== '' || v.shop !== undefined && v.shop !== '';
    const wh = +v.warehouse || 0, sh = +v.shop || 0;
    return { p, touched, wh, sh, ok: Number.isInteger(wh) && Number.isInteger(sh) && wh >= 0 && sh >= 0 && wh + sh === p.unallocatedQty };
  });
  const toSend = rows.filter(r => r.touched);
  const allOk = toSend.length > 0 && toSend.every(r => r.ok);
  return (
    <Modal t={t} wide title="Allocate existing stock" onClose={onClose}
      footer={<>
        <Btn t={t} variant="secondary" onClick={onClose}>Close</Btn>
        <Btn t={t} variant="primary" disabled={busy || !allOk}
          onClick={() => onSubmit(toSend.map(r => ({ productId: r.p.id, warehouse: r.wh, shop: r.sh })))}>{busy ? 'Working…' : `Save ${toSend.length || ''} allocation${toSend.length === 1 ? '' : 's'}`}</Btn>
      </>}>
      <p className="text-sm mb-3" style={{ color: t.textMuted }}>For each product, enter how many units are physically in the warehouse and how many are at the shop. The two numbers must add up to the quantity shown — the company total never changes. If you don't know the real split yet, leave the row blank and count first.</p>
      <table className="w-full text-sm">
        <thead><tr style={{ borderBottom: `1px solid ${t.border}` }}>{['Product', 'To place', 'In warehouse', 'At shop'].map(h => <th key={h} className="text-left px-2 py-2 font-medium" style={{ color: t.textFaint, fontSize: 12 }}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map(({ p, touched, ok, wh, sh }) => (
            <tr key={p.id} style={{ borderBottom: `1px solid ${t.border}` }}>
              <td className="px-2 py-2">{p.name} <span className="text-xs" style={{ color: t.textFaint }}>{p.sku}</span></td>
              <td className="px-2 py-2 font-semibold">{p.unallocatedQty}</td>
              <td className="px-2 py-2 w-28"><TInput t={t} type="number" min="0" value={vals[p.id]?.warehouse ?? ''} onChange={e => set(p.id, 'warehouse', e.target.value)} /></td>
              <td className="px-2 py-2 w-28">
                <TInput t={t} type="number" min="0" value={vals[p.id]?.shop ?? ''} onChange={e => set(p.id, 'shop', e.target.value)} />
                {touched && !ok && <div className="text-xs mt-1" style={{ color: t.danger }}>{wh + sh} ≠ {p.unallocatedQty}</div>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Modal>
  );
}

function InventoryControlCenter({ t, products, refetchProducts, movements, refetchMovements, addMovement, sales, purchaseOrders, suppliers, customers, returns, companyInfo, notify, logAudit, role, setActiveModule, categories }) {
  const [tab, setTab] = useState('all');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const realCategories = [...new Set([...(categories || []), ...products.map(p => p.category).filter(Boolean)])].sort();
  const [statusFilter, setStatusFilter] = useState('All');
  const [selected, setSelected] = useState(null);
  const txn = useContext(TxnCtx);
  const [adjDate, setAdjDate] = useState('');
  const idem = useIdem();
  const [adjForm, setAdjForm] = useState({ productId: products[0]?.id, direction: 'Increase', qty: 1, reason: '', location: 'shop' });
  const canAdjust = ['Admin', 'Manager', 'Inventory'].includes(role);

  const today = todayStr();
  const totalUnits = products.reduce((s, p) => s + p.stockQty, 0);
  const totalValue = products.reduce((s, p) => s + p.stockQty * p.costPrice, 0);
  const stockInToday = movements.filter(m => m.date.slice(0, 10) === today && m.qtyChange > 0 && m.type !== 'Opening Stock').reduce((s, m) => s + m.qtyChange, 0);
  const stockOutToday = movements.filter(m => m.date.slice(0, 10) === today && m.qtyChange < 0).reduce((s, m) => s + Math.abs(m.qtyChange), 0);
  const lowStockItems = products.filter(p => p.stockQty > 0 && p.stockQty <= p.reorderLevel);
  const outOfStockItems = products.filter(p => p.stockQty === 0);
  const overstockItems = products.filter(p => p.maxStock && p.stockQty > p.maxStock);
  const damagedQty = movements.filter(m => m.type === 'Adjustment-Damage').reduce((s, m) => s + Math.abs(m.qtyChange), 0)
    + returns.filter(r => r.condition === 'Damaged').reduce((s, r) => s + r.qty, 0);

  const filteredProducts = products.filter(p =>
    (categoryFilter === 'All' || p.category === categoryFilter) &&
    (statusFilter === 'All' || productStatus(p) === statusFilter) &&
    productMatches(p, search)
  );

  const [adjusting, setAdjusting] = useState(false);
  const submitAdjustment = async () => {
    if (!adjForm.reason.trim() || adjForm.qty <= 0) { notify('Enter a quantity and a mandatory reason.', 'error'); return; }
    const product = products.find(p => p.id === +adjForm.productId);
    setAdjusting(true);
    try {
      const { product: updated } = await api.adjustStock(product.id, { direction: adjForm.direction, qty: +adjForm.qty, reason: adjForm.reason, location: adjForm.location, ...txnBody(txn, adjDate) }, idem.key());
      idem.reset(); setAdjDate('');
      await Promise.all([refetchProducts(), refetchMovements()]);
      logAudit({ action: `Stock adjustment on ${product.name}: ${adjForm.direction} ${adjForm.qty} — ${adjForm.reason}`, module: 'Inventory Control Center', before: `Stock: ${product.stockQty}`, after: `Stock: ${updated.stock_qty}` });
      notify(`Adjustment recorded for ${product.name}.`);
      setAdjForm({ productId: products[0]?.id, direction: 'Increase', qty: 1, reason: '', location: adjForm.location });
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setAdjusting(false);
    }
  };

  const exportAllStock = () => exportTablePdf({ title: 'All Stock', head: ['SKU', 'Part No', 'Name', 'Category', 'Qty', 'Min', 'Max', 'Cost', 'Sell', 'Value', 'Status'], rows: filteredProducts.map(p => [p.sku, p.partNumber, p.name, p.category, p.stockQty, p.reorderLevel, p.maxStock ?? '', fmt(p.costPrice), fmt(p.sellPrice), fmt(p.stockQty * p.costPrice), productStatus(p)]) }, notify);
  const exportValuation = () => exportTablePdf({ title: 'Stock Valuation by Category', head: ['Category', 'Units', 'Value'], rows: realCategories.map(c => { const items = products.filter(p => p.category === c); return [c, items.reduce((s, p) => s + p.stockQty, 0), fmt(items.reduce((s, p) => s + p.stockQty * p.costPrice, 0))]; }) }, notify);

  const stockInRows = movements.filter(m => ['Purchase', 'Return-In'].includes(m.type)).map(m => {
    const product = products.find(p => p.id === m.productId);
    const po = purchaseOrders.find(p => p.poNo === m.reference);
    return { ...m, productName: product?.name, supplier: po?.supplierName || (m.type === 'Return-In' ? 'Customer Return' : '—'), cost: po ? (po.items.find(i => +i.productId === m.productId)?.unitCost) : product?.costPrice };
  });
  const stockOutRows = movements.filter(m => m.qtyChange < 0 && m.type !== 'Opening Stock').map(m => {
    const product = products.find(p => p.id === m.productId);
    const sale = sales.find(s => s.invoiceNo === m.reference);
    let reasonLabel = 'Sale', partyLabel = sale?.customerName || '—';
    if (m.type === 'Return-Out') { const ret = returns.find(r => m.reference === r.refNo); reasonLabel = 'Supplier Return'; partyLabel = ret?.partyName || '—'; }
    if (m.type === 'Adjustment') { reasonLabel = 'Adjustment'; partyLabel = '—'; }
    if (m.type === 'Adjustment-Damage') { reasonLabel = 'Damage'; partyLabel = '—'; }
    return { ...m, productName: product?.name, reasonLabel, partyLabel };
  });

  const TABS = [
    { id: 'all', label: 'All Stock' },
    { id: 'stockin', label: 'Stock-In' },
    { id: 'stockout', label: 'Stock-Out' },
    { id: 'low', label: 'Low Stock' },
    { id: 'out', label: 'Out of Stock' },
    { id: 'adjust', label: 'Stock Adjustments' },
    { id: 'history', label: 'Movement History' },
    { id: 'valuation', label: 'Stock Valuation' },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Inventory Control Center</h1>
          <p className="text-sm" style={{ color: t.textMuted }}>Complete real-time stock position, computed live from every purchase, sale, return and adjustment.</p>
        </div>
        <Btn t={t} variant="secondary" onClick={() => setActiveModule('dashboard')}>← Back to Dashboard</Btn>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <StatCard t={t} label="Total Products" value={products.length} icon={Package} tone="steel" />
        <StatCard t={t} label="Total Units" value={fmt(totalUnits)} icon={Boxes} tone="steel" />
        <StatCard t={t} label="Inventory Value" value={money(totalValue, companyInfo.currency)} icon={Wallet} tone="accent" />
        <StatCard t={t} label="Stock-In Today" value={fmt(stockInToday)} icon={ArrowDownCircle} tone="success" />
        <StatCard t={t} label="Stock-Out Today" value={fmt(stockOutToday)} icon={ArrowUpCircle} tone="warning" />
        <StatCard t={t} label="Low Stock" value={lowStockItems.length} icon={AlertTriangle} tone="warning" />
        <StatCard t={t} label="Out of Stock" value={outOfStockItems.length} icon={PackageX} tone="danger" />
        <StatCard t={t} label="Overstock" value={overstockItems.length} icon={Boxes} tone="steel" />
        <StatCard t={t} label="Damaged Stock" value={fmt(damagedQty)} icon={AlertTriangle} tone="danger" />
      </div>

      <div className="flex flex-wrap gap-2">
        {TABS.map(tb => (
          <button key={tb.id} onClick={() => setTab(tb.id)} className="px-3.5 py-2 rounded-md text-sm font-medium"
            style={{ background: tab === tb.id ? t.accentSoft : t.surface, border: `1px solid ${tab === tb.id ? t.accent : t.border}`, color: tab === tb.id ? t.accent : t.textMuted }}>
            {tb.label}
          </button>
        ))}
      </div>

      {tab === 'all' && (
        <Card t={t} className="p-4">
          <div className="flex flex-wrap gap-3 mb-3">
            <div className="flex items-center gap-2 px-3 py-2 rounded-md flex-1 min-w-[200px]" style={{ background: t.surfaceAlt, border: `1px solid ${t.border}` }}>
              <Search size={15} style={{ color: t.textFaint }} />
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, SKU, part number…" className="bg-transparent outline-none text-sm w-full" style={{ color: t.text }} />
            </div>
            <TSelect t={t} value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)} style={{ width: 180 }}><option>All</option>{realCategories.map(c => <option key={c}>{c}</option>)}</TSelect>
            <TSelect t={t} value={statusFilter} onChange={e => setStatusFilter(e.target.value)} style={{ width: 160 }}><option>All</option><option>Normal</option><option>Low Stock</option><option>Out of Stock</option><option>Overstock</option></TSelect>
            <Btn t={t} variant="secondary" icon={Download} onClick={exportAllStock}>Export PDF</Btn>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr style={{ borderBottom: `1px solid ${t.border}` }}>{['Product', 'SKU', 'Part #', 'Category', 'Qty', 'Min', 'Max', 'Cost', 'Sell', 'Value', 'Status'].map(h => <th key={h} className="text-left px-3 py-2 font-medium" style={{ color: t.textFaint, fontSize: 12 }}>{h}</th>)}</tr></thead>
              <tbody>
                {filteredProducts.map(p => (
                  <tr key={p.id} onClick={() => setSelected(p)} className="cursor-pointer" style={{ borderBottom: `1px solid ${t.border}` }}>
                    <td className="px-3 py-2"><div className="flex items-center gap-2"><ProductThumb t={t} product={p} size={32} />{p.name}</div></td>
                    <td className="px-3 py-2" style={{ fontFamily: "'JetBrains Mono',monospace", fontSize: 12 }}>{p.sku}</td>
                    <td className="px-3 py-2 text-xs" style={{ fontFamily: "'JetBrains Mono',monospace" }}>{p.partNumber}</td>
                    <td className="px-3 py-2">{p.category}</td>
                    <td className="px-3 py-2 font-medium">{p.stockQty}</td>
                    <td className="px-3 py-2">{p.reorderLevel}</td>
                    <td className="px-3 py-2">{p.maxStock}</td>
                    <td className="px-3 py-2">{fmt(p.costPrice)}</td>
                    <td className="px-3 py-2">{fmt(p.sellPrice)}</td>
                    <td className="px-3 py-2">{fmt(p.stockQty * p.costPrice)}</td>
                    <td className="px-3 py-2"><Badge t={t} tone={statusTone(productStatus(p))}>{productStatus(p)}</Badge></td>
                  </tr>
                ))}
                {filteredProducts.length === 0 && <tr><td colSpan={11} className="px-3 py-8 text-center text-sm" style={{ color: t.textFaint }}>No products match your filters.</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'stockin' && (
        <ReportTable t={t} notify={notify} title="Stock Received (Stock-In)" head={['Date', 'Product', 'Qty', 'Supplier', 'Reference', 'Cost', 'User']}
          rows={stockInRows.map(m => [m.date, m.productName, `+${m.qtyChange}`, m.supplier, m.reference, fmt(m.cost || 0), m.user])} />
      )}

      {tab === 'stockout' && (
        <ReportTable t={t} notify={notify} title="Stock Leaving the Business (Stock-Out)" head={['Date', 'Product', 'Qty', 'Customer / Order', 'Reason', 'User']}
          rows={stockOutRows.map(m => [m.date, m.productName, Math.abs(m.qtyChange), m.partyLabel, m.reasonLabel, m.user])} />
      )}

      {tab === 'low' && (
        <ReportTable t={t} notify={notify} title="Low Stock — Recommended Reorder" head={['SKU', 'Product', 'Current Qty', 'Min Level', 'Max Level', 'Recommended Reorder Qty']}
          rows={lowStockItems.map(p => [p.sku, p.name, p.stockQty, p.reorderLevel, p.maxStock, Math.max((p.maxStock || p.reorderLevel * 3) - p.stockQty, p.reorderLevel)])} />
      )}

      {tab === 'out' && (
        <ReportTable t={t} notify={notify} title="Out of Stock Products" head={['SKU', 'Product', 'Category', 'Min Level', 'Location']}
          rows={outOfStockItems.map(p => [p.sku, p.name, p.category, p.reorderLevel, p.location])} />
      )}

      {tab === 'adjust' && (
        <Card t={t} className="p-4">
          <h3 className="font-semibold text-sm mb-3" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>New Stock Adjustment</h3>
          {!canAdjust && <p className="text-sm mb-3" style={{ color: t.warning }}>Your role can view adjustments but is not authorized to create them.</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
            <SearchSelect t={t} label="Product" disabled={!canAdjust} options={productOptions(products)} value={adjForm.productId} placeholder="Type part number or name…" onChange={v => setAdjForm(f => ({ ...f, productId: v }))} />
            <Field t={t} label="Direction"><TSelect t={t} disabled={!canAdjust} value={adjForm.direction} onChange={e => setAdjForm(f => ({ ...f, direction: e.target.value, location: e.target.value === 'Increase' && f.location === 'unallocated' ? 'shop' : f.location }))}><option>Increase</option><option>Decrease</option><option>Damage</option></TSelect></Field>
            <Field t={t} label="Quantity"><TInput t={t} disabled={!canAdjust} type="number" value={adjForm.qty} onChange={e => setAdjForm(f => ({ ...f, qty: +e.target.value }))} /></Field>
            <Field t={t} label="Location">
              <TSelect t={t} disabled={!canAdjust} value={adjForm.location} onChange={e => setAdjForm(f => ({ ...f, location: e.target.value }))}>
                <option value="shop">Shop</option><option value="warehouse">Warehouse</option>
                {adjForm.direction !== 'Increase' && <option value="unallocated">Unallocated (old stock)</option>}
              </TSelect>
            </Field>
            <Btn t={t} variant="primary" disabled={!canAdjust || adjusting} onClick={submitAdjustment}>{adjusting ? 'Applying…' : 'Apply Adjustment'}</Btn>
          </div>
          <div className="mt-3"><TxnDateField t={t} label="Adjustment date" value={adjDate} onChange={setAdjDate} /></div>
          <div className="mt-3"><Field t={t} label="Reason (mandatory)"><TInput t={t} disabled={!canAdjust} value={adjForm.reason} onChange={e => setAdjForm(f => ({ ...f, reason: e.target.value }))} placeholder="e.g. Physical count correction, warehouse damage…" /></Field></div>
          <div className="mt-5 pt-4" style={{ borderTop: `1px solid ${t.border}` }}>
            <h4 className="text-sm font-semibold mb-2">Adjustment History</h4>
            <table className="w-full text-sm">
              <thead><tr style={{ borderBottom: `1px solid ${t.border}` }}>{['Date', 'Product', 'Change', 'Reference', 'User'].map(h => <th key={h} className="text-left px-3 py-2 font-medium" style={{ color: t.textFaint, fontSize: 12 }}>{h}</th>)}</tr></thead>
              <tbody>
                {movements.filter(m => m.type.startsWith('Adjustment')).map(m => (
                  <tr key={m.id} style={{ borderBottom: `1px solid ${t.border}` }}>
                    <td className="px-3 py-2 text-xs"><DateCell t={t} r={m} /></td>
                    <td className="px-3 py-2">{products.find(p => p.id === m.productId)?.name}</td>
                    <td className="px-3 py-2" style={{ color: m.qtyChange >= 0 ? t.success : t.danger }}>{m.qtyChange >= 0 ? '+' : ''}{m.qtyChange}</td>
                    <td className="px-3 py-2 text-xs">{m.reference}</td>
                    <td className="px-3 py-2 text-xs">{m.user}</td>
                  </tr>
                ))}
                {movements.filter(m => m.type.startsWith('Adjustment')).length === 0 && <tr><td colSpan={5} className="px-3 py-6 text-center text-sm" style={{ color: t.textFaint }}>No adjustments recorded yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'history' && (
        <Card t={t} className="p-4">
          <ProductMovementHistory t={t} products={products} movements={movements} />
        </Card>
      )}

      {tab === 'valuation' && (
        <Card t={t} className="p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold text-sm" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Stock Valuation by Category</h3>
            <Btn t={t} variant="secondary" icon={Download} onClick={exportValuation}>Export PDF</Btn>
          </div>
          <table className="w-full text-sm mb-4">
            <thead><tr style={{ borderBottom: `1px solid ${t.border}` }}>{['Category', 'Units', 'Value', '% of Total'].map(h => <th key={h} className="text-left px-3 py-2 font-medium" style={{ color: t.textFaint, fontSize: 12 }}>{h}</th>)}</tr></thead>
            <tbody>
              {realCategories.map(c => {
                const items = products.filter(p => p.category === c);
                const units = items.reduce((s, p) => s + p.stockQty, 0);
                const value = items.reduce((s, p) => s + p.stockQty * p.costPrice, 0);
                if (units === 0 && value === 0) return null;
                return <tr key={c} style={{ borderBottom: `1px solid ${t.border}` }}><td className="px-3 py-2">{c}</td><td className="px-3 py-2">{units}</td><td className="px-3 py-2">{fmt(value)}</td><td className="px-3 py-2">{totalValue ? ((value / totalValue) * 100).toFixed(1) : 0}%</td></tr>;
              })}
            </tbody>
          </table>
          <div className="text-right font-semibold text-base pt-2" style={{ borderTop: `1px solid ${t.border}` }}>Total Inventory Value: {money(totalValue, companyInfo.currency)}</div>
        </Card>
      )}

      {selected && <ProductDrilldown t={t} product={selected} onClose={() => setSelected(null)} movements={movements} sales={sales} purchaseOrders={purchaseOrders} suppliers={suppliers} returns={returns} companyInfo={companyInfo} />}
    </div>
  );
}

function ProductMovementHistory({ t, products, movements }) {
  const [productId, setProductId] = useState(products[0]?.id);
  const product = products.find(p => p.id === +productId);
  const list = movements.filter(m => m.productId === +productId).slice().reverse();
  let running = 0;
  const rows = list.map(m => { running += m.qtyChange; return { ...m, running }; });
  return (
    <div>
      <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
        <h3 className="font-semibold text-sm" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Stock Movement History</h3>
        <SearchSelect t={t} options={productOptions(products)} value={productId} placeholder="Type part number or name…" onChange={v => setProductId(v)} style={{ width: 260 }} />
      </div>
      <p className="text-xs mb-3" style={{ color: t.textMuted }}>Opening balance → Stock-In → Stock-Out → Returns → Adjustments → Current balance ({product?.stockQty} units)</p>
      <table className="w-full text-sm">
        <thead><tr style={{ borderBottom: `1px solid ${t.border}` }}>{['Date', 'Type', 'Change', 'Running Balance', 'Reference', 'User'].map(h => <th key={h} className="text-left px-3 py-2 font-medium" style={{ color: t.textFaint, fontSize: 12 }}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map(m => (
            <tr key={m.id} style={{ borderBottom: `1px solid ${t.border}` }}>
              <td className="px-3 py-2 text-xs"><DateCell t={t} r={m} /></td>
              <td className="px-3 py-2"><Badge t={t} tone={m.qtyChange >= 0 ? 'success' : 'danger'}>{m.type}</Badge></td>
              <td className="px-3 py-2" style={{ color: m.qtyChange >= 0 ? t.success : t.danger }}>{m.qtyChange >= 0 ? '+' : ''}{m.qtyChange}</td>
              <td className="px-3 py-2 font-medium">{m.running}</td>
              <td className="px-3 py-2 text-xs" style={{ fontFamily: "'JetBrains Mono',monospace" }}>{m.reference}</td>
              <td className="px-3 py-2 text-xs">{m.user}</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-sm" style={{ color: t.textFaint }}>No movements recorded for this product.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function ProductDrilldown({ t, product, onClose, movements, sales, purchaseOrders, suppliers, returns, companyInfo }) {
  const status = productStatus(product);
  const supplier = suppliers.find(s => s.id === product.primarySupplierId);
  const productMovements = movements.filter(m => m.productId === product.id);
  const stockIn = productMovements.filter(m => ['Purchase', 'Return-In'].includes(m.type));
  const stockOut = productMovements.filter(m => m.qtyChange < 0);
  const salesHistory = sales.filter(s => s.items.some(i => i.productId === product.id));
  const purchaseHistory = purchaseOrders.filter(po => po.items.some(i => +i.productId === product.id));
  const productReturns = returns.filter(r => r.productId === product.id);
  const adjustments = productMovements.filter(m => m.type.startsWith('Adjustment'));

  return (
    <Modal t={t} title="Product Inventory Profile" onClose={onClose} wide>
      <div className="flex items-start gap-4 mb-4 flex-wrap">
        <ProductThumb t={t} product={product} size={64} rounded="rounded-lg" />
        <div className="flex-1 min-w-[200px]">
          <h3 className="font-semibold" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>{product.name}</h3>
          <p className="text-xs flex items-center gap-1" style={{ color: t.textFaint, fontFamily: "'JetBrains Mono',monospace" }}><QrCode size={12} /> {product.sku} · {product.partNumber} · {product.barcode}</p>
          <p className="text-xs mt-1" style={{ color: t.textMuted }}>{product.category} · {product.brand} · Compatible: {product.compatibility}</p>
        </div>
        <div className="text-right">
          <Badge t={t} tone={statusTone(status)}>{status}</Badge>
          <div className="text-lg font-semibold mt-1">{product.stockQty} units</div>
          <div className="text-xs" style={{ color: t.textFaint }}>{money(product.stockQty * product.costPrice, companyInfo.currency)} value</div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4 text-xs">
        <div className="p-2 rounded" style={{ background: t.surfaceAlt }}><div style={{ color: t.textFaint }}>Min / Max</div><div className="font-medium">{product.reorderLevel} / {product.maxStock}</div></div>
        <div className="p-2 rounded" style={{ background: t.surfaceAlt }}><div style={{ color: t.textFaint }}>Cost / Sell</div><div className="font-medium">{fmt(product.costPrice)} / {fmt(product.sellPrice)}</div></div>
        <div className="p-2 rounded" style={{ background: t.surfaceAlt }}><div style={{ color: t.textFaint }}>Location</div><div className="font-medium">{product.location}</div></div>
        <div className="p-2 rounded" style={{ background: t.surfaceAlt }}><div style={{ color: t.textFaint }}>Primary Supplier</div><div className="font-medium">{supplier?.name || '—'}</div></div>
      </div>

      <DrilldownSection t={t} title={`Stock-In History (${stockIn.length})`}>
        {stockIn.map(m => <DrillRow key={m.id} t={t} left={m.date} mid={`${m.type} · ${m.reference}`} right={`+${m.qtyChange}`} tone="success" />)}
        {stockIn.length === 0 && <EmptyRow t={t} />}
      </DrilldownSection>

      <DrilldownSection t={t} title={`Stock-Out History (${stockOut.length})`}>
        {stockOut.map(m => <DrillRow key={m.id} t={t} left={m.date} mid={`${m.type} · ${m.reference}`} right={`${m.qtyChange}`} tone="danger" />)}
        {stockOut.length === 0 && <EmptyRow t={t} />}
      </DrilldownSection>

      <DrilldownSection t={t} title={`Sales History (${salesHistory.length})`}>
        {salesHistory.map(s => { const line = s.items.find(i => i.productId === product.id); return <DrillRow key={s.id} t={t} left={s.date} mid={`${s.invoiceNo} · ${s.customerName}`} right={fmt(line.qty * line.price)} tone="steel" />; })}
        {salesHistory.length === 0 && <EmptyRow t={t} />}
      </DrilldownSection>

      <DrilldownSection t={t} title={`Purchase History (${purchaseHistory.length})`}>
        {purchaseHistory.map(po => <DrillRow key={po.id} t={t} left={(po.createdAt || '').slice(0, 10)} mid={`${po.poNo} · ${po.supplierName}`} right={po.status} tone="steel" />)}
        {purchaseHistory.length === 0 && <EmptyRow t={t} />}
      </DrilldownSection>

      <DrilldownSection t={t} title={`Returns (${productReturns.length})`}>
        {productReturns.map(r => <DrillRow key={r.id} t={t} left={r.date} mid={`${r.refNo} · ${r.type} · ${r.condition}`} right={`${r.qty} units`} tone="warning" />)}
        {productReturns.length === 0 && <EmptyRow t={t} />}
      </DrilldownSection>

      <DrilldownSection t={t} title={`Adjustments (${adjustments.length})`}>
        {adjustments.map(m => <DrillRow key={m.id} t={t} left={m.date} mid={m.reference} right={`${m.qtyChange >= 0 ? '+' : ''}${m.qtyChange}`} tone={m.qtyChange >= 0 ? 'success' : 'danger'} />)}
        {adjustments.length === 0 && <EmptyRow t={t} />}
      </DrilldownSection>
    </Modal>
  );
}

function DrilldownSection({ t, title, children }) {
  return (
    <div className="mb-4">
      <h4 className="text-xs font-semibold uppercase tracking-wide mb-1.5" style={{ color: t.textFaint }}>{title}</h4>
      <div className="rounded-md overflow-hidden max-h-32 overflow-y-auto" style={{ border: `1px solid ${t.border}` }}>{children}</div>
    </div>
  );
}
function DrillRow({ t, left, mid, right, tone }) {
  const toneColor = { success: t.success, danger: t.danger, warning: t.warning, steel: t.steel }[tone] || t.text;
  return (
    <div className="flex items-center justify-between px-3 py-2 text-xs" style={{ borderBottom: `1px solid ${t.border}` }}>
      <span style={{ color: t.textFaint }} className="shrink-0">{left}</span>
      <span className="flex-1 px-3 truncate">{mid}</span>
      <span style={{ color: toneColor }} className="font-medium shrink-0">{right}</span>
    </div>
  );
}
function EmptyRow({ t }) { return <div className="px-3 py-3 text-xs text-center" style={{ color: t.textFaint }}>No records.</div>; }

/* ============================== STOCK MANAGEMENT ============================== */
/**
 * Pure function: derives opening/in/out/closing stock and sales figures for one product
 * over a date range, entirely from the real stock ledger (`movements`) — no approximation.
 * Opening stock = the running balance recorded on the last movement strictly before the
 * range starts (0 if the product has no earlier history). Closing stock is then always
 * openingStock + stockIn - stockOut, so it can never drift from what actually happened.
 */
function computeStockRow(product, movements, dateFrom, dateTo) {
  const productMovements = movements.filter(m => m.productId === product.id);

  const before = productMovements.filter(m => m.date < dateFrom).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const inRange = productMovements.filter(m => m.date >= dateFrom && m.date <= dateTo);

  const openingStock = before.length ? before[before.length - 1].balanceAfter : 0;
  const stockIn = inRange.filter(m => m.qtyChange > 0).reduce((s, m) => s + m.qtyChange, 0);
  const stockOut = inRange.filter(m => m.qtyChange < 0).reduce((s, m) => s + Math.abs(m.qtyChange), 0);
  const closingStock = openingStock + stockIn - stockOut;
  const unitsSold = inRange.filter(m => m.type === 'Sale').reduce((s, m) => s + Math.abs(m.qtyChange), 0);
  const costOfSales = unitsSold * product.costPrice;
  const totalSales = unitsSold * product.sellPrice;
  const grossProfit = totalSales - costOfSales;

  return { openingStock, stockIn, stockOut, closingStock, unitsSold, costOfSales, totalSales, grossProfit };
}

function StockManagement({ t, products, setProducts, movements, addMovement, companyInfo, role, notify, logAudit }) {
  const [dateFrom, setDateFrom] = useState(() => { const d = new Date(); d.setDate(1); return d.toISOString().slice(0, 10); });
  const [dateTo, setDateTo] = useState(todayStr());
  const [editingProduct, setEditingProduct] = useState(null);
  const canEditPrices = ['Admin', 'Manager', 'Inventory'].includes(role);

  // Safety net required by design: every product must have at least one recorded movement
  // so this report is always built from real history, never a guess. In normal use every
  // product already gets an Opening Stock entry when created — this only fires for the
  // edge case where one is somehow missing.
  useEffect(() => {
    products.forEach(p => {
      if (!movements.some(m => m.productId === p.id)) {
        addMovement(p.id, 'Opening Stock', p.stockQty, 'OPEN-BACKFILL');
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products.length]);

  const rows = products.map(p => ({ product: p, ...computeStockRow(p, movements, dateFrom, dateTo) }));
  const totals = rows.reduce((acc, r) => ({
    stockIn: acc.stockIn + r.stockIn, stockOut: acc.stockOut + r.stockOut,
    costOfSales: acc.costOfSales + r.costOfSales, totalSales: acc.totalSales + r.totalSales, grossProfit: acc.grossProfit + r.grossProfit,
  }), { stockIn: 0, stockOut: 0, costOfSales: 0, totalSales: 0, grossProfit: 0 });

  // Reuses the same edit + audit-log mechanism as the Products & Inventory page — the
  // closest existing "logged correction" flow in the app for a price change. Closing stock
  // is never part of this form; it's computed above and only ever rendered as text.
  const savePriceEdit = async (form) => {
    try {
      let product;
      try {
        ({ product } = await api.updateProduct(form.id, { ...form, rack: form.location, expectedUpdatedAt: form.updatedAt }));
      } catch (err) {
        ({ product } = await resolveConflictAndRetry(err, (current) =>
          api.updateProduct(form.id, { ...form, rack: form.location, expectedUpdatedAt: current.updated_at })
        ));
      }
      const mapped = productFromApi(product);
      const old = products.find(p => p.id === form.id);
      setProducts(prev => prev.map(p => p.id === mapped.id ? mapped : p));
      logAudit({
        action: `Edited ${mapped.name} pricing via Stock Management`, module: 'Stock Management',
        before: `Cost: ${fmt(old.costPrice)} / Sell: ${fmt(old.sellPrice)}`,
        after: `Cost: ${fmt(mapped.costPrice)} / Sell: ${fmt(mapped.sellPrice)}`,
      });
      notify(`${mapped.name} pricing updated.`);
      setEditingProduct(null);
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const exportCSV = () => exportTablePdf({ title: 'Stock Management', head: ['SKU', 'Name', 'Category', 'Qty', 'Opening', 'In', 'Out', 'Cost', 'Sell', 'Cost of Sales', 'Total Sales', 'Gross Profit', 'Closing'],
    rows: rows.map(r => [r.product.sku, r.product.name, r.product.category, r.product.stockQty, r.openingStock, r.stockIn, r.stockOut, fmt(r.product.costPrice), fmt(r.product.sellPrice), fmt(r.costOfSales), fmt(r.totalSales), fmt(r.grossProfit), r.closingStock]) }, notify);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>Stock Management</h1>
          <p className="text-sm" style={{ color: t.textMuted }}>Opening, movement, and closing stock reconciled from the real stock ledger for the selected period.</p>
        </div>
        <Btn t={t} variant="secondary" icon={Download} onClick={exportCSV}>Export PDF</Btn>
      </div>

      <Card t={t} className="p-4 flex flex-wrap items-end gap-3">
        <Field t={t} label="From"><TInput t={t} type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} /></Field>
        <Field t={t} label="To"><TInput t={t} type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} /></Field>
        {!canEditPrices && <span className="text-xs" style={{ color: t.textFaint }}>Your role can view this report but not edit pricing.</span>}
      </Card>

      <Card t={t} className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr style={{ borderBottom: `1px solid ${t.border}` }}>
              {['Product ID', 'Product', 'Category', 'Qty', 'Opening', 'Stock In', 'Stock Out', 'Cost Price', 'Selling Price', 'Cost of Sales', 'Total Sales', 'Gross Profit', 'Closing Stock'].map(h => (
                <th key={h} className="text-left px-3 py-2 font-medium whitespace-nowrap" style={{ color: t.textFaint, fontSize: 12 }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(r => {
              const p = r.product;
              const mismatch = dateTo >= todayStr() && r.closingStock !== p.stockQty;
              return (
                <tr key={p.id} style={{ borderBottom: `1px solid ${t.border}` }}>
                  <td className="px-3 py-2" style={{ fontFamily: "'JetBrains Mono',monospace", fontSize: 12 }}>{p.sku}</td>
                  <td className="px-3 py-2 font-medium whitespace-nowrap">{p.name}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{p.category}</td>
                  <td className="px-3 py-2">{p.stockQty}</td>
                  <td className="px-3 py-2">{fmt(r.openingStock)}</td>
                  <td className="px-3 py-2" style={{ color: t.success }}>{r.stockIn > 0 ? `+${fmt(r.stockIn)}` : '0'}</td>
                  <td className="px-3 py-2" style={{ color: t.danger }}>{r.stockOut > 0 ? `-${fmt(r.stockOut)}` : '0'}</td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1">{fmt(p.costPrice)}{canEditPrices && <button onClick={() => setEditingProduct(p)} title="Edit pricing"><Pencil size={12} style={{ color: t.textFaint }} /></button>}</div>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1">{fmt(p.sellPrice)}{canEditPrices && <button onClick={() => setEditingProduct(p)} title="Edit pricing"><Pencil size={12} style={{ color: t.textFaint }} /></button>}</div>
                  </td>
                  <td className="px-3 py-2">{fmt(r.costOfSales)}</td>
                  <td className="px-3 py-2">{fmt(r.totalSales)}</td>
                  <td className="px-3 py-2" style={{ color: r.grossProfit >= 0 ? t.success : t.danger }}>{fmt(r.grossProfit)}</td>
                  <td className="px-3 py-2 font-medium">
                    <div className="flex items-center gap-1.5">
                      {fmt(r.closingStock)}
                      {mismatch && <span title={`Ledger closing stock (${r.closingStock}) does not match current stock (${p.stockQty}) — check for an unrecorded movement.`}><AlertTriangle size={13} style={{ color: t.warning }} /></span>}
                    </div>
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && <tr><td colSpan={13} className="px-3 py-8 text-center text-sm" style={{ color: t.textFaint }}>No products to report on.</td></tr>}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr style={{ borderTop: `2px solid ${t.border}` }}>
                <td colSpan={5} className="px-3 py-2 text-right font-semibold text-xs" style={{ color: t.textFaint }}>TOTALS</td>
                <td className="px-3 py-2 font-semibold" style={{ color: t.success }}>+{fmt(totals.stockIn)}</td>
                <td className="px-3 py-2 font-semibold" style={{ color: t.danger }}>-{fmt(totals.stockOut)}</td>
                <td colSpan={2}></td>
                <td className="px-3 py-2 font-semibold">{fmt(totals.costOfSales)}</td>
                <td className="px-3 py-2 font-semibold">{fmt(totals.totalSales)}</td>
                <td className="px-3 py-2 font-semibold" style={{ color: totals.grossProfit >= 0 ? t.success : t.danger }}>{fmt(totals.grossProfit)}</td>
                <td></td>
              </tr>
            </tfoot>
          )}
        </table>
      </Card>

      {editingProduct && canEditPrices && (
        <ProductModal t={t} initial={editingProduct} isNew={false} onClose={() => setEditingProduct(null)} onSave={savePriceEdit} products={products} />
      )}
    </div>
  );
}
