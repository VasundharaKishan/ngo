-- The hero-slides carousel was removed: the public homepage renders the hero panel
-- (hero_panel table) and nothing ever displayed hero_slides rows. Editing them in
-- admin had no visible effect, so the feature (entity, endpoints, admin tab) was
-- deleted 2026-07. Drop the orphaned table; pre-launch, it holds only seed data.
DROP TABLE IF EXISTS hero_slides;

-- Same rationale: CMS social_media and carousel_images were never rendered anywhere
-- (footer social links come from the footer settings JSON in site_settings).
DROP TABLE IF EXISTS social_media;
DROP TABLE IF EXISTS carousel_images;

