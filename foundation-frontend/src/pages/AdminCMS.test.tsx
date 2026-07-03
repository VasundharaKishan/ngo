import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AdminCMS from './AdminCMS';
import { API_BASE_URL } from '../config/constants';

const mockAuthFetch = vi.fn();
const mockNavigate = vi.fn();

vi.mock('../utils/auth', () => ({
  authFetch: (...args: unknown[]) => mockAuthFetch(...args),
}));

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

const testimonialData = [
  { id: 't1', authorName: 'Alice', authorTitle: 'Donor', testimonialText: 'Great work', displayOrder: 1, active: true },
];

const statsData = [
  { id: 's1', statLabel: 'Impact', statValue: '1000+', icon: '⭐', displayOrder: 1, active: true },
];

describe('AdminCMS', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockNavigate.mockReset();
    localStorage.clear();
  });

  it('redirects to login when no admin user is present', async () => {
    render(
      <MemoryRouter>
        <AdminCMS />
      </MemoryRouter>
    );

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/admin/login'));
  });

  it('loads testimonials by default and fetches stats when tab changes', async () => {
    localStorage.setItem('adminUser', JSON.stringify({ username: 'admin' }));

    mockAuthFetch
      .mockResolvedValueOnce({ ok: true, json: async () => testimonialData })
      .mockResolvedValueOnce({ ok: true, json: async () => statsData });

    render(
      <MemoryRouter>
        <AdminCMS />
      </MemoryRouter>
    );

    expect(await screen.findByText('Alice')).toBeInTheDocument();
    expect(mockAuthFetch).toHaveBeenCalledWith(`${API_BASE_URL}/admin/cms/testimonials`);

    fireEvent.click(screen.getByRole('button', { name: /Statistics/i }));

    await waitFor(() => expect(mockAuthFetch).toHaveBeenCalledWith(`${API_BASE_URL}/admin/cms/stats`));
    expect(screen.getByText('Impact')).toBeInTheDocument();
    expect(screen.getByText('1000+')).toBeInTheDocument();
  });

  it('clicking Delete on a testimonial calls handleDelete with confirmation', async () => {
    localStorage.setItem('adminUser', JSON.stringify({ username: 'admin' }));

    mockAuthFetch
      .mockResolvedValueOnce({ ok: true, json: async () => testimonialData }) // initial load
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) })             // DELETE
      .mockResolvedValueOnce({ ok: true, json: async () => [] });              // reload

    render(
      <MemoryRouter>
        <AdminCMS />
      </MemoryRouter>
    );

    const deleteBtn = await screen.findByRole('button', { name: /Delete/i });
    fireEvent.click(deleteBtn);

    // Wait for ConfirmDialog to appear and click the confirm button
    const confirmBtn = await screen.findByTestId('confirm-dialog-confirm');
    fireEvent.click(confirmBtn);

    await waitFor(() =>
      expect(mockAuthFetch).toHaveBeenCalledWith(
        `${API_BASE_URL}/admin/cms/testimonials/t1`,
        expect.objectContaining({ method: 'DELETE' })
      )
    );
  });

  it('clicking Add Testimonial shows the testimonial form', async () => {
    localStorage.setItem('adminUser', JSON.stringify({ username: 'admin' }));

    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => testimonialData });

    render(
      <MemoryRouter>
        <AdminCMS />
      </MemoryRouter>
    );

    await screen.findByText('Alice');
    fireEvent.click(screen.getByRole('button', { name: /\+ Add Testimonial/i }));

    expect(screen.getByPlaceholderText('Author Name')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Testimonial Text')).toBeInTheDocument();
  });

  it('submitting testimonial form calls handleSave (POST)', async () => {
    localStorage.setItem('adminUser', JSON.stringify({ username: 'admin' }));

    mockAuthFetch
      .mockResolvedValueOnce({ ok: true, json: async () => [] })              // initial load (empty)
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) })             // POST
      .mockResolvedValueOnce({ ok: true, json: async () => [] });              // reload

    render(
      <MemoryRouter>
        <AdminCMS />
      </MemoryRouter>
    );

    await waitFor(() => expect(mockAuthFetch).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: /\+ Add Testimonial/i }));

    fireEvent.change(screen.getByPlaceholderText('Author Name'), {
      target: { value: 'New Author' },
    });
    fireEvent.change(screen.getByPlaceholderText('Testimonial Text'), {
      target: { value: 'Amazing foundation!' },
    });

    fireEvent.submit(screen.getByPlaceholderText('Author Name').closest('form')!);

    await waitFor(() =>
      expect(mockAuthFetch).toHaveBeenCalledWith(
        `${API_BASE_URL}/admin/cms/testimonials`,
        expect.objectContaining({ method: 'POST' })
      )
    );
  });

  it('clicking Add Stat in Statistics tab shows StatForm', async () => {
    localStorage.setItem('adminUser', JSON.stringify({ username: 'admin' }));

    mockAuthFetch
      .mockResolvedValueOnce({ ok: true, json: async () => testimonialData }) // testimonials
      .mockResolvedValueOnce({ ok: true, json: async () => statsData });      // stats

    render(
      <MemoryRouter>
        <AdminCMS />
      </MemoryRouter>
    );

    await screen.findByText('Alice');
    fireEvent.click(screen.getByRole('button', { name: /Statistics/i }));
    await screen.findByText('Impact');

    fireEvent.click(screen.getByRole('button', { name: /\+ Add Stat/i }));

    expect(screen.getByPlaceholderText('Stat Label')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Stat Value')).toBeInTheDocument();
  });

  it('triggers all StatForm onChange handlers', async () => {
    localStorage.setItem('adminUser', JSON.stringify({ username: 'admin' }));

    mockAuthFetch
      .mockResolvedValueOnce({ ok: true, json: async () => testimonialData })
      .mockResolvedValueOnce({ ok: true, json: async () => statsData });

    render(
      <MemoryRouter>
        <AdminCMS />
      </MemoryRouter>
    );

    await screen.findByText('Alice');
    fireEvent.click(screen.getByRole('button', { name: /Statistics/i }));
    await screen.findByText('Impact');
    fireEvent.click(screen.getByRole('button', { name: /\+ Add Stat/i }));

    // Fire all onChange handlers in StatForm
    fireEvent.change(screen.getByPlaceholderText('Stat Label'), { target: { value: 'Kids Helped' } });
    fireEvent.change(screen.getByPlaceholderText('Stat Value'), { target: { value: '500+' } });
    fireEvent.change(screen.getByPlaceholderText('Icon (emoji or text)'), { target: { value: '🌟' } });
    fireEvent.change(screen.getByPlaceholderText('Display Order'), { target: { value: '3' } });
    const activeCheckbox = screen.getAllByRole('checkbox')[0];
    fireEvent.change(activeCheckbox, { target: { checked: false } });

    expect((screen.getByPlaceholderText('Stat Label') as HTMLInputElement).value).toBe('Kids Helped');
  });

  it('triggers TestimonialForm onChange handlers', async () => {
    localStorage.setItem('adminUser', JSON.stringify({ username: 'admin' }));

    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => [] }); // empty testimonials

    render(
      <MemoryRouter>
        <AdminCMS />
      </MemoryRouter>
    );

    await waitFor(() => expect(mockAuthFetch).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: /\+ Add Testimonial/i }));

    // Fire all onChange handlers
    fireEvent.change(screen.getByPlaceholderText('Author Name'), { target: { value: 'Jane' } });
    fireEvent.change(screen.getByPlaceholderText('Author Title'), { target: { value: 'Volunteer' } });
    fireEvent.change(screen.getByPlaceholderText('Testimonial Text'), { target: { value: 'Wonderful!' } });
    fireEvent.change(screen.getByPlaceholderText('Display Order'), { target: { value: '2' } });
    const activeCheckbox = screen.getAllByRole('checkbox')[0];
    fireEvent.change(activeCheckbox, { target: { checked: false } });

    expect((screen.getByPlaceholderText('Author Name') as HTMLInputElement).value).toBe('Jane');
  });

  it('submits StatForm to call handleSave (POST)', async () => {
    localStorage.setItem('adminUser', JSON.stringify({ username: 'admin' }));

    mockAuthFetch
      .mockResolvedValueOnce({ ok: true, json: async () => testimonialData })
      .mockResolvedValueOnce({ ok: true, json: async () => [] })  // stats (empty)
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) }) // POST
      .mockResolvedValueOnce({ ok: true, json: async () => [] }); // reload

    render(
      <MemoryRouter>
        <AdminCMS />
      </MemoryRouter>
    );

    await screen.findByText('Alice');
    fireEvent.click(screen.getByRole('button', { name: /Statistics/i }));
    await waitFor(() => expect(mockAuthFetch).toHaveBeenCalledWith(`${API_BASE_URL}/admin/cms/stats`));

    fireEvent.click(screen.getByRole('button', { name: /\+ Add Stat/i }));

    fireEvent.change(screen.getByPlaceholderText('Stat Label'), { target: { value: 'Schools Built' } });
    fireEvent.change(screen.getByPlaceholderText('Stat Value'), { target: { value: '42' } });

    fireEvent.submit(screen.getByPlaceholderText('Stat Label').closest('form')!);

    await waitFor(() =>
      expect(mockAuthFetch).toHaveBeenCalledWith(
        `${API_BASE_URL}/admin/cms/stats`,
        expect.objectContaining({ method: 'POST' })
      )
    );
  });


  it('switching to Page Content tab loads cms content records', async () => {
    localStorage.setItem('adminUser', JSON.stringify({ username: 'admin' }));
    const contentData = [
      { id: 'pc1', section: 'about', contentKey: 'mission', contentType: 'text', contentValue: 'Our mission text', displayOrder: 1, active: true },
    ];

    mockAuthFetch
      .mockResolvedValueOnce({ ok: true, json: async () => testimonialData })
      .mockResolvedValueOnce({ ok: true, json: async () => contentData });

    render(
      <MemoryRouter>
        <AdminCMS />
      </MemoryRouter>
    );

    await screen.findByText('Alice');
    fireEvent.click(screen.getByRole('button', { name: /Page Content/i }));

    await waitFor(() =>
      expect(mockAuthFetch).toHaveBeenCalledWith(`${API_BASE_URL}/admin/cms/content`)
    );
    expect(await screen.findByText('about · mission')).toBeInTheDocument();
    expect(screen.getByText('Our mission text')).toBeInTheDocument();
  });

  it('submits PageContentForm to call handleSave (POST)', async () => {
    localStorage.setItem('adminUser', JSON.stringify({ username: 'admin' }));

    mockAuthFetch
      .mockResolvedValueOnce({ ok: true, json: async () => testimonialData })
      .mockResolvedValueOnce({ ok: true, json: async () => [] })  // content (empty)
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) }) // POST
      .mockResolvedValueOnce({ ok: true, json: async () => [] }); // reload

    render(
      <MemoryRouter>
        <AdminCMS />
      </MemoryRouter>
    );

    await screen.findByText('Alice');
    fireEvent.click(screen.getByRole('button', { name: /Page Content/i }));
    await waitFor(() => expect(mockAuthFetch).toHaveBeenCalledWith(`${API_BASE_URL}/admin/cms/content`));

    fireEvent.click(screen.getByRole('button', { name: /\+ Add Content/i }));

    fireEvent.change(screen.getByPlaceholderText('Section (e.g. about, legal_terms)'), { target: { value: 'about' } });
    fireEvent.change(screen.getByPlaceholderText('Key (e.g. mission, description)'), { target: { value: 'mission' } });
    fireEvent.change(screen.getByPlaceholderText('Content'), { target: { value: 'Updated mission statement' } });

    fireEvent.submit(screen.getByPlaceholderText('Content').closest('form')!);

    await waitFor(() =>
      expect(mockAuthFetch).toHaveBeenCalledWith(
        `${API_BASE_URL}/admin/cms/content`,
        expect.objectContaining({ method: 'POST' })
      )
    );
  });

  it('clicking Edit on a page content record opens it in the form', async () => {
    localStorage.setItem('adminUser', JSON.stringify({ username: 'admin' }));
    const contentData = [
      { id: 'pc2', section: 'legal_terms', contentKey: 'body', contentType: 'html', contentValue: '<p>Terms</p>', displayOrder: 1, active: true },
    ];

    mockAuthFetch
      .mockResolvedValueOnce({ ok: true, json: async () => testimonialData })
      .mockResolvedValueOnce({ ok: true, json: async () => contentData });

    render(
      <MemoryRouter>
        <AdminCMS />
      </MemoryRouter>
    );

    await screen.findByText('Alice');
    fireEvent.click(screen.getByRole('button', { name: /Page Content/i }));
    await screen.findByText('legal_terms · body');

    fireEvent.click(screen.getByRole('button', { name: /^Edit$/i }));
    expect((screen.getByPlaceholderText('Section (e.g. about, legal_terms)') as HTMLInputElement).value).toBe('legal_terms');

    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
    await waitFor(() => expect(screen.getByText('legal_terms · body')).toBeInTheDocument());
  });
});
