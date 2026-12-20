import { ExternalLink } from 'lucide-react';
import { MUSIC_PLATFORM_LABELS, MUSIC_PLATFORM_LOGOS } from '../../lib/musicPlatforms';
import './bio-links.css';

export function MusicPlatformLogo({ platform, className = '' }) {
  const url = MUSIC_PLATFORM_LOGOS[platform];
  return url ? <span className={`music-platform-logo ${className}`}><img src={url} alt="" aria-hidden="true" /></span> : <ExternalLink aria-hidden="true" className={className} />;
}

export function MusicPlatformLink({ platform, href, action = 'Listen', onClick }) {
  return <a href={href} onClick={onClick} target="_blank" rel="noopener noreferrer" className="music-platform-link" aria-label={`${action} on ${MUSIC_PLATFORM_LABELS[platform] || platform}`}><MusicPlatformLogo platform={platform} /><span className="music-platform-name">{MUSIC_PLATFORM_LABELS[platform] || platform}</span><span className="music-platform-action">{action}</span></a>;
}
