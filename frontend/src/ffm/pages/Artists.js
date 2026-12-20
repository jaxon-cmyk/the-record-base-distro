import {useEffect,useMemo,useState} from 'react';
import {Link} from 'react-router-dom';
import {ArrowRight,ArrowUpRight,ImageUp,Link2,Loader2,Music2,Plus,Search,Settings2,Users} from 'lucide-react';
import {Dialog,DialogContent,DialogDescription,DialogTitle} from '../../components/ui/dialog';
import {Layout} from '../components/FFMLayout';
import {useAuth} from '../FFMAuth';
import {api} from '../api';
import {errorText} from '../linkTools';
import {toast} from '../../components/ui/sonner';
import '../artists.css';

function ArtistImage({name,url}) {
 const [failed,setFailed]=useState(false);
 useEffect(()=>setFailed(false),[url]);
 return <span className="ffm-roster-avatar">{url&&!failed?<img src={url} alt="" onError={()=>setFailed(true)}/>:<span>{name?.slice(0,1).toUpperCase()||<Music2 size={26}/>}</span>}</span>;
}
function ArtistForm({artist,close,onSaved}) {
 const {accountUser}=useAuth();
 const [name,setName]=useState(artist?.name||''),[image,setImage]=useState(artist?.image_url||''),[busy,setBusy]=useState(''),[error,setError]=useState('');
 const submit=async event=>{
  event.preventDefault();if(busy)return;setBusy('save');setError('');
  try {
   const payload={name:name.trim(),image_url:image.trim()};
   if(artist)await api.patch('/business/folders/'+artist.id,payload);
   else await api.post('/business/folders',payload);
   await onSaved();toast.success(artist?'Artist profile updated':'Artist workspace created');close();
  }catch(e){setError(errorText(e));}finally{setBusy('');}
 };
 const upload=async event=>{
  const file=event.target.files?.[0];if(!file)return;event.target.value='';setBusy('upload');setError('');
  try{const body=new FormData();body.append('file',file);const {data}=await api.post('/bio-links/me/upload-image',body,{headers:{'X-FFM-Workspace':accountUser.id}});setImage(data.url);}
  catch(e){setError(errorText(e));}finally{setBusy('');}
 };
 return <Dialog open onOpenChange={open=>{if(!open&&!busy)close();}}><DialogContent className="ffm-artist-dialog" onInteractOutside={e=>busy&&e.preventDefault()} onEscapeKeyDown={e=>busy&&e.preventDefault()}><DialogTitle>{artist?'Artist profile':'Add an artist'}</DialogTitle><DialogDescription>{artist?'Update how this artist appears in your roster.':'Give this artist their own links, bio page, audience and insights.'}</DialogDescription><form onSubmit={submit}><div className="ffm-artist-photo-editor"><ArtistImage name={name} url={image}/><label className="ffm-button secondary small"><ImageUp size={16}/>{busy==='upload'?'Uploading…':'Upload photo'}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={Boolean(busy)} onChange={upload}/></label></div><label>Artist name<input autoFocus required minLength={2} maxLength={100} value={name} onChange={e=>setName(e.target.value)} placeholder="Artist or project name" disabled={Boolean(busy)}/></label><label>Photo URL <span>(optional)</span><input maxLength={2000} value={image} onChange={e=>setImage(e.target.value)} placeholder="https://…" disabled={Boolean(busy)}/></label><p>The roster photo and name are workspace settings. Edit the public bio and release credits inside the artist’s workspace.</p>{error&&<p className="ffm-error" role="alert">{error}</p>}<div className="ffm-artist-form-actions"><button type="button" className="ffm-button secondary small" disabled={Boolean(busy)} onClick={close}>Cancel</button><button className="ffm-button small" disabled={Boolean(busy)||name.trim().length<2}>{busy?<Loader2 size={16} className="animate-spin"/>:<Plus size={16}/>} {artist?'Save profile':'Create workspace'}</button></div></form></DialogContent></Dialog>;
}
export default function Artists(){
 const {workspace,refreshWorkspaces,switchWorkspace}=useAuth();
 const [data,setData]=useState(null),[error,setError]=useState(''),[search,setSearch]=useState(''),[sort,setSort]=useState('name'),[editing,setEditing]=useState(null);
 const load=async()=>{const {data:result}=await api.get('/artists');setData(result);setError('');};
 useEffect(()=>{let alive=true;api.get('/artists').then(({data:result})=>{if(alive)setData(result);}).catch(e=>alive&&setError(errorText(e)));return()=>{alive=false;};},[]);
 const items=useMemo(()=>{
  const query=search.trim().toLowerCase();
  return (data?.items||[]).filter(item=>(item.name+' '+item.account_name).toLowerCase().includes(query)).sort((a,b)=>sort==='name'?a.name.localeCompare(b.name):b[sort]-a[sort]||a.name.localeCompare(b.name));
 },[data,search,sort]);
 const artistCount=data?.items.filter(v=>v.kind==='folder').length||0;
 return <Layout><main className="ffm-work-page ffm-artists-page"><header className="ffm-page-heading"><div><span className="ffm-eyebrow">YOUR ROSTER. ROOM TO CREATE.</span><h1>Artists</h1><p>One home for your roster. A dedicated workspace for every artist.</p></div><div className="ffm-roster-heading-actions"><Link className="ffm-button secondary small" to="/business"><Users size={16}/> Team access</Link>{data?.limits.business?<button className="ffm-button small" onClick={()=>setEditing({create:true})}><Plus size={17}/> Add artist</button>:<Link className="ffm-button small" to="/pricing?audience=business"><Plus size={17}/> Add artists</Link>}</div></header>
 {error&&<div className="ffm-error" role="alert">{error} <button onClick={()=>load().catch(e=>setError(errorText(e)))}>Try again</button></div>}
 {!data&&!error?<div className="ffm-roster-loading" role="status"><Loader2 className="animate-spin"/> Loading your artists…</div>:data&&<>
 <section className="ffm-roster-intro"><span className="ffm-roster-intro-icon"><Music2 size={25}/></span><div><h2>{artistCount?`${artistCount} artist workspace${artistCount===1?'':'s'}, all in one place.`:'Make room for your next artist.'}</h2><p>Enter a workspace to manage its links, artist bio, fan signups and performance. Your personal workspace is always available.</p></div></section>
 <section className="ffm-roster-library" aria-label="Artist workspaces"><div className="ffm-roster-toolbar"><label><Search size={18}/><input aria-label="Search artists" placeholder="Search artists or accounts" value={search} onChange={e=>setSearch(e.target.value)}/></label><span>{items.length} workspace{items.length===1?'':'s'}</span><select aria-label="Sort artists" value={sort} onChange={e=>setSort(e.target.value)}><option value="name">Artist name A–Z</option><option value="links">Most links</option><option value="visits">Most page visits</option></select></div>
 <div className="ffm-roster-column-labels" aria-hidden="true"><span>Artist / workspace</span><span>Assets</span><span>Page visits</span><span>Fan signups</span><span>Spotify connections</span><span/></div>
 <div className="ffm-roster-list">{items.map(item=><article key={item.id} className={`ffm-roster-row ${workspace?.id===item.id?'is-current':''}`}><div className="ffm-roster-identity"><ArtistImage name={item.name} url={item.image_url}/><div><button className="ffm-roster-name" onClick={()=>switchWorkspace(item.id)}>{item.name}</button><small>{item.kind==='account'?(item.role==='owner'?'Personal workspace':'Account workspace'):item.account_name+' · Artist workspace'}</small><span className="ffm-roster-badges">{workspace?.id===item.id&&<span>Current workspace</span>}{item.role!=='owner'&&<span>{item.role==='viewer'?'Viewer':'Editor'}</span>}</span></div></div><div className="ffm-roster-assets"><span><Link2 size={15}/><strong>{item.links}</strong> links</span><small>{item.bio_pages} bio page{item.bio_pages===1?'':'s'}</small></div><div className="ffm-roster-metric" role="group" aria-label="Page visits"><small>Page visits</small><strong>{item.visits.toLocaleString()}</strong><span>{item.history_days>0?`Last ${item.history_days} days`:'All time'}</span></div><div className="ffm-roster-metric" role="group" aria-label="Fan signups"><small>Fan signups</small><strong>{item.signups===null?'—':item.signups.toLocaleString()}</strong><span>{item.signups===null?'Permission required':'Across all pages'}</span></div><div className="ffm-roster-metric" role="group" aria-label="Spotify connections"><small>Spotify connections</small><strong>{item.spotify_connections===null?'—':item.spotify_connections.toLocaleString()}</strong><span>{item.spotify_connections===null?'Permission required':'Automatic-save authorizations'}</span></div><div className="ffm-roster-actions"><button className="ffm-button small" onClick={()=>switchWorkspace(item.id)}>Enter <ArrowRight size={15}/></button>{item.kind==='folder'&&item.role==='owner'&&<button className="ffm-roster-settings" aria-label={'Edit '+item.name+' profile'} onClick={()=>setEditing(item)}><Settings2 size={18}/></button>}</div></article>)}</div>
 {!items.length&&<div className="ffm-empty-state"><Search size={28}/><h2>No matching artists</h2><p>Try a different artist or account name.</p><button className="ffm-button secondary small" onClick={()=>setSearch('')}>Clear search</button></div>}
 <footer className="ffm-roster-footer">Page visits include campaign and bio-page views within each workspace’s plan history. Fan signups count subscriptions across pages; the same fan may appear more than once. Spotify connections are authorizations, rather than completed saves.</footer></section>
 {!data.limits.business&&<section className="ffm-roster-upgrade"><div><h2>Working with more than one artist?</h2><p>Marketer, Pro Marketer and Enterprise include unlimited artist workspaces and team permissions.</p></div><Link className="ffm-button secondary small" to="/pricing?audience=business">Explore business plans <ArrowUpRight size={16}/></Link></section>}
 </>}
 {editing&&<ArtistForm artist={editing.create?null:editing} close={()=>setEditing(null)} onSaved={async()=>{try{await refreshWorkspaces();await load();}catch(e){setError(errorText(e));}}}/>}
 </main></Layout>;
}
