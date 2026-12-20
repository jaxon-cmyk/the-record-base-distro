export TRB_LINKS_API_KEY='YOUR_SECRET_KEY'

curl -X GET 'https://ffm.therecordbase.com/api/ffm/v1/links?limit=50&offset=0' \
  -H "Authorization: Bearer $TRB_LINKS_API_KEY"

curl -X POST 'https://ffm.therecordbase.com/api/ffm/v1/folders' \
  -H "Authorization: Bearer $TRB_LINKS_API_KEY" \
  -H 'Idempotency-Key: create-example-artist-001' \
  -H 'Content-Type: application/json' \
  -d '{
  "name": "Example Artist"
}'

curl -X GET 'https://ffm.therecordbase.com/api/ffm/v1/folders?limit=50&offset=0' \
  -H "Authorization: Bearer $TRB_LINKS_API_KEY"

curl -X POST 'https://ffm.therecordbase.com/api/ffm/v1/links' \
  -H "Authorization: Bearer $TRB_LINKS_API_KEY" \
  -H 'X-FFM-Workspace: YOUR_FOLDER_ID' \
  -H 'Idempotency-Key: create-next-single-001' \
  -H 'Content-Type: application/json' \
  -d '{
  "title": "Next Single",
  "artist_name": "Example Artist",
  "release_date": "2030-01-01",
  "slug": "example-artist-next-single",
  "upc": "",
  "artwork_url": "",
  "description": "Be first to hear the next release.",
  "platform_links": {},
  "rights_confirmed": true,
  "active": false
}'

curl -X PUT 'https://ffm.therecordbase.com/api/ffm/v1/links/YOUR_LINK_ID' \
  -H "Authorization: Bearer $TRB_LINKS_API_KEY" \
  -H 'X-FFM-Workspace: YOUR_FOLDER_ID' \
  -H 'Content-Type: application/json' \
  -d '{
  "title": "Next Single",
  "artist_name": "Example Artist",
  "release_date": "2030-01-01",
  "slug": "example-artist-next-single",
  "upc": "",
  "artwork_url": "",
  "description": "Be first to hear the next release.",
  "platform_links": {},
  "rights_confirmed": true,
  "active": true
}'

curl -X PUT 'https://ffm.therecordbase.com/api/ffm/v1/bio' \
  -H "Authorization: Bearer $TRB_LINKS_API_KEY" \
  -H 'X-FFM-Workspace: YOUR_FOLDER_ID' \
  -H 'Content-Type: application/json' \
  -d '{
  "artist_name": "Example Artist",
  "slug": "example-artist",
  "bio": "New music and the latest updates.",
  "active": false,
  "links": [
    {
      "id": "website",
      "type": "custom",
      "title": "Artist website",
      "url": "https://example.com",
      "active": true
    }
  ]
}'

curl -X GET 'https://ffm.therecordbase.com/api/ffm/v1/analytics?days=28' \
  -H "Authorization: Bearer $TRB_LINKS_API_KEY" \
  -H 'X-FFM-Workspace: YOUR_FOLDER_ID'