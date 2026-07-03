// API Configuration
import { API_BASE_URL } from './config/constants';
export { API_BASE_URL };

// Re-export the canonical authFetch that includes CSRF token handling.
// Do NOT define a second authFetch here — use this single source of truth.
export { authFetch } from './utils/auth';

// Types matching backend DTOs
export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  icon: string;
  color: string;
  imageUrl?: string;
  active: boolean;
  displayOrder: number;
}

export interface Campaign {
  id: string;
  title: string;
  slug: string;
  shortDescription: string;
  description: string;
  targetAmount: number;
  currentAmount?: number;
  currency: string;
  active: boolean;
  categoryId?: string;
  categoryName?: string;
  categoryIcon?: string;
  categoryColor?: string;
  imageUrl?: string;
  location?: string;
  beneficiariesCount?: number;
  featured?: boolean;
  urgent?: boolean;
}

export interface DonationRequest {
  amount: number;
  currency: string;
  donorName?: string;
  donorEmail?: string;
  donorPhone?: string;
  campaignId: string;
}

export interface DonationResponse {
  id: string;
  amount: number;
  currency: string;
  donorName: string;
  donorEmail: string;
  status: 'PENDING' | 'SUCCESS' | 'FAILED' | 'REFUNDED';
  stripePaymentIntentId?: string;
  stripeSessionId?: string;
  campaignId: string;
  campaignTitle: string;
  createdAt: string;
  updatedAt: string;
}

export interface DonationPageResponse {
  items: DonationResponse[];
  page: number;
  size: number;
  totalItems: number;
  totalPages: number;
}

export interface CampaignPageResponse {
  items: Campaign[];
  page: number;
  size: number;
  totalItems: number;
  totalPages: number;
}

export interface CheckoutSessionResponse {
  /** Which gateway was selected: 'STRIPE' or 'CASHFREE' */
  provider: string;
  /** Gateway order reference — Stripe checkout session id or Cashfree order id */
  sessionId: string;
  /** Hosted checkout URL to redirect to (Stripe). Null for Cashfree. */
  url?: string | null;
  /** Cashfree payment_session_id for the @cashfree/cashfree-js SDK. Null for Stripe. */
  paymentSessionId?: string | null;
  /** Cashfree SDK environment: 'sandbox' or 'production'. Null for Stripe. */
  mode?: string | null;
}

export interface SiteConfig {
  featuredCampaignsCount: number;
  itemsPerPage: number;
}

export interface CampaignPopupDto {
  id: string;
  title: string;
  shortDescription: string;
  imageUrl?: string;
  targetAmount: number;
  currentAmount: number;
  currency: string;
  progressPercent: number;
  badgeText: string;
  activeNote?: string;
  categoryName?: string;
  categoryIcon?: string;
}

export interface DonatePopupResponse {
  campaign: CampaignPopupDto | null;
  mode: 'SPOTLIGHT' | 'FALLBACK';
  fallbackReason?: 'NO_SPOTLIGHT_SET' | 'SPOTLIGHT_INACTIVE' | 'NO_ACTIVE_CAMPAIGNS' | null;
}

export interface CampaignSummaryDto {
  id: string;
  title: string;
  active: boolean;
  featured: boolean;
  categoryName?: string;
  updatedAt: string;
}

export interface DonatePopupSettingsResponse {
  spotlightCampaignId?: string | null;
  spotlightCampaign?: CampaignSummaryDto | null;
}

export interface DonatePopupSettingsRequest {
  campaignId?: string | null;
}

// API Functions
export const api = {
  // Get public site configuration
  getPublicConfig: async (): Promise<SiteConfig> => {
    const response = await fetch(`${API_BASE_URL}/config/public`);
    if (!response.ok) {
      // Return defaults if fetch fails
      return {
        featuredCampaignsCount: 3,
        itemsPerPage: 12
      };
    }
    return response.json();
  },
  // Get all active categories
  getCategories: async (): Promise<Category[]> => {
    const response = await fetch(`${API_BASE_URL}/categories`);
    if (!response.ok) throw new Error('Failed to fetch categories');
    return response.json();
  },

  // Get campaigns with optional filters
  getCampaigns: async (filters?: { 
    categoryId?: string; 
    featured?: boolean; 
    urgent?: boolean;
    limit?: number;
  }): Promise<Campaign[]> => {
    const params = new URLSearchParams();
    if (filters?.categoryId) params.append('categoryId', filters.categoryId);
    if (filters?.featured !== undefined) params.append('featured', String(filters.featured));
    if (filters?.urgent !== undefined) params.append('urgent', String(filters.urgent));
    if (filters?.limit !== undefined) params.append('limit', String(filters.limit));
    
    const url = `${API_BASE_URL}/campaigns${params.toString() ? '?' + params.toString() : ''}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error('Failed to fetch campaigns');
    return response.json();
  },

  // Get paginated campaigns (server-side pagination)
  getCampaignsPaginated: async (params: {
    page: number;
    size: number;
    categoryId?: string;
    featured?: boolean;
    urgent?: boolean;
  }): Promise<CampaignPageResponse> => {
    const searchParams = new URLSearchParams();
    searchParams.append('page', String(params.page));
    searchParams.append('size', String(params.size));
    if (params.categoryId) searchParams.append('categoryId', params.categoryId);
    if (params.featured !== undefined) searchParams.append('featured', String(params.featured));
    if (params.urgent !== undefined) searchParams.append('urgent', String(params.urgent));
    const url = `${API_BASE_URL}/campaigns?${searchParams.toString()}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error('Failed to fetch campaigns');
    return response.json();
  },

  // Get single campaign by ID
  getCampaign: async (id: string): Promise<Campaign> => {
    const response = await fetch(`${API_BASE_URL}/campaigns/${id}`);
    if (!response.ok) throw new Error('Failed to fetch campaign');
    return response.json();
  },

  // Create a donation checkout — the backend routes to Stripe or Cashfree by
  // currency and runtime configuration, and the response says which one it chose.
  createCheckout: async (request: DonationRequest): Promise<CheckoutSessionResponse> => {
    const response = await fetch(`${API_BASE_URL}/donations/checkout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(request),
    });
    if (!response.ok) {
      // Surface the backend's message (minimum amount, campaign closed, rate
      // limit, …) so the donor sees an actionable reason, not a generic error.
      let message = 'Failed to create checkout session';
      try {
        const body = await response.json();
        if (body?.message) message = body.message;
      } catch {
        // Non-JSON error body — keep the generic message.
      }
      throw new Error(message);
    }
    return response.json();
  },
  
  // Get donate popup campaign (spotlight or fallback)
  getDonatePopup: async (): Promise<DonatePopupResponse> => {
    const response = await fetch(`${API_BASE_URL}/config/public/donate-popup`);
    if (!response.ok) throw new Error('Failed to fetch donate popup campaign');
    return response.json();
  },
};

// authFetch is exported from utils/auth (re-exported above) — do not redefine here.
import { authFetch as _authFetch } from './utils/auth';

export interface DonationFilters {
  page?: number;
  size?: number;
  sort?: string;
  q?: string;
  status?: string;
}

export const fetchDonationsPaginated = async (filters: DonationFilters): Promise<DonationPageResponse> => {
  const params = new URLSearchParams();
  if (filters.page !== undefined) params.set('page', String(filters.page));
  if (filters.size !== undefined) params.set('size', String(filters.size));
  if (filters.sort) params.set('sort', filters.sort);
  if (filters.q) params.set('q', filters.q);
  if (filters.status && filters.status !== 'ALL') params.set('status', filters.status);

  const url = `${API_BASE_URL}/admin/donations?${params.toString()}`;
  const response = await _authFetch(url);
  
  if (!response.ok) {
    throw new Error('Failed to fetch donations');
  }
  
  return response.json();
};

// Admin API for donate popup settings
export const getDonatePopupSettings = async (): Promise<DonatePopupSettingsResponse> => {
  const url = `${API_BASE_URL}/admin/config/donate-popup`;
  const response = await _authFetch(url);
  
  if (!response.ok) {
    throw new Error('Failed to fetch donate popup settings');
  }
  
  return response.json();
};

export const updateDonatePopupSettings = async (request: DonatePopupSettingsRequest): Promise<DonatePopupSettingsResponse> => {
  const url = `${API_BASE_URL}/admin/config/donate-popup`;
  const response = await _authFetch(url, {
    method: 'PUT',
    body: JSON.stringify(request),
  });

  if (!response.ok) {
    throw new Error('Failed to update donate popup settings');
  }

  return response.json();
};

export const refundDonation = async (donationId: string, reason: string): Promise<void> => {
  const url = `${API_BASE_URL}/admin/donations/${donationId}/refund`;
  const response = await _authFetch(url, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => null);
    const message = errorData?.message || `Refund failed (HTTP ${response.status})`;
    throw new Error(message);
  }
};
