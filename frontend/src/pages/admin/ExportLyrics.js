import { useState } from 'react';
import { Button } from '../../components/ui/button';
import { Textarea } from '../../components/ui/textarea';

export function ExportLyrics({ track, number, readOnly, onApprove, onCopy }) {
  const saved = (typeof track.lyrics === 'string' ? track.lyrics : track.lyrics?.text || track.lyrics?.content)?.trim();
  const draft = track.lyrics_transcription;
  const [editedText, setEditedText] = useState(null);
  const text = editedText ?? draft?.text ?? '';
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (track.is_instrumental || track.instrumental || ['instrumental', 'zxx'].includes(track.language?.toLowerCase())) {
    return <p className="text-sm text-gray-400">Instrumental</p>;
  }
  if (saved) {
    return (
      <details className="rounded-lg border border-white/10 p-3 text-sm">
        <summary className="cursor-pointer text-gray-200">Saved lyrics</summary>
        <p className="mt-3 whitespace-pre-wrap break-words text-gray-300">{saved}</p>
        <Button variant="outline" size="sm" className="mt-3" onClick={() => onCopy(`Track ${number} Lyrics`, saved)}>
          Copy lyrics
        </Button>
      </details>
    );
  }
  if (draft?.status !== 'ready') {
    const messages = {
      queued: 'Lyrics transcription queued',
      no_vocals: 'No clear vocals detected',
      too_long: 'Track exceeds the 30-minute transcription limit',
      failed: 'Lyrics transcription unavailable',
    };
    return <p className="text-sm text-gray-400">{messages[draft?.status] || 'No lyrics attached'}</p>;
  }

  const approve = async () => {
    setSaving(true);
    setError('');
    try {
      await onApprove(number, draft.id, text.trim());
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'Lyrics could not be saved. Refresh the release and try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-2 rounded-lg border border-amber-400/25 bg-amber-400/5 p-3">
      <label htmlFor={`export-lyrics-${number}`} className="text-sm font-medium text-amber-100">Transcribed lyrics draft</label>
      <p className="text-xs text-gray-300">{readOnly ? 'Use the release editor to review this draft.' : 'Listen to the track and correct the draft before saving.'}</p>
      <Textarea
        id={`export-lyrics-${number}`}
        className="min-h-32 bg-surface"
        value={text}
        maxLength={20000}
        readOnly={readOnly || saving}
        onChange={(event) => setEditedText(event.target.value)}
      />
      {!readOnly && (
        <Button size="sm" disabled={saving || !text.trim()} onClick={approve}>
          {saving ? 'Saving lyrics…' : 'Approve and save lyrics'}
        </Button>
      )}
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    </div>
  );
}
