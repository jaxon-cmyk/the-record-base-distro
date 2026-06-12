import { Link } from 'react-router-dom';
import { Clock3, Disc3, Music, Sparkles } from 'lucide-react';
import { Layout } from '../components/Layout';
import { Button } from '../components/ui/button';

export default function TRBVideoComingSoon() {
  return (
    <Layout>
      <div className="mx-auto flex min-h-[70vh] max-w-4xl items-center px-4 py-12 sm:px-6 lg:px-8">
        <div className="w-full rounded-2xl border border-white/10 bg-surface p-8 shadow-2xl">
          <div className="mb-5 inline-flex items-center rounded-full border border-amber-400/20 bg-amber-500/10 px-3 py-1 text-xs font-medium uppercase tracking-[0.2em] text-amber-200">
            <Clock3 className="mr-2 h-3.5 w-3.5" />
            Coming Soon
          </div>
          <h1 className="font-unbounded text-3xl font-bold text-white sm:text-4xl">TRB Video is being prepared.</h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-gray-300">
            Music video delivery, managed channel requests, and video release review are temporarily closed while we finish the next version.
          </p>
          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            {[
              { icon: Disc3, title: 'Music releases stay open', body: 'Continue creating standard audio releases from Upload.' },
              { icon: Music, title: 'Catalog stays intact', body: 'Existing music and release tools are unaffected.' },
              { icon: Sparkles, title: 'Video returns soon', body: 'TRB Video will reopen when the updated workflow is ready.' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="rounded-lg border border-white/10 bg-black/20 p-4">
                  <Icon className="mb-3 h-5 w-5 text-[#66a8ff]" />
                  <p className="text-sm font-medium text-white">{item.title}</p>
                  <p className="mt-2 text-sm leading-5 text-gray-400">{item.body}</p>
                </div>
              );
            })}
          </div>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
              <Link to="/upload">Upload Music</Link>
            </Button>
            <Button asChild variant="outline" className="border-white/10 text-white hover:bg-white/5">
              <Link to="/music">Open Music Catalog</Link>
            </Button>
          </div>
        </div>
      </div>
    </Layout>
  );
}
