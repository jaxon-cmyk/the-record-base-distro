import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Instagram,
  Loader2,
  Menu,
  Music2,
  Pause,
  Play,
  Send,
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
    owner: 'Jaxon',
    title: 'Involved',
    artist: 'Jaxon West',
    switcherLabel: 'Involved · Solo',
    label: 'Released work · 30-second preview',
    image: '/freelance/jaxon-west.jpg',
    source: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/e6/9c/fc/e69cfc8b-aa9f-f3b9-3270-b5b941eceb1c/mzaf_3002258993695302183.plus.aac.p.m4a',
    profile: 'https://music.apple.com/us/artist/jaxon-west/1819284825',
  },
  {
    owner: 'Jaxon',
    title: 'Involved',
    artist: 'Jaxon West feat. Jeremiah Branham',
    switcherLabel: 'Involved · Jeremiah',
    label: 'Released work · 30-second preview',
    image: 'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/40/8d/75/408d7555-77ac-371a-b7d1-18f046c2c7b2/1117670.jpg/1000x1000bb.jpg',
    source: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/1c/e6/f6/1ce6f6b3-5681-72cf-ad98-c58239da96b4/mzaf_17678529517549370475.plus.aac.p.m4a',
    profile: 'https://music.apple.com/us/album/involved-feat-jeremiah-branham-feat-jeremiah-branham/6775857093?i=6775857445',
  },
  {
    owner: 'Jaxon',
    title: 'Involved',
    artist: 'Jaxon West feat. Hayden Bone',
    switcherLabel: 'Involved · Hayden',
    label: 'Released work · 30-second preview',
    image: 'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/7d/99/73/7d9973f5-5151-16d2-0967-e671efe598aa/artwork.jpg/1000x1000bb.jpg',
    source: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/a9/43/c7/a943c709-8c6c-dd17-9915-26c3761b381d/mzaf_7666002463132608450.plus.aac.p.m4a',
    profile: 'https://music.apple.com/us/album/involved-feat-hayden-bone/6788018883?i=6788018886',
  },
  {
    owner: 'Jaxon',
    title: 'Walk With Him',
    artist: 'Jaxon West',
    switcherLabel: 'Walk With Him',
    label: 'Released work · 30-second preview',
    image: 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/a9/7e/65/a97e65df-5a13-9dd5-2da0-a8a15633018a/1049778.jpg/1000x1000bb.jpg',
    source: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/4b/d7/a2/4bd7a2f2-0ad3-8817-642c-deb645a7078f/mzaf_2282135430834264327.plus.aac.p.m4a',
    profile: 'https://music.apple.com/us/album/walk-with-him/1893772882?i=1893772885',
  },
  {
    owner: 'Boone',
    title: 'Mission Statement (Shortened)',
    artist: 'Boone McCord',
    switcherLabel: 'Boone McCord',
    label: 'Released work · 30-second preview',
    image: '/freelance/boone-mccord.jpg',
    source: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/68/4a/2f/684a2f58-7e68-9218-8f26-184363525a15/mzaf_5598527156107410800.plus.aac.p.m4a',
    profile: 'https://music.apple.com/us/artist/boone-mccord/1792581030',
  },
];

const JAXON_SHOWREEL_TRACKS = SHOWREEL_TRACKS.filter((track) => track.owner === 'Jaxon');
const BOONE_SHOWREEL_TRACKS = SHOWREEL_TRACKS.filter((track) => track.owner === 'Boone');

const SERVICES = [
  {
    number: '01',
    owner: 'Boone',
    serviceKey: 'boone_production',
    title: 'Music production',
    fit: 'Bring Boone a voice memo, rough demo, or unfinished session. He’ll help shape the instrumental and arrangement into a finished song.',
    price: 'From $250 / song',
    priceNote: 'Mastering is separate unless bundled',
    turnaround: '7–10 business days',
    revisions: '1 arrangement revision',
    deliverables: ['Full instrumental', 'Organized production stems', 'Producer credit agreed in writing'],
  },
  {
    number: '02',
    owner: 'Boone',
    serviceKey: 'boone_mastering',
    title: 'Stereo mastering',
    fit: 'Send Boone your approved mix and he’ll master it for release.',
    price: '$75 / song',
    priceNote: 'One final stereo mix',
    turnaround: '2–4 business days',
    revisions: '1 QC revision',
    deliverables: ['24-bit WAV master', 'Streaming reference', 'File and loudness check'],
  },
  {
    number: '03',
    owner: 'Boone',
    serviceKey: 'boone_cover_art',
    title: 'Cover art',
    fit: 'Boone designs single and project covers around the sound and story of the release.',
    price: 'From $100 / design',
    priceNote: 'Original photo work quoted separately',
    turnaround: '4–6 business days',
    revisions: '2 design revisions',
    deliverables: ['Final 3000 × 3000 cover', 'JPG and PNG exports', 'One approved final layout'],
  },
  {
    number: '04',
    owner: 'Boone',
    serviceKey: 'boone_feature',
    title: 'Boone feature',
    fit: 'If the song fits, Boone can record a verse, hook, or supporting vocals.',
    price: 'From $150',
    priceNote: 'Song approval required',
    turnaround: '5–7 business days',
    revisions: '1 performance revision',
    deliverables: ['Lead vocal stems', 'Doubles or ad-libs when used', 'Credit and usage agreed before delivery'],
  },
  {
    number: '05',
    owner: 'Jaxon',
    serviceKey: 'jaxon_dolby_atmos',
    title: 'Dolby Atmos mix + master',
    fit: 'Send Jaxon organized stems and he’ll create a Dolby Atmos version for supported streaming platforms.',
    price: '$50 / song',
    priceNote: 'Up to 24 supplied stems',
    turnaround: '5–7 business days',
    revisions: '1 QC revision',
    deliverables: ['ADM BWF master', 'Stereo reference downmix', 'File delivery only; distributor submission is not included'],
  },
  {
    number: '06',
    owner: 'Jaxon',
    serviceKey: 'jaxon_feature',
    title: 'Jaxon feature',
    fit: 'If the song fits, Jaxon can write and record a hook or verse.',
    price: '$25 hook · $50 verse + hook',
    priceNote: 'Song approval required',
    turnaround: '5–7 business days',
    revisions: '1 performance revision',
    deliverables: ['Lead vocal stems', 'Doubles or ad-libs when used', 'Credit and usage agreed before delivery'],
  },
  {
    number: '07',
    owner: 'Jaxon',
    serviceKey: 'jaxon_company_ad',
    title: 'Short-form company ads',
    fit: 'Jaxon can create original music, voice, or mixed audio for a social campaign.',
    price: '$100 / ad',
    priceNote: 'One short-form audio ad',
    turnaround: '5–7 business days',
    revisions: '1 copy or performance revision',
    deliverables: ['Music, voice, or mixed audio', 'Lengths agreed in the brief', 'Audio delivery; video editing is quoted separately'],
  },
  {
    number: '08',
    owner: 'Jaxon',
    serviceKey: 'jaxon_brand_deal',
    title: 'Brand deals',
    fit: 'If the brand fits his audience, Jaxon can create an agreed social post or short piece of artist content for the campaign.',
    price: '$150–$300 / deal',
    priceNote: 'Final price depends on scope and usage',
    turnaround: 'Scheduled by agreement',
    revisions: '1 concept revision',
    deliverables: ['One agreed post or campaign asset', 'Platform and format confirmed in writing', 'Usage and posting date agreed before work starts'],
  },
];

const PRICING_BUNDLES = [
  {
    title: 'Production + master',
    price: 'From $299',
    detail: 'Production and stereo mastering for one song.',
    savings: 'Save $26',
  },
  {
    title: '5-song Atmos package',
    price: '$225',
    detail: 'Five Jaxon Atmos mix + masters delivered together with reference downmixes.',
    savings: 'Save $25',
  },
  {
    title: 'Master + cover art',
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
  { value: 'jaxon_company_ad', label: 'Jaxon — Short-form company ad audio' },
  { value: 'jaxon_brand_deal', label: 'Jaxon — Brand deal' },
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
  return <div className="freelance-section-label">{children}</div>;
}

function getLocalDateInputValue(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function ShowreelPlayer({ tracks = SHOWREEL_TRACKS, initialIndex = 0, locked = false }) {
  const audioRef = useRef(null);
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(30);
  const [audioError, setAudioError] = useState('');
  const track = tracks[activeIndex] || tracks[0];

  useEffect(() => setActiveIndex(initialIndex), [initialIndex, tracks]);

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
    if (locked) return;
    setActiveIndex((nextIndex + tracks.length) % tracks.length);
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
          if (!locked) selectTrack(activeIndex + 1);
        }}
        onError={() => setAudioError('This Apple Music preview is temporarily unavailable.')}
      />

      <div className="freelance-player-art-wrap">
        <img className="freelance-player-art" src={track.image} alt={track.artist} />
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
          {!locked && (
            <button type="button" onClick={() => selectTrack(activeIndex - 1)} aria-label="Previous preview">
              <ChevronLeft size={20} />
            </button>
          )}
          <button type="button" className="freelance-play-button" onClick={togglePlayback} aria-label={isPlaying ? 'Pause preview' : 'Play preview'}>
            {isPlaying ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" />}
          </button>
          {!locked && (
            <button type="button" onClick={() => selectTrack(activeIndex + 1)} aria-label="Next preview">
              <ChevronRight size={20} />
            </button>
          )}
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

        {!locked && (
          <div className="freelance-track-switcher" aria-label="Choose a showreel preview">
            {tracks.map((item, index) => (
              <button
                key={`${item.artist}-${item.title}`}
                type="button"
                className={index === activeIndex ? 'is-active' : ''}
                onClick={() => selectTrack(index)}
              >
                <span>{String(index + 1).padStart(2, '0')}</span>
                {item.switcherLabel || item.title}
              </button>
            ))}
          </div>
        )}
        {audioError && <p className="freelance-audio-error">{audioError}</p>}
      </div>
    </div>
  );
}

function ServiceRow({ service }) {
  return (
    <article className="freelance-service-row">
      <span className="freelance-service-number">{service.number}</span>
      <div className="freelance-service-copy">
        <p>{service.owner}</p>
        <h3>{service.title}</h3>
        <span>{service.fit}</span>
        <ul>
          {service.deliverables.map((deliverable) => <li key={deliverable}>{deliverable}</li>)}
        </ul>
      </div>
      <div className="freelance-service-details">
        <strong>{service.price}</strong>
        <span>{service.priceNote}</span>
        <dl>
          <div><dt>Turnaround</dt><dd>{service.turnaround}</dd></div>
          <div><dt>Included</dt><dd>{service.revisions}</dd></div>
        </dl>
        <Link to={`/freelance/contact?service=${service.serviceKey}`}>Ask {service.owner} <ArrowRight size={16} /></Link>
      </div>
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
    if (form.demoUrl.trim() && !form.rightsConfirmed) {
      setError('Confirm that you have permission to share the project link.');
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
        <p>Got it.</p>
        <h3>We’ll listen and reply by email.</h3>
        <span>Save this reference number in case you need it: {confirmation.inquiry_id || 'submitted'}.</span>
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
          <input type="date" min={getLocalDateInputValue()} value={form.targetDeadline} onChange={(event) => update('targetDeadline', event.target.value)} />
        </label>
        <label>
          <span>Project title</span>
          <input maxLength={120} value={form.projectTitle} onChange={(event) => update('projectTitle', event.target.value)} placeholder="Song, release, artwork, or campaign" />
        </label>
        <label>
          <span>Working budget</span>
          <input maxLength={80} value={form.budget} onChange={(event) => update('budget', event.target.value)} placeholder="A range is fine" />
        </label>
      </div>

      <label>
        <span>Project link (optional)</span>
        <input type="url" maxLength={500} value={form.demoUrl} onChange={(event) => update('demoUrl', event.target.value)} placeholder="Drive, Dropbox, SoundCloud, portfolio, or brief" />
        <small>If you add a private link, make sure access is enabled.</small>
      </label>

      <label>
        <span>Tell us about the project *</span>
        <textarea required minLength={10} maxLength={2000} rows={6} value={form.projectNotes} onChange={(event) => update('projectNotes', event.target.value)} placeholder="What are you making, what do you need from us, and what should it sound or feel like?" />
      </label>

      <label className="freelance-honeypot" aria-hidden="true">
        <span>Company website</span>
        <input tabIndex="-1" autoComplete="off" value={form.companyWebsite} onChange={(event) => update('companyWebsite', event.target.value)} />
      </label>

      {form.demoUrl.trim() && (
        <label className="freelance-check-row">
          <input required type="checkbox" checked={form.rightsConfirmed} onChange={(event) => update('rightsConfirmed', event.target.checked)} />
          <span>I have permission to share this link and anything it contains.</span>
        </label>
      )}

      {error && <p className="freelance-form-error" role="alert">{error}</p>}

      <div className="freelance-submit-row">
        <button type="submit" disabled={submitting}>
          {submitting ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
          {submitting ? 'Sending request…' : 'Send project request'}
        </button>
        <p>We’ll only use this information to reply. This form does not create a Record Base account.</p>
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
    <div className="freelance-page">
      <nav className="freelance-nav" aria-label="Freelance site navigation">
        <Link className="freelance-wordmark" to="/freelance" aria-label="Jaxon and Boone freelance home">
          <span aria-hidden="true">JW / BM</span>
          <strong>Jaxon West / Boone McCord</strong>
        </Link>
        <div className="freelance-nav-links"><SiteNavLinks /></div>
        <Link className="freelance-nav-cta" to="/freelance/contact">Start a project <ArrowRight size={16} /></Link>
        <button className="freelance-nav-menu" type="button" onClick={() => setMenuOpen((open) => !open)} aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={menuOpen}>
          {menuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </nav>
      <div className={`freelance-mobile-menu ${menuOpen ? 'is-open' : ''}`}><SiteNavLinks onSelect={() => setMenuOpen(false)} /><Link to="/freelance/contact">Start a project</Link></div>
      <main><Outlet /></main>
      <footer className="freelance-footer">
        <Link className="freelance-wordmark" to="/freelance"><span aria-hidden="true">JW / BM</span><strong>Jaxon West / Boone McCord</strong></Link>
        <p>Independent music and creative work by Jaxon West and Boone McCord.</p>
        <div><Link to="/freelance/services">Services</Link><Link to="/freelance/pricing">Pricing</Link><Link to="/freelance/jaxon">Jaxon</Link><Link to="/freelance/boone">Boone</Link><Link to="/freelance/contact">Contact</Link></div>
      </footer>
    </div>
  );
}

function FreelanceHome() {
  return (
    <>
      <PageMeta title="Jaxon West + Boone McCord | Creative Services" description="Production, mastering, cover art, Dolby Atmos, artist features, short-form ad audio, and brand deals from Jaxon West and Boone McCord." path="/freelance" />
      <section className="freelance-hero">
        <div className="freelance-hero-copy">
          <SectionLabel>Jaxon West + Boone McCord</SectionLabel>
          <h1>We make music.<br />We can help with yours.</h1>
          <p>Between us, we handle production, mastering, cover art, Dolby Atmos, features, company ads, and brand deals. You’ll work directly with whichever one of us takes your project.</p>
          <div className="freelance-hero-actions">
            <Link to="/freelance/services">See what we do <ArrowRight size={18} /></Link>
            <Link to="/freelance/work"><Play size={16} fill="currentColor" /> Hear our music</Link>
          </div>
          <div className="freelance-hero-note">
            <span>Independent artists</span>
            <span>Starting prices listed</span>
            <span>Direct replies from us</span>
          </div>
        </div>
        <div className="freelance-hero-visual">
          <Link to="/freelance/jaxon" className="freelance-portrait freelance-portrait-jaxon"><img src="/freelance/jaxon-west.jpg" alt="Jaxon West" /><span><strong>Jaxon West</strong><small>Atmos · features · brands</small></span></Link>
          <Link to="/freelance/boone" className="freelance-portrait freelance-portrait-boone"><img src="/freelance/boone-mccord.jpg" alt="Boone McCord" /><span><strong>Boone McCord</strong><small>Production · mastering · artwork</small></span></Link>
        </div>
      </section>

      <section className="freelance-section freelance-home-team">
        <div className="freelance-section-heading freelance-section-heading-split">
          <div><SectionLabel>Who does what</SectionLabel><h2>Work with Jaxon or Boone.</h2></div>
          <p>Send your project to the person whose work fits what you need. There’s no sales team or handoff.</p>
        </div>
        <div className="freelance-home-service-split">
          <Link to="/freelance/boone"><span>Boone</span><h3>Production, mastering, cover art, and occasional features.</h3><small>Boone’s page <ArrowRight size={15} /></small></Link>
          <Link to="/freelance/jaxon"><span>Jaxon</span><h3>Dolby Atmos, features, company ads, and brand deals.</h3><small>Jaxon’s page <ArrowRight size={15} /></small></Link>
        </div>
      </section>

      <section className="freelance-home-listen">
        <div className="freelance-section">
          <div className="freelance-section-heading freelance-section-heading-split"><div><SectionLabel>Our music</SectionLabel><h2>Some of our releases.</h2></div><p>These tracks come from our own artist catalogs. You can find more on each of our pages.</p></div>
          <ShowreelPlayer />
          <Link className="freelance-inline-cta" to="/freelance/work">See more of our work <ArrowRight size={16} /></Link>
        </div>
      </section>

      <section className="freelance-simple-cta"><div><p>Got something in progress?</p><h2>Send it over and we’ll let you know if we’re a good fit.</h2><Link to="/freelance/contact">Start a project <ArrowRight size={17} /></Link></div></section>
    </>
  );
}

function FreelanceServices() {
  return (
    <>
      <PageMeta title="Services | Jaxon West + Boone McCord" description="Explore production, mastering, cover art, features, Dolby Atmos, short-form ad audio, and brand deals from Boone McCord and Jaxon West." path="/freelance/services" />
      <SubpageHero tone="services" label="Services" title="What we’re taking on." copy="Choose a service to see the starting price, turnaround time, and what you’ll receive." />
      {['Boone', 'Jaxon'].map((owner) => (
        <section key={owner} className="freelance-section freelance-owner-service-section">
          <div className="freelance-owner-service-heading"><SectionLabel>{owner}</SectionLabel><h2>{owner === 'Boone' ? 'Production, mastering, cover art + features.' : 'Dolby Atmos, features, ads + brand deals.'}</h2></div>
          <div className="freelance-service-list">{SERVICES.filter((service) => service.owner === owner).map((service) => <ServiceRow key={service.serviceKey} service={service} />)}</div>
        </section>
      ))}
      <ProcessSection />
    </>
  );
}

function FreelancePricing() {
  return (
    <>
      <PageMeta title="Pricing | Jaxon West + Boone McCord" description="Starting prices for production, mastering, cover art, Dolby Atmos, artist features, short-form ad audio, and brand deals." path="/freelance/pricing" />
      <SubpageHero tone="pricing" label="Pricing" title="Starting prices." copy="These are our usual rates. Send the song or brief and we’ll confirm the total before work begins." />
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
        <div className="freelance-pricing-note"><p>Rush delivery, heavy editing or tuning, file repair, extra versions, and paid ad usage may cost more. We’ll confirm the price and deliverables before you pay.</p></div>
      </section>
    </>
  );
}

function FreelanceWork() {
  return (
    <>
      <PageMeta title="Work | Jaxon West and Boone McCord" description="Listen to public releases from independent artists Jaxon West and Boone McCord." path="/freelance/work" />
      <SubpageHero tone="work" label="Our work" title="Music we’ve released." copy="We’re both still building our catalogs. These previews link to music released under our own names." />
      <section className="freelance-section freelance-proof-section">
        <ShowreelPlayer />
        <div className="freelance-ab-note"><div><p>Private examples</p><h3>Mastering and Atmos comparisons are available when we have permission from the artist.</h3></div><span>Ask for an example if you’re considering either service.</span><Link to="/freelance/contact">Request an example <ArrowRight size={15} /></Link></div>
        <div className="freelance-audience-note">
          <p>Current YouTube audiences</p>
          <a href="https://www.youtube.com/@hiJaxonWest" target="_blank" rel="noreferrer"><span>Jaxon West</span><strong>about 1K</strong><ExternalLink size={14} /></a>
          <a href="https://www.youtube.com/@boonemccord" target="_blank" rel="noreferrer"><span>Boone McCord</span><strong>about 1K</strong><ExternalLink size={14} /></a>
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
  const showreelTracks = isJaxon ? JAXON_SHOWREEL_TRACKS : BOONE_SHOWREEL_TRACKS;

  return (
    <>
      <PageMeta title={`${name} | Creative Services`} description={`${name}'s independent creative services and public artist work.`} path={`/freelance/${artist.toLowerCase()}`} />
      <section className={`freelance-artist-hero freelance-artist-hero-${artist.toLowerCase()}`}>
        <div className="freelance-artist-hero-image"><img src={image} alt={name} /><span>{handle}</span></div>
        <div className="freelance-artist-hero-copy"><SectionLabel>{handle}</SectionLabel><h1>{name}</h1><p>{isJaxon ? 'I’m Jaxon West. I make my own music and take on Dolby Atmos mixes, selected features, company ads, and brand deals. If you send me a project, you’re talking directly to me.' : 'I’m Boone McCord. I produce, master, design cover art, and take selected features. I like helping artists turn rough ideas into songs they’re ready to release.'}</p><div className="freelance-social-links">{links.map((link) => { const Icon = link.icon; return <a key={link.label} href={link.href} target="_blank" rel="noreferrer"><Icon size={16} /> {link.label}</a>; })}</div><Link className="freelance-artist-cta" to="/freelance/contact">Ask {artist} about a project <ArrowRight size={16} /></Link></div>
      </section>
      <section className="freelance-section freelance-artist-services"><div className="freelance-section-heading"><SectionLabel>Services</SectionLabel><h2>{isJaxon ? 'Dolby Atmos, features, ads + brand deals.' : 'Production, mastering, cover art + features.'}</h2><p>These are the projects I’m taking on now. Starting prices and deliverables are listed below.</p></div><div className="freelance-service-list">{services.map((service) => <ServiceRow key={service.serviceKey} service={service} />)}</div></section>
      <section className="freelance-artist-bottom"><div className="freelance-section"><SectionLabel>Released music</SectionLabel><h2>Listen to my releases.</h2><ShowreelPlayer tracks={showreelTracks} locked={showreelTracks.length <= 1} /></div></section>
    </>
  );
}

function FreelanceContact() {
  return (
    <>
      <PageMeta title="Start a Project | Jaxon West + Boone McCord" description="Send a project request directly to Jaxon West and Boone McCord." path="/freelance/contact" />
      <section className="freelance-inquiry-section freelance-contact-page">
        <div className="freelance-section freelance-inquiry-grid">
          <div className="freelance-inquiry-intro"><SectionLabel>Start a project</SectionLabel><h1>Tell us about<br />your project.</h1><p>Choose who you want to work with, include your deadline and budget, and add a project link if you have one. We’ll reply with questions or a quote.</p><div className="freelance-inquiry-points"><span><Check size={16} /> No account needed</span><span><Check size={16} /> Replies come from us</span><span><Check size={16} /> Price agreed before work starts</span></div></div>
          <FreelanceInquiryForm />
        </div>
      </section>
    </>
  );
}

function SubpageHero({ label, title, copy, tone = 'default' }) {
  return <section className={`freelance-subpage-hero freelance-subpage-hero-${tone}`}><div><SectionLabel>{label}</SectionLabel><h1>{title}</h1><p>{copy}</p></div></section>;
}

function ProcessSection() {
  return <section className="freelance-process-section"><div className="freelance-section"><SectionLabel>How it works</SectionLabel><div className="freelance-process-grid"><article><span>01</span><h3>Send it</h3><p>Share the song, artwork idea, or ad brief, along with your deadline.</p></article><article><span>02</span><h3>We reply</h3><p>Jaxon or Boone will confirm the price, timing, and what we need from you.</p></article><article><span>03</span><h3>We get to work</h3><p>Once everything is agreed, we’ll start and keep you updated through delivery.</p></article></div></div></section>;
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
