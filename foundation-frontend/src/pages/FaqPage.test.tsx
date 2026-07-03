import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import FaqPage from './FaqPage';
import type { PublicFaq } from '../hooks/useFaqs';

const mockUseFaqs = vi.fn();

vi.mock('../contexts/useConfig', () => ({
  useSiteName: () => 'Test Foundation',
  useSiteLogo: () => 'https://example.org/logo.png',
  useConfig: () => ({ config: {}, loading: false, error: null, refetch: vi.fn() }),
}));

vi.mock('../hooks/useFaqs', () => ({
  useFaqs: () => mockUseFaqs(),
}));

const FAQS: PublicFaq[] = [
  { id: 1, question: 'How do I donate?', answer: 'Use the donate button.', category: 'Donations' },
  {
    id: 2,
    question: 'Is my donation tax deductible?',
    answer: 'First paragraph.\n\nSecond paragraph.',
    category: 'Donations',
  },
  { id: 3, question: 'How can I volunteer?', answer: 'Contact us to volunteer.', category: null },
];

function renderPage() {
  return render(
    <MemoryRouter>
      <FaqPage />
    </MemoryRouter>
  );
}

describe('FaqPage', () => {
  beforeEach(() => {
    mockUseFaqs.mockReset();
  });

  it('shows a loading status while FAQs are being fetched', () => {
    mockUseFaqs.mockReturnValue({ loading: true, faqs: null });

    renderPage();

    expect(screen.getByRole('heading', { name: 'Frequently asked questions' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
  });

  it('shows an error alert when the FAQ fetch failed (faqs === null)', () => {
    mockUseFaqs.mockReturnValue({ loading: false, faqs: null });

    renderPage();

    expect(screen.getByRole('alert')).toHaveTextContent(
      "We couldn't load the FAQ list right now."
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows the empty placeholder when no FAQs are published', () => {
    mockUseFaqs.mockReturnValue({ loading: false, faqs: [] });

    renderPage();

    expect(screen.getByText('No FAQs published yet.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Contact page' })).toHaveAttribute(
      'href',
      '/contact'
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('groups FAQs by category, placing uncategorised items under General', () => {
    mockUseFaqs.mockReturnValue({ loading: false, faqs: FAQS });

    renderPage();

    expect(screen.getByRole('heading', { name: 'Donations' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'General' })).toBeInTheDocument();
    expect(screen.getByText('How do I donate?')).toBeInTheDocument();
    expect(screen.getByText('Is my donation tax deductible?')).toBeInTheDocument();
    expect(screen.getByText('How can I volunteer?')).toBeInTheDocument();

    // Categories preserve first-appearance order: Donations before General
    const groupTitles = Array.from(document.querySelectorAll('.faq-group-title')).map(
      (el) => el.textContent
    );
    expect(groupTitles).toEqual(['Donations', 'General']);
  });

  it('splits multi-paragraph answers and toggles items open and closed', () => {
    mockUseFaqs.mockReturnValue({ loading: false, faqs: FAQS });

    renderPage();

    // Multi-paragraph answer rendered as separate <p> elements
    expect(screen.getByText('First paragraph.')).toBeInTheDocument();
    expect(screen.getByText('Second paragraph.')).toBeInTheDocument();

    const summary = screen.getByText('How do I donate?').closest('summary')!;
    const details = summary.closest('details')!;
    expect(details.open).toBe(false);

    fireEvent.click(summary);
    expect(details.open).toBe(true);

    fireEvent.click(summary);
    expect(details.open).toBe(false);
  });
});
