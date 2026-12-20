import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { adminAPI } from '../../lib/api';
import AdminMarketing from './Marketing';

jest.mock('../../lib/api', () => ({
  adminAPI: { getMarketingAudienceSummary: jest.fn(), sendMarketingBroadcast: jest.fn() },
}));
jest.mock('../../components/Layout', () => ({ Layout: ({ children }) => children }));
jest.mock('../../components/ui/button', () => ({ Button: props => <button {...props} /> }));
jest.mock('../../components/ui/input', () => ({ Input: props => <input {...props} /> }));
jest.mock('../../components/ui/label', () => ({ Label: props => <label {...props} /> }));
jest.mock('../../components/ui/textarea', () => ({ Textarea: props => <textarea {...props} /> }));
jest.mock('../../components/ui/checkbox', () => ({
  Checkbox: ({ onCheckedChange, ...props }) => (
    <input {...props} type="checkbox" onChange={event => onCheckedChange(event.target.checked)} />
  ),
}));

let root;
let host;

beforeEach(async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  jest.resetAllMocks();
  adminAPI.getMarketingAudienceSummary.mockResolvedValue({ data: { recipient_count: 2 } });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<AdminMarketing />));
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

const field = id => host.querySelector(`[data-testid="${id}"]`);
const click = async id => { await act(async () => field(id).click()); };
const type = async (id, value) => {
  const element = field(id);
  const prototype = Object.getPrototypeOf(element);
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

test('shows a blank broadcast and loads the full eligible audience', () => {
  expect(host.textContent).toContain('2 eligible recipients');
  expect(host.textContent).not.toMatch(/selah/i);
  expect(field('marketing-subject').value).toBe('');
  expect(field('marketing-body').value).toBe('');
  expect(adminAPI.sendMarketingBroadcast).not.toHaveBeenCalled();
});

test('requires confirmation and sends only the composed broadcast to all eligible users', async () => {
  await type('marketing-subject', ' News ');
  await type('marketing-body', ' An update for everyone. ');
  await type('marketing-confirm-text', 'SEND');
  await click('marketing-send-btn');
  expect(adminAPI.sendMarketingBroadcast).not.toHaveBeenCalled();

  adminAPI.sendMarketingBroadcast.mockResolvedValue({ data: { recipient_count: 2, failed_count: 0 } });
  await click('marketing-confirm-checkbox');
  await click('marketing-send-btn');

  expect(adminAPI.sendMarketingBroadcast).toHaveBeenCalledTimes(1);
  expect(adminAPI.sendMarketingBroadcast).toHaveBeenCalledWith({
    subject: 'News',
    body: 'An update for everyone.',
    recipient_scope: 'all_users',
  });
  expect(host.textContent).toContain('Sent to all 2 recipients.');
});
