// CMS API Service
import { API_BASE_URL } from './config/constants';
const API_BASE = `${API_BASE_URL}/cms`;

export interface Testimonial {
  id: string;
  authorName: string;
  authorTitle: string;
  testimonialText: string;
  displayOrder: number;
  active: boolean;
}

export interface HomepageStat {
  id: string;
  statLabel: string;
  statValue: string;
  icon: string | null;
  displayOrder: number;
  active: boolean;
}

export const cmsApi = {
  getContent: async (section: string): Promise<Record<string, string>> => {
    const response = await fetch(`${API_BASE}/content/${section}`);
    if (!response.ok) throw new Error('Failed to fetch content');
    return response.json();
  },
  
  getTestimonials: async (): Promise<Testimonial[]> => {
    const response = await fetch(`${API_BASE}/testimonials`);
    if (!response.ok) throw new Error('Failed to fetch testimonials');
    return response.json();
  },
  
  getStats: async (): Promise<HomepageStat[]> => {
    const response = await fetch(`${API_BASE}/stats`);
    if (!response.ok) throw new Error('Failed to fetch stats');
    return response.json();
  }
};
