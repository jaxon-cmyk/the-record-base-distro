export const supportReplyTemplates = [
  {
    key: 'release_review_received',
    label: 'Release Review Received',
    category: 'release_review',
    body: `Hi {{artist_name}},

Thanks for reaching out. I have your release context here for {{release_title}} and I am reviewing the metadata, artwork, credits, and delivery readiness now.

If we need changes, I will reply with the exact fields to update so you do not have to guess. If everything looks clean, I will move this forward and update the ticket status.`,
  },
  {
    key: 'store_rejection_details',
    label: 'Store Rejection Details Needed',
    category: 'store_rejection',
    body: `Hi {{artist_name}},

I can help with the store rejection for {{release_title}}. Please send the exact rejection message from {{store_name}}, plus any screenshot or notice you received.

Once I have that, I will compare it against the release metadata and let you know whether this needs a metadata update, artwork change, rights clarification, or store-side follow-up.`,
  },
  {
    key: 'waiting_on_store',
    label: 'Waiting on Store',
    category: 'store_rejection',
    body: `Hi {{artist_name}},

Quick update: this is now waiting on {{store_name}}. The release context is attached to the ticket, and we are watching for the store response before making another change.

I am setting the ticket status to Waiting on Store so you can see where it stands.`,
  },
  {
    key: 'payout_review',
    label: 'Payout Review',
    category: 'payouts',
    body: `Hi {{artist_name}},

I am checking the payout details on this account now. I will review the royalty balance, payout profile, and compliance status before giving you a final answer.

If anything is blocking the payout, I will point to the exact next step needed.`,
  },
  {
    key: 'content_id_evidence',
    label: 'Content ID Evidence Needed',
    category: 'content_id',
    body: `Hi {{artist_name}},

I can help review the Content ID issue. Please send the claim URL, the platform notice, and any evidence showing your rights or authorization for the recording/composition.

Once we have that, we can decide whether this should be disputed, released, whitelisted, or escalated for trust review.`,
  },
  {
    key: 'migration_intake',
    label: 'Migration Intake',
    category: 'migration',
    body: `Hi {{artist_name}},

Happy to help with the catalog move. To plan this safely, please send:

- Current distributor
- Number of releases
- Whether you want to keep existing ISRCs
- Any UPCs you want preserved
- Desired move date
- Whether the releases are still live elsewhere

After that, I can give you a clean migration path and timing notes.`,
  },
  {
    key: 'oac_review',
    label: 'YouTube OAC Review',
    category: 'youtube_oac',
    body: `Hi {{artist_name}},

I am checking the YouTube/OAC details now. Please make sure the channel URL, topic channel link, and artist/release relationship are included in this thread.

Once confirmed, we can tell you whether this is ready to submit, needs more artist mapping, or needs a YouTube-side wait.`,
  },
  {
    key: 'resolved_followup',
    label: 'Resolved Follow-Up',
    category: 'general',
    body: `Hi {{artist_name}},

This should now be resolved. I am marking the ticket as resolved, but if the issue comes back or you notice anything off, reply here with the new details and we can reopen the thread.

Thanks for working through it with us.`,
  },
];

export function fillSupportTemplate(templateBody, ticket) {
  const release = ticket?.release_context || {};
  const values = {
    artist_name: ticket?.user_name || release.artist || 'there',
    release_title: release.title || 'this release',
    store_name: ticket?.store_name || 'the store',
    ticket_id: ticket?.ticket_label || ticket?.id || '',
  };

  return String(templateBody || '').replace(/\{\{(\w+)\}\}/g, (_, key) => values[key] || '');
}
