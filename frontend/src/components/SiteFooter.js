import { Link, useNavigate } from 'react-router-dom';
import { ExternalLink, Mail, Music } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { SUPPORT_CENTER_URL } from '../lib/support';

export function SiteFooter() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const handleTakedownClick = (e) => {
    if (!user) return;
    e.preventDefault();
    navigate('/music', { state: { showTakedownInfo: true } });
  };

  return (
    <footer className="border-t border-white/10 py-12">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-8 md:grid-cols-[1fr_auto_auto_auto] xl:grid-cols-[1fr_auto_auto_auto]">
          <div>
            <div className="flex items-center gap-2">
              <div className="flex h-6 w-6 items-center justify-center rounded bg-[#0070f3]">
                <Music className="h-4 w-4 text-white" />
              </div>
              <span className="font-unbounded text-sm font-bold text-white">
                The Record Base
              </span>
            </div>
            <p className="mt-3 max-w-md text-sm leading-6 text-gray-400">
              Music distribution, label tools, and artist support for teams that want less chaos around release day.
            </p>
          </div>

          <div className="space-y-3 text-sm">
            <p className="text-xs uppercase tracking-[0.24em] text-gray-500">Company</p>
            <div className="flex flex-col gap-2">
              <Link to="/news" className="text-gray-400 transition-colors hover:text-white">News</Link>
              <Link to="/case-studies" className="text-gray-400 transition-colors hover:text-white">Case Studies</Link>
              <Link to="/demo" className="text-gray-400 transition-colors hover:text-white">Public Demo</Link>
              <Link to="/careers" className="text-gray-400 transition-colors hover:text-white">Careers</Link>
              <Link to="/contact" className="text-gray-400 transition-colors hover:text-white">Contact</Link>
              <Link to="/book-demo" className="text-gray-400 transition-colors hover:text-white">Enterprise Demo</Link>
              <Link to="/music-note-badge" className="text-gray-400 transition-colors hover:text-white">Music Note Badge</Link>
              <Link to={user ? '/music' : '/takedown'} onClick={handleTakedownClick} className="text-gray-400 transition-colors hover:text-white">
                Takedown Request
              </Link>
            </div>
          </div>

          <div className="space-y-3 text-sm">
            <p className="text-xs uppercase tracking-[0.24em] text-gray-500">Solutions</p>
            <div className="flex flex-col gap-2">
              <Link to="/product-suite" className="text-gray-400 transition-colors hover:text-white">Product Suite</Link>
              <Link to="/how-distribution-works" className="text-gray-400 transition-colors hover:text-white">How Distribution Works</Link>
              <Link to="/artists" className="text-gray-400 transition-colors hover:text-white">Artists</Link>
              <Link to="/labels" className="text-gray-400 transition-colors hover:text-white">Labels</Link>
              <Link to="/managers" className="text-gray-400 transition-colors hover:text-white">Managers</Link>
              <Link to="/music-distribution-for-labels" className="text-gray-400 transition-colors hover:text-white">Music Distribution for Labels</Link>
              <Link to="/distrokid-alternative" className="text-gray-400 transition-colors hover:text-white">DistroKid Alternative</Link>
              <Link to="/tunecore-alternative" className="text-gray-400 transition-colors hover:text-white">TuneCore Alternative</Link>
              <Link to="/compare" className="text-gray-400 transition-colors hover:text-white">Compare</Link>
              <Link to="/why-switch" className="text-gray-400 transition-colors hover:text-white">Why Switch</Link>
              <Link to="/pricing" className="text-gray-400 transition-colors hover:text-white">Pricing</Link>
              <Link to="/developer" className="text-gray-400 transition-colors hover:text-white">Developer</Link>
              <Link to="/api-docs" className="text-gray-400 transition-colors hover:text-white">API Docs</Link>
            </div>
          </div>

          <div className="space-y-3 text-sm">
            <p className="text-xs uppercase tracking-[0.24em] text-gray-500">Legal</p>
            <div className="flex flex-col gap-2">
              <Link to="/dmca" className="text-gray-400 transition-colors hover:text-white">DMCA Policy</Link>
              <Link to="/dmca-notice" className="text-gray-400 transition-colors hover:text-white">Copyright Notice Form</Link>
              <Link to="/terms" className="text-gray-400 transition-colors hover:text-white">Terms of Service</Link>
              <Link to="/privacy" className="text-gray-400 transition-colors hover:text-white">Privacy Policy</Link>
              <Link to="/community-guidelines" className="text-gray-400 transition-colors hover:text-white">Community Guidelines</Link>
              <Link to="/verification-policy" className="text-gray-400 transition-colors hover:text-white">Verification Policy</Link>
              <Link to="/sponsored-content-policy" className="text-gray-400 transition-colors hover:text-white">Sponsored Content Policy</Link>
              <Link to="/trust" className="text-gray-400 transition-colors hover:text-white">Trust & Safety</Link>
            </div>
            <div className="pt-2 text-xs text-gray-500">
              © 2026 The Record Base. All rights reserved.
            </div>
          </div>
        </div>

        <div className="mt-8 flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.24em] text-gray-500">Support</p>
            <a href={SUPPORT_CENTER_URL} className="mt-1 inline-flex items-center gap-2 text-sm text-gray-200 hover:text-white">
              <ExternalLink className="h-4 w-4 text-[#66a8ff]" />
              Open Support Center
            </a>
          </div>
          <div>
            <p className="text-xs uppercase tracking-[0.24em] text-gray-500">Corporate Inquiries</p>
            <a href="mailto:corporate@therecordbase.com" className="mt-1 inline-flex items-center gap-2 text-sm text-gray-200 hover:text-white">
              <Mail className="h-4 w-4 text-[#66a8ff]" />
              corporate@therecordbase.com
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
