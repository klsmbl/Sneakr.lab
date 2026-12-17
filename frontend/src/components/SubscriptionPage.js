/**
 * Sneakr.lab - Subscription & Payment Page
 */

import { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useUser } from '../context/UserContext';
import { FREE_SAVED_DESIGNS_LIMIT, useSubscription } from '../context/SubscriptionContext';
import { FREE_MODEL, FREE_COLORS, PREMIUM_COLORS, SNEAKER_MODELS, DESIGNS } from '../data/sneakerOptions';
import { FINISHES } from '../data/shoeMaterials';
import { PREMIUM_DISCOUNT_PERCENT, SHOE_UNIT_PRICE } from '../data/checkoutPricing';
import { 
  cancelSubscription, getSubscription, 
  createSubscriptionOrder, 
  captureSubscriptionOrder,
  getPaymentHistory,
  PAYPAL_DEMO_MODE
} from '../services/api';
import './SubscriptionPage.css';

const savings = SHOE_UNIT_PRICE * PREMIUM_DISCOUNT_PERCENT / 100;
const benefits = [
  ['Sneaker models', FREE_MODEL.name, `All ${SNEAKER_MODELS.length} models`],
  ['Colors', `${FREE_COLORS.length} colors`, `${PREMIUM_COLORS.length} colors plus a custom color picker`],
  ['Materials', FINISHES[0].label, FINISHES.map(f => f.label).join(', ')],
  ['Design presets', DESIGNS.filter(d => !d.premiumOnly).map(d => d.name).join(', '), DESIGNS.map(d => d.name).join(', ')],
  ['Saved designs', `Up to ${FREE_SAVED_DESIGNS_LIMIT}`, 'Unlimited'],
  ['Saved design tools', 'View only', 'View, edit and duplicate'],
  ['Price per pair', `$${SHOE_UNIT_PRICE}`, `$${SHOE_UNIT_PRICE - savings} after ${PREMIUM_DISCOUNT_PERCENT}% off`],
];

const icons = [
  'M3 7v10h18v-4l-8-2-3-5-3 3zM3 14h18',
  'M12 3a9 9 0 1 0 0 18c4 0 1-5 4-5h2c5 0 4-13-6-13M7 11h.1M10 7h.1M15 8h.1',
  'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  'M12 3l2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z',
  'M6 3h12v18l-6-4-6 4z',
  'M14 5l5 5M4 20l5-1L21 7l-5-5L4 14z',
  'M5 19L19 5M9 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M19 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
];

function Features({ premium }) {
  return <ul className="membership-features">
    {benefits.map(([label, free, paid], index) => (
      <li key={label}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={icons[index]} />
        </svg>
        <span><strong>{label}</strong> {premium ? paid : free}</span>
      </li>
    ))}
  </ul>;
}

export function SubscriptionPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, loading: signingIn, updateProfile } = useUser();
  const { setTier } = useSubscription();
  const [subscription, setSubscription] = useState(null);
  const [payments, setPayments] = useState([]);
  const [plan, setPlan] = useState('monthly');
  const [renew, setRenew] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const userId = user?.id;

  const load = useCallback(async () => {
    if (!userId) return;
    setError('');
    try {
      const data = await getSubscription(true);
      setSubscription(data);
      setTier(data.tier);
      if (data.plan && (data.auto_renew || data.tier === 'premium')) setPlan(data.plan);
      setPayments(await getPaymentHistory().catch(() => []));
    } catch (err) {
      setError(err.message);
    }
  }, [userId, setTier]);

  useEffect(() => {
    setSubscription(null);
    setPayments([]);
    setRenew(false);
    setConfirm(false);
    load();
  }, [load]);

  const premium = subscription?.tier === 'premium';
  const recurring = subscription?.auto_renew;
  const yearly = plan === 'yearly';
  const end = subscription?.ends_at && new Date(subscription.ends_at).toLocaleDateString(undefined, { dateStyle: 'long' });
  const signIn = () => navigate('/signin', { state: { returnTo: '/subscription' } });

  async function upgrade() {
    if (!user) return signIn();
    setBusy(true);
    setError('');
    try {
      const order = await createSubscriptionOrder(plan, renew);
      if (PAYPAL_DEMO_MODE) {
        const result = await captureSubscriptionOrder(order.id);
        updateProfile({ subscription: result.subscription });
        await load();
      } else if (order.approvalUrl) {
        window.location.assign(order.approvalUrl);
      } else throw new Error('PayPal did not provide a checkout link.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    setBusy(true);
    setError('');
    try {
      const updated = await cancelSubscription();
      setSubscription(updated);
      setTier(updated.tier);
      setConfirm(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const waiting = signingIn || Boolean(user && !subscription);
  return (
    <main className="membership">
      <div className="membership-wrap">
        <Link className="membership-back" to="/">← Sneakr.lab</Link>
        <h1>{premium ? 'Your membership' : 'Choose your plan'}</h1>
        {premium || recurring ? (
          <p className="membership-term">{subscription.plan ? 'Premium ' + subscription.plan : 'Premium'} · {recurring ? 'Auto-renewal on' : 'Auto-renewal off'}</p>
        ) : (
          <div role="group" aria-label="Billing period" className="membership-switch">
            {['monthly', 'yearly'].map(value => (
              <button key={value} type="button" disabled={busy} aria-pressed={plan === value}
                onClick={() => setPlan(value)}>{value === 'monthly' ? 'Monthly' : 'Yearly'}</button>
            ))}
          </div>
        )}
        {error && <p className="membership-alert" role="alert">{error} {waiting && <button onClick={load}>Retry</button>}</p>}
        {subscription?.warning && <p role="status">{subscription.warning} <button onClick={load}>Refresh plan</button></p>}
        {searchParams.get('payment') === 'canceled' && <p role="status">PayPal checkout was canceled.</p>}
        <div className="membership-grid">
          <section className="membership-card">
            <h2>Free</h2>
            <h3>Start designing</h3>
            <p>Build your first custom pair.</p>
            {waiting ? <div className="membership-action">Checking plan…</div> :
              !user ? <Link className="membership-action" to="/choose-shoe">Start for free</Link> :
              !premium ? <div className="membership-action">Your current plan</div> :
              <Link className="membership-action" to="/customizer">Open customizer</Link>}
            <div className="membership-price"><strong>$0</strong> / month</div>
            <Features premium={false} />
            <small>Free to use. Sign in to save your designs.</small>
          </section>
          <section className="membership-card membership-premium">
            <h2>Premium <span>{premium ? 'Active' : 'Recommended'}</span></h2>
            <h3>Make every pair yours</h3>
            <p>Save ${savings} per pair and keep every version.</p>
            {!premium && !recurring && subscription?.renewal_available && (
              <label className="membership-optin">
                <input type="checkbox" checked={renew} disabled={busy} onChange={e => setRenew(e.target.checked)} />
                Renew automatically every {yearly ? 'year' : 'month'}
              </label>
            )}
            {premium || recurring ? (
              <div className="membership-action">{premium ? 'Your current plan' : 'Renewal pending'}</div>
            ) : (
              <button className="membership-action" disabled={busy || waiting || Boolean(subscription?.warning)} onClick={upgrade}>
                {busy ? 'Preparing checkout…' : !user ? 'Sign in to upgrade' : PAYPAL_DEMO_MODE ? 'Try Premium demo' : 'Upgrade with PayPal'}
              </button>
            )}
            <div className="membership-price">
              <strong>{yearly ? '$99.99' : '$9.99'}</strong> / {yearly ? 'year' : 'month'}
              {yearly && <span>Save $19.89 a year</span>}
            </div>
            <div className="membership-billing">
              {premium || recurring ? <>
                <p role="status">{recurring ? 'Auto-renewal is on.' : subscription.canceled ? 'Renewal canceled.' : 'Auto-renewal is off.'}
                  {end && premium && (recurring ? ' Next payment on ' : ' Premium ends on ') + end + '.'}
                  {!recurring && ' No further payments are scheduled.'}</p>
                {recurring && (confirm ? <>
                  <p>Cancel automatic renewal? {premium && end && 'You keep Premium through ' + end + '.'}</p>
                  <button disabled={busy} onClick={cancel}>{busy ? 'Canceling…' : 'Confirm cancellation'}</button>
                  <button disabled={busy} onClick={() => setConfirm(false)}>Keep plan</button>
                </> : <button onClick={() => setConfirm(true)}>Cancel subscription</button>)}
              </> : <>
                <p>{renew ? 'Cancel anytime to stop future payments.' : 'One payment. No automatic renewal.'}</p>
              </>}
              {PAYPAL_DEMO_MODE && <small>Demo payments are simulated.</small>}
            </div>
            <Features premium />
          </section>
        </div>
        <p className="membership-term">Prices in USD. Shipping is calculated at checkout.</p>
        {user && payments.length > 0 && (
          <details className="membership-history">
            <summary>Payment history</summary>
            {payments.map(payment => <div key={payment.id}>
              <span>{new Date(payment.created_at).toLocaleDateString()}</span>
              <span>{payment.subscription_months === 1 ? 'Monthly' : 'Yearly'}</span>
              <span>${payment.amount}</span><span>{payment.status.toLowerCase()}</span>
            </div>)}
          </details>
        )}
      </div>
    </main>
  );
}
