import { StrictMode } from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { PayPalReturnPage } from './PayPalReturnPage';
import { captureCheckoutOrder, captureSubscriptionOrder } from '../services/api';

jest.mock('../services/api', () => ({
  captureCheckoutOrder: jest.fn(),
  captureSubscriptionOrder: jest.fn(),
}));

jest.mock('../context/UserContext', () => ({
  useUser: () => ({ user: { id: 123 }, loading: false, updateProfile: jest.fn() }),
}));

jest.mock('../context/SubscriptionContext', () => {
  const setTier = jest.fn();
  return { useSubscription: () => ({ setTier }) };
});

function Receipt() {
  const { state } = useLocation();
  return <h1>Receipt {state.recordId}</h1>;
}

test('captures the returned checkout token once and opens the receipt', async () => {
  captureCheckoutOrder.mockResolvedValue({ recordId: 42 });

  render(
    <StrictMode>
      <MemoryRouter initialEntries={['/paypal/return/checkout?token=SANDBOX-ORDER']}>
        <Routes>
          <Route path="/paypal/return/checkout" element={<PayPalReturnPage flow="checkout" />} />
          <Route path="/checkout/success" element={<Receipt />} />
        </Routes>
      </MemoryRouter>
    </StrictMode>
  );

  expect(await screen.findByRole('heading', { name: 'Receipt 42' })).toBeInTheDocument();
  expect(captureCheckoutOrder).toHaveBeenCalledTimes(1);
  expect(captureCheckoutOrder).toHaveBeenCalledWith('SANDBOX-ORDER');
  expect(captureSubscriptionOrder).not.toHaveBeenCalled();
});
