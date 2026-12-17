import { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useUser } from '../context/UserContext';
import { useSubscription } from '../context/SubscriptionContext';
import { captureCheckoutOrder, captureSubscriptionOrder } from '../services/api';

export function PayPalReturnPage({ flow }) {
  const { user, loading, updateProfile } = useUser();
  const { setTier } = useSubscription();
  const { pathname } = useLocation();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const orderId = (flow === 'subscription' && searchParams.get('subscription_id')) || searchParams.get('token');
  const [error, setError] = useState('');
  const attempt = useRef(null);
  const accountActions = useRef(updateProfile);

  useEffect(() => {
    accountActions.current = updateProfile;
  }, [updateProfile]);

  useEffect(() => {
    if (!user?.id || !orderId) return;

    let active = true;
    const key = `${flow}/${orderId}/${user.id}`;
    if (attempt.current?.key !== key) {
      const capture = flow === 'checkout' ? captureCheckoutOrder : captureSubscriptionOrder;
      attempt.current = { key, result: capture(orderId) };
    }

    attempt.current.result.then((result) => {
      if (!active) return;

      if (flow === 'checkout') {
        navigate('/checkout/success', { replace: true, state: result });
        return;
      }

      accountActions.current({ subscription: result.subscription });
      setTier(result.subscription);
      navigate('/subscription', { replace: true });
    }).catch((err) => {
      if (active) setError(err.message || 'Could not confirm your PayPal payment.');
    });

    return () => { active = false; };
  }, [flow, orderId, user?.id, navigate, setTier]);

  if (!loading && !user && orderId) {
    return <Navigate to="/signin" replace state={{ returnTo: pathname, paymentToken: orderId }} />;
  }

  return (
    <main className="container py-5">
      <h1>PayPal checkout</h1>
      {error || !orderId ? (
        <>
          <p role="alert">{error || 'PayPal did not provide an order ID.'}</p>
          {error && <button type="button" className="btn btn-primary me-2" onClick={() => window.location.reload()}>Retry confirmation</button>}
          <button type="button" className="btn btn-outline-secondary" onClick={() => navigate(`/${flow}`, { replace: true })}>Back</button>
        </>
      ) : <p role="status">Confirming your payment with PayPal?</p>}
    </main>
  );
}
