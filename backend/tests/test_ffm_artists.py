"""Artist roster visibility, summary history and profile ownership regressions."""
from types import SimpleNamespace
from unittest.mock import AsyncMock
from datetime import timedelta
import pytest
from pydantic import ValidationError
from fastapi import HTTPException
from backend import ffm_site as F, ffm_business as B
from backend.tests.test_ffm_business import business, request, DBCollection
from backend.tests.test_presave_campaigns import matches

class SummaryCollection(DBCollection):
    def __init__(self,docs=()):
        super().__init__(docs);self.pipelines=[]
    def aggregate(self,pipeline,**kwargs):
        self.pipelines.append(pipeline)
        query=pipeline[0]['$match'];field=pipeline[1]['$group']['_id'][1:];counts={}
        def match(row,query):
            for key,value in query.items():
                if key=='$or':
                    if not any(match(row,branch) for branch in value):return False
                elif isinstance(value,dict) and '$gte' in value:
                    if row.get(key,'')<value['$gte']:return False
                elif not matches(row,{key:value}):return False
            return True
        for row in self.docs:
            if match(row,query):counts[row[field]]=counts.get(row[field],0)+1
        return SimpleNamespace(to_list=AsyncMock(return_value=[{'_id':key,'count':count} for key,count in counts.items()]))

@pytest.fixture
def roster(business):
    db,owner,actor,grant=business
    actor['admin_plan_override']={'plan':'marketer'}
    db.ffm_presave_campaigns=DBCollection([{'id':'a','owner_key':'folder_a'},{'id':'b','owner_key':'folder_b'},{'id':'root','owner_key':'owner'},{'id':'old','owner_key':'folder_a','archived':True}])
    db.ffm_bio_links=DBCollection([{'id':'bio_a','owner_key':'folder_a','image_url':'https://example.com/artist.jpg'},{'id':'bio_b','owner_key':'folder_b'}])
    db.ffm_campaign_events=SummaryCollection([{'campaign_id':'a','owner_key':'folder_a','event':'visit','created_at':F.now().isoformat()},{'campaign_id':'b','owner_key':'folder_b','event':'visit','created_at':F.now().isoformat()},{'campaign_id':'a','owner_key':'folder_a','event':'click','created_at':F.now().isoformat()}])
    db.ffm_bio_link_events=SummaryCollection([{'bio_link_id':'bio_a','event':'visit','created_at':F.now().isoformat()}])
    db.ffm_presave_campaign_signups=SummaryCollection([{'campaign_id':'a','email':'fan@example.com','refresh_token_encrypted':'private'},{'campaign_id':'b','email':'other@example.com'}])
    db.ffm_bio_link_signups=SummaryCollection([{'bio_link_id':'bio_a','email':'fan@example.com'}])
    return db,owner,actor,grant

@pytest.mark.asyncio
async def test_roster_only_summarizes_authorized_workspaces(roster):
    db,*_=roster
    result=await B.artists(request())
    assert {v['id'] for v in result['items']}=={'collaborator','folder_a'}
    artist=next(v for v in result['items'] if v['id']=='folder_a')
    assert artist['links']==1 and artist['bio_pages']==1 and artist['visits']==2
    assert artist['image_url']=='https://example.com/artist.jpg'
    assert artist['signups'] is None and artist['spotify_connections'] is None
    assert not db.ffm_presave_campaign_signups.pipelines
    assert not db.ffm_bio_link_signups.pipelines
    assert 'fan@example.com' not in str(result) and 'private' not in str(result)

@pytest.mark.asyncio
async def test_authorized_counts_and_personal_data_stay_separate(roster,monkeypatch):
    db,owner,_,_=roster;monkeypatch.setattr(F,'current_user',AsyncMock(return_value=owner))
    result=await B.artists(request());rows={v['id']:v for v in result['items']}
    assert rows['folder_a']['signups']==2 and rows['folder_a']['spotify_connections']==1
    assert rows['folder_b']['signups']==1 and rows['folder_b']['visits']==1
    assert rows['owner']['links']==1 and rows['owner']['visits']==0
    assert rows['folder_a']['history_days']==-1
    assert 'fan@example.com' not in str(result) and 'refresh_token_encrypted' not in str(result)

@pytest.mark.asyncio
async def test_roster_applies_each_owners_current_history(roster,monkeypatch):
    db,owner,actor,grant=roster
    db.ffm_presave_campaigns.docs.append({'id':'self','owner_key':'collaborator'})
    db.ffm_campaign_events.docs.extend([{'campaign_id':'self','owner_key':'collaborator','event':'visit','created_at':(F.now()-timedelta(days=29)).isoformat()},{'campaign_id':'self','owner_key':'collaborator','event':'visit','created_at':F.now().isoformat()}])
    result=await B.artists(request());rows={v['id']:v for v in result['items']}
    assert rows['collaborator']['visits']==2 and rows['collaborator']['history_days']==-1
    assert rows['folder_a']['history_days']==-1

@pytest.mark.asyncio
async def test_revoked_or_downgraded_roster_does_not_leak_summaries(roster):
    db,owner,actor,grant=roster
    db.ffm_team_members.docs[0]['active']=False
    assert [v['id'] for v in (await B.artists(request()))['items']]==['collaborator']
    db.ffm_team_members.docs[0]['active']=True;db.ffm_users.docs[0]['admin_plan_override']={'plan':'basic'}
    assert [v['id'] for v in (await B.artists(request()))['items']]==['collaborator']

@pytest.mark.asyncio
async def test_over_capacity_grants_are_not_exposed(roster):
    db,*_=roster
    db.ffm_team_members.docs.extend([{'owner_id':'owner','user_id':str(i),'active':True,'scope':'account'} for i in range(4)])
    assert [v['id'] for v in (await B.artists(request()))['items']]==['collaborator']

@pytest.mark.asyncio
async def test_folder_capacity_checked_without_hiding_valid_account(roster):
    db,*_=roster
    db.ffm_team_members.docs.extend([{'owner_id':'owner','user_id':str(i),'active':True,'scope':'folders','folder_ids':['folder_a']} for i in range(2)])
    assert [v['id'] for v in (await B.artists(request()))['items']]==['collaborator']

@pytest.mark.asyncio
async def test_profile_creation_and_rename_preserve_image(roster,monkeypatch):
    db,owner,_,_=roster;monkeypatch.setattr(F,'current_user',AsyncMock(return_value=owner))
    new=await B.create_folder(B.FolderInput(name=' New Artist ',image_url='https://example.com/photo.png'),request(method='POST'))
    await B.rename_folder(new['id'],B.FolderInput(name='Renamed'),request(method='PATCH'))
    row=await db.ffm_artist_folders.find_one({'id':new['id']})
    assert row['name']=='Renamed' and row['image_url']=='https://example.com/photo.png'
    await B.rename_folder(new['id'],B.FolderInput(name='Renamed',image_url=''),request(method='PATCH'))
    assert (await db.ffm_artist_folders.find_one({'id':new['id']}))['image_url']==''
    assert db.ffm_bio_links.docs[0]['image_url']=='https://example.com/artist.jpg'

@pytest.mark.asyncio
async def test_collaborator_cannot_change_owner_profile(roster):
    with pytest.raises(HTTPException):await B.rename_folder('folder_a',B.FolderInput(name='Hijacked'),request(method='PATCH'))
    assert roster[0].ffm_artist_folders.docs[0]['name']=='Artist A'

@pytest.mark.parametrize('url',['javascript:alert(1)','http://example.com/photo.png','//example.com/photo.png','https://person:password@example.com/photo.png','/uploads/other.png'])
def test_profile_rejects_unsafe_photo_urls(url):
    with pytest.raises(ValidationError):B.FolderInput(name='Artist',image_url=url)

@pytest.mark.parametrize('url',['','https://example.com/photo.png','/uploads/bio-links/ffm/photo.webp'])
def test_profile_accepts_https_and_uploaded_photos(url):
    assert B.FolderInput(name='Artist',image_url=url).image_url==url


@pytest.mark.asyncio
@pytest.mark.parametrize('fields',[{}, {'admin_plan_override':{'plan':'basic'}}, {'admin_plan_override':{'plan':'artist'}}, {'admin_plan_override':{'plan':'pro'}}, {'plan':'marketer','subscription_status':'active','subscription_expires_at':'2000-01-01T00:00:00+00:00'}])
async def test_nonbusiness_and_expired_accounts_cannot_read_artist_roster(roster,fields):
    db,owner,actor,grant=roster
    actor.pop('admin_plan_override',None);actor.update(fields)
    with pytest.raises(HTTPException) as exc:await B.artists(request())
    assert exc.value.status_code==403
    # Existing shared workspace access is independent of the paid roster page.
    assert (await B.context(request()))['id']=='folder_a'

@pytest.mark.asyncio
@pytest.mark.parametrize('plan',list(B.BUSINESS))
async def test_business_plans_can_read_artist_roster(roster,plan):
    db,owner,actor,grant=roster
    actor['admin_plan_override']={'plan':plan}
    assert 'items' in await B.artists(request())
