import {createContext,useContext,useEffect,useState} from 'react';
import {api} from './api';
const Context=createContext(null);
export function FFMAuth({children}) {
 const [accountUser,setAccountUser]=useState(null),[loading,setLoading]=useState(true),[config,setConfig]=useState({}),[workspaces,setWorkspaces]=useState([]),[workspace,setWorkspace]=useState(null);
 const loadWorkspaces=async actor=>{const {data}=await api.get('/workspaces');setWorkspaces(data.items);let saved='';try{saved=localStorage.getItem('ffm-workspace-'+actor.id)||'';}catch{}const chosen=data.items.find(v=>v.id===saved)||data.items.find(v=>v.id===actor.id);setWorkspace(chosen);if(chosen)api.defaults.headers.common['X-FFM-Workspace']=chosen.id;return data;};
 const refreshWorkspaces=()=>accountUser?loadWorkspaces(accountUser):Promise.resolve();
 const refresh=async()=>{try{const {data}=await api.get('/auth/me');setAccountUser(data);await loadWorkspaces(data);return data;}catch{setAccountUser(null);setWorkspace(null);delete api.defaults.headers.common['X-FFM-Workspace'];return null;}finally{setLoading(false);}};
 const setUser=data=>{setAccountUser(data);setLoading(true);loadWorkspaces(data).catch(()=>{setWorkspace(null);delete api.defaults.headers.common['X-FFM-Workspace'];}).finally(()=>setLoading(false));};
 useEffect(()=>{refresh();api.get('/config').then(r=>setConfig(r.data)).catch(()=>{});},[]);
 const switchWorkspace=id=>{if(!workspaces.some(v=>v.id===id))return;try{localStorage.setItem('ffm-workspace-'+accountUser.id,id);}catch{}window.location.assign('/dashboard');};
 const logout=async()=>{await api.post('/auth/logout');setAccountUser(null);setWorkspace(null);delete api.defaults.headers.common['X-FFM-Workspace'];};
 const user=accountUser?{...accountUser,...(workspace?{name:workspace.name,plan:workspace.plan,plan_name:workspace.plan_name}:{}),workspace_role:workspace?.role||'owner'}:null;
 const canUseArtists=['marketer','pro_marketer','enterprise'].includes(accountUser?.plan);
 return <Context.Provider value={{user,accountUser,canUseArtists,loading,setUser,refresh,logout,config,workspaces,workspace,switchWorkspace,refreshWorkspaces}}>{children}</Context.Provider>;
}
export const useAuth=()=>useContext(Context);
