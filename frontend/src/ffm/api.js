import axios from 'axios';
export const api = axios.create({baseURL: process.env.REACT_APP_FFM_API_URL || '/api/ffm', withCredentials:true, timeout:30000});
export const bioLinksAPI = {
  getMine:()=>api.get('/bio-links/me'), saveMine:data=>api.put('/bio-links/me',data),
  getAnalytics:()=>api.get('/bio-links/me/analytics'),
  uploadImage:file=>{const body=new FormData();body.append('file',file);return api.post('/bio-links/me/upload-image',body);},
};
export const releasesAPI = {getAll:async()=>{const {data}=await api.get('/catalog');return {data};}};
export const publicAPI = {};
export const hasBioLinksAccess = user=>Boolean(user);
