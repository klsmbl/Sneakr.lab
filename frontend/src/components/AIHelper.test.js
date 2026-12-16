import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AIHelper } from './AIHelper';
import { DesignProvider, useDesign } from '../context/DesignContext';
import { getLogoUsage, requestLogoHelper } from '../services/api';

jest.mock('../context/UserContext', () => ({ useUser: () => ({ user: { id: 1 } }) }));
jest.mock('../services/api', () => ({ getLogoUsage: jest.fn(), requestLogoHelper: jest.fn() }));

function AppliedDesign() {
  const { design } = useDesign();
  return <output data-testid="applied-logo">{design.logoUrl}</output>;
}

afterEach(() => localStorage.clear());

test('generates only the chosen logo and applies it to the saved design state', async () => {
  const logoUrl = 'data:image/png;base64,cG5n';
  getLogoUsage.mockResolvedValue({ remaining: { ideas: 3, image: 3 } });
  requestLogoHelper.mockResolvedValueOnce({
    ideas: [
      { name: 'Mountain', description: 'A mountain silhouette' },
      { name: 'Initials', description: 'Two stacked letters' },
      { name: 'Trail', description: 'A winding trail' },
    ],
    remaining: { ideas: 2, image: 3 },
  }).mockResolvedValueOnce({ logoUrl, remaining: { ideas: 2, image: 2 } });

  render(<MemoryRouter><DesignProvider><AIHelper /><AppliedDesign /></DesignProvider></MemoryRouter>);
  fireEvent.change(screen.getByLabelText('Describe your logo'), { target: { value: 'Hiking logo' } });
  fireEvent.click(screen.getByRole('button', { name: 'Generate ideas' }));
  fireEvent.click(await screen.findByRole('radio', { name: /trail/i }));
  fireEvent.click(screen.getByRole('button', { name: 'Generate selected logo' }));
  expect(await screen.findByAltText('Generated logo preview')).toHaveAttribute('src', logoUrl);
  expect(screen.getByTestId('applied-logo')).toHaveTextContent(/^$/);
  fireEvent.click(screen.getByRole('button', { name: 'Apply to shoe' }));

  expect(requestLogoHelper).toHaveBeenNthCalledWith(1, 'ideas', 'Hiking logo', undefined);
  expect(requestLogoHelper).toHaveBeenNthCalledWith(2, 'image', 'Hiking logo', 'A winding trail');
  expect(screen.getByTestId('applied-logo')).toHaveTextContent(logoUrl);
  expect(JSON.parse(localStorage.getItem('sneakr_current_design')).logoUrl).toBe(logoUrl);
});
