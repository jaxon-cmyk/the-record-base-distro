const configuredRocketChatUrl = (process.env.REACT_APP_ROCKETCHAT_STAFF_URL || '').trim();
export const ROCKETCHAT_STAFF_CONFIGURED = Boolean(configuredRocketChatUrl);
export const ROCKETCHAT_STAFF_URL = (configuredRocketChatUrl || 'https://chat.therecordbase.com').replace(/\/$/, '');
