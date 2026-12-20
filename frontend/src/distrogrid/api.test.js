import {
  distroGridApi,
  previewBulkUpload,
  createBulkUpload,
  uploadBulkArtwork,
  uploadBulkAudio,
  sendBulkReleases,
} from './api';

const originalAdapter = distroGridApi.defaults.adapter;

afterEach(() => {
  distroGridApi.defaults.adapter = originalAdapter;
});

test('bulk upload requests preserve multipart files and rights confirmation', async () => {
  const requests = [];
  distroGridApi.defaults.adapter = async config => {
    requests.push(config);
    return { status: 200, data: {}, headers: {}, config };
  };

  const spreadsheet = new File(['release_title,track_title'], 'import.csv', { type: 'text/csv' });
  const artwork = new File(['art'], 'cover.jpg', { type: 'image/jpeg' });
  const audio = new File(['audio'], 'master.wav', { type: 'audio/wav' });

  await previewBulkUpload(spreadsheet);
  await createBulkUpload(spreadsheet);
  await uploadBulkArtwork('release', artwork);
  await uploadBulkAudio('release', 1, audio);

  [spreadsheet, spreadsheet, artwork, audio].forEach((file, index) => {
    const { data, headers } = requests[index];
    expect(data).toBeInstanceOf(FormData);
    expect(data.get('file')).toBe(file);
    expect(headers.getContentType()).not.toBe('application/json');
  });
  expect(requests[1].data.get('rights_confirmed')).toBe('true');

  await sendBulkReleases(['release']);
  expect(requests[4].headers.getContentType()).toBe('application/json');
  expect(JSON.parse(requests[4].data)).toEqual({ release_ids: ['release'] });
});
