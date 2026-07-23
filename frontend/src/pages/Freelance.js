import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleStop,
  ExternalLink,
  Headphones,
  Instagram,
  Loader2,
  Mic2,
  Music2,
  Pause,
  Play,
  Send,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  Youtube,
} from 'lucide-react';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { getBackendBaseUrl } from '../lib/backendUrl';
import './Freelance.css';

const SHOWREEL_TRACKS = [
  {
    title: 'Involved',
    artist: 'Jaxon West',
    label: 'Released work · 30-second preview',
    image: '/freelance/jaxon-west.jpg',
    source: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/e6/9c/fc/e69cfc8b-aa9f-f3b9-3270-b5b941eceb1c/mzaf_3002258993695302183.plus.aac.p.m4a',
    profile: 'https://music.apple.com/us/artist/jaxon-west/1819284825',
  },
  {
    title: 'Mission Statement (Shortened)',
    artist: 'Boone McCord',
    label: 'Released work · 30-second preview',
    image: '/freelance/boone-mccord.jpg',
    source: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/68/4a/2f/684a2f58-7e68-9218-8f26-184363525a15/mzaf_5598527156107410800.plus.aac.p.m4a',
    profile: 'https://music.apple.com/us/artist/boone-mccord/1792581030',
  },
];

const SERVICES = [
  {
    icon: Headphones,
    number: '01',
    title: 'Dolby Atmos mastering',
    fit: 'For finished mixes that need an immersive, delivery-ready master.',
    price: 'Scoped quote',
    turnaround: 'Timeline confirmed after file review',
    revisions: 'QC revision included',
    deliverables: ['ADM BWF master', 'Stereo reference downmix', 'Loudness and delivery QC notes'],
  },
  {
    icon: Mic2,
    number: '02',
    title: 'Vocal feature or hook',
    fit: 'For artists who need a memorable hook, verse, or vocal layer.',
    price: 'Availability-based quote',
    turnaround: 'Deadline agreed before booking',
    revisions: 'Creative scope set in writing',
    deliverables: ['Lead vocal stems', 'Ad-libs and doubles when used', 'Commercial usage terms in writing'],
  },
  {
    icon: SlidersHorizontal,
    number: '03',
    title: 'Stereo mix + master',
    fit: 'For songs that need clarity, impact, and a release-ready finish.',
    price: 'Scoped quote',
    turnaround: 'Based on track count and session condition',
    revisions: '2 mix revisions included',
    deliverables: ['Final WAV master', 'Streaming reference', 'Instrumental or clean version when requested'],
  },
];

const SERVICE_OPTIONS = [
  { value: '', label: 'Choose a service' },
  { value: 'dolby_atmos_mastering', label: 'Dolby Atmos mastering' },
  { value: 'vocal_feature_hook', label: 'Vocal feature or hook' },
  { value: 'stereo_mix_master', label: 'Stereo mixing and mastering' },
  { value: 'custom', label: 'Something custom' },
];

const INITIAL_FORM = {
  name: '',
  email: '',
  projectTitle: '',
  service: '',
  targetDeadline: '',
  demoUrl: '',
  budget: '',
  projectNotes: '',
  rightsConfirmed: false,
  companyWebsite: '',
};

function formatTime(value) {
  if (!Number.isFinite(value) || value < 0) return '0:00';
  const seconds = Math.floor(value);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function SectionLabel({ children }) {
  return (
    <div className="freelance-section-label">
      <span />
      {children}
    </div>
  );
}

function ShowreelPlayer() {
  const audioRef = useRef(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(30);
  const [audioError, setAudioError] = useState('');
  const track = SHOWREEL_TRACKS[activeIndex];

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    audio.load();
    setIsPlaying(false);
    setProgress(0);
    setDuration(30);
    setAudioError('');
  }, [activeIndex]);

  const togglePlayback = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      try {
        await audio.play();
        setIsPlaying(true);
        setAudioError('');
      } catch {
        setAudioError('The preview could not start. Try again or open the artist profile.');
      }
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  };

  const selectTrack = (nextIndex) => {
    setActiveIndex((nextIndex + SHOWREEL_TRACKS.length) % SHOWREEL_TRACKS.length);
  };

  const seek = (event) => {
    const audio = audioRef.current;
    const next = Number(event.target.value);
    if (!audio || !Number.isFinite(next)) return;
    audio.currentTime = next;
    setProgress(next);
  };

  return (
    <div className="freelance-player-shell">
      <audio
        ref={audioRef}
        src={track.source}
        preload="metadata"
        onTimeUpdate={(event) => setProgress(event.currentTarget.currentTime)}
        onLoadedMetadata={(event) => setDuration(event.currentTarget.duration || 30)}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          selectTrack(activeIndex + 1);
        }}
        onError={() => setAudioError('This Apple Music preview is temporarily unavailable.')}
      />

      <div className="freelance-player-art-wrap">
        <img className="freelance-player-art" src={track.image} alt={`${track.artist} public artist profile`} />
        <div className="freelance-equalizer" aria-hidden="true">
          {[34, 72, 48, 88, 58, 96, 42, 78, 54, 68, 92, 46].map((height, index) => (
            <i key={`${height}-${index}`} style={{ height: `${isPlaying ? height : 14}px`, animationDelay: `${index * 70}ms` }} />
          ))}
        </div>
      </div>

      <div className="freelance-player-main">
        <div className="freelance-player-topline">
          <div>
            <p>{track.label}</p>
            <h3>{track.title}</h3>
            <span>{track.artist}</span>
          </div>
          <a href={track.profile} target="_blank" rel="noreferrer" aria-label={`Open ${track.artist} on Apple Music`}>
            Apple Music <ExternalLink size={14} />
          </a>
        </div>

        <div className="freelance-player-controls">
          <button type="button" onClick={() => selectTrack(activeIndex - 1)} aria-label="Previous preview">
            <ChevronLeft size={20} />
          </button>
          <button type="button" className="freelance-play-button" onClick={togglePlayback} aria-label={isPlaying ? 'Pause preview' : 'Play preview'}>
            {isPlaying ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" />}
          </button>
          <button type="button" onClick={() => selectTrack(activeIndex + 1)} aria-label="Next preview">
            <ChevronRight size={20} />
          </button>
          <Volume2 size={16} className="freelance-volume-icon" />
          <span className="freelance-player-time">{formatTime(progress)}</span>
          <input
            className="freelance-player-range"
            type="range"
            min="0"
            max={duration || 30}
            step="0.1"
            value={Math.min(progress, duration || 30)}
            onChange={seek}
            aria-label="Preview position"
          />
          <span className="freelance-player-time">{formatTime(duration)}</span>
        </div>

        <div className="freelance-track-switcher" aria-label="Choose a showreel preview">
          {SHOWREEL_TRACKS.map((item, index) => (
            <button
              key={`${item.artist}-${item.title}`}
              type="button"
              className={index === activeIndex ? 'is-active' : ''}
              onClick={() => selectTrack(index)}
            >
              <span>{String(index + 1).padStart(2, '0')}</span>
              {item.artist}
            </button>
          ))}
        </div>
        {audioError && <p className="freelance-audio-error">{audioError}</p>}
      </div>
    </div>
  );
}

function ServiceCard({ service }) {
  const Icon = service.icon;
  return (
    <article className="freelance-service-card">
      <div className="freelance-service-card-head">
        <span>{service.number}</span>
        <Icon size={25} />
      </div>
      <h3>{service.title}</h3>
      <p className="freelance-service-fit">{service.fit}</p>
      <div className="freelance-service-meta">
        <div><span>Pricing</span><strong>{service.price}</strong></div>
        <div><span>Turnaround</span><strong>{service.turnaround}</strong></div>
        <div><span>Revisions</span><strong>{service.revisions}</strong></div>
      </div>
      <ul>
        {service.deliverables.map((deliverable) => (
          <li key={deliverable}><Check size={16} /> {deliverable}</li>
        ))}
      </ul>
      <a href="#start-a-project">Ask about this service <ArrowRight size={16} /></a>
    </article>
  );
}

function PersonCard({ name, handle, image, bio, links, side }) {
  return (
    <article className={`freelance-person-card freelance-person-${side}`}>
      <div className="freelance-person-image-wrap">
        <img src={image} alt={`${name} public artist profile`} />
        <span>{handle}</span>
      </div>
      <div className="freelance-person-copy">
        <p>Independent Christian artist</p>
        <h3>{name}</h3>
        <span>{bio}</span>
        <div className="freelance-social-links">
          {links.map((link) => {
            const Icon = link.icon;
            return (
              <a key={link.label} href={link.href} target="_blank" rel="noreferrer">
                <Icon size={16} /> {link.label}
              </a>
            );
          })}
        </div>
      </div>
    </article>
  );
}

function FreelanceInquiryForm() {
  const [form, setForm] = useState(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState(null);

  const update = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!form.service) {
      setError('Choose the service you want to discuss.');
      return;
    }
    if (!form.rightsConfirmed) {
      setError('Confirm that you are allowed to share the linked audio.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch(`${getBackendBaseUrl()}/api/public/freelance/inquiries`, {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.name,
          email: form.email,
          project_title: form.projectTitle || null,
          service: form.service,
          target_deadline: form.targetDeadline || null,
          demo_url: form.demoUrl || null,
          budget: form.budget || null,
          project_notes: form.projectNotes,
          rights_confirmed: form.rightsConfirmed,
          company_website: form.companyWebsite || null,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof data.detail === 'string' ? data.detail : 'The request could not be sent. Please try again.');
      }
      setConfirmation(data);
      setForm(INITIAL_FORM);
    } catch (submitError) {
      setError(submitError.message || 'The request could not be sent. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmation) {
    return (
      <div className="freelance-form-success" role="status">
        <div><Check size={26} /></div>
        <p>Project request received</p>
        <h3>We’ll listen first, then reply with the right next step.</h3>
        <span>No account was created. Keep this reference if you need it: {confirmation.inquiry_id || 'submitted'}.</span>
        <button type="button" onClick={() => setConfirmation(null)}>Send another request</button>
      </div>
    );
  }

  return (
    <form className="freelance-form" onSubmit={submit}>
      <div className="freelance-form-grid">
        <label>
          <span>Your name *</span>
          <input required minLength={2} maxLength={100} value={form.name} onChange={(event) => update('name', event.target.value)} placeholder="Artist or contact name" />
        </label>
        <label>
          <span>Email *</span>
          <input required type="email" maxLength={254} value={form.email} onChange={(event) => update('email', event.target.value)} placeholder="you@example.com" />
        </label>
        <label>
          <span>Service *</span>
          <select required value={form.service} onChange={(event) => update('service', event.target.value)}>
            {SERVICE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
        <label>
          <span>Target deadline</span>
          <input type="date" min={new Date().toISOString().split('T')[0]} value={form.targetDeadline} onChange={(event) => update('targetDeadline', event.target.value)} />
        </label>
        <label>
          <span>Project title</span>
          <input maxLength={120} value={form.projectTitle} onChange={(event) => update('projectTitle', event.target.value)} placeholder="Song, EP, or album name" />
        </label>
        <label>
          <span>Working budget</span>
          <input maxLength={80} value={form.budget} onChange={(event) => update('budget', event.target.value)} placeholder="A range is fine" />
        </label>
      </div>

      <label>
        <span>Demo or rough-mix link</span>
        <input type="url" maxLength={500} value={form.demoUrl} onChange={(event) => update('demoUrl', event.target.value)} placeholder="Private Drive, Dropbox, SoundCloud, or Disco link" />
        <small>Make sure link access is enabled. Please send links, not email attachments.</small>
      </label>

      <label>
        <span>Tell us what the song needs *</span>
        <textarea required minLength={10} maxLength={2000} rows={6} value={form.projectNotes} onChange={(event) => update('projectNotes', event.target.value)} placeholder="Genre, reference tracks, what is not working yet, and the final deliverables you need." />
      </label>

      <label className="freelance-honeypot" aria-hidden="true">
        <span>Company website</span>
        <input tabIndex="-1" autoComplete="off" value={form.companyWebsite} onChange={(event) => update('companyWebsite', event.target.value)} />
      </label>

      <label className="freelance-check-row">
        <input type="checkbox" checked={form.rightsConfirmed} onChange={(event) => update('rightsConfirmed', event.target.checked)} />
        <span>I have permission to share this audio for a private project review.</span>
      </label>

      {error && <p className="freelance-form-error" role="alert">{error}</p>}

      <div className="freelance-submit-row">
        <button type="submit" disabled={submitting}>
          {submitting ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
          {submitting ? 'Sending request…' : 'Send project request'}
        </button>
        <p>Your details are used only to reply about this project. No TRB account is created or connected.</p>
      </div>
    </form>
  );
}

export default function Freelance() {
  useDocumentMeta({
    title: 'Jaxon West × Boone McCord | Audio Services & Vocal Features',
    description: 'Dolby Atmos mastering, stereo mixing and mastering, and vocal features for Christian hip-hop and independent artists.',
    canonicalPath: '/freelance',
  });

  return (
    <main className="freelance-page">
      <nav className="freelance-nav" aria-label="Freelance site navigation">
        <a className="freelance-wordmark" href="#top" aria-label="Jaxon West and Boone McCord home">
          <span>W</span><i>/</i><span>M</span>
          <strong>West × McCord</strong>
        </a>
        <div className="freelance-nav-links">
          <a href="#listen">Listen</a>
          <a href="#services">Services</a>
          <a href="#work">Work</a>
          <a href="#about">About</a>
        </div>
        <a className="freelance-nav-cta" href="#start-a-project">Start a project <ArrowRight size={16} /></a>
      </nav>

      <section id="top" className="freelance-hero">
        <div className="freelance-hero-grid" aria-hidden="true" />
        <div className="freelance-hero-glow" aria-hidden="true" />
        <div className="freelance-hero-copy">
          <SectionLabel>Independent audio studio</SectionLabel>
          <h1>Make the record<br />feel <em>finished.</em></h1>
          <p>Atmos-ready delivery, focused stereo mixes, and vocal features for Christian hip-hop and independent artists.</p>
          <div className="freelance-hero-actions">
            <a href="#start-a-project">Work with us <ArrowRight size={18} /></a>
            <a href="#listen"><Play size={16} fill="currentColor" /> Hear the work</a>
          </div>
          <div className="freelance-hero-note">
            <span><Check size={15} /> Real public audio</span>
            <span><Check size={15} /> Clear deliverables</span>
            <span><Check size={15} /> No account required</span>
          </div>
        </div>

        <div className="freelance-hero-visual">
          <div className="freelance-portrait freelance-portrait-jaxon">
            <img src="/freelance/jaxon-west.jpg" alt="Jaxon West" />
            <span><strong>Jaxon West</strong>@hijaxonwest</span>
          </div>
          <div className="freelance-portrait freelance-portrait-boone">
            <img src="/freelance/boone-mccord.jpg" alt="Boone McCord" />
            <span><strong>Boone McCord</strong>@boonemccord</span>
          </div>
          <div className="freelance-hero-stamp"><Music2 size={20} /><span>Built by<br />working artists</span></div>
        </div>

        <a className="freelance-scroll-cue" href="#listen"><ArrowDown size={18} /> Scroll to listen</a>
      </section>

      <section id="listen" className="freelance-section freelance-listen-section">
        <div className="freelance-section-heading freelance-section-heading-split">
          <div>
            <SectionLabel>The work, up front</SectionLabel>
            <h2>Press play before<br />you read the pitch.</h2>
          </div>
          <p>These are real, released 30-second previews from the artists’ public catalogs—not stock audio or a made-up showreel.</p>
        </div>
        <ShowreelPlayer />

        <div className="freelance-ab-note">
          <div className="freelance-ab-icon"><CircleStop size={22} /></div>
          <div>
            <p>Honest A/B comparisons</p>
            <h3>We only publish a “before” when the artist has approved both files.</h3>
          </div>
          <span>Ask for a private source-vs-master comparison in the intake form. We won’t fake one from a finished release.</span>
          <a href="#start-a-project">Request an A/B <ArrowRight size={15} /></a>
        </div>
      </section>

      <section id="services" className="freelance-section freelance-services-section">
        <div className="freelance-section-heading">
          <SectionLabel>Services</SectionLabel>
          <h2>Three ways to move<br />the song forward.</h2>
          <p>Each project starts with a listen. Scope, price, timeline, and usage are confirmed before either side commits.</p>
        </div>
        <div className="freelance-services-grid">
          {SERVICES.map((service) => <ServiceCard key={service.title} service={service} />)}
        </div>
        <p className="freelance-pricing-note"><Sparkles size={16} /> Every quote is based on the actual session, deliverables, and deadline—no surprise fees and no pretend “starting at” price.</p>
      </section>

      <section className="freelance-process-section">
        <div className="freelance-section">
          <SectionLabel>How it works</SectionLabel>
          <div className="freelance-process-grid">
            <article><span>01</span><h3>Send the rough</h3><p>Choose a service, share a private link, and tell us the deadline and references.</p></article>
            <article><span>02</span><h3>Confirm the scope</h3><p>We listen first, then put deliverables, timing, revisions, and usage in writing.</p></article>
            <article><span>03</span><h3>Build and deliver</h3><p>You receive organized files, a clear revision round, and final assets ready for the agreed use.</p></article>
          </div>
        </div>
      </section>

      <section id="work" className="freelance-section freelance-proof-section">
        <div className="freelance-section-heading freelance-section-heading-split">
          <div>
            <SectionLabel>Artist-led</SectionLabel>
            <h2>We know the release<br />side of the work.</h2>
          </div>
          <p>Both collaborators release music publicly. That means the conversation includes the details that matter after the session: clean files, credits, versions, and deadlines.</p>
        </div>

        <div className="freelance-stats-grid">
          <a href="https://slaps.com/user/hijaxonwest" target="_blank" rel="noreferrer"><strong>2M+</strong><span>views across platforms reported on Jaxon’s public profile</span><ExternalLink size={16} /></a>
          <a href="https://www.youtube.com/@boonemccord" target="_blank" rel="noreferrer"><strong>1K+</strong><span>YouTube subscribers on Boone’s public channel</span><ExternalLink size={16} /></a>
          <a href="https://music.apple.com/us/artist/jaxon-west/1819284825" target="_blank" rel="noreferrer"><strong>2026</strong><span>active releases across current artist catalogs</span><ExternalLink size={16} /></a>
        </div>

        <div className="freelance-release-strip">
          <span>Selected public catalog</span>
          <div><strong>Perfect Timing</strong><small>Jaxon West · EP</small></div>
          <div><strong>UNCONVENTIONAL</strong><small>Boone McCord · Album</small></div>
          <div><strong>Hard Times (Faith)</strong><small>Featuring Boone McCord</small></div>
          <div><strong>Glory To God</strong><small>Jaxon West feat. Daniel Mennenga</small></div>
        </div>
        <p className="freelance-proof-footnote">Audience totals change. Open the linked profiles for current numbers. Catalog credits describe released artist work, not unverified engineering credits.</p>
      </section>

      <section id="about" className="freelance-section freelance-about-section">
        <div className="freelance-section-heading">
          <SectionLabel>The collaborators</SectionLabel>
          <h2>Two artists. One clear<br />project conversation.</h2>
        </div>
        <div className="freelance-people-grid">
          <PersonCard
            name="Jaxon West"
            handle="@hijaxonwest"
            image="/freelance/jaxon-west.jpg"
            bio="Independent artist behind releases including Perfect Timing, Involved, and All For God."
            side="jaxon"
            links={[
              { label: 'YouTube', icon: Youtube, href: 'https://www.youtube.com/@hiJaxonWest' },
              { label: 'Instagram', icon: Instagram, href: 'https://www.instagram.com/hijaxonwest/' },
              { label: 'Apple Music', icon: Music2, href: 'https://music.apple.com/us/artist/jaxon-west/1819284825' },
            ]}
          />
          <PersonCard
            name="Boone McCord"
            handle="@boonemccord"
            image="/freelance/boone-mccord.jpg"
            bio="Independent artist behind releases including UNCONVENTIONAL, Mission Statement, and WORTHY."
            side="boone"
            links={[
              { label: 'YouTube', icon: Youtube, href: 'https://www.youtube.com/@boonemccord' },
              { label: 'Instagram', icon: Instagram, href: 'https://www.instagram.com/boonemccord/' },
              { label: 'Spotify', icon: Music2, href: 'https://open.spotify.com/artist/4fLbUe5xTAq5b3SkjVoJKN' },
            ]}
          />
        </div>
      </section>

      <section id="start-a-project" className="freelance-inquiry-section">
        <div className="freelance-section freelance-inquiry-grid">
          <div className="freelance-inquiry-intro">
            <SectionLabel>Start a project</SectionLabel>
            <h2>Send the song.<br />Tell us the goal.</h2>
            <p>The best first message includes the rough mix, the deadline, what you want changed, and a couple of reference tracks.</p>
            <div className="freelance-inquiry-points">
              <span><Check size={16} /> No account or dashboard</span>
              <span><Check size={16} /> Private link review</span>
              <span><Check size={16} /> Scope before payment</span>
            </div>
          </div>
          <FreelanceInquiryForm />
        </div>
      </section>

      <footer className="freelance-footer">
        <div className="freelance-wordmark">
          <span>W</span><i>/</i><span>M</span>
          <strong>West × McCord</strong>
        </div>
        <p>Independent audio services and artist collaborations.</p>
        <div><a href="#listen">Listen</a><a href="#services">Services</a><a href="#start-a-project">Start a project</a></div>
      </footer>
    </main>
  );
}
