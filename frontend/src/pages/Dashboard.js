import { useState, useEffect } from 'react';
import { Layout } from '../components/Layout';
import { authAPI, dashboardAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { 
  Music, TrendingUp, DollarSign, Clock, 
  Disc, Play, Loader2, ArrowUpRight, BarChart3, Building2, CheckCircle2
} from 'lucide-react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from 'recharts';

export default function Dashboard() {
  const { user, refreshUser } = useAuth();
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [labelName, setLabelName] = useState(user?.label_name || '');
  const [labelSaving, setLabelSaving] = useState(false);
  const [labelFeedback, setLabelFeedback] = useState('');

  const canManageLabelBranding = ['label', 'partner', 'enterprise'].includes(user?.plan);

  useEffect(() => {
    loadStats();
  }, []);

  useEffect(() => {
    setLabelName(user?.label_name || '');
  }, [user?.label_name]);

  const loadStats = async () => {
    try {
      const { data } = await dashboardAPI.getStats(true);
      setStats(data);
    } catch (err) {
      console.error('Failed to load stats:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveLabelName = async (e) => {
    e.preventDefault();
    if (!labelName.trim()) return;

    setLabelSaving(true);
    setLabelFeedback('');
    try {
      await authAPI.updateProfile({ label_name: labelName.trim() });
      await refreshUser();
      setLabelFeedback('Label name updated successfully.');
    } catch (err) {
      setLabelFeedback(err.response?.data?.detail || 'Failed to update label name.');
    } finally {
      setLabelSaving(false);
    }
  };

  const statCards = [
    {
      label: 'Total Releases',
      value: stats?.total_releases || 0,
      icon: Disc,
      color: 'text-[#0070f3]',
      bgColor: 'bg-[#0070f3]/20'
    },
    {
      label: 'Total Streams',
      value: (stats?.total_streams || 0).toLocaleString(),
      icon: Play,
      color: 'text-emerald-400',
      bgColor: 'bg-emerald-500/20'
    },
    {
      label: 'Total Earnings',
      value: `$${(stats?.total_earnings || stats?.total_revenue || 0).toFixed(2)}`,
      icon: DollarSign,
      color: 'text-amber-400',
      bgColor: 'bg-amber-500/20'
    },
    {
      label: 'Pending Releases',
      value: stats?.pending_releases || 0,
      icon: Clock,
      color: 'text-purple-400',
      bgColor: 'bg-purple-500/20'
    }
  ];

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="font-unbounded text-2xl sm:text-3xl font-bold text-white" data-testid="dashboard-title">
              Welcome back, {user?.artist_name || user?.name}
            </h1>
            <p className="text-gray-400 mt-1">
              Here's what's happening with your music
            </p>
          </div>
          <Link to="/upload">
            <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white" data-testid="dashboard-upload-btn">
              <Music className="w-4 h-4 mr-2" />
              New Release
            </Button>
          </Link>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : (
          <>
            {canManageLabelBranding && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3 }}
                className="mb-8 p-6 rounded-lg bg-surface border border-white/10"
                data-testid="label-branding-card"
              >
                <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-6">
                  <div className="max-w-2xl">
                    <div className="flex items-center gap-3 mb-3">
                      <div className="w-10 h-10 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
                        <Building2 className="w-5 h-5 text-[#0070f3]" />
                      </div>
                      <div>
                        <h2 className="font-unbounded text-xl text-white">Label Branding</h2>
                        <p className="text-sm text-gray-400">Choose the record label name shown across your releases.</p>
                      </div>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                      <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Current Label</p>
                      <p className="text-xl text-white font-semibold">{user?.label_name || 'No label name set yet'}</p>
                      <p className="text-sm text-gray-400 mt-2">
                        Your releases will show "Provided to YouTube by {user?.label_name || '[Your Label Name]'}"
                      </p>
                    </div>
                  </div>

                  <form onSubmit={handleSaveLabelName} className="w-full lg:max-w-md space-y-3">
                    <div>
                      <Label htmlFor="dashboard-label-name" className="text-gray-300">Record Label Name</Label>
                      <Input
                        id="dashboard-label-name"
                        value={labelName}
                        onChange={(e) => setLabelName(e.target.value)}
                        placeholder="Enter your label name"
                        className="mt-1 bg-surface-elevated border-white/10 text-white"
                        data-testid="dashboard-label-name"
                      />
                    </div>
                    <Button
                      type="submit"
                      disabled={labelSaving || !labelName.trim() || labelName.trim() === (user?.label_name || '').trim()}
                      className="bg-[#0070f3] hover:bg-[#328bf6] text-white"
                      data-testid="dashboard-save-label-name"
                    >
                      {labelSaving ? (
                        <>
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                          Saving...
                        </>
                      ) : (
                        'Save Label Name'
                      )}
                    </Button>
                    {labelFeedback && (
                      <p className={`text-sm flex items-center gap-2 ${labelFeedback.includes('successfully') ? 'text-emerald-400' : 'text-red-400'}`}>
                        {labelFeedback.includes('successfully') && <CheckCircle2 className="w-4 h-4" />}
                        {labelFeedback}
                      </p>
                    )}
                  </form>
                </div>
              </motion.div>
            )}

            {/* Stats Grid */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
              {statCards.map((stat, i) => {
                const Icon = stat.icon;
                return (
                  <motion.div
                    key={i}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, delay: i * 0.05 }}
                    className="p-6 rounded-lg bg-surface border border-white/10"
                    data-testid={`stat-card-${i}`}
                  >
                    <div className="flex items-center justify-between mb-4">
                      <div className={`w-10 h-10 rounded-lg ${stat.bgColor} flex items-center justify-center`}>
                        <Icon className={`w-5 h-5 ${stat.color}`} />
                      </div>
                      <TrendingUp className="w-4 h-4 text-emerald-400" />
                    </div>
                    <p className="text-gray-400 text-sm mb-1">{stat.label}</p>
                    <p className="font-unbounded text-2xl font-bold text-white">{stat.value}</p>
                  </motion.div>
                );
              })}
            </div>

            {/* Main Content Grid */}
            <div className="grid lg:grid-cols-3 gap-6">
              {/* Streaming Chart */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0.2 }}
                className="lg:col-span-2 p-6 rounded-lg bg-surface border border-white/10"
                data-testid="streaming-chart"
              >
                <div className="flex items-center justify-between mb-6">
                  <h2 className="font-unbounded font-semibold text-white">Royalty Activity</h2>
                  <span className="text-xs text-gray-400">Transaction history</span>
                </div>
                
                {(stats?.earnings_data || []).length === 0 ? (
                  <div className="h-64 flex flex-col items-center justify-center">
                    <div className="w-16 h-16 rounded-full bg-[#0070f3]/10 flex items-center justify-center mb-4">
                      <BarChart3 className="w-8 h-8 text-[#0070f3]/50" />
                    </div>
                    <p className="text-gray-400 text-center mb-2">No royalties reported yet</p>
                    <p className="text-gray-500 text-sm text-center max-w-xs">
                      Royalty activity will appear here after statements are imported into your account.
                    </p>
                  </div>
                ) : (
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={stats?.earnings_data || []}>
                        <defs>
                          <linearGradient id="earningsGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#0070f3" stopOpacity={0.3}/>
                            <stop offset="95%" stopColor="#0070f3" stopOpacity={0}/>
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#222" vertical={false} />
                        <XAxis
                          dataKey="label"
                          stroke="#555"
                          fontSize={11}
                          tickLine={false}
                          axisLine={{ stroke: '#333' }}
                        />
                        <YAxis
                          stroke="#555"
                          fontSize={11}
                          tickLine={false}
                          axisLine={false}
                          tickFormatter={(value) => `$${value}`}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#1a1d24',
                            border: '1px solid rgba(255,255,255,0.1)',
                            borderRadius: '8px',
                            boxShadow: '0 4px 20px rgba(0,0,0,0.5)'
                          }}
                          labelStyle={{ color: '#fff', fontWeight: 600, marginBottom: 4 }}
                          itemStyle={{ color: '#0070f3' }}
                          formatter={(value) => [`$${Number(value || 0).toFixed(2)}`, 'Earnings']}
                        />
                        <Area
                          type="monotone"
                          dataKey="earnings"
                          stroke="#0070f3"
                          strokeWidth={2}
                          fill="url(#earningsGradient)"
                          dot={{ fill: '#0070f3', strokeWidth: 0, r: 3 }}
                          activeDot={{ r: 6, fill: '#0070f3', stroke: '#fff', strokeWidth: 2 }}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </motion.div>

              {/* Wallet Summary */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0.3 }}
                className="p-6 rounded-lg bg-surface border border-white/10"
                data-testid="wallet-summary"
              >
                <h2 className="font-unbounded font-semibold text-white mb-6">Wallet</h2>
                
                <div className="text-center py-6 border border-white/10 rounded-lg bg-surface-elevated mb-6">
                  <p className="text-gray-400 text-sm mb-1">Available Balance</p>
                  <p className="font-unbounded text-3xl font-bold text-white">
                    ${(stats?.wallet_balance || 0).toFixed(2)}
                  </p>
                </div>

                <div className="space-y-4">
                  <Link to="/bank">
                    <Button 
                      variant="outline" 
                      className="w-full border-white/10 text-white hover:bg-white/5"
                      data-testid="view-bank-btn"
                    >
                      View Bank
                      <ArrowUpRight className="w-4 h-4 ml-2" />
                    </Button>
                  </Link>
                </div>

                <div className="mt-6 pt-6 border-t border-white/10">
                  <p className="text-xs text-gray-500 mb-2">Quick Stats</p>
                  <div className="space-y-2">
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-400">Approved Releases</span>
                      <span className="text-white">{stats?.approved_releases || 0}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-400">Pending Review</span>
                      <span className="text-amber-400">{stats?.pending_releases || 0}</span>
                    </div>
                  </div>
                </div>
              </motion.div>
            </div>

            {/* Quick Actions */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: 0.4 }}
              className="mt-6 p-6 rounded-lg bg-surface border border-white/10"
              data-testid="quick-actions"
            >
              <h2 className="font-unbounded font-semibold text-white mb-4">Quick Actions</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <Link to="/upload">
                  <Button variant="outline" className="w-full border-white/10 text-white hover:bg-white/5 justify-start">
                    <Music className="w-4 h-4 mr-2 text-[#0070f3]" />
                    New Release
                  </Button>
                </Link>
                <Link to="/music">
                  <Button variant="outline" className="w-full border-white/10 text-white hover:bg-white/5 justify-start">
                    <Disc className="w-4 h-4 mr-2 text-[#0070f3]" />
                    My Music
                  </Button>
                </Link>
                <Link to="/tools">
                  <Button variant="outline" className="w-full border-white/10 text-white hover:bg-white/5 justify-start">
                    <TrendingUp className="w-4 h-4 mr-2 text-[#0070f3]" />
                    Tools
                  </Button>
                </Link>
                <Link to="/support">
                  <Button variant="outline" className="w-full border-white/10 text-white hover:bg-white/5 justify-start">
                    <Clock className="w-4 h-4 mr-2 text-[#0070f3]" />
                    Support
                  </Button>
                </Link>
              </div>
            </motion.div>
          </>
        )}
      </div>
    </Layout>
  );
}
