"""Developer catalog ownership must not inherit mobile artist-name restrictions."""
from types import SimpleNamespace
from unittest.mock import AsyncMock
import pytest
from fastapi import HTTPException
from backend.tests.test_api_contract import server
from backend.tests.test_presave_campaigns import Collection

@pytest.fixture
def api_catalog(monkeypatch):
    user={'_id':'partner-owner','name':'Chisom Worgu','artist_name':'Badu One','role':'artist','plan':'label'}
    rows=[{'id':'pilot','user_id':'partner-owner','title':'UGBU BU OGEM','primary_artists':['Sis. Pat'],'status':'pending'},
          {'id':'draft','user_id':'partner-owner','title':'Next release','primary_artists':['Another Artist'],'status':'draft'},
          {'id':'foreign','user_id':'another-partner','title':'Private release','primary_artists':['Sis. Pat'],'status':'pending'},
          {'id':'hidden','user_id':'partner-owner','primary_artists':['Sis. Pat'],'status':'pending','catalog_hidden':True}]
    monkeypatch.setattr(server,'db',SimpleNamespace(releases=Collection(rows)))
    auth=AsyncMock(return_value=(user,{'mode':'live'}));monkeypatch.setattr(server,'set_developer_api_user',auth)
    monkeypatch.setattr(server,'attach_pre_save_counts',AsyncMock(side_effect=lambda items:items))
    monkeypatch.setattr(server,'serialize_release',lambda item:dict(item))
    return user,auth

@pytest.mark.asyncio
async def test_partner_can_read_submitted_release_for_other_artist(api_catalog):
    _,auth=api_catalog;request=SimpleNamespace()
    result=await server.developer_v1_get_release('pilot',request)
    assert result['release']['status']=='pending'
    assert result['release']['primary_artists']==['Sis. Pat']
    auth.assert_awaited_once_with(request,['releases:read'])

@pytest.mark.asyncio
async def test_partner_list_includes_all_owned_artists(api_catalog):
    result=await server.developer_v1_get_releases(SimpleNamespace(),status=None,limit=100)
    assert {item['id'] for item in result['items']}=={'pilot','draft'}
    assert result['releases']==result['items'] and result['count']==2

@pytest.mark.asyncio
async def test_partner_list_retains_status_filter(api_catalog):
    result=await server.developer_v1_get_releases(SimpleNamespace(),status='pending',limit=100)
    assert [item['id'] for item in result['items']]==['pilot']

@pytest.mark.asyncio
@pytest.mark.parametrize('release_id',['foreign','hidden','missing'])
async def test_other_accounts_and_hidden_releases_stay_unreadable(api_catalog,release_id):
    with pytest.raises(HTTPException) as exc:await server.developer_v1_get_release(release_id,SimpleNamespace())
    assert exc.value.status_code==404

@pytest.mark.asyncio
async def test_test_key_reads_only_sandbox(api_catalog,monkeypatch):
    user,_=api_catalog
    monkeypatch.setattr(server,'set_developer_api_user',AsyncMock(return_value=(user,{'mode':'test'})))
    sandbox=AsyncMock(return_value={'id':'pilot','sandbox':True});monkeypatch.setattr(server,'developer_sandbox_release',sandbox)
    result=await server.developer_v1_get_release('pilot',SimpleNamespace())
    assert result['sandbox'] is True
    sandbox.assert_awaited_once_with(user,'pilot')

@pytest.mark.asyncio
async def test_mobile_artist_filter_is_unchanged(api_catalog):
    user,_=api_catalog
    assert '$and' in server.get_mobile_release_scope_query(user)
    result=await server.developer_v1_get_releases(SimpleNamespace(),status=None,limit=100)
    assert result['count']==2

@pytest.mark.asyncio
async def test_analytics_read_uses_owned_catalog_without_artist_name_filter(api_catalog):
    _,auth=api_catalog;request=SimpleNamespace()
    result=await server.developer_v1_release_analytics('pilot',request)
    assert result['release_id']=='pilot' and result['streams']==0
    auth.assert_awaited_once_with(request,['analytics:read'])

@pytest.mark.asyncio
async def test_analytics_does_not_expose_other_account(api_catalog):
    with pytest.raises(HTTPException) as exc:await server.developer_v1_release_analytics('foreign',SimpleNamespace())
    assert exc.value.status_code==404
