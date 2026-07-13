import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, CheckCircle2, Clock3, Loader2, Video } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { publicAPI } from '../lib/api';
import { useDocumentMeta } from '../components/useDocumentMeta';

function dateKey(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function readableDate(value) {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value}T12:00:00Z`));
}

export default function BookCalendar() {
  const [calendar, setCalendar] = useState(null);
  const [selectedDate, setSelectedDate] = useState('');
  const [slots, setSlots] = useState([]);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState(null);
  const [form, setForm] = useState({ name: '', email: '', notes: '' });

  useDocumentMeta({
    title: 'Book a Meeting | The Record Base',
    description: 'Choose a time to meet with The Record Base and receive a Google Calendar invitation.',
    canonicalPath: '/book',
  });

  useEffect(() => {
    publicAPI.getBookingCalendar()
      .then(({ data }) => setCalendar(data))
      .catch(() => setError('The booking calendar could not be loaded.'))
      .finally(() => setLoading(false));
  }, []);

  const dates = useMemo(() => {
    if (!calendar?.timezone) return [];
    const result = [];
    const seen = new Set();
    const days = Math.min(calendar.booking_window_days || 30, 45);
    for (let index = 0; index <= days; index += 1) {
      const candidate = new Date(Date.now() + (index * 24 * 60 * 60 * 1000));
      const key = dateKey(candidate, calendar.timezone);
      if (seen.has(key)) continue;
      seen.add(key);
      const weekday = new Date(`${key}T12:00:00Z`).getUTCDay();
      const mondayBased = weekday === 0 ? 6 : weekday - 1;
      if (calendar.weekdays?.includes(mondayBased)) result.push(key);
    }
    return result.slice(0, 14);
  }, [calendar]);

  useEffect(() => {
    if (!selectedDate && dates.length) setSelectedDate(dates[0]);
  }, [dates, selectedDate]);

  useEffect(() => {
    if (!selectedDate || !calendar?.available) return;
    setLoadingSlots(true);
    setSelectedSlot(null);
    setError('');
    publicAPI.getBookingAvailability(selectedDate)
      .then(({ data }) => setSlots(data.slots || []))
      .catch((err) => {
        setSlots([]);
        setError(err.response?.data?.detail || 'Availability could not be checked.');
      })
      .finally(() => setLoadingSlots(false));
  }, [calendar?.available, selectedDate]);

  const submit = async (event) => {
    event.preventDefault();
    if (!selectedSlot) return;
    setSubmitting(true);
    setError('');
    try {
      const { data } = await publicAPI.bookCalendar({ ...form, start: selectedSlot.start });
      setConfirmation(data);
    } catch (err) {
      setError(err.response?.data?.detail || 'The invitation could not be created. Please try again.');
      if (err.response?.status === 409) setSelectedSlot(null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#07090d] text-white">
      <div className="absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(circle_at_top,rgba(0,112,243,0.22),transparent_68%)]" />
      <div className="relative mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:py-16">
        <a href="/" className="inline-flex items-center gap-3 text-sm font-semibold tracking-wide text-white">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0070f3] font-unbounded text-lg">R</span>
          THE RECORD BASE
        </a>

        <div className="mt-10 grid overflow-hidden rounded-[2rem] border border-white/10 bg-[#0d1118]/95 shadow-2xl shadow-black/40 lg:grid-cols-[0.78fr_1.22fr]">
          <section className="border-b border-white/10 bg-gradient-to-br from-[#121a28] to-[#0b0f16] p-7 lg:border-b-0 lg:border-r lg:p-10">
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#66a8ff]">Private scheduling</p>
            <h1 className="mt-5 font-unbounded text-3xl leading-tight sm:text-4xl">
              {calendar?.title || 'Meet with The Record Base'}
            </h1>
            <p className="mt-5 text-sm leading-7 text-gray-400">
              {calendar?.description || 'Choose a time and we will send the calendar invitation automatically.'}
            </p>
            <div className="mt-8 space-y-3 text-sm text-gray-300">
              <div className="flex items-center gap-3"><Clock3 className="h-4 w-4 text-[#66a8ff]" /> {calendar?.duration_minutes || 30} minutes</div>
              <div className="flex items-center gap-3"><Video className="h-4 w-4 text-[#66a8ff]" /> Google Meet link included</div>
              <div className="flex items-center gap-3"><CalendarDays className="h-4 w-4 text-[#66a8ff]" /> Automatic Google Calendar invite</div>
            </div>
            {calendar?.timezone && <p className="mt-8 text-xs text-gray-500">Times shown in {calendar.timezone.replaceAll('_', ' ')}</p>}
          </section>

          <section className="min-h-[520px] p-6 sm:p-8 lg:p-10">
            {loading ? (
              <div className="flex h-full min-h-[400px] items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-[#0070f3]" /></div>
            ) : confirmation ? (
              <div className="flex min-h-[420px] flex-col items-center justify-center text-center">
                <CheckCircle2 className="h-14 w-14 text-emerald-400" />
                <h2 className="mt-6 font-unbounded text-2xl">You&apos;re booked.</h2>
                <p className="mt-3 max-w-md text-sm leading-7 text-gray-400">{confirmation.message}</p>
                {confirmation.meet_link && (
                  <a href={confirmation.meet_link} className="mt-6 rounded-xl bg-[#0070f3] px-5 py-3 text-sm font-semibold hover:bg-[#328bf6]">Open Google Meet</a>
                )}
              </div>
            ) : !calendar?.available ? (
              <div className="flex min-h-[420px] flex-col items-center justify-center text-center">
                <CalendarDays className="h-12 w-12 text-gray-600" />
                <h2 className="mt-5 font-unbounded text-xl">Online booking is being connected.</h2>
                <p className="mt-3 text-sm text-gray-400">Please check back shortly or contact The Record Base directly.</p>
              </div>
            ) : (
              <div>
                <h2 className="font-unbounded text-xl">Choose a date</h2>
                <div className="mt-5 flex gap-2 overflow-x-auto pb-2">
                  {dates.map((date) => (
                    <button
                      key={date}
                      type="button"
                      onClick={() => setSelectedDate(date)}
                      className={`min-w-[104px] rounded-xl border px-3 py-3 text-sm transition ${selectedDate === date ? 'border-[#0070f3] bg-[#0070f3] text-white' : 'border-white/10 bg-white/5 text-gray-300 hover:bg-white/10'}`}
                    >
                      {readableDate(date)}
                    </button>
                  ))}
                </div>

                <h2 className="mt-7 font-unbounded text-xl">Choose a time</h2>
                <div className="mt-4 grid min-h-[96px] grid-cols-2 gap-2 sm:grid-cols-3">
                  {loadingSlots ? (
                    <div className="col-span-full flex items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-[#0070f3]" /></div>
                  ) : slots.length ? slots.map((slot) => (
                    <button
                      key={slot.start}
                      type="button"
                      onClick={() => setSelectedSlot(slot)}
                      className={`rounded-xl border px-3 py-3 text-sm font-medium transition ${selectedSlot?.start === slot.start ? 'border-[#0070f3] bg-[#0070f3]/20 text-white' : 'border-white/10 bg-white/5 text-gray-300 hover:border-[#0070f3]/60'}`}
                    >
                      {slot.label}
                    </button>
                  )) : <p className="col-span-full py-5 text-sm text-gray-500">No open times on this date.</p>}
                </div>

                {selectedSlot && (
                  <form onSubmit={submit} className="mt-8 space-y-4 border-t border-white/10 pt-7">
                    <h2 className="font-unbounded text-xl">Your details</h2>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div><Label>Name</Label><Input required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1 border-white/10 bg-white/5" /></div>
                      <div><Label>Email</Label><Input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="mt-1 border-white/10 bg-white/5" /></div>
                    </div>
                    <div><Label>Anything we should know? <span className="text-gray-500">Optional</span></Label><Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="mt-1 min-h-[90px] border-white/10 bg-white/5" /></div>
                    {error && <p className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
                    <Button type="submit" disabled={submitting} className="w-full bg-[#0070f3] py-6 hover:bg-[#328bf6]">
                      {submitting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Creating invitation...</> : 'Confirm and send invitation'}
                    </Button>
                  </form>
                )}
                {!selectedSlot && error && <p className="mt-5 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
