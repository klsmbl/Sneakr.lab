import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DesignProvider, useDesign } from '../context/DesignContext';
import { getDesign, getSavedDesigns } from '../services/api';
import { SaveExport } from './SaveExport';

jest.mock('../context/UserContext', () => ({ useUser: () => ({ user: { id: 1 } }) }));
jest.mock('../context/SubscriptionContext', () => ({
  FREE_SAVED_DESIGNS_LIMIT: 2,
  useSubscription: () => ({ tier: 'free', canExportHD: () => false }),
}));
jest.mock('../services/api', () => ({ getDesign: jest.fn(), getSavedDesigns: jest.fn(), saveDesign: jest.fn() }));

function CurrentDesign() {
  const { design } = useDesign();
  return <output data-testid="current-design">{JSON.stringify(design)}</output>;
}

afterEach(() => localStorage.clear());

test('uses the server save count and restores missing parts to the default colors', async () => {
  const legacy = { modelId: 'adidas-samba', modelName: 'Air Force 1', accentColor: '#112233', layerColors: { upper: '#334455' } };
  getSavedDesigns.mockResolvedValue({ count: 2, designs: [{ id: 4, design: legacy, created_at: '2026-12-13' }] });
  getDesign.mockResolvedValue({ design: legacy });
  localStorage.setItem('sneakr_current_design', JSON.stringify({
    modelId: 'jordan1', layerColors: { sole: '#0000FF', heel: '#FF0000' }, logoPrompt: 'Previous logo',
  }));

  render(
    <MemoryRouter>
      <DesignProvider>
        <SaveExport />
        <CurrentDesign />
      </DesignProvider>
    </MemoryRouter>
  );

  expect(await screen.findByText(/Saved designs: 2 \/ 2/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save design' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Load' }));
  expect(await screen.findByText('Design loaded.')).toBeInTheDocument();
  const restored = JSON.parse(screen.getByTestId('current-design').textContent);
  expect(restored).toMatchObject({
    modelId: 'adidas-samba', logoPrompt: '',
    layerColors: { accent: '#112233', upper: '#334455', sole: '#FFFFFF', heel: '#FFFFFF' },
  });
});
