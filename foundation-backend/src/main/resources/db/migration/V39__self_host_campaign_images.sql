-- Self-host campaign images: replace external Unsplash URLs with local optimized
-- WebP served from our own origin. Removes the ~0.4-0.6s cross-origin TTFB per
-- image (DNS+TLS+remote server) and the external dependency. Each campaign has a
-- 1000px detail image (/campaigns/<id>.webp) and a 600x400 card thumb
-- (/campaigns/<id>-thumb.webp, selected by getThumbnailUrl). Only rows still on an
-- Unsplash URL are touched, so admin-uploaded images are left untouched.

UPDATE campaigns SET image_url = '/campaigns/camp-edu-003.webp' WHERE id = 'camp-edu-003' AND image_url LIKE '%unsplash%';
UPDATE campaigns SET image_url = '/campaigns/camp-food-001.webp' WHERE id = 'camp-food-001' AND image_url LIKE '%unsplash%';
UPDATE campaigns SET image_url = '/campaigns/camp-food-002.webp' WHERE id = 'camp-food-002' AND image_url LIKE '%unsplash%';
UPDATE campaigns SET image_url = '/campaigns/camp-agri-002.webp' WHERE id = 'camp-agri-002' AND image_url LIKE '%unsplash%';
UPDATE campaigns SET image_url = '/campaigns/camp-health-001.webp' WHERE id = 'camp-health-001' AND image_url LIKE '%unsplash%';
UPDATE campaigns SET image_url = '/campaigns/camp-health-002.webp' WHERE id = 'camp-health-002' AND image_url LIKE '%unsplash%';
UPDATE campaigns SET image_url = '/campaigns/camp-skill-001.webp' WHERE id = 'camp-skill-001' AND image_url LIKE '%unsplash%';
UPDATE campaigns SET image_url = '/campaigns/camp-women-001.webp' WHERE id = 'camp-women-001' AND image_url LIKE '%unsplash%';
UPDATE campaigns SET image_url = '/campaigns/camp-emergency-001.webp' WHERE id = 'camp-emergency-001' AND image_url LIKE '%unsplash%';
UPDATE campaigns SET image_url = '/campaigns/camp-edu-001.webp' WHERE id = 'camp-edu-001' AND image_url LIKE '%unsplash%';
UPDATE campaigns SET image_url = '/campaigns/camp-edu-002.webp' WHERE id = 'camp-edu-002' AND image_url LIKE '%unsplash%';
UPDATE campaigns SET image_url = '/campaigns/camp-food-003.webp' WHERE id = 'camp-food-003' AND image_url LIKE '%unsplash%';
UPDATE campaigns SET image_url = '/campaigns/camp-agri-001.webp' WHERE id = 'camp-agri-001' AND image_url LIKE '%unsplash%';
UPDATE campaigns SET image_url = '/campaigns/camp-water-001.webp' WHERE id = 'camp-water-001' AND image_url LIKE '%unsplash%';
UPDATE campaigns SET image_url = '/campaigns/camp-health-003.webp' WHERE id = 'camp-health-003' AND image_url LIKE '%unsplash%';
UPDATE campaigns SET image_url = '/campaigns/camp-skill-002.webp' WHERE id = 'camp-skill-002' AND image_url LIKE '%unsplash%';
UPDATE campaigns SET image_url = '/campaigns/camp-women-002.webp' WHERE id = 'camp-women-002' AND image_url LIKE '%unsplash%';
UPDATE campaigns SET image_url = '/campaigns/camp-water-002.webp' WHERE id = 'camp-water-002' AND image_url LIKE '%unsplash%';
