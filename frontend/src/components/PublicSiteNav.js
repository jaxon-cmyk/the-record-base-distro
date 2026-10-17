import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, Menu, Music, X } from 'lucide-react';
import { Button } from './ui/button';
import { productSuites } from '../lib/productSuites';
import { useAuth } from '../contexts/AuthContext';

export function ProductSuiteMenu() {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef(null);

  useEffect(() => {
    const handlePointerDown = (event) => {
      if (!wrapperRef.current?.contains(event.target)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  return (
    <div ref={wrapperRef} className="relative hidden md:block">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((current) => !current)}
        className={`inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
          open ? 'text-white' : 'text-gray-300 hover:text-white'
        }`}
      >
        <span>Product Suite</span>
        <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>

      <div
        className={`absolute left-1/2 top-full z-50 w-[min(92vw,960px)] -translate-x-1/2 pt-4 transition-all duration-200 ${
          open ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        <div className="overflow-hidden rounded-[28px] border border-white/10 bg-[#0b0c13] shadow-[0_24px_90px_rgba(0,0,0,0.52)]">
          <div className="grid md:grid-cols-[280px_1fr]">
            <div className="border-b border-white/10 bg-[#0f1017] p-8 md:border-b-0 md:border-r">
              <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-gray-500">Product Suite</p>
              <h3 className="mt-6 font-unbounded text-3xl text-white">Everything around the release.</h3>
              <p className="mt-5 text-base leading-8 text-gray-400">
                The pages, team tools, branding, support, and release prep that usually end up spread across too many apps.
              </p>
              <div className="mt-8">
                <div className="grid gap-3">
                  <Link
                    to="/product-suite"
                    onClick={() => setOpen(false)}
                    className="inline-flex items-center gap-2 text-sm font-medium text-[#9fc8ff] transition-colors hover:text-white"
                  >
                    Explore the full suite
                    <ChevronDown className="h-4 w-4 -rotate-90" />
                  </Link>
                  <Link
                    to="/stores"
                    onClick={() => setOpen(false)}
                    className="inline-flex items-center gap-2 text-sm font-medium text-gray-300 transition-colors hover:text-white"
                  >
                    Store delivery list
                    <ChevronDown className="h-4 w-4 -rotate-90" />
                  </Link>
                  <a
                    href="https://distrogrid.therecordbase.com/"
                    onClick={() => setOpen(false)}
                    className="inline-flex items-center gap-2 text-sm font-medium text-gray-300 transition-colors hover:text-white"
                  >
                    DistroGrid white-label platform
                    <ChevronDown className="h-4 w-4 -rotate-90" />
                  </a>
                </div>
              </div>
            </div>

            <div className="grid gap-x-8 gap-y-2 p-5 md:grid-cols-2 md:p-8">
              {productSuites.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.title}
                    to={item.to}
                    onClick={() => setOpen(false)}
                    className="rounded-2xl border border-transparent px-4 py-4 transition-colors hover:border-white/10 hover:bg-white/[0.03]"
                  >
                    <div className="flex items-start gap-4">
                      <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#6f59ff]/20 bg-[#6f59ff]/10">
                        <Icon className="h-5 w-5 text-[#8f79ff]" />
                      </div>
                      <div>
                        <h4 className="text-xl font-semibold text-white">{item.title}</h4>
                        <p className="mt-2 text-sm leading-7 text-gray-400">{item.body}</p>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PublicSiteNav({
  logoTestId,
  extraLinks = [],
  trailing,
  mobileFooter,
}) {
  const { user, loading, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const isSignedIn = Boolean(user && user !== false);

  const defaultTrailing = loading && !isSignedIn ? null : (
    <div className="hidden items-center gap-2 md:flex">
      {isSignedIn ? (
        <>
          <Link to="/dashboard">
            <Button variant="ghost" className="text-gray-300 hover:text-white" data-testid="nav-dashboard">
              Dashboard
            </Button>
          </Link>
          <Button
            variant="ghost"
            className="text-gray-300 hover:text-white"
            onClick={logout}
            data-testid="nav-logout"
          >
            Logout
          </Button>
        </>
      ) : (
        <>
          <Link to="/login">
            <Button variant="ghost" className="text-gray-300 hover:text-white" data-testid="nav-login">
              Login
            </Button>
          </Link>
          <Link to="/signup" state={{ plan: 'artist' }}>
            <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]" data-testid="nav-signup">
              Start Free
            </Button>
          </Link>
        </>
      )}
    </div>
  );

  const defaultMobileFooter = loading && !isSignedIn ? null : (
    <div className="grid gap-3">
      {isSignedIn ? (
        <>
          <Link to="/dashboard" onClick={() => setMobileOpen(false)}>
            <Button variant="outline" className="w-full border-white/10 bg-white/5 text-white hover:bg-white/10">
              Dashboard
            </Button>
          </Link>
          <Button
            variant="outline"
            className="w-full border-white/10 bg-white/5 text-white hover:bg-white/10"
            onClick={() => {
              setMobileOpen(false);
              logout();
            }}
          >
            Logout
          </Button>
        </>
      ) : (
        <>
          <Link to="/login" onClick={() => setMobileOpen(false)}>
            <Button variant="outline" className="w-full border-white/10 bg-white/5 text-white hover:bg-white/10">
              Login
            </Button>
          </Link>
          <Link to="/signup" state={{ plan: 'artist' }} onClick={() => setMobileOpen(false)}>
            <Button className="w-full bg-[#0070f3] text-white hover:bg-[#328bf6]">
              Start Free
            </Button>
          </Link>
        </>
      )}
    </div>
  );

  const renderedTrailing = trailing === undefined ? defaultTrailing : trailing;
  const renderedMobileFooter = mobileFooter === undefined ? defaultMobileFooter : mobileFooter;

  useEffect(() => {
    if (!mobileOpen) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setMobileOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileOpen]);

  return (
    <nav className="fixed top-0 left-0 right-0 z-50 border-b border-white/10 bg-[#0a0a0a]/95 backdrop-blur-xl">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          <Link to="/" className="flex items-center gap-2" data-testid={logoTestId}>
            <div className="w-8 h-8 rounded bg-[#0070f3] flex items-center justify-center">
              <Music className="w-5 h-5 text-white" />
            </div>
            <span className="font-unbounded font-bold text-white text-lg">
              The Record Base
            </span>
          </Link>

          <div className="flex items-center gap-2">
            <ProductSuiteMenu />
            <div className="hidden items-center gap-2 md:flex">
              {extraLinks.map((item) => (
                <Link key={item.label} to={item.to} state={item.state}>
                  <Button variant="ghost" className="text-gray-300 hover:text-white" data-testid={item.testId}>
                    {item.label}
                  </Button>
                </Link>
              ))}
            </div>
            {renderedTrailing}
            <Button
              type="button"
              variant="ghost"
              onClick={() => setMobileOpen((current) => !current)}
              className="md:hidden text-gray-300 hover:text-white"
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </Button>
          </div>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-white/10 bg-[#090a10] md:hidden">
          <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6">
            <div className="grid gap-2">
              <Link
                to="/product-suite"
                onClick={() => setMobileOpen(false)}
                className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-4 text-sm text-white"
              >
                Product Suite
              </Link>
              <Link
                to="/stores"
                onClick={() => setMobileOpen(false)}
                className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-4 text-sm text-white"
              >
                Store Delivery
              </Link>
              <a
                href="https://distrogrid.therecordbase.com/"
                onClick={() => setMobileOpen(false)}
                className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-4 text-sm text-white"
              >
                DistroGrid · White-label
              </a>
              {extraLinks.map((item) => (
                <Link
                  key={item.label}
                  to={item.to}
                  state={item.state}
                  onClick={() => setMobileOpen(false)}
                  className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-4 text-sm text-white"
                >
                  {item.label}
                </Link>
              ))}
            </div>

            {renderedMobileFooter && (
              <div className="mt-5 rounded-[28px] border border-white/10 bg-white/[0.03] p-4">
                {renderedMobileFooter}
              </div>
            )}
          </div>
        </div>
      )}
    </nav>
  );
}
