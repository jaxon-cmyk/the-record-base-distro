export type User = {
  id?: string;
  _id?: string;
  name?: string;
  email?: string;
  artist_name?: string;
  label_name?: string;
  plan?: string;
};

export type Track = {
  id?: string;
  title: string;
  track_number?: number;
  isrc?: string;
  audio_url?: string;
  audio_path?: string;
};

export type Release = {
  id: string;
  title: string;
  artist?: string;
  primary_artists?: string[];
  artwork_url?: string;
  artwork_path?: string;
  release_date?: string;
  status?: string;
  moderation_status?: string;
  store_rejection_reason?: string;
  upc?: string;
  isrc?: string;
  tracks?: Track[];
  pre_save_count?: number;
  pre_save_signup_count?: number;
  streams?: number;
  revenue?: number;
};

export type Award = {
  id: string;
  name?: string;
  award_name?: string;
  title?: string;
  release_title?: string;
  image_url?: string;
  status?: string;
  display_publicly?: boolean;
};

export type EarningsSummary = {
  available_balance?: number;
  lifetime_earnings?: number;
  pending_balance?: number;
  payout_status?: string;
  tax_status?: string;
};

export type Ticket = {
  id: string;
  subject?: string;
  status?: string;
  category?: string;
  updated_at?: string;
};

export type NotificationItem = {
  id: string;
  title: string;
  body?: string;
  read?: boolean;
  created_at?: string;
};
