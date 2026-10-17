import { ExternalLink, Globe2, Instagram, Mail, Music2, Play, Youtube } from 'lucide-react';
import '../components/bio-links/bio-links.css';
import { MusicPlatformLogo } from '../components/bio-links/MusicPlatformLink';

export const BIO_DEFAULTS = { hide_branding: false, theme: 'midnight', font: 'modern', button_style: 'rounded', background_image_url: '', signup_enabled: true, signup_title: 'Stay in the loop', signup_description: 'New music and updates, straight from me.' };
export const BIO_THEMES = [
  { id: 'midnight', name: 'Midnight', color: '#101114' },
  { id: 'paper', name: 'Paper', color: '#f5f1e8' },
  { id: 'aurora', name: 'Aurora', color: '#254443' },
  { id: 'sunset', name: 'Sunset', color: '#643f57' },
];
export const NETWORKS = { spotify: 'Spotify', apple_music: 'Apple Music', youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok', soundcloud: 'SoundCloud', website: 'Website' };
export function detectPlatform(url = '') {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host === 'music.youtube.com') return 'youtube_music';
    const domains = { 'spotify.com': 'spotify', 'apple.com': 'apple_music', 'youtube.com': 'youtube', 'youtu.be': 'youtube', 'instagram.com': 'instagram', 'tiktok.com': 'tiktok', 'soundcloud.com': 'soundcloud', 'deezer.com': 'deezer', 'tidal.com': 'tidal', 'gaana.com': 'gaana', 'awa.fm': 'awa', 'kkbox.com': 'kkbox' };
    return Object.entries(domains).find(([domain]) => host === domain || host.endsWith(`.${domain}`))?.[1] || 'website';
  } catch { return 'website'; }
}
export function PlatformIcon({ platform, ...props }) {
  if (['spotify', 'apple_music', 'youtube_music', 'youtube', 'deezer', 'tidal', 'gaana', 'awa', 'kkbox', 'soundcloud'].includes(platform)) return <MusicPlatformLogo platform={platform} className={props.className || ''} />;
  if (platform === 'spotify') return <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}><circle cx="12" cy="12" r="11" fill="#1ed760" /><path d="M6 9c4-1.2 8-1 12 1M7 12c3-1 6-.7 10 1M8 15c2-.6 5-.4 8 .7" fill="none" stroke="#101114" strokeWidth="1.7" strokeLinecap="round" /></svg>;
  if (platform === 'tiktok') return <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}><path d="M14 3h3c.3 2.5 1.8 4 4 4v3c-1.5 0-3-.5-4-1.3v7.2a6 6 0 1 1-6-6v3a3 3 0 1 0 3 3V3Z" /></svg>;
  const Icon = { instagram: Instagram, youtube: Youtube, website: Globe2, apple_music: Music2, soundcloud: Music2 }[platform] || ExternalLink;
  return <Icon aria-hidden="true" {...props} />;
}

export function BioLinkPage({ profile, preview = false, onTrack, onSignup, email = '', onEmailChange, submitting = false, signupSuccess = false, signupError = '' }) {
  const settings = { ...BIO_DEFAULTS, ...profile };
  const links = (profile.links || []).filter((link) => link.active !== false);
  const accent = /^#[0-9a-f]{6}$/i.test(profile.accent_color) ? profile.accent_color : '#a3e635';
  const channels = accent.slice(1).match(/../g).map((hex) => { const channel = parseInt(hex, 16) / 255; return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4; });
  const accentInk = channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722 > .179 ? '#101114' : '#fff';
  const linkProps = (link) => preview ? { role: 'link', 'aria-disabled': true, tabIndex: -1 } : { href: link.url, target: '_blank', rel: 'noopener noreferrer', onClick: () => onTrack?.(link.id) };
  return <div className={`bio-page bio-theme-${settings.theme} bio-font-${settings.font} bio-buttons-${settings.button_style} ${preview ? 'bio-page-preview' : ''}`} style={{ '--bio-accent': accent, '--bio-accent-ink': accentInk, ...(settings.background_image_url ? { backgroundImage: `linear-gradient(180deg, rgba(0,0,0,.6), rgba(0,0,0,.88)), url(${JSON.stringify(settings.background_image_url)})`, color: '#fff', '--bio-ink': '#fff', '--bio-card': 'rgba(255,255,255,.075)', '--bio-border': 'rgba(255,255,255,.14)' } : {}) }}>
    <div className="bio-content">
      <header className="bio-profile">
        {profile.image_url ? <img src={profile.image_url} alt={profile.artist_name || 'Artist'} className="bio-avatar" /> : <div className="bio-avatar bio-avatar-placeholder"><Music2 size={36} /></div>}
        <h1>{profile.artist_name || 'Your artist name'}</h1>
        {profile.bio && <p>{profile.bio}</p>}
        {Object.values(profile.social_links || {}).some(Boolean) && <nav className="bio-socials" aria-label="Artist social links">{Object.entries(profile.social_links || {}).filter(([, url]) => url).map(([network, url]) => <a key={network} {...(preview ? { role: 'link', 'aria-disabled': true, tabIndex: -1 } : { href: url, target: '_blank', rel: 'noopener noreferrer' })} aria-label={NETWORKS[network] || network}><PlatformIcon platform={network} /></a>)}</nav>}
      </header>
      <div className="bio-blocks">
        {links.map((link) => link.type === 'heading' ? <h2 className="bio-section-heading" key={link.id}>{link.title || 'Section title'}</h2> : link.featured ? <a key={link.id} {...linkProps(link)} className="bio-featured">
          {link.artwork_url ? <img src={link.artwork_url} alt="" className="bio-featured-art" /> : <div className="bio-featured-art bio-art-placeholder"><Music2 size={44} /></div>}
          <div className="bio-featured-body"><span className="bio-eyebrow">{link.type === 'release' ? 'Featured release' : 'Featured link'}</span><h2>{link.title || 'Your next big thing'}</h2>{link.subtitle && <p>{link.subtitle}</p>}<span className="bio-featured-cta">{link.cta_label || (link.destination === 'presave' ? 'Pre-save' : link.type === 'release' ? 'Listen now' : 'Open link')}<Play size={14} fill="currentColor" /></span></div>
        </a> : <a key={link.id} {...linkProps(link)} className="bio-link">
          <span className={`bio-link-icon bio-platform-${detectPlatform(link.url)}`}>{link.artwork_url ? <img src={link.artwork_url} alt="" /> : <PlatformIcon platform={detectPlatform(link.url)} />}</span>
          <span className="bio-link-copy"><span>{link.title || 'Your link title'}</span>{link.subtitle && <small>{link.subtitle}</small>}</span><ExternalLink size={16} className="bio-link-arrow" />
        </a>)}
        {preview && !links.length && <div className="bio-empty">Your stage is ready.<br /><span>Add a link to bring it to life.</span></div>}
      </div>
      {settings.signup_enabled && <section className="bio-signup" aria-label="Email signup"><Mail size={22} /><h2>{settings.signup_title || 'Stay in the loop'}</h2>{settings.signup_description && <p>{settings.signup_description}</p>}{signupSuccess ? <p role="status" className="bio-signup-success">Check your inbox to confirm your signup.</p> : <form onSubmit={(event) => { event.preventDefault(); if (!preview) onSignup?.(); }}><label className="sr-only" htmlFor={preview ? 'bio-preview-email' : 'bio-email'}>Email address</label><input id={preview ? 'bio-preview-email' : 'bio-email'} type="email" required placeholder="Your email address" value={email} onChange={(event) => onEmailChange?.(event.target.value)} disabled={preview || submitting} /><button type="submit" disabled={preview || submitting}>{submitting ? 'Joining…' : 'Join'}</button></form>}{signupError && <p role="alert">{signupError}</p>}<small>Sign up for email updates from {profile.artist_name || 'this artist'}.</small></section>}
      {!settings.hide_branding && <footer className="bio-footer">Made with <a href="https://ffm.therecordbase.com">TRB Links</a></footer>}
    </div>
  </div>;
}
