# TRB Links artist workspace — 2026-10-16

Inspected the signed-in Feature.fm account: dashboard, smartlink library, existing With Your Love editor (Configure, Settings, Appearance, Sharing), insights and Audience. Left Feature.fm without saving changes. Adapted the workflow to TRB's independent sage/forest branding.

## Delivered scope

Only ffm.therecordbase.com: artist sidebar and overview, searchable/sortable list/grid library, pre-save/released/draft/archive filters, duplicate-as-draft and reversible archiving, tabbed editor, live preview, service ordering/visibility/button text, card/compact layouts, palettes/background/button shapes, social profiles and Open Graph previews. Insights includes date/campaign filters, daily traffic, service/referral/UTM breakdowns and daily-visitor campaign CTR. Audience retains plan-capped contact access, with search/source/service filters and existing CSV export.

No main server.py, main frontend bundle, billing logic, pricing or provider credentials deployed. Existing campaigns keep their addresses. Provider discovery, four-store stop condition, service plans, rights confirmation and Spotify identity consent locks remain enforced. This does not implement Feature.fm's Future Save, custom domains, teams, retargeting or automatic library actions for additional music providers.

## Validation

- 112 tests passed across test_ffm_workspace.py, test_ffm_site.py and test_presave_campaigns.py. Includes settings validation, archive/publish exclusion, duplicate isolation and analytics ownership/history caps.
- Separate CRACO FFM build compiled successfully. DISABLE_ESLINT_PLUGIN=true is build validation, not lint success.
- Deployed backend modules compiled in production virtualenv. systemd therecordbase-backend active. Main homepage and FFM config returned successful responses.
- Production main server.py SHA256 remained 951aececa90721d25837880769b1593469a686bcac9274614011240e535bdf36.
- Served JS main.6a327c51.js and CSS main.5e289f79.css.
- Signed-in live browser: overview, library, editor, persisted Midnight/pill appearance after reload, duplicate with new slug, archiving both QA drafts, insights and audience. No browser console errors in final checked tab.
- Chrome responsive viewport 390x844: navigation and audience usable, document scroll width382 <= viewport390. Override reset.
- Two internal campaigns named Workspace verification were created as unpublished drafts and archived after testing: 9a9394d5-5a95-4f24-93d0-1325dce2fce5 and 5cf300ed-4a32-43b4-9bf0-172ca21741c6. Neither was published; no fan mail or provider library actions were triggered.
- Native empty date entry could not be automated through the browser tool; save/reload verification used the released-link flow with its preset current date. No claim of live email delivery or full provider OAuth retesting.

## Rollback

/home/ubuntu/trb-rollbacks/ffm-workspace-20261016 retains original ffm_site.py, ffm_presaves.py, ffm-source and original build. Main runtime module untouched. FFM root remains /home/ubuntu/trb-ffm/frontend/build.

Screenshots: editor-live.jpg, overview-live.jpg, audience-mobile.jpg.
