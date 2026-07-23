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
  Megaphone,
  Menu,
  Mic2,
  Music2,
  Palette,
  Pause,
  Play,
  Send,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  X,
  Youtube,
} from 'lucide-react';
import { Link, NavLink, Navigate, Outlet, Route, Routes, useLocation, useSearchParams } from 'react-router-dom';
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
    icon: Music2,
    number: '01',
    owner: 'Boone',
    serviceKey: 'boone_production',
    title: 'Music production',
    fit: 'Build the song from the idea up, or help a rough demo turn into a complete record.',
    price: 'From $250 / song',
    priceNote: 'Final price depends on the arrangement',
    turnaround: '7–10 business days',
    revisions: '1 arrangement revision',
    deliverables: ['Full instrumental', 'Organized production stems', 'Producer credit agreed in writing'],
  },
  {
    icon: SlidersHorizontal,
    number: '02',
    owner: 'Boone',
    serviceKey: 'boone_mastering',
    title: 'Stereo mastering',
    fit: 'Finish an approved mix with clean level, tone, and files ready for release.',
    price: '$75 / song',
    priceNote: 'One final stereo mix',
    turnaround: '2–4 business days',
    revisions: '1 QC revision',
    deliverables: ['24-bit WAV master', 'Streaming reference', 'Basic loudness and file QC'],
  },
  {
    icon: Palette,
    number: '03',
    owner: 'Boone',
    serviceKey: 'boone_cover_art',
    title: 'Cover art',
    fit: 'A clean single or project cover built around the sound and story of the release.',
    price: 'From $100 / design',
    priceNote: 'Original photo work quoted separately',
    turnaround: '4–6 business days',
    revisions: '2 design revisions',
    deliverables: ['3000 × 3000 cover', 'JPG and PNG exports', 'Platform-ready final layout'],
  },
  {
    icon: Mic2,
    number: '04',
    owner: 'Boone',
    serviceKey: 'boone_feature',
    title: 'Boone feature',
    fit: 'A hook, verse, or supporting vocal when Boone is the right fit for the song.',
    price: 'From $150',
    priceNote: 'Song approval required',
    turnaround: '5–7 business days',
    revisions: '1 performance revision',
    deliverables: ['Lead vocal stems', 'Doubles or ad-libs when used', 'Usage and credit terms in writing'],
  },
  {
    icon: Headphones,
    number: '05',
    owner: 'Jaxon',
    serviceKey: 'jaxon_dolby_atmos',
    title: 'Dolby Atmos mix + master',
    fit: 'Turn organized stems into an immersive version ready for supported music platforms.',
    price: '$249 / song',
    priceNote: 'Up to 24 supplied stems',
    turnaround: '5–7 business days',
    revisions: '1 QC revision',
    deliverables: ['ADM BWF master', 'Stereo reference downmix', 'Loudness and delivery QC notes'],
  },
  {
    icon: Mic2,
    number: '06',
    owner: 'Jaxon',
    serviceKey: 'jaxon_feature',
    title: 'Jaxon feature',
    fit: 'A hook or verse written for the record when Jaxon fits the sound and message.',
    price: '$175 hook · $250 verse + hook',
    priceNote: 'Song approval required',
    turnaround: '5–7 business days',
    revisions: '1 performance revision',
    deliverables: ['Lead vocal stems', 'Doubles or ad-libs when used', 'Usage and credit terms in writing'],
  },
  {
    icon: Megaphone,
    number: '07',
    owner: 'Jaxon',
    serviceKey: 'jaxon_company_ad',
    title: 'Company advertisements',
    fit: 'Short-form music, voice, and social promo work for a company, product, or campaign.',
    price: 'From $200 / project',
    priceNote: 'Quoted from the brief and usage',
    turnaround: '5–7 business days',
    revisions: '1 copy or performance revision',
    deliverables: ['Short-form ad concept', 'Voice and music mix when needed', 'Web or social-ready final export'],
  },
];

const PRICING_BUNDLES = [
  {
    title: 'Boone single build',
    price: 'From $299',
    detail: 'Production and stereo mastering for one song.',
    savings: 'One project, one direction',
  },
  {
    title: '5-song Atmos release',
    price: '$1,120',
    detail: 'Five Jaxon Atmos mix + masters delivered together with reference downmixes.',
    savings: 'Save $125',
  },
  {
    title: 'Boone visual finish',
    price: 'From $150',
    detail: 'Stereo mastering and cover art for one release.',
    savings: 'Save $25',
  },
];

const SERVICE_OPTIONS = [
  { value: '', label: 'Choose a service' },
  { value: 'boone_production', label: 'Boone — Music production' },
  { value: 'boone_mastering', label: 'Boone — Stereo mastering' },
  { value: 'boone_cover_art', label: 'Boone — Cover art' },
  { value: 'boone_feature', label: 'Boone — Vocal feature' },
  { value: 'jaxon_dolby_atmos', label: 'Jaxon — Dolby Atmos mix and master' },
  { value: 'jaxon_feature', label: 'Jaxon — Vocal feature' },
  { value: 'jaxon_company_ad', label: 'Jaxon — Company advertisement' },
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

function ShowreelPlayer({ initialIndex = 0 }) {
  const audioRef = useRef(null);
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(30);
  const [audioError, setAudioError] = useState('');
  const track = SHOWREEL_TRACKS[activeIndex];

  useEffect(() => setActiveIndex(initialIndex), [initialIndex]);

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
        <span>{service.number} · {service.owner}</span>
        <Icon size={25} />
      </div>
      <h3>{service.title}</h3>
      <p className="freelance-service-fit">{service.fit}</p>
      <div className="freelance-service-meta">
        <div>
          <span>Pricing</span>
          <strong>{service.price}<small>{service.priceNote}</small></strong>
        </div>
        <div><span>Turnaround</span><strong>{service.turnaround}</strong></div>
        <div><span>Revisions</span><strong>{service.revisions}</strong></div>
      </div>
      <ul>
        {service.deliverables.map((deliverable) => (
          <li key={deliverable}><Check size={16} /> {deliverable}</li>
        ))}
      </ul>
      <Link to={`/freelance/contact?service=${service.serviceKey}`}>Ask about this service <ArrowRight size={16} /></Link>
    </article>
  );
}

function FreelanceInquiryForm() {
  const [searchParams] = useSearchParams();
  const requestedService = searchParams.get('service');
  const [form, setForm] = useState(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState(null);

  const update = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  useEffect(() => {
    const isKnownService = SERVICE_OPTIONS.some((option) => option.value === requestedService);
    if (requestedService && isKnownService) {
      setForm((current) => ({ ...current, service: requestedService }));
    }
  }, [requestedService]);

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

const NAV_ITEMS = [
  { to: '/freelance', label: 'Home', end: true },
  { to: '/freelance/services', label: 'Services' },
  { to: '/freelance/pricing', label: 'Pricing' },
  { to: '/freelance/work', label: 'Work' },
  { to: '/freelance/jaxon', label: 'Jaxon' },
  { to: '/freelance/boone', label: 'Boone' },
];

const JAXON_LINKS = [
  { label: 'YouTube', icon: Youtube, href: 'https://www.youtube.com/@hiJaxonWest' },
  { label: 'Instagram', icon: Instagram, href: 'https://www.instagram.com/hijaxonwest/' },
  { label: 'Apple Music', icon: Music2, href: 'https://music.apple.com/us/artist/jaxon-west/1819284825' },
];

const BOONE_LINKS = [
  { label: 'YouTube', icon: Youtube, href: 'https://www.youtube.com/@boonemccord' },
  { label: 'Instagram', icon: Instagram, href: 'https://www.instagram.com/boonemccord/' },
  { label: 'Spotify', icon: Music2, href: 'https://open.spotify.com/artist/4fLbUe5xTAq5b3SkjVoJKN' },
];

function PageMeta({ title, description, path }) {
  useDocumentMeta({ title, description, canonicalPath: path });
  return null;
}

function SiteNavLinks({ onSelect }) {
  return NAV_ITEMS.map((item) => (
    <NavLink key={item.to} to={item.to} end={item.end} onClick={onSelect} className={({ isActive }) => (isActive ? 'is-active' : '')}>
      {item.label}
    </NavLink>
  ));
}

function FreelanceLayout() {
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => setMenuOpen(false), [location.pathname]);

  return (
    <main className="freelance-page">
      <nav className="freelance-nav" aria-label="Freelance site navigation">
        <Link className="freelance-wordmark" to="/freelance" aria-label="West and McCord freelance home">
          <span>W</span><i>/</i><span>M</span>
          <strong>West × McCord</strong>
        </Link>
        <div className="freelance-nav-links"><SiteNavLinks /></div>
        <Link className="freelance-nav-cta" to="/freelance/contact">Start a project <ArrowRight size={16} /></Link>
        <button className="freelance-nav-menu" type="button" onClick={() => setMenuOpen((open) => !open)} aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={menuOpen}>
          {menuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </nav>
      <div className={`freelance-mobile-menu ${menuOpen ? 'is-open' : ''}`}><SiteNavLinks onSelect={() => setMenuOpen(false)} /><Link to="/freelance/contact">Start a project</Link></div>
      <Outlet />
      <footer className="freelance-footer">
        <Link className="freelance-wordmark" to="/freelance"><span>W</span><i>/</i><span>M</span><strong>West × McCord</strong></Link>
        <p>Two small artists doing useful creative work for other artists and companies.</p>
        <div><Link to="/freelance/services">Services</Link><Link to="/freelance/pricing">Pricing</Link><Link to="/freelance/jaxon">Jaxon</Link><Link to="/freelance/boone">Boone</Link><Link to="/freelance/contact">Contact</Link></div>
      </footer>
    </main>
  );
}

function FreelanceHome() {
  return (
    <>
      <PageMeta title="West × McCord | Creative Services by Jaxon West and Boone McCord" description="Production, mastering, cover art, Dolby Atmos, artist features, and company advertisements from Jaxon West and Boone McCord." path="/freelance" />
      <section className="freelance-hero">
        <div className="freelance-hero-grid" aria-hidden="true" />
        <div className="freelance-hero-glow" aria-hidden="true" />
        <div className="freelance-hero-copy">
          <SectionLabel>Two independent artists</SectionLabel>
          <h1>Good work.<br />No big-studio <em>act.</em></h1>
          <p>We are Jaxon and Boone. We make our own music, and we help other artists and small companies finish projects without making the process weird.</p>
          <div className="freelance-hero-actions">
            <Link to="/freelance/services">See what we do <ArrowRight size={18} /></Link>
            <Link to="/freelance/work"><Play size={16} fill="currentColor" /> Hear our music</Link>
          </div>
          <div className="freelance-hero-note">
            <span><Check size={15} /> Around 1K subscribers each</span>
            <span><Check size={15} /> Clear prices</span>
            <span><Check size={15} /> You talk to us directly</span>
          </div>
        </div>
        <div className="freelance-hero-visual">
          <Link to="/freelance/jaxon" className="freelance-portrait freelance-portrait-jaxon"><img src="/freelance/jaxon-west.jpg" alt="Jaxon West" /><span><strong>Jaxon West</strong>@hijaxonwest</span></Link>
          <Link to="/freelance/boone" className="freelance-portrait freelance-portrait-boone"><img src="/freelance/boone-mccord.jpg" alt="Boone McCord" /><span><strong>Boone McCord</strong>@boonemccord</span></Link>
          <div className="freelance-hero-stamp"><Music2 size={20} /><span>Small team.<br />Real artists.</span></div>
        </div>
        <Link className="freelance-scroll-cue" to="/freelance/work"><ArrowDown size={18} /> Listen to our work</Link>
      </section>

      <section className="freelance-section freelance-home-team">
        <div className="freelance-section-heading freelance-section-heading-split">
          <div><SectionLabel>Who does what</SectionLabel><h2>Pick the person who fits the project.</h2></div>
          <p>We are both growing artists with audiences of about 1,000 subscribers—not a giant agency. That is the point: your message goes straight to the person doing the work.</p>
        </div>
        <div className="freelance-home-service-split">
          <Link to="/freelance/boone"><span>Boone</span><h3>Production, mastering, cover art, and selected features.</h3><small>Go to Boone’s page <ArrowRight size={15} /></small></Link>
          <Link to="/freelance/jaxon"><span>Jaxon</span><h3>Dolby Atmos, selected features, and advertisements for companies.</h3><small>Go to Jaxon’s page <ArrowRight size={15} /></small></Link>
        </div>
      </section>

      <section className="freelance-home-listen">
        <div className="freelance-section">
          <div className="freelance-section-heading freelance-section-heading-split"><div><SectionLabel>Our music</SectionLabel><h2>Hear us before you hire us.</h2></div><p>These are real previews from our public artist catalogs. We are showing the work we actually release, not a made-up studio reel.</p></div>
          <ShowreelPlayer />
          <Link className="freelance-inline-cta" to="/freelance/work">See more of our work <ArrowRight size={16} /></Link>
        </div>
      </section>

      <section className="freelance-simple-cta"><div><p>Have a song, cover, Atmos project, or company ad in mind?</p><h2>Send the idea. We’ll tell you honestly if we can help.</h2><Link to="/freelance/contact">Start a project <ArrowRight size={17} /></Link></div></section>
    </>
  );
}

function FreelanceServices() {
  return (
    <>
      <PageMeta title="Services | West × McCord" description="Explore production, mastering, cover art, features, Dolby Atmos, and company advertisement services from Boone McCord and Jaxon West." path="/freelance/services" />
      <SubpageHero label="Services" title="What we actually do." copy="No giant list of vague creative services. These are the things Boone and Jaxon are taking projects for right now." />
      {['Boone', 'Jaxon'].map((owner) => (
        <section key={owner} className="freelance-section freelance-owner-service-section">
          <div className="freelance-owner-service-heading"><SectionLabel>{owner}'s services</SectionLabel><h2>{owner === 'Boone' ? 'Build and finish the release.' : 'Atmos, features, and company work.'}</h2></div>
          <div className="freelance-services-grid">{SERVICES.filter((service) => service.owner === owner).map((service) => <ServiceCard key={service.serviceKey} service={service} />)}</div>
        </section>
      ))}
      <ProcessSection />
    </>
  );
}

function FreelancePricing() {
  return (
    <>
      <PageMeta title="Pricing | West × McCord" description="Straightforward starting prices for West and McCord production, mastering, cover art, Dolby Atmos, artist features, and company advertisement projects." path="/freelance/pricing" />
      <SubpageHero label="Pricing" title="Know the range before you message." copy="These are our current small-artist rates. If a project needs more work than the listed scope, we explain that before anybody pays." />
      <section className="freelance-section freelance-rate-section">
        <div className="freelance-rate-list">
          {SERVICES.map((service) => (
            <Link key={service.serviceKey} to={`/freelance/contact?service=${service.serviceKey}`}>
              <span>{service.owner}</span><h3>{service.title}</h3><strong>{service.price}</strong><p>{service.priceNote}</p><ArrowRight size={17} />
            </Link>
          ))}
        </div>
        <div className="freelance-bundle-pricing">
          <div className="freelance-bundle-intro"><SectionLabel>Bundles</SectionLabel><h3>A couple of useful combinations.</h3></div>
          <div className="freelance-bundle-list">
            {PRICING_BUNDLES.map((bundle) => <Link key={bundle.title} to="/freelance/contact"><span>{bundle.title}</span><strong>{bundle.price}</strong><p>{bundle.detail}</p><small>{bundle.savings} <ArrowRight size={14} /></small></Link>)}
          </div>
        </div>
        <div className="freelance-pricing-note"><Sparkles size={16} /><p>Rush work, major editing or tuning, unusual file repair, extra versions, and expanded company usage are quoted first. Final deliverables, payment schedule, credits, and usage terms are written down before work starts.</p></div>
      </section>
    </>
  );
}

function FreelanceWork() {
  return (
    <>
      <PageMeta title="Work | Jaxon West and Boone McCord" description="Listen to public releases from independent artists Jaxon West and Boone McCord." path="/freelance/work" />
      <SubpageHero label="Our work" title="Listen first." copy="We are still small artists, so we are not going to dress the page up like a huge list of fake credits. Start with the music we have actually released." />
      <section className="freelance-section freelance-proof-section">
        <ShowreelPlayer />
        <div className="freelance-ab-note"><div className="freelance-ab-icon"><CircleStop size={22} /></div><div><p>No fake before-and-after</p><h3>We only post comparisons when the client approves both files.</h3></div><span>Ask for a private comparison if you are considering mastering or Atmos work.</span><Link to="/freelance/contact">Ask us <ArrowRight size={15} /></Link></div>
        <div className="freelance-stats-grid">
          <a href="https://www.youtube.com/@hiJaxonWest" target="_blank" rel="noreferrer"><strong>≈1K</strong><span>Jaxon’s YouTube audience</span><ExternalLink size={16} /></a>
          <a href="https://www.youtube.com/@boonemccord" target="_blank" rel="noreferrer"><strong>≈1K</strong><span>Boone’s YouTube audience</span><ExternalLink size={16} /></a>
          <Link to="/freelance/contact"><strong>2</strong><span>artists you talk to directly</span><ArrowRight size={16} /></Link>
        </div>
        <div className="freelance-release-strip"><span>Selected public catalog</span><div><strong>Perfect Timing</strong><small>Jaxon West · EP</small></div><div><strong>UNCONVENTIONAL</strong><small>Boone McCord · Album</small></div><div><strong>Hard Times (Faith)</strong><small>Featuring Boone McCord</small></div><div><strong>Glory To God</strong><small>Jaxon West feat. Daniel Mennenga</small></div></div>
        <p className="freelance-proof-footnote">Audience counts are rounded and will change. Use the linked channels for current numbers.</p>
      </section>
    </>
  );
}

function ArtistPage({ artist }) {
  const isJaxon = artist === 'Jaxon';
  const name = isJaxon ? 'Jaxon West' : 'Boone McCord';
  const handle = isJaxon ? '@hijaxonwest' : '@boonemccord';
  const image = isJaxon ? '/freelance/jaxon-west.jpg' : '/freelance/boone-mccord.jpg';
  const links = isJaxon ? JAXON_LINKS : BOONE_LINKS;
  const services = SERVICES.filter((service) => service.owner === artist);

  return (
    <>
      <PageMeta title={`${name} | West × McCord`} description={`${name}'s independent creative services and public artist work.`} path={`/freelance/${artist.toLowerCase()}`} />
      <section className="freelance-artist-hero">
        <div className="freelance-artist-hero-image"><img src={image} alt={name} /><span>{handle}</span></div>
        <div className="freelance-artist-hero-copy"><SectionLabel>{handle}</SectionLabel><h1>{name}</h1><p>{isJaxon ? 'I handle Dolby Atmos projects, selected features, and advertisements for companies. I am an independent artist too, so I keep the conversation simple and I do not pretend every project needs a huge budget.' : 'I handle production, stereo mastering, cover art, and selected features. I like helping an idea become something an artist can actually release—not just sending files with no explanation.'}</p><div className="freelance-social-links">{links.map((link) => { const Icon = link.icon; return <a key={link.label} href={link.href} target="_blank" rel="noreferrer"><Icon size={16} /> {link.label}</a>; })}</div><Link className="freelance-artist-cta" to="/freelance/contact">Ask {artist} about a project <ArrowRight size={16} /></Link></div>
      </section>
      <section className="freelance-section freelance-artist-services"><div className="freelance-section-heading"><SectionLabel>What I take on</SectionLabel><h2>{isJaxon ? 'Atmos, artist features, and company ads.' : 'Production, mastering, artwork, and features.'}</h2><p>About 1,000 people follow my work on YouTube. I am still growing, and these services are based on the work I can personally take on right now.</p></div><div className="freelance-services-grid">{services.map((service) => <ServiceCard key={service.serviceKey} service={service} />)}</div></section>
      <section className="freelance-artist-bottom"><div className="freelance-section"><SectionLabel>Public artist work</SectionLabel><h2>Hear the music behind the page.</h2><ShowreelPlayer initialIndex={isJaxon ? 0 : 1} /></div></section>
    </>
  );
}

function FreelanceContact() {
  return (
    <>
      <PageMeta title="Start a Project | West × McCord" description="Send a project request directly to Jaxon West and Boone McCord." path="/freelance/contact" />
      <section className="freelance-inquiry-section freelance-contact-page">
        <div className="freelance-section freelance-inquiry-grid">
          <div className="freelance-inquiry-intro"><SectionLabel>Start a project</SectionLabel><h1>Send the idea.<br />We’ll read it.</h1><p>Tell us what you need, who you want to work with, your deadline, and your budget. If the project is not a fit, we will say that instead of wasting your time.</p><div className="freelance-inquiry-points"><span><Check size={16} /> No TRB account</span><span><Check size={16} /> You talk to Jaxon or Boone</span><span><Check size={16} /> Scope and price before work starts</span></div></div>
          <FreelanceInquiryForm />
        </div>
      </section>
    </>
  );
}

function SubpageHero({ label, title, copy }) {
  return <section className="freelance-subpage-hero"><div><SectionLabel>{label}</SectionLabel><h1>{title}</h1><p>{copy}</p></div></section>;
}

function ProcessSection() {
  return <section className="freelance-process-section"><div className="freelance-section"><SectionLabel>How it works</SectionLabel><div className="freelance-process-grid"><article><span>01</span><h3>Send the idea</h3><p>Share the song, artwork idea, ad brief, deadline, and who you want to work with.</p></article><article><span>02</span><h3>Get a real answer</h3><p>Jaxon or Boone replies with the scope, price, timing, and anything needed before starting.</p></article><article><span>03</span><h3>Make the project</h3><p>Work moves through the agreed revisions, then you receive the final files and credits.</p></article></div></div></section>;
}

export default function Freelance() {
  return (
    <Routes>
      <Route element={<FreelanceLayout />}>
        <Route index element={<FreelanceHome />} />
        <Route path="services" element={<FreelanceServices />} />
        <Route path="pricing" element={<FreelancePricing />} />
        <Route path="work" element={<FreelanceWork />} />
        <Route path="jaxon" element={<ArtistPage artist="Jaxon" />} />
        <Route path="boone" element={<ArtistPage artist="Boone" />} />
        <Route path="contact" element={<FreelanceContact />} />
        <Route path="*" element={<Navigate to="/freelance" replace />} />
      </Route>
    </Routes>
  );
}
