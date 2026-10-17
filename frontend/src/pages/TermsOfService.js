import { useEffect, useState } from 'react';
import { FileText } from 'lucide-react';
import { LegalPage } from '../components/LegalPage';
import { publicAPI } from '../lib/api';

export default function TermsOfService() {
  const [page, setPage] = useState({ eyebrow: 'Master Agreement', title: 'Master Digital Distribution and Terms of Service Agreement', intro: 'Loading the current agreement…', sections: [] });
  useEffect(() => {
    let active = true;
    publicAPI.getCurrentAgreement().then(({ data }) => {
      if (!active) return;
      if (!data?.text || data.version !== '10.1') throw new Error('Agreement unavailable');
      const blocks = data.text.split(/^## /m);
      const clean = (value) => value.replace(/\*\*/g, '').trim();
      const intro = clean(blocks[0].split('\n').filter((line) => !line.startsWith('# ')).join('\n'));
      const sections = blocks.slice(1).map((block) => {
        const newline = block.indexOf('\n');
        return { title: clean(block.slice(0, newline)), body: clean(block.slice(newline + 1)) };
      });
      setPage({ eyebrow: 'Master Agreement', title: 'Master Digital Distribution and Terms of Service Agreement', last_updated: 'Version 10.1 - Effective October 17, 2026', intro, sections });
    }).catch(() => {
      if (active) setPage({ eyebrow: 'Master Agreement', title: 'Master Digital Distribution and Terms of Service Agreement', intro: 'The current agreement could not be loaded. Please refresh this page or contact support.', sections: [] });
    });
    return () => { active = false; };
  }, []);
  return <LegalPage slug="terms" defaultPage={page} metaTitle="Master Agreement | The Record Base" icon={FileText} forceStatic />;
}
