import { useCallback, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { authFetch } from '../utils/auth';
import { API_BASE_URL } from '../config/constants';
import ConfirmDialog from '../components/ConfirmDialog';
import '../styles/AdminCMS.css';

// The social-media and carousel tabs were removed 2026-07: the footer's social
// links are managed in Settings → Footer, and nothing ever rendered carousel
// images. The new "Page Content" tab edits the generic cms_content records that
// the About, Impact, Why-Donate and legal pages read for their prose.

interface Testimonial {
  id: string;
  authorName: string;
  authorTitle: string;
  testimonialText: string;
  displayOrder: number;
  active: boolean;
}

interface HomepageStat {
  id: string;
  statLabel: string;
  statValue: string;
  icon: string | null;
  displayOrder: number;
  active: boolean;
}

interface CMSContent {
  id: string;
  section: string;
  contentKey: string;
  contentType: string;
  contentValue: string;
  displayOrder: number;
  active: boolean;
}

type ContentType = 'testimonials' | 'stats' | 'content';

/** Sections the public site actually reads — shown as a hint so admins target real keys. */
const KNOWN_SECTIONS = [
  'about', 'impact', 'why_donate',
  'legal_terms', 'legal_privacy', 'legal_refund', 'legal_cookies', 'legal_accessibility',
];

async function fetchCmsData(tab: ContentType): Promise<unknown[]> {
  const response = await authFetch(`${API_BASE_URL}/admin/cms/${tab}`);
  if (!response.ok) throw new Error('Failed to load content');
  return response.json();
}

function AdminCMS() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<ContentType>('testimonials');
  const [testimonials, setTestimonials] = useState<Testimonial[]>([]);
  const [stats, setStats] = useState<HomepageStat[]>([]);
  const [pageContent, setPageContent] = useState<CMSContent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{
    title: string; message: string; onConfirm: () => void;
  } | null>(null);

  // Check authentication
  useEffect(() => {
    const user = localStorage.getItem('adminUser');
    if (!user) {
      navigate('/admin/login');
    }
  }, [navigate]);

  // Promise-chain loader: all setState happens in async callbacks so the mount
  // effect performs no synchronous setState (loading already starts true).
  const loadContent = useCallback((tab: ContentType) => {
    return fetchCmsData(tab)
      .then((data) => {
        switch (tab) {
          case 'testimonials':
            setTestimonials((data as Testimonial[]).sort((a, b) => a.displayOrder - b.displayOrder));
            break;
          case 'stats':
            setStats((data as HomepageStat[]).sort((a, b) => a.displayOrder - b.displayOrder));
            break;
          case 'content':
            setPageContent((data as CMSContent[]).sort((a, b) =>
              a.section.localeCompare(b.section) || a.displayOrder - b.displayOrder));
            break;
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'An error occurred');
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  // Event-handler variant: resets the loading/error state while refetching.
  const reloadContent = useCallback((tab: ContentType) => {
    setLoading(true);
    setError(null);
    return loadContent(tab);
  }, [loadContent]);

  useEffect(() => {
    loadContent(activeTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tab switches happen in this event handler (not an effect on activeTab), so
  // the editing state reset is applied where the change originates.
  const switchTab = (tab: ContentType) => {
    if (tab === activeTab) return;
    setActiveTab(tab);
    setEditingId(null);
    setIsCreating(false);
    reloadContent(tab);
  };

  const handleDelete = (id: string) => {
    setConfirmAction({
      title: 'Delete item',
      message: 'Are you sure you want to delete this item?',
      onConfirm: async () => {
        setConfirmAction(null);
        try {
          const response = await authFetch(`${API_BASE_URL}/admin/cms/${activeTab}/${id}`, {
            method: 'DELETE',
          });

          if (!response.ok) throw new Error('Failed to delete');

          await reloadContent(activeTab);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Failed to delete');
        }
      },
    });
  };

  const handleSave = async (data: unknown, id?: string) => {
    try {
      const url = id
        ? `${API_BASE_URL}/admin/cms/${activeTab}/${id}`
        : `${API_BASE_URL}/admin/cms/${activeTab}`;

      const response = await authFetch(url, {
        method: id ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(data),
      });

      if (!response.ok) throw new Error('Failed to save');

      await reloadContent(activeTab);
      setEditingId(null);
      setIsCreating(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save');
    }
  };

  const renderTestimonials = () => (
    <div className="content-section">
      <div className="section-header">
        <h2>Testimonials Management</h2>
        <button
          className="btn-primary"
          onClick={() => setIsCreating(true)}
          disabled={isCreating}
        >
          + Add Testimonial
        </button>
      </div>

      {isCreating && (
        <TestimonialForm
          onSave={handleSave}
          onCancel={() => setIsCreating(false)}
        />
      )}

      <div className="content-grid">
        {testimonials.map((testimonial) => (
          <div key={testimonial.id} className="content-card">
            {editingId === testimonial.id ? (
              <TestimonialForm
                testimonial={testimonial}
                onSave={(data) => handleSave(data, testimonial.id)}
                onCancel={() => setEditingId(null)}
              />
            ) : (
              <>
                <div className="card-header">
                  <span className={`status-badge ${testimonial.active ? 'active' : 'inactive'}`}>
                    {testimonial.active ? 'Active' : 'Inactive'}
                  </span>
                  <span className="order-badge">Order: {testimonial.displayOrder}</span>
                </div>
                <h3>{testimonial.authorName}</h3>
                <p className="subtitle">{testimonial.authorTitle}</p>
                <p className="testimonial-text">"{testimonial.testimonialText}"</p>
                <div className="card-actions">
                  <button
                    className="btn-secondary"
                    onClick={() => setEditingId(testimonial.id)}
                  >
                    Edit
                  </button>
                  <button
                    className="btn-danger"
                    onClick={() => handleDelete(testimonial.id)}
                  >
                    Delete
                  </button>
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );

  const renderStats = () => (
    <div className="content-section">
      <div className="section-header">
        <h2>Homepage Statistics</h2>
        <button
          className="btn-primary"
          onClick={() => setIsCreating(true)}
          disabled={isCreating}
        >
          + Add Stat
        </button>
      </div>

      {isCreating && (
        <StatForm
          onSave={handleSave}
          onCancel={() => setIsCreating(false)}
        />
      )}

      <div className="content-grid">
        {stats.map((stat) => (
          <div key={stat.id} className="content-card">
            {editingId === stat.id ? (
              <StatForm
                stat={stat}
                onSave={(data) => handleSave(data, stat.id)}
                onCancel={() => setEditingId(null)}
              />
            ) : (
              <>
                <div className="card-header">
                  <span className={`status-badge ${stat.active ? 'active' : 'inactive'}`}>
                    {stat.active ? 'Active' : 'Inactive'}
                  </span>
                  <span className="order-badge">Order: {stat.displayOrder}</span>
                </div>
                {stat.icon && <div className="stat-icon">{stat.icon}</div>}
                <h3>{stat.statValue}</h3>
                <p>{stat.statLabel}</p>
                <div className="card-actions">
                  <button
                    className="btn-secondary"
                    onClick={() => setEditingId(stat.id)}
                  >
                    Edit
                  </button>
                  <button
                    className="btn-danger"
                    onClick={() => handleDelete(stat.id)}
                  >
                    Delete
                  </button>
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );

  const renderPageContent = () => (
    <div className="content-section">
      <div className="section-header">
        <h2>Page Content</h2>
        <button
          className="btn-primary"
          onClick={() => setIsCreating(true)}
          disabled={isCreating}
        >
          + Add Content
        </button>
      </div>

      <p className="section-hint">
        Overrides the built-in prose on public pages. Sections the site reads:{' '}
        {KNOWN_SECTIONS.join(', ')}. A record's key replaces the matching default text
        on that page (e.g. section <code>about</code>, key <code>mission</code>).
      </p>

      {isCreating && (
        <PageContentForm
          onSave={handleSave}
          onCancel={() => setIsCreating(false)}
        />
      )}

      <div className="content-grid">
        {pageContent.map((content) => (
          <div key={content.id} className="content-card">
            {editingId === content.id ? (
              <PageContentForm
                content={content}
                onSave={(data) => handleSave(data, content.id)}
                onCancel={() => setEditingId(null)}
              />
            ) : (
              <>
                <div className="card-header">
                  <span className={`status-badge ${content.active ? 'active' : 'inactive'}`}>
                    {content.active ? 'Active' : 'Inactive'}
                  </span>
                  <span className="order-badge">{content.contentType}</span>
                </div>
                <h3>{content.section} · {content.contentKey}</h3>
                <p className="testimonial-text">{content.contentValue.length > 200
                  ? `${content.contentValue.slice(0, 200)}…`
                  : content.contentValue}</p>
                <div className="card-actions">
                  <button
                    className="btn-secondary"
                    onClick={() => setEditingId(content.id)}
                  >
                    Edit
                  </button>
                  <button
                    className="btn-danger"
                    onClick={() => handleDelete(content.id)}
                  >
                    Delete
                  </button>
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );

  if (loading) return <div className="loading">Loading...</div>;

  return (
    <div className="admin-cms">
      <h1>CMS Content Management</h1>
      {error && <div className="error-message">{error}</div>}

      <div className="tabs">
        <button
          className={`tab ${activeTab === 'testimonials' ? 'active' : ''}`}
          onClick={() => switchTab('testimonials')}
        >
          Testimonials
        </button>
        <button
          className={`tab ${activeTab === 'stats' ? 'active' : ''}`}
          onClick={() => switchTab('stats')}
        >
          Statistics
        </button>
        <button
          className={`tab ${activeTab === 'content' ? 'active' : ''}`}
          onClick={() => switchTab('content')}
        >
          Page Content
        </button>
      </div>

      <div className="tab-content">
        {activeTab === 'testimonials' && renderTestimonials()}
        {activeTab === 'stats' && renderStats()}
        {activeTab === 'content' && renderPageContent()}
      </div>
      <ConfirmDialog
        isOpen={!!confirmAction}
        title={confirmAction?.title ?? ''}
        message={confirmAction?.message ?? ''}
        confirmLabel="Delete"
        variant="danger"
        onConfirm={() => confirmAction?.onConfirm()}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}

// Form Components

function TestimonialForm({ testimonial, onSave, onCancel }: {
  testimonial?: Testimonial;
  onSave: (data: unknown) => void;
  onCancel: () => void;
}) {
  const [formData, setFormData] = useState({
    authorName: testimonial?.authorName || '',
    authorTitle: testimonial?.authorTitle || '',
    testimonialText: testimonial?.testimonialText || '',
    displayOrder: testimonial?.displayOrder || 0,
    active: testimonial?.active ?? true,
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(formData);
  };

  return (
    <form onSubmit={handleSubmit} className="edit-form">
      <input
        type="text"
        placeholder="Author Name"
        value={formData.authorName}
        onChange={(e) => setFormData({ ...formData, authorName: e.target.value })}
        required
      />
      <input
        type="text"
        placeholder="Author Title"
        value={formData.authorTitle}
        onChange={(e) => setFormData({ ...formData, authorTitle: e.target.value })}
      />
      <textarea
        placeholder="Testimonial Text"
        value={formData.testimonialText}
        onChange={(e) => setFormData({ ...formData, testimonialText: e.target.value })}
        rows={4}
        required
      />
      <input
        type="number"
        placeholder="Display Order"
        value={formData.displayOrder}
        onChange={(e) => setFormData({ ...formData, displayOrder: parseInt(e.target.value) })}
      />
      <label>
        <input
          type="checkbox"
          checked={formData.active}
          onChange={(e) => setFormData({ ...formData, active: e.target.checked })}
        />
        Active
      </label>
      <div className="form-actions">
        <button type="submit" className="btn-primary">Save</button>
        <button type="button" className="btn-secondary" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function StatForm({ stat, onSave, onCancel }: {
  stat?: HomepageStat;
  onSave: (data: unknown) => void;
  onCancel: () => void;
}) {
  const [formData, setFormData] = useState({
    statLabel: stat?.statLabel || '',
    statValue: stat?.statValue || '',
    icon: stat?.icon || '',
    displayOrder: stat?.displayOrder || 0,
    active: stat?.active ?? true,
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(formData);
  };

  return (
    <form onSubmit={handleSubmit} className="edit-form">
      <input
        type="text"
        placeholder="Stat Label"
        value={formData.statLabel}
        onChange={(e) => setFormData({ ...formData, statLabel: e.target.value })}
        required
      />
      <input
        type="text"
        placeholder="Stat Value"
        value={formData.statValue}
        onChange={(e) => setFormData({ ...formData, statValue: e.target.value })}
        required
      />
      <input
        type="text"
        placeholder="Icon (emoji or text)"
        value={formData.icon || ''}
        onChange={(e) => setFormData({ ...formData, icon: e.target.value })}
      />
      <input
        type="number"
        placeholder="Display Order"
        value={formData.displayOrder}
        onChange={(e) => setFormData({ ...formData, displayOrder: parseInt(e.target.value) })}
      />
      <label>
        <input
          type="checkbox"
          checked={formData.active}
          onChange={(e) => setFormData({ ...formData, active: e.target.checked })}
        />
        Active
      </label>
      <div className="form-actions">
        <button type="submit" className="btn-primary">Save</button>
        <button type="button" className="btn-secondary" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function PageContentForm({ content, onSave, onCancel }: {
  content?: CMSContent;
  onSave: (data: unknown) => void;
  onCancel: () => void;
}) {
  const [formData, setFormData] = useState({
    section: content?.section || '',
    contentKey: content?.contentKey || '',
    contentType: content?.contentType || 'text',
    contentValue: content?.contentValue || '',
    displayOrder: content?.displayOrder || 0,
    active: content?.active ?? true,
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(formData);
  };

  return (
    <form onSubmit={handleSubmit} className="edit-form">
      <input
        type="text"
        placeholder="Section (e.g. about, legal_terms)"
        value={formData.section}
        onChange={(e) => setFormData({ ...formData, section: e.target.value })}
        list="cms-known-sections"
        required
      />
      <datalist id="cms-known-sections">
        {KNOWN_SECTIONS.map((s) => <option key={s} value={s} />)}
      </datalist>
      <input
        type="text"
        placeholder="Key (e.g. mission, description)"
        value={formData.contentKey}
        onChange={(e) => setFormData({ ...formData, contentKey: e.target.value })}
        required
      />
      <select
        value={formData.contentType}
        onChange={(e) => setFormData({ ...formData, contentType: e.target.value })}
        aria-label="Content type"
      >
        <option value="text">Plain text</option>
        <option value="html">HTML (sanitized on save)</option>
      </select>
      <textarea
        placeholder="Content"
        value={formData.contentValue}
        onChange={(e) => setFormData({ ...formData, contentValue: e.target.value })}
        rows={6}
        required
      />
      <input
        type="number"
        placeholder="Display Order"
        value={formData.displayOrder}
        onChange={(e) => setFormData({ ...formData, displayOrder: parseInt(e.target.value) })}
      />
      <label>
        <input
          type="checkbox"
          checked={formData.active}
          onChange={(e) => setFormData({ ...formData, active: e.target.checked })}
        />
        Active
      </label>
      <div className="form-actions">
        <button type="submit" className="btn-primary">Save</button>
        <button type="button" className="btn-secondary" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

export default AdminCMS;
