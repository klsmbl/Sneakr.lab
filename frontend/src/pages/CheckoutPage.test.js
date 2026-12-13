import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { CartProvider } from '../context/CartContext';
import { captureCheckoutOrder, createCheckoutOrder, getOrder } from '../services/api';
import CheckoutPage from './CheckoutPage';
import CheckoutSuccessPage from './CheckoutSuccessPage';

jest.mock('../context/UserContext', () => ({
  useUser: () => ({ user: { id: 1 }, loading: false }),
}));
jest.mock('../context/SubscriptionContext', () => ({
  useSubscription: () => ({ tier: 'premium' }),
}));
jest.mock('../services/api', () => ({
  PAYPAL_DEMO_MODE: true,
  createCheckoutOrder: jest.fn(),
  captureCheckoutOrder: jest.fn(),
  getOrder: jest.fn(),
}));

afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

test('checks out the cart sizes and quantities at the current Premium price', async () => {
  const items = [
    { id: 'air-force', modelName: 'Air Force 1', size: 'US 8', quantity: 2, unitPrice: 120 },
    { id: 'converse', modelName: 'Converse Chuck Taylor', size: 'US 11', quantity: 1, unitPrice: 120 },
  ];
  localStorage.setItem('sneakr_cart_items', JSON.stringify(items));
  createCheckoutOrder.mockResolvedValue({ id: 'DEMO-CART' });
  captureCheckoutOrder.mockResolvedValue({ recordId: 42, orderId: 'DEMO-CART', demo: true });
  getOrder.mockResolvedValue({
    paypal_order_id: 'DEMO-CART', status: 'COMPLETED', amount: '339.00',
    shipping_method: 'express',
    line_items: items.map(({ modelName, size, quantity }) => ({ model_name: modelName, size, quantity })),
  });

  render(
    <CartProvider>
      <MemoryRouter initialEntries={['/checkout']}>
        <Routes>
          <Route path="/checkout" element={<CheckoutPage />} />
          <Route path="/checkout/success" element={<CheckoutSuccessPage />} />
        </Routes>
      </MemoryRouter>
    </CartProvider>
  );

  fireEvent.click(screen.getByRole('radio', { name: /express shipping/i }));
  expect(screen.getByText('$339.00')).toBeInTheDocument();
  expect(screen.getByText('-$36.00')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Complete demo payment' }));

  expect(await screen.findByText(/Size US 11.*Quantity 1/)).toBeInTheDocument();
  expect(screen.getByText(/Size US 8.*Quantity 2/)).toBeInTheDocument();
  expect(createCheckoutOrder).toHaveBeenCalledWith(expect.objectContaining({
    expectedTotal: '339.00', shippingMethod: 'express',
    items: items.map(({ modelName, size, quantity }) => expect.objectContaining({ modelName, size, quantity })),
  }));
  expect(captureCheckoutOrder).toHaveBeenCalledWith('DEMO-CART');
  expect(JSON.parse(localStorage.getItem('sneakr_cart_items'))).toEqual([]);
});

test('shows where to find the order without claiming an email was sent', async () => {
  getOrder.mockResolvedValue({ paypal_order_id: 'SANDBOX-ORDER', amount: '120.00', status: 'COMPLETED' });
  render(
    <CartProvider>
      <MemoryRouter initialEntries={[{ pathname: '/checkout/success', state: { orderId: 'SANDBOX-ORDER', recordId: 42 } }]}>
        <CheckoutSuccessPage />
      </MemoryRouter>
    </CartProvider>
  );

  expect(await screen.findByText('View your order confirmation and status in My Orders.')).toBeInTheDocument();
  expect(screen.queryByText(/confirmation email|check your email/i)).not.toBeInTheDocument();
});
