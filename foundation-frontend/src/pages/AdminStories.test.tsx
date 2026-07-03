import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AdminStories from './AdminStories';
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

const stories = [
  {
    id: 1,
    title: 'Back to school',
    quote: 'I can finally attend classes every day.',
    attribution: 'Priya, age 11',
    imageUrl: 'https://example.org/priya.jpg',
    programTag: 'Education',
    location: 'Patna district, Bihar',
    enabled: true,
    sortOrder: 10,
    updatedAt: null,
    updatedBy: null,
  },
  {
    id: 2,
    title: 'A new library',
    quote: 'Books arrived for the whole village.',
    attribution: 'Ravi, teacher',
    imageUrl: null,
    programTag: null,
    location: null,
    enabled: false,
    sortOrder: 20,
    updatedAt: null,
    updatedBy: null,
  },
];

function listResponse(rows = stories, publiclyVisible = false) {
  return { ok: true, json: async () => ({ rows, publiclyVisible }) };
}

function renderPage() {
  return render(
    <MemoryRouter>
      <AdminStories />
    </MemoryRouter>
  );
}

function loginAsAdmin() {
  localStorage.setItem('adminUser', JSON.stringify({ username: 'admin' }));
}

describe('AdminStories', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
  });

  it('redirects to /admin/login when no adminUser is present', async () => {
    renderPage();
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/admin/login'));
    expect(mockAuthFetch).not.toHaveBeenCalled();
  });

  it('loads stories and renders cards with populated fields', async () => {
    loginAsAdmin();
    mockAuthFetch.mockResolvedValueOnce(listResponse());

    renderPage();

    expect(await screen.findByDisplayValue('Back to school')).toBeInTheDocument();
    expect(mockAuthFetch).toHaveBeenCalledWith(`${API_BASE_URL}/admin/stories`);

    expect(screen.getByDisplayValue('I can finally attend classes every day.')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Priya, age 11')).toBeInTheDocument();
    expect(screen.getByDisplayValue('https://example.org/priya.jpg')).toBeInTheDocument();
    expect(screen.getByDisplayValue('A new library')).toBeInTheDocument();

    expect(screen.getByTestId('save-story-1')).toBeDisabled();
    expect(screen.getByTestId('save-story-1')).toHaveTextContent('Saved');
  });

  it('shows the not-publicly-visible banner when the server reports hidden stories', async () => {
    loginAsAdmin();
    mockAuthFetch.mockResolvedValueOnce(listResponse(stories, false));

    renderPage();
    await screen.findByDisplayValue('Back to school');

    expect(screen.getByRole('status')).toHaveTextContent('Not publicly visible.');
  });

  it('hides the banner when stories are publicly visible', async () => {
    loginAsAdmin();
    mockAuthFetch.mockResolvedValueOnce(listResponse(stories, true));

    renderPage();
    await screen.findByDisplayValue('Back to school');

    expect(screen.queryByText(/Not publicly visible/)).not.toBeInTheDocument();
  });

  it('shows an error toast when loading fails', async () => {
    loginAsAdmin();
    mockAuthFetch.mockResolvedValueOnce({ ok: false, status: 500 });

    renderPage();

    await waitFor(() => expect(mockToast).toHaveBeenCalledWith('Failed to load stories', 'error'));
  });

  it('creates a new story via POST with a disabled placeholder row', async () => {
    loginAsAdmin();
    mockAuthFetch
      .mockResolvedValueOnce(listResponse()) // initial load
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) }) // POST
      .mockResolvedValueOnce(listResponse()); // reload

    renderPage();
    await screen.findByDisplayValue('Back to school');

    fireEvent.change(screen.getByPlaceholderText('Short headline'), {
      target: { value: 'Clean water for the school' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add story' }));

    await waitFor(() =>
      expect(mockAuthFetch).toHaveBeenCalledWith(
        `${API_BASE_URL}/admin/stories`,
        expect.objectContaining({ method: 'POST' })
      )
    );
    const postCall = mockAuthFetch.mock.calls.find((c) => c[1]?.method === 'POST');
    const body = JSON.parse(postCall![1].body as string);
    expect(body.title).toBe('Clean water for the school');
    expect(body.enabled).toBe(false);
    expect(body.sortOrder).toBe(30); // (2 existing + 1) * 10
    expect(mockToast).toHaveBeenCalledWith(
      'Created "Clean water for the school" — fill in the details and enable it',
      'success'
    );
  });

  it('rejects creating a story with an empty title', async () => {
    loginAsAdmin();
    mockAuthFetch.mockResolvedValueOnce(listResponse());

    renderPage();
    await screen.findByDisplayValue('Back to school');

    fireEvent.click(screen.getByRole('button', { name: 'Add story' }));

    expect(mockToast).toHaveBeenCalledWith('Title is required', 'error');
    expect(mockAuthFetch).toHaveBeenCalledTimes(1); // only the initial GET
  });

  it('deletes a story after confirming in the ConfirmDialog', async () => {
    loginAsAdmin();
    mockAuthFetch
      .mockResolvedValueOnce(listResponse()) // initial load
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) }) // DELETE
      .mockResolvedValueOnce(listResponse([stories[1]])); // reload

    renderPage();
    await screen.findByDisplayValue('Back to school');

    fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0]);

    expect(await screen.findByTestId('confirm-dialog')).toHaveTextContent('Back to school');
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() =>
      expect(mockAuthFetch).toHaveBeenCalledWith(
        `${API_BASE_URL}/admin/stories/1`,
        expect.objectContaining({ method: 'DELETE' })
      )
    );
    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith('Deleted "Back to school"', 'success')
    );
  });

  it('cancelling the delete dialog issues no DELETE request', async () => {
    loginAsAdmin();
    mockAuthFetch.mockResolvedValueOnce(listResponse());

    renderPage();
    await screen.findByDisplayValue('Back to school');

    fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0]);
    fireEvent.click(await screen.findByTestId('confirm-dialog-cancel'));

    await waitFor(() => expect(screen.queryByTestId('confirm-dialog')).not.toBeInTheDocument());
    expect(mockAuthFetch).toHaveBeenCalledTimes(1); // only the initial GET
  });

  it('editing a field enables Save and PUTs the updated row', async () => {
    loginAsAdmin();
    mockAuthFetch
      .mockResolvedValueOnce(listResponse()) // initial load
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) }) // PUT
      .mockResolvedValueOnce(listResponse()); // reload

    renderPage();
    const titleInput = await screen.findByDisplayValue('Back to school');

    fireEvent.change(titleInput, { target: { value: 'Back to school again' } });

    const saveBtn = screen.getByTestId('save-story-1');
    expect(saveBtn).toBeEnabled();
    expect(saveBtn).toHaveTextContent('Save changes');
    fireEvent.click(saveBtn);

    await waitFor(() =>
      expect(mockAuthFetch).toHaveBeenCalledWith(
        `${API_BASE_URL}/admin/stories/1`,
        expect.objectContaining({ method: 'PUT' })
      )
    );
    const putCall = mockAuthFetch.mock.calls.find((c) => c[1]?.method === 'PUT');
    const body = JSON.parse(putCall![1].body as string);
    expect(body).toEqual({
      title: 'Back to school again',
      quote: 'I can finally attend classes every day.',
      attribution: 'Priya, age 11',
      imageUrl: 'https://example.org/priya.jpg',
      programTag: 'Education',
      location: 'Patna district, Bihar',
      enabled: true,
      sortOrder: 10,
    });
    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith('Saved "Back to school again"', 'success')
    );
  });

  it('blocks saving a row whose attribution was cleared', async () => {
    loginAsAdmin();
    mockAuthFetch.mockResolvedValueOnce(listResponse());

    renderPage();
    await screen.findByDisplayValue('Back to school');

    fireEvent.change(screen.getByDisplayValue('Priya, age 11'), { target: { value: '  ' } });
    fireEvent.click(screen.getByTestId('save-story-1'));

    expect(mockToast).toHaveBeenCalledWith('Attribution is required', 'error');
    expect(mockAuthFetch).toHaveBeenCalledTimes(1); // no PUT
  });

  it('reordering shows the Save new order button and POSTs the new id order', async () => {
    loginAsAdmin();
    mockAuthFetch
      .mockResolvedValueOnce(listResponse()) // initial load
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) }) // reorder POST
      .mockResolvedValueOnce(listResponse()); // reload

    renderPage();
    await screen.findByDisplayValue('Back to school');

    expect(screen.queryByTestId('stories-save-order')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Move Back to school down' }));
    fireEvent.click(await screen.findByTestId('stories-save-order'));

    await waitFor(() =>
      expect(mockAuthFetch).toHaveBeenCalledWith(
        `${API_BASE_URL}/admin/stories/reorder`,
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ orderedIds: [2, 1] }),
        })
      )
    );
    await waitFor(() => expect(mockToast).toHaveBeenCalledWith('Order saved', 'success'));
  });
});
