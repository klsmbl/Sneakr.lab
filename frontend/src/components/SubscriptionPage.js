/**
 * Sneakr.lab - Subscription & Payment Page
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useUser } from '../context/UserContext';
import { useSubscription } from '../context/SubscriptionContext';
import { 
  getSubscription, 
  createSubscriptionOrder, 
  captureSubscriptionOrder,
  getPaymentHistory,
  PAYPAL_DEMO_MODE
} from '../services/api';
import './SubscriptionPage.css';

export function SubscriptionPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, updateProfile } = useUser();
  const { setTier } = useSubscription();
  const [subscription, setSubscription] = useState(null);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [paying, setPaying] = useState(false);
  const plansRef = useRef(null);

  const loadSubscriptionData = useCallback(async () => {
    try {
      setLoading(true);
      const [subData, paymentData] = await Promise.all([
        getSubscription(),
        getPaymentHistory()
      ]);
      setSubscription(subData);
      setPayments(paymentData);
      setTier(subData.tier);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [setTier]);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }

    loadSubscriptionData();
  }, [user, loadSubscriptionData]);

  const handleUpgrade = async (plan) => {
    setError('');
    const result = await createSubscriptionOrder(plan);
    return result;
  };

  const capturePayment = async (orderId) => {
    const result = await captureSubscriptionOrder(orderId);
    setTier(result.subscription);
    updateProfile({ subscription: result.subscription });
    await loadSubscriptionData();
  };

  const handlePayment = async (plan) => {
    setPaying(true);
    try {
      const order = await handleUpgrade(plan);
      if (PAYPAL_DEMO_MODE) {
        await capturePayment(order.id);
      } else if (order.approvalUrl) {
        window.location.assign(order.approvalUrl);
      } else {
        throw new Error('PayPal did not provide a checkout link.');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setPaying(false);
    }
  };

  const renderPayment = (plan) => {
    if (subscription?.tier === 'premium') return <p>Current plan</p>;
    const label = PAYPAL_DEMO_MODE ? `Try ${plan} demo` : 'Continue to PayPal';
    return (
      <button type="button" className="btn btn-primary" disabled={paying} onClick={() => handlePayment(plan)}>
        {paying ? 'Preparing payment?' : label}
      </button>
    );
  };

  if (!user) {
    return (
      <div className="subscription-page">
        <div className="subscription-auth-required">
          <h1>Upgrade to Premium</h1>
          <p>Create an account or sign in to access Premium membership.</p>
          <button type="button" className="subscription-cta-btn" onClick={() => navigate('/signin', { state: { returnTo: '/subscription' } })}>
            Sign In / Create Account
          </button>
        </div>
      </div>
    );
  }

  if (loading) {
    return <div className="subscription-page"><p className="subscription-loading">Loading premium details...</p></div>;
  }

  return (
    <div className="subscription-page">
      <section className="premium-hero">
        <h1>Upgrade to Premium</h1>
        <p>
          Unlock advanced customization tools, priority production, and exclusive design features.
        </p>
        {subscription?.tier === 'premium' ? (
          <p className="premium-hero__status">You are already on Premium.</p>
        ) : (
          <button
            type="button"
            className="subscription-cta-btn"
            onClick={() => plansRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          >
            Upgrade Now
          </button>
        )}
      </section>

      <section className="premium-features-grid" aria-label="Premium feature highlights">
        <article className="premium-feature-card">
          <h3>Advanced Customization Options</h3>
          <p>Access expanded design controls and advanced material combinations.</p>
        </article>
        <article className="premium-feature-card">
          <h3>Priority Order Processing</h3>
          <p>Move your custom pair to the front of the production queue.</p>
        </article>
        <article className="premium-feature-card">
          <h3>Exclusive Sneaker Templates</h3>
          <p>Unlock limited and premium-only base templates for unique drops.</p>
        </article>
        <article className="premium-feature-card">
          <h3>Early Access to New Features</h3>
          <p>Get first access to upcoming tools and new customization modules.</p>
        </article>
      </section>
      
      {error && <div className="alert alert-danger">{error}</div>}
      {!error && searchParams.get('payment') === 'canceled' && (
        <p role="status">PayPal checkout was canceled.</p>
      )}

      <div className="current-status">
        <h3>Current Plan</h3>
        <p>
          <strong>{subscription?.tier === 'premium' ? 'Premium' : 'Free'}</strong>
          {subscription?.subscription_date && (
            <span> - Since {new Date(subscription.subscription_date).toLocaleDateString()}</span>
          )}
        </p>
      </div>

      <section className="pricing-plans" ref={plansRef}>
        <div className="plan premium-plan">
          <h2>Premium Monthly</h2>
          <p className="price">$9.99<span>/month</span></p>
          {renderPayment('monthly')}
        </div>

        <div className="plan premium-plan">
          <h2>Premium Yearly</h2>
          <p className="price">$99.99<span>/year</span></p>
          <p className="savings">Save $19.89 vs monthly</p>
          {renderPayment('yearly')}
        </div>
      </section>

      {payments.length > 0 && (
        <div className="payment-history">
          <h3>Payment History</h3>
          <table className="table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Amount</th>
                <th>Plan</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {payments.map(payment => (
                <tr key={payment.id}>
                  <td>{new Date(payment.created_at).toLocaleDateString()}</td>
                  <td>${payment.amount}</td>
                  <td>{payment.subscription_months === 1 ? 'Monthly' : 'Yearly'} ({payment.subscription_months}mo)</td>
                  <td>
                    <span className={`badge bg-${payment.status === 'COMPLETED' ? 'success' : payment.status === 'CREATED' ? 'warning' : 'danger'}`}>
                      {payment.paypal_order_id?.startsWith('DEMO-') ? `Demo ${payment.status.toLowerCase()}` : payment.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {PAYPAL_DEMO_MODE && <p className="info-box">PayPal demo. Premium is activated for this local account with a simulated payment.</p>}
    </div>
  );
}
