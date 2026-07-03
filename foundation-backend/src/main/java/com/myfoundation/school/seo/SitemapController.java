package com.myfoundation.school.seo;

import com.myfoundation.school.campaign.Campaign;
import com.myfoundation.school.campaign.CampaignRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

/**
 * Dynamic sitemap so campaign detail pages — the shareable, rankable content —
 * are actually discoverable. The static {@code public/sitemap.xml} only lists
 * fixed routes; this endpoint supersedes it when the backend serves the site.
 */
@RestController
@RequiredArgsConstructor
public class SitemapController {

    private static final DateTimeFormatter LASTMOD =
            DateTimeFormatter.ofPattern("yyyy-MM-dd").withZone(ZoneOffset.UTC);

    /** path → [changefreq, priority] for the fixed public routes. */
    private static final Map<String, String[]> STATIC_ROUTES = new java.util.LinkedHashMap<>() {{
        put("/", new String[]{"weekly", "1.0"});
        put("/campaigns", new String[]{"daily", "0.9"});
        put("/about", new String[]{"monthly", "0.7"});
        put("/impact", new String[]{"monthly", "0.7"});
        put("/transparency", new String[]{"monthly", "0.6"});
        put("/faq", new String[]{"monthly", "0.5"});
        put("/contact", new String[]{"monthly", "0.5"});
        put("/terms", new String[]{"yearly", "0.3"});
        put("/privacy", new String[]{"yearly", "0.3"});
        put("/refund", new String[]{"yearly", "0.3"});
        put("/accessibility", new String[]{"yearly", "0.3"});
        put("/cookies", new String[]{"yearly", "0.3"});
    }};

    private final CampaignRepository campaignRepository;

    @Value("${app.frontend.url:http://localhost:5173}")
    private String frontendUrl;

    @GetMapping(value = "/sitemap.xml", produces = MediaType.APPLICATION_XML_VALUE)
    public ResponseEntity<String> sitemap() {
        String base = frontendUrl.endsWith("/")
                ? frontendUrl.substring(0, frontendUrl.length() - 1)
                : frontendUrl;

        StringBuilder xml = new StringBuilder();
        xml.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n");
        xml.append("<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n");

        STATIC_ROUTES.forEach((path, meta) ->
                appendUrl(xml, base + path, null, meta[0], meta[1]));

        List<Campaign> campaigns = campaignRepository.findByActiveTrue();
        for (Campaign c : campaigns) {
            String lastmod = c.getUpdatedAt() != null ? LASTMOD.format(c.getUpdatedAt()) : null;
            appendUrl(xml, base + "/campaigns/" + c.getId(), lastmod, "weekly", "0.8");
        }

        xml.append("</urlset>\n");

        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(6, TimeUnit.HOURS).cachePublic())
                .body(xml.toString());
    }

    private static void appendUrl(StringBuilder xml, String loc, String lastmod,
                                  String changefreq, String priority) {
        xml.append("  <url>\n");
        xml.append("    <loc>").append(escapeXml(loc)).append("</loc>\n");
        if (lastmod != null) {
            xml.append("    <lastmod>").append(lastmod).append("</lastmod>\n");
        }
        xml.append("    <changefreq>").append(changefreq).append("</changefreq>\n");
        xml.append("    <priority>").append(priority).append("</priority>\n");
        xml.append("  </url>\n");
    }

    private static String escapeXml(String value) {
        return value
                .replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\"", "&quot;")
                .replace("'", "&apos;");
    }
}
