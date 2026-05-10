const INTERNAL_ROLES = new Set(['owner', 'admin', 'qc_officer', 'support_agent']);
const SELF_SERVE_PAID_PLANS = new Set(['label', 'manager', 'growth']);
const TEAM_ENABLED_PLANS = new Set(['label', 'manager', 'enterprise']);
const BRANDING_ENABLED_PLANS = new Set(['label', 'partner', 'enterprise']);
const PLAN_SORT_ORDER = ['enterprise', 'label', 'growth', 'manager', 'partner', 'artist'];

export function getPlanSortRank(plan) {
  const normalized = (plan || '').toString().trim().toLowerCase();
  const rank = PLAN_SORT_ORDER.indexOf(normalized);
  return rank === -1 ? PLAN_SORT_ORDER.length : rank;
}

export function getEffectivePlan(user) {
  const value = [user?.active_paid_plan, user?.plan, user?.current_plan, user?.subscription_plan, user?.plan_type]
    .find((plan) => typeof plan === 'string' && plan.trim());
  const plan = (value || '').trim().toLowerCase();
  if (SELF_SERVE_PAID_PLANS.has(plan) && !user?.has_paid_subscription) {
    return 'artist';
  }
  return plan;
}

export function getPlanComplianceRules(user) {
  const plan = getEffectivePlan(user);
  if (plan === 'partner') {
    return {
      royaltySplit: 95,
      priorityUploadQueue: true,
      multiArtistProfiles: false,
      customPlines: false,
    };
  }
  if (plan === 'manager') {
    return {
      royaltySplit: 90,
      priorityUploadQueue: false,
      multiArtistProfiles: true,
      customPlines: false,
    };
  }
  if (plan === 'label') {
    return {
      royaltySplit: 100,
      priorityUploadQueue: false,
      multiArtistProfiles: true,
      customPlines: true,
    };
  }
  return {
    royaltySplit: 90,
    priorityUploadQueue: false,
    multiArtistProfiles: false,
    customPlines: false,
  };
}

export function hasPaidSubscription(user) {
  return Boolean(user?.has_paid_subscription && getEffectivePlan(user) && SELF_SERVE_PAID_PLANS.has(getEffectivePlan(user)));
}

export function hasBrandingAccess(user) {
  const plan = getEffectivePlan(user);
  if (!BRANDING_ENABLED_PLANS.has(plan)) return false;
  if (SELF_SERVE_PAID_PLANS.has(plan)) {
    return hasPaidSubscription(user) && user?.active_paid_plan === plan;
  }
  return true;
}

export function hasTeamAccess(user) {
  const plan = getEffectivePlan(user);
  if (user?.team_id) return true;
  if (['label_owner', 'label_manager'].includes(user?.role)) return true;
  if (!TEAM_ENABLED_PLANS.has(plan)) return false;
  if (plan === 'label') return true;
  if (SELF_SERVE_PAID_PLANS.has(plan)) {
    return hasPaidSubscription(user) && user?.active_paid_plan === plan;
  }
  return Boolean(user?.team_access_enabled || plan === 'enterprise');
}

export function hasArtistRosterAccess(user) {
  if (INTERNAL_ROLES.has(user?.role)) return true;
  if (['label_owner', 'label_manager'].includes(user?.role)) return true;
  const plan = getEffectivePlan(user);
  if (!TEAM_ENABLED_PLANS.has(plan)) return false;
  if (SELF_SERVE_PAID_PLANS.has(plan)) {
    return hasPaidSubscription(user) && user?.active_paid_plan === plan;
  }
  return true;
}

export function hasVideoDistributionAccess(user) {
  if (INTERNAL_ROLES.has(user?.role)) return true;
  return Boolean(user?.role) && user.role !== 'viewer';
}

export function hasPodcastingAccess(user) {
  if (INTERNAL_ROLES.has(user?.role)) return true;
  if (!user?.podcasting_addon_active) return false;
  const status = (user?.podcasting_addon_status || '').toString().trim().toLowerCase();
  return ['active', 'trialing', 'canceling'].includes(status);
}

export function hasEnterprisePortalAccess(user) {
  if (INTERNAL_ROLES.has(user?.role)) return true;
  if (['label_owner', 'label_manager'].includes(user?.role) && user?.team_id) return true;
  const plan = getEffectivePlan(user);
  if (plan === 'enterprise') return true;
  const explicitEnterprise = ['plan', 'active_paid_plan', 'current_plan', 'subscription_plan', 'plan_type']
    .some((field) => String(user?.[field] || '').trim().toLowerCase() === 'enterprise');
  return explicitEnterprise || Boolean(user?.enterprise_portal_enabled || user?.enterprise_access_enabled || user?.enterprise_partner);
}

export function hasFreeArtistWebsiteAccess(user) {
  if (INTERNAL_ROLES.has(user?.role)) return true;
  if (['label_owner', 'label_manager'].includes(user?.role) && user?.team_id) return true;
  const plan = getEffectivePlan(user);
  if (plan === 'label' || plan === 'enterprise') return true;
  const explicitEnterprise = ['plan', 'active_paid_plan', 'current_plan', 'subscription_plan', 'plan_type']
    .some((field) => String(user?.[field] || '').trim().toLowerCase() === 'enterprise');
  if (explicitEnterprise) return true;
  return Boolean(user?.enterprise_portal_enabled || user?.enterprise_access_enabled || user?.enterprise_partner);
}

export function hasArtistWebsiteAccess(user) {
  if (hasFreeArtistWebsiteAccess(user)) return true;
  const plan = getEffectivePlan(user);
  return plan === 'artist' || user?.role === 'artist';
}
