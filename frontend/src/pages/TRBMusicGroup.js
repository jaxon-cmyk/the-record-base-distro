import { useState } from 'react';
import { CheckCircle2, ExternalLink, Send, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../components/ui/button';
import { PublicPageShell } from '../components/PublicPageShell';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema } from '../lib/seo';
import { trbMusicGroupAPI } from '../lib/api';

const initialForm = {
  artist_name: '',
  submission_role: 'artist',
  project_stage: '',
  contact_name: '',
  contact_email: '',
  location: '',
  genre: '',
  music_link: '',
  spotify_url: '',
  apple_music_url: '',
  instagram_url: '',
  tiktok_url: '',
  youtube_url: '',
  website_url: '',
  artist_bio: '',
  submission_notes: '',
  rights_confirmed: false,
  website_trap: '',
};

const fields = [
  ['spotify_url', 'Spotify profile', 'https://open.spotify.com/artist/...'],
  ['apple_music_url', 'Apple Music profile', 'https://music.apple.com/...'],
  ['instagram_url', 'Instagram profile', 'https://instagram.com/...'],
  ['tiktok_url', 'TikTok profile', 'https://tiktok.com/@...'],
  ['youtube_url', 'YouTube channel', 'https://youtube.com/@...'],
  ['website_url', 'Website', 'https://...'],
];

function Field({ label, name, value, onChange, placeholder, type = 'text', required = false }) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-medium text-gray-200">{label}{required ? ' *' : ''}</span>
      <input
        name={name}
        type={type}
        value={value}
        onChange={onChange}
        required={required}
        placeholder={placeholder}
        className="w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-sm text-white outline-none transition placeholder:text-gray-600 focus:border-[#5da2ff] focus:ring-2 focus:ring-[#1677ff]/20"
      />
    </label>
  );
}

export default function TRBMusicGroup() {
  useDocumentMeta({
    title: 'TRB Music Group | Submit Your Music',
    description: 'Send your music and artist profile to TRB Music Group for label consideration.',
    canonicalPath: '/trb-music-group/submit',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'TRB Music Group', path: '/trb-music-group' },
      { name: 'Submit your music', path: '/trb-music-group/submit' },
    ]),
  });

  const [form, setForm] = useState(initialForm);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const update = (event) => {
    const { name, value, type, checked } = event.target;
    setForm((current) => ({ ...current, [name]: type === 'checkbox' ? checked : value }));
  };

  const submit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    try {
      await trbMusicGroupAPI.submit(form);
      setSubmitted(true);
      setForm(initialForm);
      toast.success('Your music was sent for consideration.');
    } catch (error) {
      toast.error(error?.response?.data?.detail || 'Could not send your submission. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PublicPageShell
      eyebrow="TRB Music Group"
      title={<>Independent artists. Bigger possibilities.</>}
      description="TRB Music Group is a selective record-label and artist-development company built for artists with a clear point of view, a strong record, and the ambition to build something lasting."
      primaryCta={{ to: '/trb-music-group/submit', label: 'Submit your music' }}
      secondaryCta={{ to: '/trb-select', label: 'Explore TRB Select' }}
      tertiaryLink={{ to: '/trb-music-group/how-it-works', label: 'See how the relationship works' }}
      navLinks={[
        { to: '/trb-select', label: 'TRB Select' },
        { to: '/trb-music-group/how-it-works', label: 'How it works' },
        { to: '/trb-music-group/submit', label: 'Submit music' },
      ]}
      heroAside={(
        <div className="relative overflow-hidden rounded-3xl border border-[#5da2ff]/25 bg-[#0d1727] p-7 shadow-2xl shadow-[#0070f3]/10">
          <div className="absolute -right-12 -top-12 h-40 w-40 rounded-full bg-[#1677ff]/20 blur-3xl" />
          <Sparkles className="relative h-7 w-7 text-[#9fc8ff]" />
          <p className="relative mt-8 text-xs font-semibold uppercase tracking-[0.24em] text-[#9fc8ff]">Selective label partnership</p>
          <h2 className="relative mt-3 font-unbounded text-2xl font-black text-white">The right team for the right record.</h2>
          <div className="relative mt-6 space-y-4 text-sm leading-6 text-gray-300">
            {['A strong record and a clear creative direction.', 'Artists ready to build a lasting body of work.', 'A real story, a focused team, or the drive to build one.'].map((item) => (
              <div key={item} className="flex gap-3"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-teal-300" /><span>{item}</span></div>
            ))}
          </div>
        </div>
      )}
    >
      <section className="border-b border-white/10 bg-[#080b11]">
        <div className="mx-auto grid max-w-7xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[0.75fr_1.25fr] lg:px-8">
          <div className="lg:sticky lg:top-24 lg:self-start">
            <p className="text-sm uppercase tracking-[0.25em] text-[#9fc8ff]">The relationship</p>
            <h2 className="mt-4 font-unbounded text-3xl font-black text-white sm:text-4xl">A label home for the right records.</h2>
            <p className="mt-5 text-base leading-8 text-gray-400">Submitting here is a request for label consideration. These are three separate relationships—not an automatic ladder from distribution to a record deal.</p>
            <div className="mt-8 space-y-4 border-l border-[#1677ff]/50 pl-5 text-sm text-gray-300">
              <p><span className="font-semibold text-white">The Record Base</span> — distribute your music.</p>
              <p><span className="font-semibold text-white">TRB Select</span> — partner with us to grow your music.</p>
              <p><span className="font-semibold text-white">TRB Music Group</span> — our separate record label.</p>
            </div>
          </div>

          <div id="submit" className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 sm:p-9">
            {submitted ? (
              <div className="flex min-h-[480px] flex-col items-center justify-center text-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-teal-300/15"><CheckCircle2 className="h-8 w-8 text-teal-300" /></div>
                <h2 className="mt-6 font-unbounded text-3xl font-black text-white">Submission received.</h2>
                <p className="mt-4 max-w-md leading-7 text-gray-400">Thanks for sharing your music. We’ll review your record and artist profile. If it feels like a fit, we’ll follow up directly.</p>
                <Button onClick={() => setSubmitted(false)} variant="outline" className="mt-8 border-white/15 bg-white/5 text-white hover:bg-white/10">Send another submission</Button>
              </div>
            ) : (
              <form onSubmit={submit} className="space-y-8">
                <div>
                  <p className="text-sm uppercase tracking-[0.2em] text-[#9fc8ff]">Private submission</p>
                  <h2 className="mt-3 font-unbounded text-2xl font-black text-white">Tell us about the artist.</h2>
                  <p className="mt-3 text-sm leading-6 text-gray-400">Use a private or unlisted streaming link for unreleased music. Please do not upload files here.</p>
                </div>
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field label="Artist or project name" name="artist_name" value={form.artist_name} onChange={update} placeholder="Artist name" required />
                  <label className="block"><span className="mb-2 block text-sm font-medium text-gray-200">Submitting as</span><select name="submission_role" value={form.submission_role} onChange={update} className="w-full rounded-xl border border-white/10 bg-[#10141d] px-4 py-3 text-sm text-white outline-none transition focus:border-[#5da2ff] focus:ring-2 focus:ring-[#1677ff]/20"><option value="artist">Artist / solo project</option><option value="band">Band or group</option><option value="manager">Manager or representative</option><option value="label">Independent label</option></select></label>
                  <Field label="Your name" name="contact_name" value={form.contact_name} onChange={update} placeholder="Manager, artist, or team member" />
                  <Field label="Contact email" name="contact_email" value={form.contact_email} onChange={update} placeholder="you@example.com" type="email" required />
                  <Field label="Location" name="location" value={form.location} onChange={update} placeholder="City, state / country" />
                  <Field label="Genre" name="genre" value={form.genre} onChange={update} placeholder="Alternative R&B, hip-hop, pop..." />
                  <label className="block"><span className="mb-2 block text-sm font-medium text-gray-200">Project stage</span><select name="project_stage" value={form.project_stage} onChange={update} className="w-full rounded-xl border border-white/10 bg-[#10141d] px-4 py-3 text-sm text-white outline-none transition focus:border-[#5da2ff] focus:ring-2 focus:ring-[#1677ff]/20"><option value="">Choose one</option><option value="single">Single or first release</option><option value="ep">EP or short project</option><option value="album">Album or larger project</option><option value="catalog">Existing catalog</option><option value="developing">Still developing</option></select></label>
                  <Field label="Primary music link" name="music_link" value={form.music_link} onChange={update} placeholder="https://soundcloud.com/..." type="url" required />
                </div>
                <div>
                  <p className="mb-4 text-sm font-semibold text-white">Artist profiles <span className="font-normal text-gray-500">(add any that apply)</span></p>
                  <div className="grid gap-5 sm:grid-cols-2">
                    {fields.map(([name, label, placeholder]) => <Field key={name} label={label} name={name} value={form[name]} onChange={update} placeholder={placeholder} type="url" />)}
                  </div>
                </div>
                <div className="grid gap-5 sm:grid-cols-2">
                  <label className="block sm:col-span-2"><span className="mb-2 block text-sm font-medium text-gray-200">Artist bio</span><textarea name="artist_bio" value={form.artist_bio} onChange={update} rows="4" placeholder="What should we know about the artist and this project?" className="w-full resize-y rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-sm text-white outline-none transition placeholder:text-gray-600 focus:border-[#5da2ff] focus:ring-2 focus:ring-[#1677ff]/20" /></label>
                  <label className="block sm:col-span-2"><span className="mb-2 block text-sm font-medium text-gray-200">Anything else?</span><textarea name="submission_notes" value={form.submission_notes} onChange={update} rows="3" placeholder="Release timing, team details, goals, or a note for us." className="w-full resize-y rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-sm text-white outline-none transition placeholder:text-gray-600 focus:border-[#5da2ff] focus:ring-2 focus:ring-[#1677ff]/20" /></label>
                </div>
                <input name="website_trap" value={form.website_trap} onChange={update} tabIndex="-1" autoComplete="off" className="absolute left-[-9999px] h-px w-px opacity-0" aria-hidden="true" />
                <label className="flex items-start gap-3 text-sm leading-6 text-gray-400"><input type="checkbox" name="rights_confirmed" checked={form.rights_confirmed} onChange={update} className="mt-1 h-4 w-4 accent-[#1677ff]" required /> <span>I confirm that I have the right to submit this music and artist information for consideration.</span></label>
                <Button type="submit" disabled={submitting} size="lg" className="w-full bg-[#1677ff] text-white hover:bg-[#328bf6] sm:w-auto">{submitting ? 'Sending...' : 'Send to TRB Music Group'}<Send className="ml-2 h-4 w-4" /></Button>
                <p className="flex items-center gap-2 text-xs text-gray-500"><ExternalLink className="h-3.5 w-3.5" /> Music links are reviewed privately and are not published on this page.</p>
              </form>
            )}
          </div>
        </div>
      </section>
      <section className="border-b border-white/10 bg-black">
        <div className="mx-auto grid max-w-7xl gap-0 px-4 py-5 sm:grid-cols-3 sm:px-6 lg:px-8">
          {[
            ['01', 'Independent by design', 'A label relationship should add leverage without erasing the artist.'],
            ['02', 'Selective by nature', 'We are building a focused roster, not an open sign-up directory.'],
            ['03', 'Built for the long game', 'The goal is a durable career, not just one release cycle.'],
          ].map(([number, title, body]) => (
            <div key={number} className="border-white/10 px-1 py-6 sm:border-l sm:px-7 first:sm:border-l-0 first:sm:pl-0">
              <p className="text-xs font-semibold tracking-[0.24em] text-[#5da2ff]">{number}</p>
              <h3 className="mt-3 font-unbounded text-base font-black text-white">{title}</h3>
              <p className="mt-3 max-w-xs text-sm leading-6 text-gray-500">{body}</p>
            </div>
          ))}
        </div>
      </section>
      <section className="border-b border-white/10 bg-[#0b0d12]">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="grid gap-12 lg:grid-cols-[0.8fr_1.2fr]">
            <div>
              <p className="text-sm uppercase tracking-[0.25em] text-[#9fc8ff]">What we can build around</p>
              <h2 className="mt-4 font-unbounded text-3xl font-black text-white sm:text-4xl">More than a release date.</h2>
              <p className="mt-5 max-w-lg text-base leading-8 text-gray-400">A strong label partner brings clarity, momentum, and the right people around the music. The exact support depends on the artist, the project, and the agreement.</p>
            </div>
            <div className="grid gap-px overflow-hidden rounded-3xl border border-white/10 bg-white/10 sm:grid-cols-2">
              {[
                ['A&R and development', 'Creative direction, project conversations, and a plan for the next chapter.'],
                ['Release strategy', 'Timing, priorities, metadata readiness, and a launch path that makes sense.'],
                ['Marketing and creative', 'Campaign thinking and assets that help the record meet the right audience.'],
                ['Distribution and operations', 'Reliable delivery through The Record Base with a clear view of the release.'],
              ].map(([title, body]) => (
                <div key={title} className="bg-[#0b0d12] p-6 sm:p-7">
                  <h3 className="font-unbounded text-lg font-black text-white">{title}</h3>
                  <p className="mt-3 text-sm leading-6 text-gray-400">{body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
      <section className="border-b border-white/10 bg-[#080b11]">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-sm uppercase tracking-[0.25em] text-[#9fc8ff]">How it starts</p>
            <h2 className="mt-4 font-unbounded text-3xl font-black text-white sm:text-4xl">Send the record. Start the conversation.</h2>
          </div>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {[
              ['01', 'Send your music', 'Share one strong record, your artist profile, and the story behind the project.'],
              ['02', 'We review the fit', 'We look at the music, direction, momentum, and what kind of support would actually help.'],
              ['03', 'We talk next steps', 'If there is a fit, we reach out directly to discuss the right relationship and terms.'],
            ].map(([number, title, body]) => (
              <div key={number} className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
                <span className="font-unbounded text-sm text-[#5da2ff]">{number}</span>
                <h3 className="mt-5 font-unbounded text-xl font-black text-white">{title}</h3>
                <p className="mt-3 text-sm leading-7 text-gray-400">{body}</p>
              </div>
            ))}
          </div>
          <div className="mt-10 flex flex-col items-start justify-between gap-5 rounded-3xl border border-[#5da2ff]/25 bg-[#0d1727] p-7 sm:flex-row sm:items-center sm:p-9">
            <div><p className="font-unbounded text-xl font-black text-white">Have a record ready?</p><p className="mt-2 text-sm text-gray-400">Send the private link and let the music lead.</p></div>
            <a href="/trb-music-group/submit" className="inline-flex items-center rounded-xl bg-[#1677ff] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#328bf6]">Submit your music <Send className="ml-2 h-4 w-4" /></a>
          </div>
        </div>
      </section>
      <section className="border-b border-white/10 bg-black">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="grid gap-12 lg:grid-cols-[0.8fr_1.2fr]">
            <div>
              <p className="text-sm uppercase tracking-[0.25em] text-[#9fc8ff]">Before you send</p>
              <h2 className="mt-4 font-unbounded text-3xl font-black text-white sm:text-4xl">A few straight answers.</h2>
              <p className="mt-5 text-base leading-8 text-gray-400">A submission starts a conversation. It is not a signing, approval, or promise of representation.</p>
            </div>
            <div className="space-y-3">
              {[
                ['Does distributing with The Record Base mean I\'m signed to TRB?', 'No. The Record Base is an independent music distribution service. Using our Free or paid distribution plans does not constitute a recording or label agreement. TRB Select and TRB Music Group are separate, selective programs.'],
                ['Who should submit?', 'Artists, bands, managers, representatives, and independent labels can submit. Include the person who can speak clearly about the project and its rights.'],
                ['What should I send?', 'One strong music link is the priority. Add public profiles, a short bio, and useful context about the project. For unreleased music, use a private or unlisted link.'],
                ['What happens next?', 'The team reviews the music and profile for fit. If there is a meaningful next step, we will contact you directly. Do not send passwords, private account access, or sensitive documents.'],
                ['How is this different from TRB Select?', 'TRB Select is a partnership program for independent artists and labels. TRB Music Group is a separate label relationship offered through a separate agreement.'],
              ].map(([question, answer]) => (
                <details key={question} className="group rounded-2xl border border-white/10 bg-white/[0.03] px-5 py-4">
                  <summary className="cursor-pointer list-none pr-8 font-unbounded text-sm font-black text-white marker:hidden">{question}<span className="float-right text-[#5da2ff] transition group-open:rotate-45">+</span></summary>
                  <p className="mt-4 max-w-3xl text-sm leading-7 text-gray-400">{answer}</p>
                </details>
              ))}
            </div>
          </div>
        </div>
      </section>
    </PublicPageShell>
  );
}
