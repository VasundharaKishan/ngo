import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { API_BASE_URL } from '../api';
import { authFetch } from '../utils/auth';
import { useToast } from '../components/useToast';
import { type JsonConfig } from '../types/common';
import logger from '../utils/logger';
import './AdminHomepage.css';

// The hero-carousel slide editor that used to live here was removed 2026-07:
// the public homepage renders HeroPanel (config via /api/public/hero-panel),
// and nothing ever displayed hero-slides — editing them had no visible effect.

interface HomeSection {
  id: string;
  type: string;
  enabled: boolean;
  sortOrder: number;
  configJson: string;
  createdAt: string;
  updatedAt: string;
}

interface SectionUpdate {
  id: string;
  enabled: boolean;
  sortOrder: number;
  config: JsonConfig;
}

export default function AdminHomepage() {
  const navigate = useNavigate();
  const showToast = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [sections, setSections] = useState<HomeSection[]>([]);
  const [editingConfig, setEditingConfig] = useState<{ [key: string]: string }>({});

  useEffect(() => {
    const user = localStorage.getItem('adminUser');
    if (!user) {
      navigate('/admin/login');
      return;
    }
    loadSections().finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate]);

  const loadSections = async () => {
    try {
      const response = await authFetch(`${API_BASE_URL}/admin/home/sections`);
      if (!response.ok) throw new Error('Failed to load sections');
      const data = await response.json();
      setSections(data);

      const configState: { [key: string]: string } = {};
      data.forEach((section: HomeSection) => {
        configState[section.id] = section.configJson || '{}';
      });
      setEditingConfig(configState);
    } catch (error) {
      logger.error('AdminHomepage', 'Error loading sections:', error);
      showToast('Failed to load home sections', 'error');
    }
  };

  const toggleSectionEnabled = (id: string) => {
    setSections(sections.map(section =>
      section.id === id ? { ...section, enabled: !section.enabled } : section
    ));
  };

  const updateConfigJson = (id: string, json: string) => {
    setEditingConfig({ ...editingConfig, [id]: json });
  };

  const moveSectionUp = (index: number) => {
    if (index === 0) return;
    const newSections = [...sections];
    [newSections[index - 1], newSections[index]] = [newSections[index], newSections[index - 1]];
    newSections.forEach((section, idx) => {
      section.sortOrder = (idx + 1) * 10;
    });
    setSections(newSections);
  };

  const moveSectionDown = (index: number) => {
    if (index === sections.length - 1) return;
    const newSections = [...sections];
    [newSections[index], newSections[index + 1]] = [newSections[index + 1], newSections[index]];
    newSections.forEach((section, idx) => {
      section.sortOrder = (idx + 1) * 10;
    });
    setSections(newSections);
  };

  const saveSections = async () => {
    setSaving(true);
    try {
      const updates: SectionUpdate[] = sections.map(section => {
        let config: JsonConfig = {};
        try {
          config = JSON.parse(editingConfig[section.id] || '{}') as JsonConfig;
        } catch {
          throw new Error(`Invalid JSON in section ${section.type}`);
        }

        return {
          id: section.id,
          enabled: section.enabled,
          sortOrder: section.sortOrder,
          config
        };
      });

      const response = await authFetch(
        `${API_BASE_URL}/admin/home/sections`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updates)
        }
      );

      if (!response.ok) throw new Error('Failed to update sections');

      showToast('Home sections updated successfully', 'success');
      await loadSections();
    } catch (error) {
      logger.error('AdminHomepage', 'Error saving sections:', error);
      showToast(error instanceof Error ? error.message : 'Failed to save changes', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="admin-homepage">
        <div className="loading-state">Loading homepage settings...</div>
      </div>
    );
  }

  return (
    <div className="admin-homepage">
      <div className="homepage-header">
        <h1>Homepage Management</h1>
        <p>Reorder, enable/disable, and configure the sections that appear on the homepage</p>
      </div>

      <div className="homepage-content">
        <div className="tab-panel">
          <div className="sections-list">
            {sections.length === 0 ? (
              <div className="empty-state">
                No content sections configured.
              </div>
            ) : (
              sections.map((section, index) => (
                <div key={section.id} className={`section-card ${!section.enabled ? 'disabled' : ''}`}>
                  <div className="section-header-row">
                    <div className="section-title">
                      <h3>{section.type}</h3>
                      <span className="sort-badge">Order: {section.sortOrder}</span>
                    </div>

                    <div className="section-controls">
                      <label className="toggle-label">
                        <input
                          type="checkbox"
                          checked={section.enabled}
                          onChange={() => toggleSectionEnabled(section.id)}
                        />
                        <span>{section.enabled ? 'Enabled' : 'Disabled'}</span>
                      </label>

                      <div className="order-buttons">
                        <button
                          onClick={() => moveSectionUp(index)}
                          disabled={index === 0}
                          className="btn-order"
                        >
                          ↑
                        </button>
                        <button
                          onClick={() => moveSectionDown(index)}
                          disabled={index === sections.length - 1}
                          className="btn-order"
                        >
                          ↓
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="section-config">
                    <label>Configuration (JSON)</label>
                    <textarea
                      value={editingConfig[section.id] || '{}'}
                      onChange={(e) => updateConfigJson(section.id, e.target.value)}
                      rows={6}
                      spellCheck={false}
                    />
                  </div>
                </div>
              ))
            )}
          </div>

          {sections.length > 0 && (
            <div className="panel-actions">
              <button
                className="btn-primary btn-large"
                onClick={saveSections}
                disabled={saving}
              >
                {saving ? 'Saving...' : 'Save All Changes'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
