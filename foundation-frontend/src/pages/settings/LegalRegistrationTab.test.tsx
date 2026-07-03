import { createRef } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within, act } from '@testing-library/react';
import LegalRegistrationTab from './LegalRegistrationTab';
import { API_BASE_URL } from '../../api';
import type { RegistrationInfo, TabRef } from './types';

const mockAuthFetch = vi.fn();

vi.mock('../../utils/auth', () => ({
  authFetch: (...args: unknown[]) => mockAuthFetch(...args),
}));

const baseInfo: RegistrationInfo = {
  status: 'APPLIED',
  registrationNumber: 'REG-123',
  section8Number: null,
  eightyGNumber: null,
  fcraNumber: null,
  panNumber: 'AAAAA9999A',
  appliedDate: '2026-01-15',
  approvedDate: null,
  disclosureOverride: null,
  foreignDonationsGated: true,
  taxNoteOverride: null,
  eightyGActive: false,
  fcraActive: false,
  foreignCurrencyEnabled: false,
  updatedAt: null,
  updatedBy: null,
};

function renderTab() {
  const ref = createRef<TabRef>();
  const showToast = vi.fn();
  const utils = render(<LegalRegistrationTab ref={ref} showToast={showToast} />);
  return { ref, showToast, ...utils };
}

/** Returns the parsed JSON body of the first PUT call made through authFetch. */
function putPayload(): Record<string, unknown> {
  const putCall = mockAuthFetch.mock.calls.find(
    (call) => (call[1] as RequestInit | undefined)?.method === 'PUT'
  );
  expect(putCall).toBeDefined();
  return JSON.parse((putCall![1] as RequestInit).body as string);
}

describe('LegalRegistrationTab', () => {
  beforeEach(() => {
    mockAuthFetch.mockReset();
  });

  it('loads registration info from GET /admin/registration and populates fields', async () => {
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => baseInfo });

    renderTab();

    expect(screen.getByText('Loading registration info…')).toBeInTheDocument();

    expect(await screen.findByLabelText('Primary registration number')).toHaveValue('REG-123');
    expect(mockAuthFetch).toHaveBeenCalledWith(`${API_BASE_URL}/admin/registration`);

    expect(screen.getByLabelText('PAN')).toHaveValue('AAAAA9999A');
    expect(screen.getByLabelText('Applied on')).toHaveValue('2026-01-15');

    // Status APPLIED is selected
    const appliedRadio = within(screen.getByTestId('registration-status-APPLIED')).getByRole('radio');
    expect(appliedRadio).toBeChecked();

    // Certificate fields are locked while not APPROVED
    expect(screen.getByLabelText(/Section 8 number/)).toBeDisabled();
    expect(screen.getByLabelText(/80G certificate number/)).toBeDisabled();
    // The APPROVED status-card label also mentions "FCRA numbers", so scope to the text input
    expect(screen.getByLabelText(/FCRA number/, { selector: 'input[type="text"]' })).toBeDisabled();
    expect(screen.getByLabelText('Approved on')).toBeDisabled();
  });

  it('shows the public-claims warning banner only when UNREGISTERED', async () => {
    mockAuthFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ...baseInfo, status: 'UNREGISTERED' }),
    });

    renderTab();

    expect(await screen.findByRole('status')).toHaveTextContent('Public claims locked.');

    // Switching away from UNREGISTERED hides the banner
    fireEvent.click(within(screen.getByTestId('registration-status-APPLIED')).getByRole('radio'));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('selecting APPROVED unlocks the certificate inputs', async () => {
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => baseInfo });

    renderTab();

    await screen.findByLabelText('Primary registration number');
    expect(screen.getByLabelText(/Section 8 number/)).toBeDisabled();

    fireEvent.click(
      within(screen.getByTestId('registration-status-APPROVED')).getByRole('radio')
    );

    expect(screen.getByLabelText(/Section 8 number/)).toBeEnabled();
    expect(screen.getByLabelText(/80G certificate number/)).toBeEnabled();
    expect(screen.getByLabelText(/FCRA number/, { selector: 'input[type="text"]' })).toBeEnabled();
    expect(screen.getByLabelText('Approved on')).toBeEnabled();
  });

  it('save() PUTs the edited foreign gate and tax note in the payload', async () => {
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => baseInfo });

    const { ref, showToast } = renderTab();
    await screen.findByLabelText('Primary registration number');

    // Toggle the foreign-donations gate off (fixture starts with true)
    const gate = screen.getByTestId('registration-foreign-gate');
    expect(gate).toBeChecked();
    fireEvent.click(gate);
    expect(gate).not.toBeChecked();

    // Author a custom tax note
    fireEvent.change(screen.getByTestId('registration-tax-note'), {
      target: { value: 'Donations qualify under the Irish Charitable Donation Scheme.' },
    });

    const saved: RegistrationInfo = {
      ...baseInfo,
      foreignDonationsGated: false,
      taxNoteOverride: 'Donations qualify under the Irish Charitable Donation Scheme.',
    };
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => saved });

    await act(async () => {
      await ref.current!.save();
    });

    const putCall = mockAuthFetch.mock.calls.find(
      (call) => (call[1] as RequestInit | undefined)?.method === 'PUT'
    );
    expect(putCall![0]).toBe(`${API_BASE_URL}/admin/registration`);
    expect((putCall![1] as RequestInit).headers).toEqual({ 'Content-Type': 'application/json' });

    expect(putPayload()).toEqual(
      expect.objectContaining({
        status: 'APPLIED',
        registrationNumber: 'REG-123',
        foreignDonationsGated: false,
        taxNoteOverride: 'Donations qualify under the Irish Charitable Donation Scheme.',
      })
    );
    expect(showToast).toHaveBeenCalledWith('Registration status saved', 'success');
  });

  it('save() includes the selected status and re-renders from the server response', async () => {
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => baseInfo });

    const { ref } = renderTab();
    await screen.findByLabelText('Primary registration number');

    fireEvent.click(
      within(screen.getByTestId('registration-status-APPROVED')).getByRole('radio')
    );

    const saved: RegistrationInfo = { ...baseInfo, status: 'APPROVED', section8Number: 'SEC8/2026/0001' };
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => saved });

    await act(async () => {
      await ref.current!.save();
    });

    expect(putPayload()).toEqual(expect.objectContaining({ status: 'APPROVED' }));
    // State refreshed from the PUT response body
    expect(screen.getByLabelText(/Section 8 number/)).toHaveValue('SEC8/2026/0001');
  });

  it('shows an error toast when the initial load fails', async () => {
    mockAuthFetch.mockResolvedValueOnce({ ok: false, status: 500 });

    const { showToast } = renderTab();

    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith('Failed to load registration info', 'error')
    );
  });

  it('shows the server error message as a toast when saving fails', async () => {
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => baseInfo });

    const { ref, showToast } = renderTab();
    await screen.findByLabelText('Primary registration number');

    mockAuthFetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      text: async () => 'PAN must match the 80G certificate',
    });

    await act(async () => {
      await ref.current!.save();
    });

    expect(showToast).toHaveBeenCalledWith('PAN must match the 80G certificate', 'error');
  });
});
