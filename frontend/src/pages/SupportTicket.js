import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Button } from '../components/ui/button';
import { SiteFooter } from '../components/SiteFooter';

export default function SupportTicket() {
  const { ticketId } = useParams();

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(0,112,243,0.18),rgba(10,10,10,0.96)_52%)]" />
      <div className="relative">
        <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0a0a0a]/95 backdrop-blur-xl">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
            <Link to="/support" className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0070f3]">
                <ShieldCheck className="h-5 w-5 text-white" />
              </div>
              <div>
                <span className="font-unbounded text-base font-bold text-white">Support Center</span>
                <p className="text-[11px] uppercase tracking-[0.22em] text-gray-500">Ticket</p>
              </div>
            </Link>
            <Link to="/support">
              <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                <ArrowLeft className="mr-2 h-4 w-4" />
                Back to Support
              </Button>
            </Link>
          </div>
        </header>

        <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
          <div className="rounded-3xl border border-white/10 bg-surface p-8 shadow-[0_20px_80px_rgba(0,0,0,0.35)]">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-amber-500/20 bg-amber-500/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-amber-200">
              <ShieldAlert className="h-3.5 w-3.5" />
              Public ticket lookup
            </div>
            <h1 className="font-unbounded text-3xl text-white mb-3">Ticket {ticketId}</h1>
            <p className="text-gray-300 leading-7">
              Private ticket threads are only available inside the authenticated portal. If you need help, email the support team and we can continue from there.
            </p>

            <div className="mt-8 flex flex-wrap gap-3">
              <a href="mailto:support@therecordbase.com">
                <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  Email Support
                </Button>
              </a>
              <Link to="/support">
                <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                  Browse Support
                </Button>
              </Link>
            </div>
          </div>
        </main>
      </div>

      <SiteFooter />
    </div>
  );
}
