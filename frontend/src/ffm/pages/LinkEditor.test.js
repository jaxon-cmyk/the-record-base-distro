import React, {act} from 'react';
import {createRoot} from 'react-dom/client';
import LinkEditor from './LinkEditor';
import {api,bioLinksAPI} from '../api';
import {toast} from '../../components/ui/sonner';

jest.mock('react-router-dom',()=>({Link:({to,children,...props})=><a href={to} {...props}>{children}</a>,useLocation:()=>({search:''}),useNavigate:()=>jest.fn(),useParams:()=>({campaignId:'song'})}));
jest.mock('../components/FFMLayout',()=>({Layout:({children})=>children}));
jest.mock('../FFMAuth',()=>({useAuth:()=>({user:{plan:'enterprise',email_verified:true},workspace:{role:'owner'}})}));
jest.mock('../api',()=>({api:{get:jest.fn(),put:jest.fn(),post:jest.fn()},bioLinksAPI:{uploadImage:jest.fn()}}));
jest.mock('../../components/ui/sonner',()=>({toast:{success:jest.fn()}}));

const song={id:'song',title:'PRESCENCE',artist_name:'Jaxon West',release_date:'2026-11-02',slug:'prescence',rights_confirmed:true,active:true};
const image='/uploads/bio-links/ffm/cover.png';
let host,root;
beforeEach(async()=>{
  global.IS_REACT_ACT_ENVIRONMENT=true;
  jest.clearAllMocks();
  api.get.mockResolvedValue({data:song});
  api.put.mockImplementation(async(_url,payload)=>({data:{...song,...payload}}));
  bioLinksAPI.uploadImage.mockResolvedValue({data:{image_url:image,filename:'cover.png'}});
  host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);
  await act(async()=>root.render(<LinkEditor/>));
});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();});
const click=async text=>{await act(async()=>[...host.querySelectorAll('button')].find(node=>node.textContent.trim()===text).click());};
const upload=async input=>{await act(async()=>{Object.defineProperty(input,'files',{configurable:true,value:[new File(['image'],'cover.png',{type:'image/png'})]});input.dispatchEvent(new Event('change',{bubbles:true}));});};

test('uploaded cover appears in the editor and preview and is included when saved',async()=>{
  await upload(host.querySelector('[aria-label="Upload campaign artwork"]'));
  expect(host.querySelector('img[alt="Cover artwork"]').getAttribute('src')).toBe(image);
  expect(host.querySelector('img[alt="Campaign cover preview"]').getAttribute('src')).toBe(image);
  await click('Save & publish');
  expect(api.put).toHaveBeenCalledWith('/pre-save-campaigns/song',expect.objectContaining({artwork_url:image}));
  expect(host.textContent).toContain('All changes saved');
});

test('background uploads use the image_url response field too',async()=>{
  await click('Appearance');
  const mode=[...host.querySelectorAll('select')].find(node=>[...node.options].some(option=>option.value==='image'));
  await act(async()=>{mode.value='image';mode.dispatchEvent(new Event('change',{bubbles:true}));});
  await upload(host.querySelector('input[type="file"]'));
  await click('Save & publish');
  expect(api.put).toHaveBeenCalledWith('/pre-save-campaigns/song',expect.objectContaining({page_settings:expect.objectContaining({background_image_url:image})}));
});

test('an incomplete upload response does not erase an existing cover or report success',async()=>{
  api.get.mockResolvedValue({data:{...song,artwork_url:image}});
  await act(async()=>{root.unmount();root=createRoot(host);root.render(<LinkEditor/>);});
  bioLinksAPI.uploadImage.mockResolvedValue({data:{}});
  await upload(host.querySelector('[aria-label="Upload campaign artwork"]'));
  expect(host.querySelector('img[alt="Cover artwork"]').getAttribute('src')).toBe(image);
  expect(toast.success).not.toHaveBeenCalled();
  expect(host.querySelector('[role="alert"]')).not.toBeNull();
});
