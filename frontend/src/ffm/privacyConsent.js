export const PRIVACY_KEY='trb_links_privacy_v1';
export const PRIVACY_EVENT='trb-links-privacy-change';
export const PREFERENCE_LIFETIME=180*24*60*60*1000;
export function readPrivacy(storage,now=Date.now()){
  try {const value=JSON.parse(storage.getItem(PRIVACY_KEY));if(value?.version===1&&Number.isFinite(value.expires_at)&&value.expires_at>now)return {performance:value.performance===true,advertising:false,chosen:true};} catch {}
  return {performance:false,advertising:false,chosen:false};
}
export function savePrivacy(storage,performance,now=Date.now()){
  const value={version:1,performance:performance===true,advertising:false,expires_at:now+PREFERENCE_LIFETIME};
  try {storage.setItem(PRIVACY_KEY,JSON.stringify(value));} catch {}
  return {...value,chosen:true};
}
