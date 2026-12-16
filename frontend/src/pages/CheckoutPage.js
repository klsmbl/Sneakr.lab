import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useUser } from '../context/UserContext';
import { useCart } from '../context/CartContext';
import { describeMaterials } from '../data/shoeMaterials';
import {
  createCheckoutOrder,
  captureCheckoutOrder,
  PAYPAL_DEMO_MODE
} from '../services/api';
import './CheckoutPage.css';

const SHIPPING_OPTIONS = [
  {
    id: 'standard',
    title: 'Standard Shipping',
    eta: '3-5 business days',
    price: 0,
  },
  {
    id: 'express',
    title: 'Express Shipping',
    eta: '1-2 business days',
    price: 15,
  },
];

function formatPrice(value) {
  return value === 0 ? 'Free' : `$${value.toFixed(2)}`;
}

export default function CheckoutPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, loading: accountLoading } = useUser();
  const { items, subtotal, discount, total: merchandiseTotal, recordPendingCheckout } = useCart();
  const [shippingMethod, setShippingMethod] = useState('standard');
  const [formData, setFormData] = useState(PAYPAL_DEMO_MODE ? {
    email: 'demo@example.com',
    fullName: 'Demo Shopper',
    address: '123 Sample Street',
    city: 'Manila',
    state: 'Metro Manila',
    postalCode: '1000',
    country: 'Philippines',
  } : {
    email: '',
    fullName: '',
    address: '',
    city: '',
    state: '',
    postalCode: '',
    country: ''
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const selectedShipping = SHIPPING_OPTIONS.find((option) => option.id === shippingMethod);
  const total = merchandiseTotal + selectedShipping.price;

  useEffect(() => {
    if (!accountLoading && !user) navigate('/signin', { state: { returnTo: '/checkout' } });
  }, [accountLoading, user, navigate]);

  const handleFormChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value
    }));
  };

  const handleCreateCheckoutOrder = async () => {
    setError('');
    if (Object.values(formData).some((value) => !value.trim())) {
      throw new Error('Please fill in all required fields.');
    }
    if (!formData.email.includes('@')) {
      throw new Error('Please enter a valid email address.');
    }

    return createCheckoutOrder({
      shippingMethod,
      expectedTotal: total.toFixed(2),
      items: items.map(({ modelName, designId, designName, size, quantity, layerColors, layerMaterials, logoPrompt }) => ({
        modelName, designId, designName: designName ?? '', size, quantity, layerColors, layerMaterials, logoPrompt,
      })),
      ...formData,
    });
  };

  const handleCapturePayment = async (orderId) => {
    const result = await captureCheckoutOrder(orderId);
    setError('');
    navigate('/checkout/success', { state: result });
  };

  const handlePayment = async () => {
    setLoading(true);
    try {
      const order = await handleCreateCheckoutOrder();
      recordPendingCheckout(order.id, items);
      if (PAYPAL_DEMO_MODE) {
        await handleCapturePayment(order.id);
      } else if (order.approvalUrl) {
        window.location.assign(order.approvalUrl);
      } else {
        throw new Error('PayPal did not provide a checkout link.');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (!user) {
    return null;
  }

  if (!items.length) {
    return (
      <main className="checkout-page">
        <div className="checkout-shell container-xl py-4">
          <h1 className="checkout-title">Your cart is empty</h1>
          <Link className="btn btn-primary" to="/customizer">Customize a shoe</Link>
        </div>
      </main>
    );
  }

  return (
    <div className="checkout-page">
      <div className="checkout-page__texture" aria-hidden="true" />

      <main className="checkout-shell container-xl py-4 py-lg-5">
        <header className="checkout-header">
          <button className="checkout-back" type="button" onClick={() => navigate(-1)}>
            Back
          </button>
          <h1 className="checkout-title">Checkout</h1>
          <p className="checkout-subtitle">Secure your custom sneakers and complete your order.</p>

          <ol className="checkout-progress" aria-label="Checkout steps">
            <li className="checkout-progress__step is-complete">Cart</li>
            <li className="checkout-progress__step is-complete">Information</li>
            <li className="checkout-progress__step is-complete">Shipping</li>
            <li className="checkout-progress__step is-active">Payment</li>
          </ol>
        </header>

        <section className="checkout-grid" aria-label="Checkout form and order summary">
          <div className="checkout-card checkout-form-card">
            <div className="checkout-section">
              <h2>Contact Information</h2>
              <div className="checkout-field-grid">
                <label className="checkout-field">
                  <span>Email Address</span>
                  <input 
                    type="email" 
                    name="email" 
                    placeholder="you@email.com" 
                    autoComplete="email"
                    value={formData.email}
                    onChange={handleFormChange}
                  />
                </label>
              </div>
            </div>

            <div className="checkout-section">
              <h2>Shipping Address</h2>
              <div className="checkout-field-grid">
                <label className="checkout-field checkout-field--full">
                  <span>Full Name</span>
                  <input 
                    type="text" 
                    name="fullName" 
                    placeholder="Enter full name" 
                    autoComplete="name"
                    value={formData.fullName}
                    onChange={handleFormChange}
                  />
                </label>

                <label className="checkout-field checkout-field--full">
                  <span>Address Line</span>
                  <input 
                    type="text" 
                    name="address" 
                    placeholder="Street address" 
                    autoComplete="street-address"
                    value={formData.address}
                    onChange={handleFormChange}
                  />
                </label>

                <label className="checkout-field">
                  <span>City</span>
                  <input 
                    type="text" 
                    name="city" 
                    placeholder="City" 
                    autoComplete="address-level2"
                    value={formData.city}
                    onChange={handleFormChange}
                  />
                </label>

                <label className="checkout-field">
                  <span>State / Region</span>
                  <input 
                    type="text" 
                    name="state" 
                    placeholder="State" 
                    autoComplete="address-level1"
                    value={formData.state}
                    onChange={handleFormChange}
                  />
                </label>

                <label className="checkout-field">
                  <span>Postal Code</span>
                  <input 
                    type="text" 
                    name="postalCode" 
                    placeholder="Postal code" 
                    autoComplete="postal-code"
                    value={formData.postalCode}
                    onChange={handleFormChange}
                  />
                </label>

                <label className="checkout-field">
                  <span>Country</span>
                  <input 
                    type="text" 
                    name="country" 
                    placeholder="Country" 
                    autoComplete="country-name"
                    value={formData.country}
                    onChange={handleFormChange}
                  />
                </label>
              </div>
            </div>

            <div className="checkout-section">
              <h2>Shipping Method</h2>
              <div className="shipping-options" role="radiogroup" aria-label="Shipping method">
                {SHIPPING_OPTIONS.map((option) => {
                  const checked = option.id === shippingMethod;
                  return (
                    <label className={`shipping-option ${checked ? 'is-selected' : ''}`} key={option.id}>
                      <input
                        type="radio"
                        name="shippingMethod"
                        value={option.id}
                        checked={checked}
                        onChange={() => setShippingMethod(option.id)}
                      />
                      <div>
                        <p className="shipping-option__title">{option.title}</p>
                        <p className="shipping-option__meta">{option.eta}</p>
                      </div>
                      <strong>{formatPrice(option.price)}</strong>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="checkout-section">
              <h2>Payment</h2>
              {error && (
                <div className="alert alert-danger" role="alert">
                  {error}
                </div>
              )}
              {!error && searchParams.get('payment') === 'canceled' && (
                <p role="status">PayPal checkout was canceled.</p>
              )}
              {loading && (
                <div className="alert alert-info" role="status">
                  Processing your payment...
                </div>
              )}
              {PAYPAL_DEMO_MODE && <p>Local demo. This simulates payment and creates a local test order.</p>}
              <button type="button" className="btn btn-primary" disabled={loading} onClick={handlePayment}>
                {PAYPAL_DEMO_MODE ? 'Complete demo payment' : 'Continue to PayPal'}
              </button>
            </div>
          </div>

          <aside className="checkout-card checkout-summary-card" aria-label="Order summary">
            <h2>Order Summary</h2>

            {items.map((item) => (
              <div className="summary-product" key={item.id}>
                <div className="summary-product__thumb" aria-hidden="true">
                  {item.previewImage ? (
                    <img src={item.previewImage} alt="" />
                  ) : (
                    <span>Preview</span>
                  )}
                </div>
                <div>
                  <p className="summary-product__name">{item.modelName}</p>
                  {Object.keys(item.layerMaterials || {}).length > 0 && (
                    <p className="summary-product__meta">{describeMaterials(item.layerMaterials, item.modelId)}</p>
                  )}
                  {item.designName && (
                    <p className="summary-product__meta">Design: {item.designName}</p>
                  )}
                  <p className="summary-product__meta">Size: {item.size} &middot; Quantity: {item.quantity}</p>
                </div>
              </div>
            ))}

            <div className="summary-prices">
              <div className="summary-row">
                <span>Subtotal</span>
                <span>${subtotal.toFixed(2)}</span>
              </div>
              {discount > 0 && (
                <div className="summary-row">
                  <span>Premium discount</span>
                  <span>-${discount.toFixed(2)}</span>
                </div>
              )}
              <div className="summary-row">
                <span>Shipping</span>
                <span>{formatPrice(selectedShipping.price)}</span>
              </div>
              <div className="summary-row summary-row--total">
                <span>Total</span>
                <strong>${total.toFixed(2)}</strong>
              </div>
            </div>

            <p className="checkout-trust-copy">Secure payment. Your information is protected.</p>

            <ul className="checkout-trust-list" aria-label="Trust details">
              <li>Secure Checkout</li>
              <li>Fast Production</li>
              <li>Quality Guarantee</li>
            </ul>
          </aside>
        </section>
      </main>
    </div>
  );
}
