import { ExternalLink, MessageSquare, Settings2 } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { Button } from '../../components/ui/button';
import { ROCKETCHAT_STAFF_CONFIGURED, ROCKETCHAT_STAFF_URL } from '../../lib/rocketchat';

export default function RocketChatStaff() {
  return (
    <Layout>
      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#f5455c]/15 text-[#ff7182]">
            <MessageSquare className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs uppercase tracking-[0.22em] text-[#ff7182]">Staff workspace</p>
            <h1 className="mt-2 font-unbounded text-3xl font-bold text-white">Rocket.Chat</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-gray-400">
              The full staff communication workspace for channels, direct messages, threads, files, and internal operations.
            </p>
          </div>
        </div>

        {ROCKETCHAT_STAFF_CONFIGURED ? (
          <section className="mt-8 rounded-xl border border-white/10 bg-surface p-6">
            <h2 className="text-lg font-semibold text-white">Open staff chat</h2>
            <p className="mt-2 text-sm text-gray-400">Rocket.Chat is configured for this deployment. Staff authentication and permissions are still managed by the Rocket.Chat workspace.</p>
            <Button asChild className="mt-5 bg-[#f5455c] text-white hover:bg-[#e33d53]">
              <a href={ROCKETCHAT_STAFF_URL} target="_blank" rel="noreferrer">
                <ExternalLink className="mr-2 h-4 w-4" /> Open Rocket.Chat
              </a>
            </Button>
          </section>
        ) : (
          <section className="mt-8 rounded-xl border border-amber-400/25 bg-amber-400/5 p-6">
            <div className="flex items-center gap-2 text-amber-200">
              <Settings2 className="h-5 w-5" />
              <h2 className="text-lg font-semibold">Rocket.Chat is not configured yet</h2>
            </div>
            <p className="mt-3 text-sm leading-6 text-gray-300">
              Set <code className="rounded bg-black/30 px-1.5 py-0.5 text-amber-100">REACT_APP_ROCKETCHAT_STAFF_URL</code> to the staff workspace URL, rebuild the frontend, and this page will become the launch point for the team chat.
            </p>
          </section>
        )}
      </main>
    </Layout>
  );
}
