import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import FaqSection from './FaqSection';
import type { PublicFaq } from '../../hooks/useFaqs';

const mockUseFaqs = vi.fn();

vi.mock('../../hooks/useFaqs', () => ({
  useFaqs: () => mockUseFaqs(),
}));

const FAQS: PublicFaq[] = [
  { id: 1, question: 'Question one?', answer: 'Answer one.', category: 'Donations' },
  { id: 2, question: 'Question two?', answer: 'Para A.\n\nPara B.', category: 'donations' },
  { id: 3, question: 'Question three?', answer: 'Answer three.', category: 'Volunteering' },
  { id: 4, question: 'Question four?', answer: 'Answer four.', category: null },
  { id: 5, question: 'Question five?', answer: 'Answer five.', category: 'Donations' },
  { id: 6, question: 'Question six?', answer: 'Answer six.', category: null },
];

function renderSection(config: Record<string, unknown> = {}) {
  return render(
    <MemoryRouter>
      <FaqSection config={config} />
    </MemoryRouter>
  );
}

describe('FaqSection', () => {
  beforeEach(() => {
    mockUseFaqs.mockReset();
  });

  it('renders nothing while loading', () => {
    mockUseFaqs.mockReturnValue({ loading: true, faqs: null });
    const { container } = renderSection();
    expect(container.firstChild).toBeNull();
  });

  it('renders nothing when there are no FAQs (empty or failed fetch)', () => {
    mockUseFaqs.mockReturnValue({ loading: false, faqs: [] });
    const { container } = renderSection();
    expect(container.firstChild).toBeNull();

    mockUseFaqs.mockReturnValue({ loading: false, faqs: null });
    const { container: c2 } = renderSection();
    expect(c2.firstChild).toBeNull();
  });

  it('renders default title, at most 5 FAQs, and a link to the full page', () => {
    mockUseFaqs.mockReturnValue({ loading: false, faqs: FAQS });

    renderSection();

    expect(
      screen.getByRole('heading', { name: 'Frequently asked questions' })
    ).toBeInTheDocument();
    // Default limit is 5 of the 6 available
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    expect(screen.getByText('Question one?')).toBeInTheDocument();
    expect(screen.getByText('Question five?')).toBeInTheDocument();
    expect(screen.queryByText('Question six?')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /See all FAQs/ })).toHaveAttribute('href', '/faq');
  });

  it('uses configured title, subtitle, and limit', () => {
    mockUseFaqs.mockReturnValue({ loading: false, faqs: FAQS });

    renderSection({ title: 'Top questions', subtitle: 'Quick answers', limit: 2 });

    expect(screen.getByRole('heading', { name: 'Top questions' })).toBeInTheDocument();
    expect(screen.getByText('Quick answers')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText('Question one?')).toBeInTheDocument();
    expect(screen.getByText('Question two?')).toBeInTheDocument();
  });

  it('filters by category case-insensitively', () => {
    mockUseFaqs.mockReturnValue({ loading: false, faqs: FAQS });

    renderSection({ category: 'DONATIONS' });

    // Matches 'Donations' and 'donations' rows only
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText('Question one?')).toBeInTheDocument();
    expect(screen.getByText('Question two?')).toBeInTheDocument();
    expect(screen.getByText('Question five?')).toBeInTheDocument();
    expect(screen.queryByText('Question three?')).not.toBeInTheDocument();
    expect(screen.queryByText('Question four?')).not.toBeInTheDocument();
  });

  it('renders nothing when the category filter matches no FAQs', () => {
    mockUseFaqs.mockReturnValue({ loading: false, faqs: FAQS });
    const { container } = renderSection({ category: 'Nonexistent' });
    expect(container.firstChild).toBeNull();
  });

  it('splits multi-paragraph answers and supports expand/collapse', () => {
    mockUseFaqs.mockReturnValue({ loading: false, faqs: FAQS });

    renderSection({ category: 'donations', limit: 5 });

    expect(screen.getByText('Para A.')).toBeInTheDocument();
    expect(screen.getByText('Para B.')).toBeInTheDocument();

    const summary = screen.getByText('Question two?').closest('summary')!;
    const details = summary.closest('details')!;
    expect(details.open).toBe(false);

    fireEvent.click(summary);
    expect(details.open).toBe(true);

    fireEvent.click(summary);
    expect(details.open).toBe(false);
  });
});
