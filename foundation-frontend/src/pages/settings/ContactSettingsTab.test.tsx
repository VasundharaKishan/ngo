import { createRef } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import ContactSettingsTab from './ContactSettingsTab';
import { API_BASE_URL } from '../../api';
import type { ContactInfo, TabRef } from './types';

const mockAuthFetch = vi.fn();

vi.mock('../../utils/auth', () => ({
  authFetch: (...args: unknown[]) => mockAuthFetch(...args),
}));

const baseContact: ContactInfo = {
  email: 'info@ngo.org',
  showInFooter: true,
  locations: [
    {
      label: 'Head Office',
      lines: ['12 Main Street', 'Suite 4'],
      postalLabel: 'PIN',
      postalCode: '110001',
      mobile: '+91-1234567890',
    },
  ],
};

function renderTab() {
  const ref = createRef<TabRef>();
  const showToast = vi.fn();
  const utils = render(<ContactSettingsTab ref={ref} showToast={showToast} />);
  return { ref, showToast, ...utils };
}

function putCall(): [string, RequestInit] | undefined {
  return mockAuthFetch.mock.calls.find(
    (c) => (c[1] as RequestInit | undefined)?.method === 'PUT'
  ) as [string, RequestInit] | undefined;
}

describe('ContactSettingsTab', () => {
  beforeEach(() => {
    mockAuthFetch.mockReset();
  });

  it('loads contact info from GET /admin/config/contact and populates fields', async () => {
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => baseContact });

    renderTab();

    expect(screen.getByText('Loading settings...')).toBeInTheDocument();

    expect(await screen.findByLabelText('Contact Email')).toHaveValue('info@ngo.org');
    expect(mockAuthFetch).toHaveBeenCalledWith(`${API_BASE_URL}/admin/config/contact`);

    expect(screen.getByLabelText('Show contact information in footer')).toBeChecked();
    expect(screen.getByText('Location 1')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('e.g., Main Office, Branch Office')).toHaveValue('Head Office');
    expect(screen.getByPlaceholderText('Address line 1')).toHaveValue('12 Main Street');
    expect(screen.getByPlaceholderText('Address line 2')).toHaveValue('Suite 4');
    expect(screen.getByPlaceholderText('e.g., PIN, ZIP')).toHaveValue('PIN');
    expect(screen.getByPlaceholderText('e.g., 110001')).toHaveValue('110001');
    expect(screen.getByPlaceholderText('+1-234-567-8900')).toHaveValue('+91-1234567890');
  });

  it('renders the empty state when the load fails', async () => {
    mockAuthFetch.mockRejectedValueOnce(new Error('network down'));

    renderTab();

    expect(await screen.findByLabelText('Contact Email')).toHaveValue('');
    expect(screen.getByText(/No locations added yet/)).toBeInTheDocument();
  });

  it('save() PUTs every edited field in the payload', async () => {
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => baseContact });

    const { ref, showToast } = renderTab();
    await screen.findByLabelText('Contact Email');

    fireEvent.change(screen.getByLabelText('Contact Email'), {
      target: { value: 'hello@ngo.org' },
    });
    fireEvent.click(screen.getByLabelText('Show contact information in footer'));
    fireEvent.change(screen.getByPlaceholderText('e.g., Main Office, Branch Office'), {
      target: { value: 'Regional Office' },
    });
    fireEvent.change(screen.getByPlaceholderText('Address line 1'), {
      target: { value: '99 New Road' },
    });
    fireEvent.change(screen.getByPlaceholderText('e.g., PIN, ZIP'), {
      target: { value: 'ZIP' },
    });
    fireEvent.change(screen.getByPlaceholderText('e.g., 110001'), {
      target: { value: '560001' },
    });
    fireEvent.change(screen.getByPlaceholderText('+1-234-567-8900'), {
      target: { value: '+91-9999999999' },
    });

    // PUT response, then the reload GET
    mockAuthFetch.mockResolvedValueOnce({ ok: true });
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => baseContact });

    await act(async () => {
      await ref.current!.save();
    });

    const call = putCall();
    expect(call![0]).toBe(`${API_BASE_URL}/admin/config/contact`);
    expect(JSON.parse(call![1].body as string)).toEqual({
      email: 'hello@ngo.org',
      showInFooter: false,
      locations: [
        {
          label: 'Regional Office',
          lines: ['99 New Road', 'Suite 4'],
          postalLabel: 'ZIP',
          postalCode: '560001',
          mobile: '+91-9999999999',
        },
      ],
    });
    expect(showToast).toHaveBeenCalledWith('Contact information saved successfully', 'success');
  });

  it('adds and removes locations', async () => {
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => baseContact });

    renderTab();
    await screen.findByText('Location 1');

    fireEvent.click(screen.getByText('Add Location'));
    expect(screen.getByText('Location 2')).toBeInTheDocument();

    // Fill the new location's label (second label input)
    const labelInputs = screen.getAllByPlaceholderText('e.g., Main Office, Branch Office');
    fireEvent.change(labelInputs[1], { target: { value: 'Branch' } });
    expect(labelInputs[1]).toHaveValue('Branch');

    // Remove the first location; the branch becomes Location 1
    fireEvent.click(screen.getAllByText('Remove')[0]);
    expect(screen.queryByText('Location 2')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('e.g., Main Office, Branch Office')).toHaveValue('Branch');
  });

  it('adds, edits and removes address lines', async () => {
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => baseContact });

    renderTab();
    await screen.findByText('Location 1');

    fireEvent.click(screen.getByText('Add Address Line'));
    const thirdLine = screen.getByPlaceholderText('Address line 3');
    fireEvent.change(thirdLine, { target: { value: 'Near the park' } });
    expect(thirdLine).toHaveValue('Near the park');

    // Remove the second line ("Suite 4"); the third shifts up
    fireEvent.click(screen.getAllByText('✕')[1]);
    expect(screen.queryByPlaceholderText('Address line 3')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('Address line 2')).toHaveValue('Near the park');
  });

  it('rejects an invalid email without sending a PUT', async () => {
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => baseContact });

    const { ref, showToast } = renderTab();
    await screen.findByLabelText('Contact Email');

    fireEvent.change(screen.getByLabelText('Contact Email'), {
      target: { value: 'not-an-email' },
    });

    await act(async () => {
      await ref.current!.save();
    });

    expect(showToast).toHaveBeenCalledWith('Please enter a valid email address', 'error');
    expect(putCall()).toBeUndefined();
  });

  it('rejects a location without a label', async () => {
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => baseContact });

    const { ref, showToast } = renderTab();
    await screen.findByLabelText('Contact Email');

    fireEvent.change(screen.getByPlaceholderText('e.g., Main Office, Branch Office'), {
      target: { value: '   ' },
    });

    await act(async () => {
      await ref.current!.save();
    });

    expect(showToast).toHaveBeenCalledWith('Each location must have a label', 'error');
    expect(putCall()).toBeUndefined();
  });

  it('shows an error toast when the PUT throws', async () => {
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => baseContact });

    const { ref, showToast } = renderTab();
    await screen.findByLabelText('Contact Email');

    mockAuthFetch.mockRejectedValueOnce(new Error('boom'));

    await act(async () => {
      await ref.current!.save();
    });

    expect(showToast).toHaveBeenCalledWith('Failed to save contact information', 'error');
  });
});
