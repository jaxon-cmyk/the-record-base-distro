export const SUPPORT_CENTER_URL = 'https://support.therecordbase.com/support';
export const SUPPORT_EMAIL = 'support@therecordbase.com';
export const PRIORITY_SUPPORT_SLACK_URL = 'https://therecordbase.slack.com';
export const FAST_SUPPORT_SLACK_URL = 'https://join.slack.com/t/therecordbasesupport/shared_invite/zt-3zjaejdsh-7lgxC8Wo1nb_dNovnylJUw';

export function buildSupportMailto() {
  return `mailto:${SUPPORT_EMAIL}`;
}
