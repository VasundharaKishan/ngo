import { useEffect, useState, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet-async';
import { RiSearchLine } from 'react-icons/ri';
import { api, type Campaign } from '../api';
import CampaignCard from '../components/CampaignCard';
import { useCampaignsPerPage, useSiteName, useSiteLogo } from '../contexts/useConfig';
import { refreshScrollAnimations } from '../utils/scrollAnimations';
import SkeletonLoader from '../components/SkeletonLoader';
import './CampaignList.css';

/** Strip HTML tags so full-description search works even with WYSIWYG markup */
const stripHtml = (s: string) => s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

export default function CampaignList() {
  const { t } = useTranslation();
  const [allCampaigns, setAllCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [currentPage, setCurrentPage] = useState(0); // 0-indexed for pagination
  const [_totalServerPages, setTotalServerPages] = useState(0);

  // Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedBadge, setSelectedBadge] = useState('');

  const itemsPerPage = useCampaignsPerPage();
  const siteName = useSiteName();
  const logoUrl = useSiteLogo();

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const firstPage = await api.getCampaignsPaginated({ page: 0, size: 100 });
      let items = firstPage.items;

      if (firstPage.totalPages > 1) {
        const pageNums = Array.from({ length: firstPage.totalPages - 1 }, (_, i) => i + 1);
        const rest = await Promise.all(
          pageNums.map(p => api.getCampaignsPaginated({ page: p, size: 100 }))
        );
        items = [...items, ...rest.flatMap(r => r.items)];
      }

      setAllCampaigns(items);
      setTotalServerPages(firstPage.totalPages);
      setTimeout(() => refreshScrollAnimations(), 100);
    } catch (err) {
      setError(t('campaign.loadListError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Re-observe new campaign cards whenever the visible set changes
  useEffect(() => {
    if (loading) return;
    const timer = setTimeout(() => refreshScrollAnimations(), 50);
    return () => clearTimeout(timer);
  }, [currentPage, loading, searchQuery, selectedCategory, selectedBadge]);

  // Extract unique categories from loaded campaigns
  const categories = useMemo(() => {
    const seen = new Set<string>();
    return allCampaigns
      .filter(c => c.categoryName)
      .reduce<{ id: string; name: string; icon?: string }[]>((acc, c) => {
        if (c.categoryId && !seen.has(c.categoryId)) {
          seen.add(c.categoryId);
          acc.push({ id: c.categoryId, name: c.categoryName!, icon: c.categoryIcon });
        }
        return acc;
      }, []);
  }, [allCampaigns]);

  // Client-side filtering
  const filteredCampaigns = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return allCampaigns.filter(c => {
      // Multi-word search: split on whitespace and require ALL words to appear
      // somewhere across all searchable fields (so "clean water" and "water clean" both work)
      const matchSearch = (() => {
        if (!q) return true;
        const words = q.split(/\s+/).filter(Boolean);
        const haystack = [
          c.title,
          c.shortDescription || '',
          c.categoryName || '',
          stripHtml(c.description || ''),
          c.location || '',
        ].join(' ').toLowerCase();
        return words.every(word => haystack.includes(word));
      })();
      const matchCategory = !selectedCategory || c.categoryId === selectedCategory;
      const matchBadge =
        !selectedBadge ||
        (selectedBadge === 'urgent' && c.urgent) ||
        (selectedBadge === 'featured' && c.featured);
      return matchSearch && matchCategory && matchBadge;
    });
  }, [allCampaigns, searchQuery, selectedCategory, selectedBadge]);

  // Client-side pagination of filtered results
  const totalFilteredPages = Math.max(1, Math.ceil(filteredCampaigns.length / itemsPerPage));
  const safeCurrentPage = Math.min(currentPage, totalFilteredPages - 1);
  const pagedCampaigns = filteredCampaigns.slice(
    safeCurrentPage * itemsPerPage,
    safeCurrentPage * itemsPerPage + itemsPerPage
  );

  const hasFilters = searchQuery || selectedCategory || selectedBadge;

  const handleSearch = (q: string) => {
    setSearchQuery(q);
    setCurrentPage(0);
  };

  const handleCategory = (cat: string) => {
    setSelectedCategory(cat);
    setCurrentPage(0);
  };

  const handleBadge = (badge: string) => {
    setSelectedBadge(badge === selectedBadge ? '' : badge);
    setCurrentPage(0);
  };

  const handleClearFilters = () => {
    setSearchQuery('');
    setSelectedCategory('');
    setSelectedBadge('');
    setCurrentPage(0);
  };

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    // Honor prefers-reduced-motion — the CSS scroll-behavior override
    // (accessibility.css) can't reach an explicit JS behavior option.
    // Optional call: jsdom (tests) has no matchMedia.
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
  };

  return (
    <div data-testid="campaign-list">
      <Helmet>
        <title>All Campaigns | {siteName}</title>
        <meta name="description" content="Browse all active donation campaigns supporting education, healthcare, and community development." />
        <meta property="og:title" content={`All Campaigns | ${siteName}`} />
        <meta property="og:description" content="Choose a campaign to support our mission." />
        <meta property="og:type" content="website" />
        <meta property="og:image" content={logoUrl} />
        <meta property="og:site_name" content={siteName} />
        <meta property="og:url" content={typeof window !== 'undefined' ? window.location.href : ''} />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={`All Campaigns | ${siteName}`} />
        <meta name="twitter:description" content="Choose a campaign to support our mission." />
        <meta name="twitter:image" content={logoUrl} />
        <link rel="canonical" href={typeof window !== 'undefined' ? window.location.href : ''} />
      </Helmet>

      {loading && (
        <div className="container">
          <div style={{ marginBottom: '2rem' }}>
            <SkeletonLoader variant="text" lines={1} width="300px" height="48px" />
            <div style={{ marginTop: '1rem' }}>
              <SkeletonLoader variant="text" lines={1} width="400px" height="20px" />
            </div>
          </div>
          <div className="campaign-grid">
            {Array.from({ length: 6 }).map((_, index) => (
              <SkeletonLoader key={index} variant="card" />
            ))}
          </div>
        </div>
      )}

      {!loading && error && (
        <div className="container">
          <div className="error-container" style={{
            padding: '4rem 2rem',
            textAlign: 'center',
            backgroundColor: '#fef2f2',
            border: '2px solid #ef4444',
            borderRadius: '8px',
            margin: '2rem auto',
            color: '#dc2626',
            maxWidth: '600px',
          }}>
            <h2 style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>Unable to load campaigns</h2>
            <p>{error}</p>
            <button
              onClick={loadData}
              style={{
                marginTop: '1.5rem',
                padding: '0.75rem 2rem',
                backgroundColor: '#1e3a5f',
                color: '#fff',
                border: 'none',
                borderRadius: '8px',
                fontSize: '1rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Try again
            </button>
          </div>
        </div>
      )}

      {!loading && !error && (
        <div className="container">
          {/* Page heading */}
          <div className="campaigns-page-header">
            <h1>{t('campaign.supportACause')}</h1>
            <p className="subtitle">
              {t('campaign.activeCampaignsSubtitle', { count: allCampaigns.length })}
            </p>
          </div>

          {/* Search + Filters */}
          <div className="campaigns-filters">
            {/* Search */}
            <div className="campaigns-search-wrap">
              <RiSearchLine className="search-icon" aria-hidden="true" />
              <input
                type="text"
                className="campaigns-search"
                placeholder={t('campaign.searchPlaceholder', 'Search campaigns...')}
                value={searchQuery}
                onChange={e => handleSearch(e.target.value)}
                aria-label="Search campaigns"
                data-testid="campaign-search-input"
              />
              {searchQuery && (
                <button
                  className="search-clear"
                  onClick={() => handleSearch('')}
                  aria-label="Clear search"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Category pills */}
            {categories.length > 0 && (
              <div className="campaigns-filter-row" role="group" aria-label="Filter by category">
                <button
                  className={`filter-pill ${!selectedCategory ? 'active' : ''}`}
                  onClick={() => handleCategory('')}
                >
                  {t('campaign.all')}
                </button>
                {categories.map(cat => (
                  <button
                    key={cat.id}
                    className={`filter-pill ${selectedCategory === cat.id ? 'active' : ''}`}
                    onClick={() => handleCategory(cat.id)}
                  >
                    {cat.icon && <span aria-hidden="true">{cat.icon}</span>} {cat.name}
                  </button>
                ))}
              </div>
            )}

            {/* Badge quick-filters */}
            <div className="campaigns-filter-row">
              <button
                className={`filter-pill filter-pill-urgent ${selectedBadge === 'urgent' ? 'active' : ''}`}
                onClick={() => handleBadge('urgent')}
              >
                {t('campaign.filterUrgent')}
              </button>
              <button
                className={`filter-pill filter-pill-featured ${selectedBadge === 'featured' ? 'active' : ''}`}
                onClick={() => handleBadge('featured')}
              >
                {t('campaign.filterFeatured')}
              </button>

              {hasFilters && (
                <button className="filter-clear" onClick={handleClearFilters}>
                  {t('campaign.clearFilters')}
                </button>
              )}
            </div>
          </div>

          {/* Results */}
          {allCampaigns.length === 0 ? (
            <p className="no-campaigns">{t('campaign.noCampaignsYet')}</p>
          ) : filteredCampaigns.length === 0 ? (
            <div className="campaigns-empty">
              <span aria-hidden="true" style={{ fontSize: '3rem' }}>🔍</span>
              <p>{t('campaign.noMatchFilters')}</p>
              <button className="filter-clear" onClick={handleClearFilters}>
                {t('campaign.clearFilters')}
              </button>
            </div>
          ) : (
            <>
              {hasFilters && (
                <p className="campaigns-results-count">
                  {t('campaign.resultsCount', { count: filteredCampaigns.length })}
                </p>
              )}
              <div className="campaign-grid">
                {pagedCampaigns.map((campaign) => (
                  <div key={campaign.id} className="scroll-animate-stagger">
                    <CampaignCard campaign={campaign} />
                  </div>
                ))}
              </div>

              {totalFilteredPages > 1 && (
                <div className="pagination">
                  <button
                    onClick={() => handlePageChange(safeCurrentPage - 1)}
                    disabled={safeCurrentPage === 0}
                    className="pagination-btn"
                    data-testid="campaigns-prev"
                  >
                    {t('campaign.previous')}
                  </button>

                  <div className="pagination-numbers">
                    {Array.from({ length: totalFilteredPages }, (_, i) => i).map(page => (
                      <button
                        key={page}
                        onClick={() => handlePageChange(page)}
                        className={`pagination-number ${safeCurrentPage === page ? 'active' : ''}`}
                        data-testid={`campaigns-page-${page + 1}`}
                      >
                        {page + 1}
                      </button>
                    ))}
                  </div>

                  <button
                    onClick={() => handlePageChange(safeCurrentPage + 1)}
                    disabled={safeCurrentPage === totalFilteredPages - 1}
                    className="pagination-btn"
                    data-testid="campaigns-next"
                  >
                    {t('campaign.next')}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
