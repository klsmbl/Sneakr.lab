import { render, screen } from '@testing-library/react';
import App from './App';

test('renders the sneaker design entry point', () => {
  render(<App />);
  expect(screen.getByRole('button', { name: /start designing your shoes/i })).toBeInTheDocument();
});
