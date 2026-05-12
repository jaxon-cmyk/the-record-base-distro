import { Link } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { Button } from '../components/ui/button';
import { Headphones, Sparkles } from 'lucide-react';

const launchHighlights = [
  'Episode publishing from your dashboard',
  'A simpler handoff from setup to release day',
  'A cleaner creator workflow for future podcast drops',
];

export default function Podcasts() {
  return (
    <Layout>
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="relative overflow-hidden rounded-[28px] border border-white/10 bg-surface">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,_rgba(0,112,243,0.28),_transparent_38%),radial-gradient(circle_at_bottom_right,_rgba(56,189,248,0.18),_transparent_32%)]" />
          <div className="relative grid gap-8 px-6 py-10 sm:px-10 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:gap-12 lg:py-14">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-[#66a8ff]/30 bg-[#0070f3]/10 px-3 py-1 text-xs uppercase tracking-[0.18em] text-[#8ec5ff]">
                <Sparkles className="h-3.5 w-3.5" />
                Coming Soon
              </div>
              <h1 className="mt-5 max-w-2xl font-unbounded text-3xl font-bold text-white sm:text-4xl">
                The podcast dashboard is getting its final polish.
              </h1>
              <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-300 sm:text-base">
                We&apos;re putting the finishing touches on the user podcast experience right now. This space will become your home for publishing, organizing, and managing podcast releases.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Button asChild className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  <Link to="/billing">Manage Billing</Link>
                </Button>
                <Button asChild variant="outline" className="border-white/15 bg-white/5 text-white hover:bg-white/10">
                  <Link to="/support/new">Contact Support</Link>
                </Button>
              </div>
            </div>

            <div className="rounded-[24px] border border-white/10 bg-black/20 p-6 backdrop-blur-sm">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0070f3]/15">
                <Headphones className="h-7 w-7 text-[#66a8ff]" />
              </div>
              <h2 className="mt-5 font-unbounded text-xl text-white">What&apos;s on the way</h2>
              <div className="mt-5 space-y-3">
                {launchHighlights.map((item) => (
                  <div key={item} className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-gray-200">
                    {item}
                  </div>
                ))}
              </div>
              <p className="mt-5 rounded-2xl border border-amber-400/20 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
                No action is needed from you yet. Once the dashboard is live, this page will update with the full publishing workflow.
              </p>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}
