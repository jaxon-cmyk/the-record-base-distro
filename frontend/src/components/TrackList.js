export default function TrackList({ tracks = [], className = '', title = 'Songs' }) {
  const visibleTracks = Array.isArray(tracks) ? tracks.filter((track) => track && (track.title || track.track_number)) : [];

  if (visibleTracks.length === 0) return null;

  return (
    <div className={className}>
      <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-3">{title}</p>
      <div className="space-y-2">
        {visibleTracks.map((track, index) => (
          <div key={track.id || track.isrc || `${track.track_number || index + 1}-${track.title || 'track'}`} className="flex items-start gap-3 rounded-lg border border-white/10 bg-black/20 px-3 py-2">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-white/5 text-xs font-semibold text-white">
              {track.track_number || index + 1}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-white truncate">{track.title || `Track ${track.track_number || index + 1}`}</p>
              {track.isrc && <p className="text-xs text-gray-500 font-mono mt-0.5">ISRC {track.isrc}</p>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
