import { Link, useNavigate } from 'react-router-dom';
import { Music } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export function SiteFooter() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const handleTakedownClick = (e) => {
    if (!user) return;
    e.preventDefault();
    navigate('/music', { state: { showTakedownInfo: true } });
  };

  return (
    <footer className="py-12 border-t border-white/10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded bg-[#0070f3] flex items-center justify-center">
              <Music className="w-4 h-4 text-white" />
            </div>
            <span className="font-unbounded font-bold text-white text-sm">
              The Record Base
            </span>
          </div>
          <div className="flex items-center gap-5 text-sm">
            <Link
              to="/careers"
              className="text-gray-400 hover:text-white transition-colors"
            >
              Careers
            </Link>
            <Link
              to={user ? '/music' : '/takedown'}
              onClick={handleTakedownClick}
              className="text-gray-400 hover:text-white transition-colors"
            >
              Takedown Request
            </Link>
            <p className="text-gray-500">
              © 2026 The Record Base. All rights reserved.
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
