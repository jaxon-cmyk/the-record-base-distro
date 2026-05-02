import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, BadgeCheck, Briefcase, CheckCircle2, Clock3, Crown, Loader2, MapPin, Music2, Sparkles, ShieldCheck, Users } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { SiteFooter } from '../components/SiteFooter';
import { careersAPI, publicAPI } from '../lib/api';
import { AnnouncementBanner } from '../components/AnnouncementBanner';
import { toast } from '../components/ui/sonner';
import { useAuth } from '../contexts/AuthContext';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema } from '../lib/seo';

const initialForm = {
  fullName: '',
  email: '',
  location: '',
  portfolioUrl: '',
  linkedinUrl: '',
  resumeFile: null,
  experience: '',
  coverLetter: '',
  availability: '',
};

const valueCards = [
  {
    title: 'Artist First',
    body: 'Every role supports the people releasing music, building catalogs, and moving fast without losing quality.',
    icon: Music2,
  },
  {
    title: 'Ownership',
    body: 'Small-team ownership means the work matters and the people doing it can actually shape the product.',
    icon: ShieldCheck,
  },
  {
    title: 'Move Fast',
    body: 'We value clear communication, fast decisions, and people who can ship work without hand-holding.',
    icon: Users,
  },
];

const hiringSteps = [
  {
    step: '01',
    title: 'Apply with context',
    body: 'Share the role you want, relevant work, and a cover letter that shows how you think.',
  },
  {
    step: '02',
    title: 'Review by the team',
    body: 'We read applications directly and look for clarity, craft, and follow-through.',
  },
  {
    step: '03',
    title: 'Move into conversation',
    body: 'When there is a fit, we reach out quickly and keep the next steps simple.',
  },
];

const hiringPrinciples = [
  {
    title: 'Clear ownership',
    body: 'People here own work end-to-end and care about quality from start to finish.',
    icon: CheckCircle2,
  },
  {
    title: 'Fast feedback',
    body: 'We move quickly, keep communication direct, and make decisions without bureaucracy.',
    icon: Clock3,
  },
  {
    title: 'Artist-first thinking',
    body: 'Every role exists to help artists, labels, and catalogs move forward cleanly.',
    icon: ShieldCheck,
  },
];

function ExecutivePlaceholder({ abbreviation }) {
  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_top,rgba(0,112,243,0.26),rgba(10,10,10,0.96)_60%)]">
      <div className="absolute inset-0 bg-[linear-gradient(135deg,rgba(255,255,255,0.08),transparent_35%,transparent_65%,rgba(0,112,243,0.16))]" />
      <div className="absolute -left-10 top-8 h-40 w-40 rounded-full bg-white/5 blur-3xl" />
      <div className="absolute -right-8 bottom-8 h-44 w-44 rounded-full bg-[#0070f3]/15 blur-3xl" />
      <div className="relative flex h-44 w-44 items-center justify-center rounded-full border border-white/15 bg-white/5 shadow-[0_0_70px_rgba(0,112,243,0.18)]">
        <span className="font-unbounded text-4xl font-black tracking-[0.18em] text-white">
          {abbreviation}
        </span>
      </div>
      <div className="absolute bottom-5 inline-flex items-center rounded-full border border-white/10 bg-black/40 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-gray-200">
        Vacant
      </div>
    </div>
  );
}

function ExecutiveCard({ member }) {
  const MemberIcon = member.icon || Crown;

  return (
    <div className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-black/30">
      <div className="absolute inset-0 bg-gradient-to-b from-white/[0.06] via-transparent to-black/40 pointer-events-none" />
      <div className="relative aspect-[4/5] shrink-0">
        {member.vacant ? (
          <ExecutivePlaceholder abbreviation={member.abbreviation} />
        ) : (member.image || member.image_url) ? (
          <img
            src={member.image || member.image_url}
            alt={`${member.name}, ${member.title} at The Record Base`}
            className="h-full w-full object-cover object-[center_15%] transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_top,_rgba(0,112,243,0.34),_rgba(10,10,10,0.98)_65%)]" />
        )}
      </div>
      <div className="relative flex flex-1 flex-col gap-3 p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          {member.vacant ? (
            <span className="inline-flex items-center rounded-full border border-[#0070f3]/30 bg-[#0070f3]/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9cc7ff]">
              {member.title}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#0070f3]/30 bg-[#0070f3]/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9cc7ff]">
              <MemberIcon className="h-3.5 w-3.5" />
              {member.title}
            </span>
          )}
          {member.vacant && (
            <span className="inline-flex items-center rounded-full border border-white/10 bg-black/40 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-gray-200">
              Vacant Seat
            </span>
          )}
        </div>
        <h3 className="font-unbounded text-xl font-bold text-white leading-tight">{member.name}</h3>
        {member.supportRole && (
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#9cc7ff]">
            {member.supportRole}
          </p>
        )}
        <p className="text-sm font-semibold text-white leading-6">{member.message}</p>
        <p className="text-sm text-gray-400 leading-6">{member.description}</p>
      </div>
    </div>
  );
}

const fallbackStaffMembers = [
  {
    name: 'Jaxon West',
    title: 'CEO',
    supportRole: 'Chairman Of The Board',
    image: '/staff/jaxon-west.jpg',
    icon: Crown,
    message: 'Directs The Record Base with the experience to lead the company forward.',
    description: 'CEO and creative lead behind the company vision.',
  },
  {
    name: 'Daniel Mennenga',
    title: 'COO',
    supportRole: 'Vice Chairman Of The Board',
    image: '/staff/danielphoto.jpg',
    icon: BadgeCheck,
    message: 'Leads operations and supports Jaxon across the business.',
    description: 'COO focused on execution, support, and internal coordination.',
  },
  {
    name: 'Chief Administrative Officer',
    title: 'CAO',
    image: null,
    icon: null,
    vacant: true,
    abbreviation: 'CAO',
    supportRole: 'Board Member',
    message: 'We keep the business organized and accountable.',
    description: 'Handles governance, contracts, and internal administration.',
  },
  {
    name: 'Chief Assistant Executive Officer',
    title: 'ACEO',
    image: null,
    icon: null,
    vacant: true,
    abbreviation: 'ACEO',
    supportRole: 'Board Member',
    message: 'We keep the leadership bench ready for growth.',
    description: 'Vacant seat reserved for assistant executive oversight and board participation.',
  },
  {
    name: 'Chief Assistant Chief Operating Officer',
    title: 'ACOO',
    image: null,
    icon: null,
    vacant: true,
    abbreviation: 'ACOO',
    supportRole: 'Board Member',
    message: 'We support operations with room to expand.',
    description: 'Vacant seat reserved for assistant operational leadership and board participation.',
  },
  {
    name: 'Chief Compliance Officer',
    title: 'CCO',
    image: null,
    icon: null,
    vacant: true,
    abbreviation: 'CCO',
    message: "We don't allow fake streams or stolen music.",
    description: 'Oversees metadata integrity, copyright protection, and anti-fraud compliance.',
  },
  {
    name: 'Chief Marketing Officer',
    title: 'CMO',
    image: null,
    icon: null,
    vacant: true,
    abbreviation: 'CMO',
    message: 'We help our artists get heard.',
    description: 'Leads brand development, discovery, playlisting, and social growth.',
  },
  {
    name: 'Chief Technology Officer',
    title: 'CTO',
    image: null,
    icon: null,
    vacant: true,
    abbreviation: 'CTO',
    message: 'Our software is the future.',
    description: 'Architects the distribution engine, APIs, infrastructure, and security.',
  },
  {
    name: 'Chief Financial Officer',
    title: 'CFO',
    image: null,
    icon: null,
    vacant: true,
    abbreviation: 'CFO',
    message: 'We keep the numbers clean.',
    description: 'Manages budgeting, reporting, and financial oversight.',
  },
  {
    name: 'Chief Revenue Officer',
    title: 'CRO',
    image: null,
    icon: null,
    vacant: true,
    abbreviation: 'CRO',
    message: 'We grow the company without losing the artist focus.',
    description: 'Guides partnerships, monetization, and long-term revenue strategy.',
  },
];

export default function Careers() {
  const { user } = useAuth();
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedListing, setSelectedListing] = useState(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState(initialForm);
  const [staffMembers, setStaffMembers] = useState(fallbackStaffMembers);

  useDocumentMeta({
    title: 'Careers | The Record Base',
    description: 'Explore open roles at The Record Base and learn how the team works across artist support, release operations, and product execution.',
    canonicalPath: '/careers',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Careers', path: '/careers' },
    ]),
  });

  useEffect(() => {
    if (user) {
      setForm((current) => ({
        ...current,
        fullName: current.fullName || user.name || '',
        email: current.email || user.email || '',
      }));
    }
  }, [user]);

  useEffect(() => {
    const loadStaff = async () => {
      try {
        const { data } = await publicAPI.getSiteStaff();
        if (!Array.isArray(data) || data.length === 0) return;
        setStaffMembers(
          data.map((member) => ({
            ...member,
            image: member.image_url || member.image || null,
            supportRole: member.support_role || member.supportRole || null,
          })).sort((left, right) => (left.order_index || 0) - (right.order_index || 0)),
        );
      } catch (err) {
        console.error('Failed to load public staff cards:', err);
      }
    };

    loadStaff();
  }, []);

  useEffect(() => {
    const loadListings = async () => {
      try {
        const { data } = await careersAPI.getListings();
        setListings(data || []);
      } catch (err) {
        console.error('Failed to load career listings:', err);
      } finally {
        setLoading(false);
      }
    };

    loadListings();
  }, []);

  const openRolesCount = listings.length;

  const scrollToSection = (id) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const updateForm = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const extractErrorMessage = (err) => {
    if (err?.response?.status) {
      console.error('Career application failed with status:', err.response.status);
    }
    const detail = err?.response?.data?.detail;
    if (!detail) return 'Failed to submit application.';
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail)) {
      return detail
        .map((item) => item?.msg || item?.message || item?.detail)
        .filter(Boolean)
        .join(' ');
    }
    if (typeof detail === 'object') {
      return detail.msg || detail.message || detail.error || 'Failed to submit application.';
    }
    return 'Failed to submit application.';
  };

  const leadershipMembers = staffMembers.filter((member) => (member.section || '').toLowerCase() === 'leadership');
  const boardSeatMembers = staffMembers.filter((member) => (member.section || '').toLowerCase() === 'executive');
  const executiveSeatMembers = staffMembers.filter((member) => (member.section || '').toLowerCase() === 'department_head');
  const customSeatMembers = staffMembers.filter((member) => !['leadership', 'executive', 'department_head'].includes((member.section || '').toLowerCase()));

  const resetForm = () => {
    setForm({
      fullName: user?.name || '',
      email: user?.email || '',
      location: '',
      portfolioUrl: '',
      linkedinUrl: '',
      resumeFile: null,
      experience: '',
      coverLetter: '',
      availability: '',
    });
  };

  const openDetails = (listing) => {
    setSelectedListing(listing);
    setDetailsOpen(true);
  };

  const openApplicationFromDetails = () => {
    if (!selectedListing) return;
    setDetailsOpen(false);
    resetForm();
    setDialogOpen(true);
  };

  const handleSubmit = async () => {
    if (!selectedListing) return;

    if (!form.fullName.trim() || !form.email.trim() || !form.coverLetter.trim() || !form.resumeFile) {
      toast.error('Please fill out your name, email, cover letter, and upload a resume.');
      return;
    }

    setSubmitting(true);
    try {
      await careersAPI.apply({
        listing_id: selectedListing.id,
        listing_title: selectedListing.title,
        full_name: form.fullName,
        email: form.email,
        location: form.location || null,
        portfolio_url: form.portfolioUrl || null,
        linkedin_url: form.linkedinUrl || null,
        resume_file: form.resumeFile,
        experience: form.experience || null,
        cover_letter: form.coverLetter,
        availability: form.availability || null,
      });
      toast.success('Application submitted. We will be in touch soon.');
      setDialogOpen(false);
    } catch (err) {
      console.error('Career application submission failed:', err?.response?.data || err);
      toast.error(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white">
      <nav className="glass border-b border-white/10 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2">
            <div className="w-8 h-8 rounded bg-[#0070f3] flex items-center justify-center">
              <Music2 className="w-5 h-5 text-white" />
            </div>
            <span className="font-unbounded font-bold text-white text-lg">The Record Base</span>
          </Link>
          <div className="flex items-center gap-3">
            <Link to="/news" className="text-sm text-gray-400 hover:text-white transition-colors">
              News
            </Link>
            <Link to="/pricing" className="text-sm text-gray-400 hover:text-white transition-colors">
              Pricing
            </Link>
            <Link to="/signup">
              <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white">
                Get Started
              </Button>
            </Link>
          </div>
        </div>
      </nav>

      <AnnouncementBanner />

      <section className="relative overflow-hidden border-b border-white/10">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.25),transparent_30%),radial-gradient(circle_at_top_right,rgba(34,197,94,0.12),transparent_25%)]" />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(255,255,255,0.02),transparent_18%,transparent_80%,rgba(0,0,0,0.18))]" />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 lg:py-28">
          <div className="grid lg:grid-cols-[1.08fr_0.92fr] gap-10 items-center">
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
            >
              <div className="inline-flex items-center gap-2 rounded-full border border-[#0070f3]/30 bg-[#0070f3]/15 px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-[#9cc7ff] mb-6">
                <Sparkles className="w-4 h-4" />
                Careers
              </div>
              <h1 className="font-unbounded text-4xl sm:text-5xl lg:text-6xl font-black tracking-tight leading-tight max-w-3xl">
                Build the team behind the music.
              </h1>
              <p className="mt-6 text-lg text-gray-300 max-w-2xl leading-8">
                We’re a small, focused team making distribution feel sharper, faster, and more artist-first. If you care about clean systems, real ownership, and shipping work that matters, you’ll fit right in.
              </p>
              <div className="flex flex-wrap gap-2 mt-6">
                {['Small team', 'Remote-friendly', 'Artist-first', 'High trust'].map((item) => (
                  <span key={item} className="inline-flex items-center rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-gray-200">
                    {item}
                  </span>
                ))}
              </div>
              <div className="flex flex-col sm:flex-row gap-3 mt-8">
                <Button
                  onClick={() => scrollToSection('open-roles')}
                  className="bg-[#0070f3] hover:bg-[#328bf6] text-white"
                >
                  View Open Roles
                  <ArrowRight className="w-4 h-4 ml-2" />
                </Button>
                <Button
                  variant="outline"
                  className="border-white/10 text-white hover:bg-white/10"
                  onClick={() => scrollToSection('meet-the-team')}
                >
                  Meet the Team
                </Button>
                <Button
                  variant="ghost"
                  className="text-gray-300 hover:text-white"
                  onClick={() => scrollToSection('how-we-hire')}
                >
                  How We Hire
                </Button>
              </div>
              <div className="mt-8 grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { value: `${openRolesCount}`, label: 'Open roles' },
                  { value: 'Lean', label: 'Decision making' },
                  { value: 'Direct', label: 'Communication' },
                  { value: 'Real', label: 'Ownership' },
                ].map((stat) => (
                  <div key={stat.label} className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3">
                    <p className="font-unbounded text-lg text-white">{stat.value}</p>
                    <p className="text-[11px] uppercase tracking-[0.18em] text-gray-500 mt-1">{stat.label}</p>
                  </div>
                ))}
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.1 }}
              className="rounded-3xl border border-white/10 bg-surface/80 backdrop-blur-xl p-6 sm:p-8 shadow-[0_30px_80px_rgba(0,0,0,0.28)]"
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff] mb-2">Hiring Snapshot</p>
                  <h2 className="font-unbounded text-2xl text-white">A clear process, a small team, and direct ownership.</h2>
                </div>
                <div className="rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-200 whitespace-nowrap">
                  Open now
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 mt-6">
                {[
                  { value: 'Remote-friendly', label: 'Flexible by default' },
                  { value: 'Lean team', label: 'Fast decisions' },
                  { value: 'Artist-first', label: 'Built for the catalog' },
                  { value: 'Own the work', label: 'Meaningful responsibility' },
                ].map((stat) => (
                  <div key={stat.label} className="rounded-2xl border border-white/10 bg-black/20 p-4">
                    <p className="font-unbounded text-lg text-white">{stat.value}</p>
                    <p className="text-xs text-gray-400 mt-1">{stat.label}</p>
                  </div>
                ))}
              </div>

              <div id="how-we-hire" className="mt-6 rounded-2xl border border-white/10 bg-black/20 p-5">
                <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff] mb-3">How We Hire</p>
                <div className="space-y-4">
                  {hiringSteps.map((step) => (
                    <div key={step.step} className="flex gap-4">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#0070f3]/20 bg-[#0070f3]/10 font-unbounded text-sm text-[#9cc7ff]">
                        {step.step}
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-white">{step.title}</p>
                        <p className="text-sm text-gray-400 leading-6">{step.body}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      <section className="py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-[1.05fr_0.95fr] gap-6">
            <div className="grid md:grid-cols-3 gap-6">
              {valueCards.map((card, index) => {
                const Icon = card.icon;
                return (
                  <motion.div
                    key={card.title}
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.45, delay: index * 0.08 }}
                    className="rounded-2xl border border-white/10 bg-surface p-6"
                  >
                    <div className="w-11 h-11 rounded-xl bg-[#0070f3]/15 flex items-center justify-center mb-4">
                      <Icon className="w-5 h-5 text-[#66a8ff]" />
                    </div>
                    <h3 className="font-unbounded text-xl font-bold text-white mb-2">{card.title}</h3>
                    <p className="text-sm text-gray-400 leading-6">{card.body}</p>
                  </motion.div>
                );
              })}
            </div>

            <div className="rounded-3xl border border-white/10 bg-surface p-6 sm:p-7">
              <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff] mb-3">What You Get</p>
              <h2 className="font-unbounded text-2xl text-white">A team that moves with purpose.</h2>
              <p className="text-sm text-gray-400 leading-7 mt-3">
                We value thoughtful execution, steady communication, and people who can own a project without needing a lot of ceremony.
              </p>
              <div className="mt-6 space-y-4">
                {hiringPrinciples.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.title} className="rounded-2xl border border-white/10 bg-black/20 p-4 flex gap-4">
                      <div className="w-11 h-11 rounded-xl bg-[#0070f3]/15 flex items-center justify-center shrink-0">
                        <Icon className="w-5 h-5 text-[#66a8ff]" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-white">{item.title}</p>
                        <p className="text-sm text-gray-400 leading-6">{item.body}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="meet-the-team" className="pb-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-3xl border border-white/10 bg-surface overflow-hidden">
            <div className="px-6 sm:px-8 py-7 border-b border-white/10 bg-white/[0.02]">
              <p className="text-xs uppercase tracking-[0.22em] text-[#66a8ff] mb-3">Meet the Team</p>
              <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
                <div>
                  <h2 className="font-unbounded text-2xl sm:text-3xl font-bold text-white">Meet the people behind the platform</h2>
                  <p className="text-sm text-gray-400 mt-2 max-w-2xl">
                    The careers page should feel connected to the team and the culture behind the roles, so applicants can see who they’d be working with.
                  </p>
                </div>
                <div className="text-sm text-gray-500">
                  Built to feel personal, not anonymous.
                </div>
              </div>
            </div>

            <div className="p-6 sm:p-8 space-y-10">
              <div>
                <div className="flex flex-col items-center text-center gap-2 mb-6">
                  <h3 className="font-unbounded text-lg sm:text-xl font-bold text-white">Leadership</h3>
                  <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Top of the org chart</p>
                </div>
                <div className="mx-auto grid max-w-5xl gap-6 md:grid-cols-2">
                  {leadershipMembers.map((member, index) => (
                    <motion.div
                      key={member.name}
                      initial={{ opacity: 0, y: 18 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.45, delay: 0.08 + index * 0.08 }}
                      className="h-full"
                    >
                      <ExecutiveCard member={member} />
                    </motion.div>
                  ))}
                </div>
              </div>

              <div className="border-t border-white/10 pt-8 space-y-8">
                <div>
                  <div className="flex flex-col items-center text-center gap-2 mb-6">
                  <h3 className="font-unbounded text-lg sm:text-xl font-bold text-white">Leadership Team</h3>
                  <p className="text-xs uppercase tracking-[0.18em] text-gray-500">CAO, ACEO, and ACOO</p>
                  </div>
                  <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-4 sm:p-5">
                    <div className="mx-auto grid max-w-6xl gap-6 md:grid-cols-3">
                      {boardSeatMembers.map((member, index) => (
                        <motion.div
                          key={member.name}
                          initial={{ opacity: 0, y: 18 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.45, delay: 0.18 + index * 0.06 }}
                          className="h-full"
                        >
                          <ExecutiveCard member={member} />
                        </motion.div>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex flex-col items-center text-center gap-2 mb-6">
                    <h3 className="font-unbounded text-lg sm:text-xl font-bold text-white">Department Leads</h3>
                    <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Ready for growth</p>
                  </div>
                  <div className="mx-auto grid max-w-7xl gap-6 md:grid-cols-2 xl:grid-cols-4">
                    {executiveSeatMembers.map((member, index) => (
                      <motion.div
                        key={member.name}
                        initial={{ opacity: 0, y: 18 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.45, delay: 0.3 + index * 0.06 }}
                        className="h-full"
                      >
                        <ExecutiveCard member={member} />
                      </motion.div>
                    ))}
                  </div>
                </div>

                {customSeatMembers.length > 0 && (
                  <div className="border-t border-white/10 pt-8">
                    <div className="flex flex-col items-center text-center gap-2 mb-6">
                      <h3 className="font-unbounded text-lg sm:text-xl font-bold text-white">Custom Seats</h3>
                      <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Owner-managed additions</p>
                    </div>
                    <div className="mx-auto grid max-w-7xl gap-6 md:grid-cols-2 xl:grid-cols-4">
                      {customSeatMembers.map((member, index) => (
                        <motion.div
                          key={member.id || member.slot_key || member.name}
                          initial={{ opacity: 0, y: 18 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.45, delay: 0.36 + index * 0.06 }}
                          className="h-full"
                        >
                          <ExecutiveCard member={member} />
                        </motion.div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="open-roles" className="py-16 border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 mb-8">
            <div>
              <p className="text-xs uppercase tracking-[0.22em] text-[#66a8ff] mb-3">Open Roles</p>
              <h2 className="font-unbounded text-2xl sm:text-3xl font-bold text-white">Roles we’re hiring for</h2>
              <p className="text-sm text-gray-400 mt-2 max-w-2xl">
                These are the current openings. Click any role to start an application.
              </p>
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
            </div>
          ) : listings.length === 0 ? (
            <div className="rounded-3xl border border-white/10 bg-surface p-10 text-center">
              <Briefcase className="w-12 h-12 text-gray-500 mx-auto mb-4" />
              <h3 className="font-unbounded text-xl font-bold text-white mb-2">No open roles right now</h3>
              <p className="text-gray-400 max-w-2xl mx-auto">
                We may not be hiring at this exact moment, but you can check back soon or reach out when we open new seats.
              </p>
            </div>
          ) : (
            <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
              {listings.map((listing, index) => (
                <motion.button
                  type="button"
                  key={listing.id}
                  initial={{ opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, delay: index * 0.06 }}
                  onClick={() => openDetails(listing)}
                  className="group rounded-3xl border border-white/10 bg-surface overflow-hidden flex flex-col text-left cursor-pointer transition-all duration-200 hover:-translate-y-1 hover:border-[#0070f3]/40 focus:outline-none focus:ring-2 focus:ring-[#0070f3]/50 shadow-[0_20px_50px_rgba(0,0,0,0.18)]"
                >
                  <div className="p-6 border-b border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.04),rgba(0,0,0,0.18))]">
                    <div className="flex items-center justify-between gap-3 mb-4">
                      <span className="inline-flex items-center rounded-full border border-[#0070f3]/30 bg-[#0070f3]/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9cc7ff]">
                        {listing.department}
                      </span>
                      {listing.featured && (
                        <span className="inline-flex items-center rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-200">
                          Featured
                        </span>
                      )}
                    </div>
                    <h3 className="font-unbounded text-2xl font-bold text-white">{listing.title}</h3>
                    <p className="text-sm text-gray-300 mt-3 leading-6">{listing.summary}</p>
                    <div className="flex flex-wrap gap-3 mt-4 text-xs text-gray-400">
                      <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/20 px-3 py-1">
                        <MapPin className="w-3.5 h-3.5" />
                        {listing.location}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/20 px-3 py-1">
                        <Briefcase className="w-3.5 h-3.5" />
                        {listing.employment_type?.replace('-', ' ')}
                      </span>
                      {listing.salary_range && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/20 px-3 py-1">
                          {listing.salary_range}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="p-6 flex-1 flex flex-col">
                    <div className="grid gap-5 sm:grid-cols-2">
                      <div>
                        <p className="text-xs uppercase tracking-[0.18em] text-gray-500 mb-3">Responsibilities</p>
                        <div className="space-y-2">
                          {(listing.responsibilities || []).slice(0, 4).map((item) => (
                            <div key={item} className="text-sm text-gray-300 flex gap-2">
                              <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#0070f3]" />
                              <span>{item}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div>
                        <p className="text-xs uppercase tracking-[0.18em] text-gray-500 mb-3">What we want</p>
                        <div className="space-y-2">
                          {(listing.requirements || []).slice(0, 4).map((item) => (
                            <div key={item} className="text-sm text-gray-300 flex gap-2">
                              <span className="mt-2 h-1.5 w-1.5 rounded-full bg-emerald-400" />
                              <span>{item}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="mt-6 flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/20 px-4 py-3">
                      <p className="text-xs text-gray-500">Click to view the full role details.</p>
                      <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#9cc7ff]">
                        View details
                        <ArrowRight className="w-4 h-4" />
                      </span>
                    </div>
                  </div>
                </motion.button>
              ))}
            </div>
          )}
        </div>
      </section>

      <SiteFooter />

      <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
        <DialogContent className="bg-surface border-white/10 max-w-4xl">
          <DialogHeader>
            <DialogTitle className="text-white font-unbounded text-2xl">
              {selectedListing?.title || 'Role details'}
            </DialogTitle>
            <DialogDescription className="text-gray-400">
              Review the role details and apply when you are ready.
            </DialogDescription>
          </DialogHeader>

          {selectedListing && (
            <div className="space-y-6 mt-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center rounded-full border border-[#0070f3]/30 bg-[#0070f3]/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9cc7ff]">
                  {selectedListing.department}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/20 px-3 py-1 text-xs text-gray-300">
                  <MapPin className="w-3.5 h-3.5" />
                  {selectedListing.location}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/20 px-3 py-1 text-xs text-gray-300">
                  <Briefcase className="w-3.5 h-3.5" />
                  {selectedListing.employment_type?.replace('-', ' ')}
                </span>
                {selectedListing.salary_range && (
                  <span className="inline-flex items-center rounded-full border border-white/10 bg-black/20 px-3 py-1 text-xs text-gray-300">
                    {selectedListing.salary_range}
                  </span>
                )}
              </div>

              <div>
                <p className="text-xs uppercase tracking-[0.18em] text-gray-500 mb-2">Overview</p>
                <p className="text-gray-200 text-sm leading-7 whitespace-pre-wrap">
                  {selectedListing.description}
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-5">
                <div className="rounded-2xl border border-white/10 bg-black/20 p-5">
                  <p className="text-xs uppercase tracking-[0.18em] text-gray-500 mb-3">Responsibilities</p>
                  <div className="space-y-3">
                    {(selectedListing.responsibilities || []).length > 0 ? (
                      selectedListing.responsibilities.map((item) => (
                        <div key={item} className="flex gap-2 text-sm text-gray-300">
                          <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#0070f3]" />
                          <span>{item}</span>
                        </div>
                      ))
                    ) : (
                      <p className="text-sm text-gray-500">No responsibilities listed yet.</p>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl border border-white/10 bg-black/20 p-5">
                  <p className="text-xs uppercase tracking-[0.18em] text-gray-500 mb-3">Requirements</p>
                  <div className="space-y-3">
                    {(selectedListing.requirements || []).length > 0 ? (
                      selectedListing.requirements.map((item) => (
                        <div key={item} className="flex gap-2 text-sm text-gray-300">
                          <span className="mt-2 h-1.5 w-1.5 rounded-full bg-emerald-400" />
                          <span>{item}</span>
                        </div>
                      ))
                    ) : (
                      <p className="text-sm text-gray-500">No requirements listed yet.</p>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2">
                <p className="text-xs text-gray-500">This role is open now. Apply when you’re ready.</p>
                <Button
                  onClick={openApplicationFromDetails}
                  className="bg-[#0070f3] hover:bg-[#328bf6] text-white"
                >
                  Apply for this role
                  <ArrowRight className="w-4 h-4 ml-2" />
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="bg-surface border-white/10 max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-white font-unbounded">
              Apply for {selectedListing?.title || 'a role'}
            </DialogTitle>
            <DialogDescription className="text-gray-400">
              Complete the application form below and attach your resume.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 mt-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <Label className="text-gray-300 text-xs">Full Name *</Label>
                <Input
                  value={form.fullName}
                  onChange={(e) => updateForm('fullName', e.target.value)}
                  className="mt-1 bg-surface-elevated border-white/10 text-white"
                  placeholder="Your name"
                />
              </div>
              <div>
                <Label className="text-gray-300 text-xs">Email *</Label>
                <Input
                  type="email"
                  value={form.email}
                  onChange={(e) => updateForm('email', e.target.value)}
                  className="mt-1 bg-surface-elevated border-white/10 text-white"
                  placeholder="you@example.com"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <Label className="text-gray-300 text-xs">Location</Label>
                <Input
                  value={form.location}
                  onChange={(e) => updateForm('location', e.target.value)}
                  className="mt-1 bg-surface-elevated border-white/10 text-white"
                  placeholder="City, State"
                />
              </div>
              <div>
                <Label className="text-gray-300 text-xs">Availability</Label>
                <Input
                  value={form.availability}
                  onChange={(e) => updateForm('availability', e.target.value)}
                  className="mt-1 bg-surface-elevated border-white/10 text-white"
                  placeholder="Immediately, 2 weeks, etc."
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <Label className="text-gray-300 text-xs">Portfolio / Website</Label>
                <Input
                  value={form.portfolioUrl}
                  onChange={(e) => updateForm('portfolioUrl', e.target.value)}
                  className="mt-1 bg-surface-elevated border-white/10 text-white"
                  placeholder="https://..."
                />
              </div>
              <div>
                <Label className="text-gray-300 text-xs">LinkedIn Profile</Label>
                <Input
                  value={form.linkedinUrl}
                  onChange={(e) => updateForm('linkedinUrl', e.target.value)}
                  className="mt-1 bg-surface-elevated border-white/10 text-white"
                  placeholder="https://..."
                />
              </div>
            </div>

            <div>
              <Label className="text-gray-300 text-xs">Resume Upload *</Label>
              <div className="mt-1 rounded-xl border border-dashed border-white/15 bg-surface-elevated p-4">
                <Input
                  type="file"
                  accept=".pdf,.doc,.docx"
                  onChange={(e) => updateForm('resumeFile', e.target.files?.[0] || null)}
                  className="bg-transparent border-0 p-0 text-sm text-gray-300 file:mr-4 file:rounded-lg file:border-0 file:bg-[#0070f3] file:px-4 file:py-2 file:text-sm file:font-semibold file:text-white hover:file:bg-[#328bf6]"
                />
                <p className="mt-3 text-xs text-gray-500">
                  Upload a PDF, DOC, or DOCX file up to 10MB.
                </p>
                {form.resumeFile && (
                  <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-black/20 px-3 py-2">
                    <span className="text-sm text-white break-all">{form.resumeFile.name}</span>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-8 border-white/10 text-white hover:bg-white/10"
                      onClick={() => updateForm('resumeFile', null)}
                    >
                      Clear
                    </Button>
                  </div>
                )}
              </div>
            </div>

            <div>
              <Label className="text-gray-300 text-xs">Experience *</Label>
              <Textarea
                value={form.experience}
                onChange={(e) => updateForm('experience', e.target.value)}
                className="mt-1 bg-surface-elevated border-white/10 text-white h-24 resize-none"
                placeholder="Tell us about your background, tools, and relevant work."
              />
            </div>

            <div>
              <Label className="text-gray-300 text-xs">Cover Letter *</Label>
              <Textarea
                value={form.coverLetter}
                onChange={(e) => updateForm('coverLetter', e.target.value)}
                className="mt-1 bg-surface-elevated border-white/10 text-white h-32 resize-none"
                placeholder="Why do you want to join The Record Base?"
              />
            </div>

            <Button
              onClick={handleSubmit}
              disabled={submitting}
              className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Submitting...
                </>
              ) : (
                'Submit Application'
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
