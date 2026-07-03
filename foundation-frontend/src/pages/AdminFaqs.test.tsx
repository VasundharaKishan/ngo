import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AdminFaqs from './AdminFaqs';
import { API_BASE_URL } from '../api';

const mockAuthFetch = vi.fn();
const mockNavigate = vi.fn();
const mockToast = vi.fn();

vi.mock('../utils/auth', () => ({
  authFetch: (...args: unknown[]) => mockAuthFetch(...args),
}));

vi.mock('../components/useToast', () => ({
  useToast: () => mockToast,
}));

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

const faqs = [
  {
    id: 1,
    question: 'Is my donation tax deductible?',
    answer: 'Yes, under Section 80G once approved.',
    category: 'Donations',
    enabled: true,
    sortOrder: 10,
    updatedAt: null,
    updatedBy: null,
  },
  {
    id: 2,
    question: 'Where does the money go?',
    answer: 'Directly to school programmes.',
    category: null,
    enabled: false,
    sortOrder: 20,
    updatedAt: null,
    updatedBy: null,
  },
];

function renderPage() {
  return render(
    <MemoryRouter>
      <AdminFaqs />
    </MemoryRouter>
  );
}

function loginAsAdmin() {
  localStorage.setItem('adminUser', JSON.stringify({ username: 'admin' }));
}

describe('AdminFaqs', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
  });

  it('redirects to /admin/login when no adminUser is present', async () => {
    renderPage();
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/admin/login'));
    expect(mockAuthFetch).not.toHaveBeenCalled();
  });

  it('loads FAQs and renders each card with populated fields', async () => {
    loginAsAdmin();
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => faqs });

    renderPage();

    expect(await screen.findByDisplayValue('Is my donation tax deductible?')).toBeInTheDocument();
    expect(mockAuthFetch).toHaveBeenCalledWith(`${API_BASE_URL}/admin/faqs`);

    // Editor fields are populated from the loaded data
    expect(screen.getByDisplayValue('Yes, under Section 80G once approved.')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Donations')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Where does the money go?')).toBeInTheDocument();

    // Save buttons start disabled (nothing dirty yet)
    expect(screen.getByTestId('save-faq-1')).toBeDisabled();
    expect(screen.getByTestId('save-faq-1')).toHaveTextContent('Saved');
  });

  it('shows an error toast when loading fails', async () => {
    loginAsAdmin();
    mockAuthFetch.mockResolvedValueOnce({ ok: false, status: 500 });

    renderPage();

    await waitFor(() => expect(mockToast).toHaveBeenCalledWith('Failed to load FAQs', 'error'));
  });

  it('creates a new FAQ via POST with a disabled placeholder row', async () => {
    loginAsAdmin();
    mockAuthFetch
      .mockResolvedValueOnce({ ok: true, json: async () => faqs }) // initial load
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) }) // POST
      .mockResolvedValueOnce({ ok: true, json: async () => faqs }); // reload

    renderPage();
    await screen.findByDisplayValue('Is my donation tax deductible?');

    fireEvent.change(screen.getByPlaceholderText('Type the question donors are asking'), {
      target: { value: 'How do I get a receipt?' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add FAQ' }));

    await waitFor(() =>
      expect(mockAuthFetch).toHaveBeenCalledWith(
        `${API_BASE_URL}/admin/faqs`,
        expect.objectContaining({ method: 'POST' })
      )
    );
    const postCall = mockAuthFetch.mock.calls.find((c) => c[1]?.method === 'POST');
    const body = JSON.parse(postCall![1].body as string);
    expect(body.question).toBe('How do I get a receipt?');
    expect(body.enabled).toBe(false);
    expect(body.sortOrder).toBe(30); // (2 existing + 1) * 10
    expect(mockToast).toHaveBeenCalledWith(
      'FAQ created — fill in the answer and enable it',
      'success'
    );
  });

  it('rejects creating a FAQ with an empty question', async () => {
    loginAsAdmin();
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => faqs });

    renderPage();
    await screen.findByDisplayValue('Is my donation tax deductible?');

    fireEvent.click(screen.getByRole('button', { name: 'Add FAQ' }));

    expect(mockToast).toHaveBeenCalledWith('Question is required', 'error');
    expect(mockAuthFetch).toHaveBeenCalledTimes(1); // only the initial GET
  });

  it('deletes a FAQ after confirming in the ConfirmDialog', async () => {
    loginAsAdmin();
    mockAuthFetch
      .mockResolvedValueOnce({ ok: true, json: async () => faqs }) // initial load
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) }) // DELETE
      .mockResolvedValueOnce({ ok: true, json: async () => [faqs[1]] }); // reload

    renderPage();
    await screen.findByDisplayValue('Is my donation tax deductible?');

    fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0]);

    // Dialog shows the question in the message
    expect(await screen.findByTestId('confirm-dialog')).toHaveTextContent(
      'Is my donation tax deductible?'
    );
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() =>
      expect(mockAuthFetch).toHaveBeenCalledWith(
        `${API_BASE_URL}/admin/faqs/1`,
        expect.objectContaining({ method: 'DELETE' })
      )
    );
    await waitFor(() => expect(mockToast).toHaveBeenCalledWith('Deleted', 'success'));
  });

  it('cancelling the delete dialog issues no DELETE request', async () => {
    loginAsAdmin();
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => faqs });

    renderPage();
    await screen.findByDisplayValue('Is my donation tax deductible?');

    fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0]);
    fireEvent.click(await screen.findByTestId('confirm-dialog-cancel'));

    await waitFor(() => expect(screen.queryByTestId('confirm-dialog')).not.toBeInTheDocument());
    expect(mockAuthFetch).toHaveBeenCalledTimes(1); // only the initial GET
  });

  it('editing a field enables Save and PUTs the updated row', async () => {
    loginAsAdmin();
    mockAuthFetch
      .mockResolvedValueOnce({ ok: true, json: async () => faqs }) // initial load
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) }) // PUT
      .mockResolvedValueOnce({ ok: true, json: async () => faqs }); // reload

    renderPage();
    const questionInput = await screen.findByDisplayValue('Is my donation tax deductible?');

    fireEvent.change(questionInput, { target: { value: 'Is my gift tax deductible?' } });

    const saveBtn = screen.getByTestId('save-faq-1');
    expect(saveBtn).toBeEnabled();
    expect(saveBtn).toHaveTextContent('Save changes');
    fireEvent.click(saveBtn);

    await waitFor(() =>
      expect(mockAuthFetch).toHaveBeenCalledWith(
        `${API_BASE_URL}/admin/faqs/1`,
        expect.objectContaining({ method: 'PUT' })
      )
    );
    const putCall = mockAuthFetch.mock.calls.find((c) => c[1]?.method === 'PUT');
    const body = JSON.parse(putCall![1].body as string);
    expect(body).toEqual({
      question: 'Is my gift tax deductible?',
      answer: 'Yes, under Section 80G once approved.',
      category: 'Donations',
      enabled: true,
      sortOrder: 10,
    });
  });

  it('blocks saving a row whose answer was cleared', async () => {
    loginAsAdmin();
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => faqs });

    renderPage();
    await screen.findByDisplayValue('Is my donation tax deductible?');

    fireEvent.change(screen.getByDisplayValue('Yes, under Section 80G once approved.'), {
      target: { value: '   ' },
    });
    fireEvent.click(screen.getByTestId('save-faq-1'));

    expect(mockToast).toHaveBeenCalledWith('Answer is required', 'error');
    expect(mockAuthFetch).toHaveBeenCalledTimes(1); // no PUT
  });

  it('reordering shows the Save new order button and POSTs the new id order', async () => {
    loginAsAdmin();
    mockAuthFetch
      .mockResolvedValueOnce({ ok: true, json: async () => faqs }) // initial load
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) }) // reorder POST
      .mockResolvedValueOnce({ ok: true, json: async () => faqs }); // reload

    renderPage();
    await screen.findByDisplayValue('Is my donation tax deductible?');

    expect(screen.queryByTestId('faqs-save-order')).not.toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: 'Move down' })[0]);
    fireEvent.click(await screen.findByTestId('faqs-save-order'));

    await waitFor(() =>
      expect(mockAuthFetch).toHaveBeenCalledWith(
        `${API_BASE_URL}/admin/faqs/reorder`,
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ orderedIds: [2, 1] }),
        })
      )
    );
  });
});
