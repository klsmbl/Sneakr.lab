/**
 * Sneakr.lab - API client for designs and authentication
 * Using Django backend on port 8000
 */

const API_BASE = (
  (process.env.REACT_APP_DJANGO_API_URL || '').trim() ||
  (process.env.REACT_APP_API_URL || '').trim() ||
  'http://localhost:8000'
).replace(/\/+$/, '');

export const PAYPAL_DEMO_MODE = process.env.REACT_APP_PAYPAL_DEMO_MODE === 'true';

export async function getLogoUsage() {
  const response = await fetch(`${API_BASE}/api/logo-helper/`, { headers: getAuthHeader() });
  if (!response.ok) throw new Error('Could not load logo usage.');
  return response.json();
}

export async function requestLogoHelper(action, prompt, concept) {
  const response = await fetch(`${API_BASE}/api/logo-helper/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
    body: JSON.stringify({ action, prompt, concept }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.error || 'The logo request failed. Please try again.');
    error.remaining = result.remaining;
    throw error;
  }
  return result;
}

export function requestVirtualTryOn(personImage, shoeImage) {
  return fetch(`${API_BASE}/api/virtual-tryon/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ person_image: personImage, shoe_image: shoeImage }),
  });
}

function normalizeListResponse(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.results)) return payload.results;
  return [];
}

function getAuthHeader() {
  const token = localStorage.getItem('token') || localStorage.getItem('access_token');
  return token ? { 'Authorization': `Bearer ${token}` } : {};
}

export async function signIn(email, password) {
  const res = await fetch(`${API_BASE}/api/auth/signin/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Sign in failed' }));
    throw new Error(err.error || 'Sign in failed');
  }
  return res.json();
}

export async function signUp(email, password, role = 'user', fullName = '') {
  const res = await fetch(`${API_BASE}/api/auth/signup/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, role, full_name: fullName }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Sign up failed' }));
    throw new Error(err.error || 'Sign up failed');
  }
  return res.json();
}

async function writeDesign(path, method, design) {
  const res = await fetch(`${API_BASE}/api/designs/${path}`, {
    method,
    headers: { 
      'Content-Type': 'application/json',
      ...getAuthHeader()
    },
    body: JSON.stringify({ design }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || err.design?.[0] || err.detail || 'Failed to save design');
  }
  return res.json();
}

export const saveDesign = design => writeDesign('', 'POST', design);
export const updateDesign = (id, design) => writeDesign(`${id}/`, 'PATCH', design);
export const duplicateDesign = id => writeDesign(`${id}/duplicate/`, 'POST');

export async function getSavedDesigns(page = 1) {
  const res = await fetch(`${API_BASE}/api/designs/?mine=1&page=${page}`, {
    headers: getAuthHeader()
  });
  if (!res.ok) throw new Error('Failed to load designs');
  const payload = await res.json();
  const designs = normalizeListResponse(payload);
  return { designs, count: payload?.count ?? designs.length, hasNext: Boolean(payload?.next) };
}

export async function getDesign(id) {
  const res = await fetch(`${API_BASE}/api/designs/${id}/`, {
    headers: getAuthHeader()
  });
  if (!res.ok) {
    if (res.status === 404) throw new Error('Design not found');
    throw new Error('Failed to load design');
  }
  return res.json();
}

export async function deleteDesign(id) {
  const res = await fetch(`${API_BASE}/api/designs/${id}/`, { 
    method: 'DELETE',
    headers: getAuthHeader()
  });
  if (!res.ok && res.status !== 204) throw new Error('Failed to delete design');
}

// Subscription and Payment APIs
export async function getSubscription(reviewBilling = false) {
  const res = await fetch(`${API_BASE}/api/subscription/${reviewBilling ? '?billing=1' : ''}`, {
    headers: getAuthHeader()
  });
  if (!res.ok) throw new Error('Failed to get subscription');
  return res.json();
}

export async function cancelSubscription() {
  const res = await fetch(`${API_BASE}/api/subscriptions/cancel/`, { method: 'POST', headers: getAuthHeader() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Could not cancel renewal.');
  return data;
}

export async function createSubscriptionOrder(plan, autoRenew = false) {
  const res = await fetch(`${API_BASE}/api/subscription/create-order/`, {
    method: 'POST',
    headers: { 
      'Content-Type': 'application/json',
      ...getAuthHeader()
    },
    body: JSON.stringify({ plan, autoRenew, demo: PAYPAL_DEMO_MODE })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to create order' }));
    throw new Error(err.error || 'Failed to create order');
  }
  return res.json();
}

export async function captureSubscriptionOrder(orderId) {
  const res = await fetch(`${API_BASE}/api/subscription/capture-order/`, {
    method: 'POST',
    headers: { 
      'Content-Type': 'application/json',
      ...getAuthHeader()
    },
    body: JSON.stringify({ orderId })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to capture order' }));
    throw new Error(err.error || 'Failed to capture order');
  }
  return res.json();
}

export async function getPaymentHistory() {
  const res = await fetch(`${API_BASE}/api/payments/history/?mine=1`, {
    headers: getAuthHeader()
  });
  if (!res.ok) throw new Error('Failed to get payment history');
  const payload = await res.json();
  return normalizeListResponse(payload);
}

// Checkout and Order APIs
export async function createCheckoutOrder(orderData) {
  const res = await fetch(`${API_BASE}/api/checkout/create-order/`, {
    method: 'POST',
    headers: { 
      'Content-Type': 'application/json',
      ...getAuthHeader()
    },
    body: JSON.stringify({ ...orderData, demo: PAYPAL_DEMO_MODE })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to create order' }));
    throw new Error(err.error || 'Failed to create order');
  }
  return res.json();
}

export async function captureCheckoutOrder(orderId) {
  const res = await fetch(`${API_BASE}/api/checkout/capture-order/`, {
    method: 'POST',
    headers: { 
      'Content-Type': 'application/json',
      ...getAuthHeader()
    },
    body: JSON.stringify({ orderId })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to capture payment' }));
    throw new Error(err.error || 'Failed to capture payment');
  }
  return res.json();
}

export async function getOrder(recordId) {
  const res = await fetch(`${API_BASE}/api/orders/${recordId}/`, {
    headers: getAuthHeader()
  });
  if (!res.ok) throw new Error('Failed to load order details');
  return res.json();
}

export async function getOrderHistory() {
  const res = await fetch(`${API_BASE}/api/checkout/orders/`, {
    headers: getAuthHeader()
  });
  if (!res.ok) throw new Error('Failed to get order history');
  const payload = await res.json();
  return normalizeListResponse(payload);
}
