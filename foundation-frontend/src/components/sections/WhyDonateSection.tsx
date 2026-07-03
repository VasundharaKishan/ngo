import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cmsApi } from '../../cmsApi';
import logger from '../../utils/logger';
import './WhyDonateSection.css';

interface WhyDonateSectionProps {
  config: {
    showIcon?: boolean;
    title?: string;
  };
}

export default function WhyDonateSection({ config }: WhyDonateSectionProps) {
  const { t } = useTranslation();
  const {
    title: configTitle
  } = config;

  const [content, setContent] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadContent = async () => {
      try {
        const data = await cmsApi.getContent('why_donate');
        setContent(data);
        setLoading(false);
      } catch (error) {
        logger.error('WhyDonateSection', 'Error loading why donate content:', error);
        setLoading(false);
      }
    };

    loadContent();
  }, []);

  if (loading) {
    return null;
  }

  const title = configTitle || content.title || t('sections.whyTitle');

  return (
    <section className="why-donate" aria-labelledby="why-donate-title">
      <div className="container">
        <h2 id="why-donate-title" className="section-title font-display">{title}</h2>
        <div className="why-grid">
          <div className="why-card">
            <h3>{content.card2_title || t('sections.whyCard2Title')}</h3>
            <p>{content.card2_text || t('sections.whyCard2Text')}</p>
          </div>
          <div className="why-card">
            <h3>{content.card3_title || t('sections.whyCard3Title')}</h3>
            <p>{content.card3_text || t('sections.whyCard3Text')}</p>
          </div>
          <div className="why-card">
            <h3>{content.card4_title || t('sections.whyCard4Title')}</h3>
            <p>{content.card4_text || t('sections.whyCard4Text')}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
