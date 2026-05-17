export const supportReplyTemplates = [
  {
    key: 'ticket_received',
    label: 'Ticket Received',
    category: 'general',
    featured: true,
    body: `Hi {{artist_name}},

Thanks for reaching out. We have your ticket {{ticket_id}} and I am checking the details now.

I will review the account, release context, and any notes attached here, then reply with the next step or the fix we are making.`,
  },
  {
    key: 'need_more_details',
    label: 'Need More Details',
    category: 'general',
    featured: true,
    body: `Hi {{artist_name}},

I can help with this. To make sure we fix the right thing, please reply with:

- What you expected to happen
- What you are seeing instead
- Any screenshots, links, UPCs, ISRCs, or store messages

Once I have that, I can route this correctly and give you a cleaner answer.`,
  },
  {
    key: 'manager_request_triage',
    label: 'Manager Request Triage',
    category: 'general',
    featured: true,
    body: `Hi {{artist_name}},

I hear you. I am going to review this ticket first so we can get the right manager or specialist involved with the full context instead of making you repeat everything.

If this needs escalation, I will route it with the release details, account notes, and current blocker attached.`,
  },
  {
    key: 'escalation_acknowledged',
    label: 'Escalation Acknowledged',
    category: 'general',
    featured: true,
    body: `Hi {{artist_name}},

Thanks for the extra context. I am escalating this internally now because it needs a closer review.

I will keep this ticket open while we work through it and reply here when we have the next update or decision.`,
  },
  {
    key: 'waiting_on_artist',
    label: 'Waiting on Artist',
    category: 'general',
    featured: true,
    body: `Hi {{artist_name}},

We are ready to keep moving, but we need one more detail from you before we can take the next step.

Please reply with the requested information when you can. I am setting this ticket to Waiting on Artist so the status is clear.`,
  },
  {
    key: 'no_release_attached',
    label: 'No Release Attached',
    category: 'general',
    featured: true,
    body: `Hi {{artist_name}},

I can help with this, but I do not see a release attached to the ticket yet.

Please send the release title, artist name, UPC if available, and any ISRCs connected to the issue. After that, I can connect this to the right release and review it properly.`,
  },
  {
    key: 'release_review_received',
    label: 'Release Review Received',
    category: 'release_review',
    featured: true,
    body: `Hi {{artist_name}},

Thanks for reaching out. I have your release context here for {{release_title}} and I am reviewing the metadata, artwork, credits, and delivery readiness now.

If we need changes, I will reply with the exact fields to update so you do not have to guess. If everything looks clean, I will move this forward and update the ticket status.`,
  },
  {
    key: 'release_metadata_fix_needed',
    label: 'Metadata Fix Needed',
    category: 'release_review',
    body: `Hi {{artist_name}},

I reviewed {{release_title}} and found a metadata item that needs to be corrected before we can move it forward.

Please update the release details shown in this ticket, then reply here when it is done. Once updated, I will re-check it and continue the review.`,
  },
  {
    key: 'artwork_issue',
    label: 'Artwork Issue',
    category: 'release_review',
    body: `Hi {{artist_name}},

The artwork for {{release_title}} needs a revision before delivery. Stores can reject covers for issues like blurry text, extra logos, misleading platform badges, pricing, URLs, or mismatched artist/title details.

Please upload a corrected cover, then reply here so we can re-review it.`,
  },
  {
    key: 'release_approved_update',
    label: 'Release Approved Update',
    category: 'release_review',
    body: `Hi {{artist_name}},

Good news. {{release_title}} has cleared our review and is ready for the next delivery step.

If anything changes during store processing, we will update this ticket with the store response or any action needed.`,
  },
  {
    key: 'store_rejection_details',
    label: 'Store Rejection Details Needed',
    category: 'store_rejection',
    featured: true,
    body: `Hi {{artist_name}},

I can help with the store rejection for {{release_title}}. Please send the exact rejection message from {{store_name}}, plus any screenshot or notice you received.

Once I have that, I will compare it against the release metadata and let you know whether this needs a metadata update, artwork change, rights clarification, or store-side follow-up.`,
  },
  {
    key: 'waiting_on_store',
    label: 'Waiting on Store',
    category: 'store_rejection',
    featured: true,
    body: `Hi {{artist_name}},

Quick update: this is now waiting on {{store_name}}. The release context is attached to the ticket, and we are watching for the store response before making another change.

I am setting the ticket status to Waiting on Store so you can see where it stands.`,
  },
  {
    key: 'store_rejection_resubmitted',
    label: 'Resubmitted to Store',
    category: 'store_rejection',
    body: `Hi {{artist_name}},

We made the needed update for {{release_title}} and resubmitted it to {{store_name}}.

The next response comes from the store review queue. I will keep this ticket open and update you here if they approve it or ask for another change.`,
  },
  {
    key: 'store_live_check',
    label: 'Store Live Check',
    category: 'store_rejection',
    body: `Hi {{artist_name}},

I am checking whether {{release_title}} is live or still processing at {{store_name}}.

If it is live, I will send the available link. If it is still processing, I will give you the latest status and whether anything is blocking it.`,
  },
  {
    key: 'store_link_needed',
    label: 'Store Link Needed',
    category: 'store_rejection',
    body: `Hi {{artist_name}},

Please send the {{store_name}} link or screenshot where you are seeing the issue.

That helps us confirm whether this is a delivery problem, a store display delay, a profile mapping issue, or something that needs store support to adjust.`,
  },
  {
    key: 'payout_review',
    label: 'Payout Review',
    category: 'payouts',
    featured: true,
    body: `Hi {{artist_name}},

I am checking the payout details on this account now. I will review the royalty balance, payout profile, and compliance status before giving you a final answer.

If anything is blocking the payout, I will point to the exact next step needed.`,
  },
  {
    key: 'payout_compliance_needed',
    label: 'Payout Compliance Needed',
    category: 'payouts',
    body: `Hi {{artist_name}},

I checked the payout path and there is a compliance or account detail that needs to be completed before payment can move forward.

Please review your payout profile and make sure the required tax, identity, and payment information is complete. Reply here when it is updated and I will re-check it.`,
  },
  {
    key: 'payout_sent_to_finance',
    label: 'Sent to Finance',
    category: 'payouts',
    body: `Hi {{artist_name}},

I have sent this payout question to finance with the ticket context attached.

I am keeping this ticket open while they review the balance, payout status, and any account holds. I will reply here as soon as we have the finance update.`,
  },
  {
    key: 'content_id_evidence',
    label: 'Content ID Evidence Needed',
    category: 'content_id',
    featured: true,
    body: `Hi {{artist_name}},

I can help review the Content ID issue. Please send the claim URL, the platform notice, and any evidence showing your rights or authorization for the recording/composition.

Once we have that, we can decide whether this should be disputed, released, whitelisted, or escalated for trust review.`,
  },
  {
    key: 'content_id_claim_release',
    label: 'Release Claim Review',
    category: 'content_id',
    body: `Hi {{artist_name}},

I am reviewing the Content ID claim connected to {{release_title}}.

Please send the video link, claim ID if shown, and whether you want the claim released, disputed, or reviewed for ownership. Once we confirm the rights path, we can take the correct action.`,
  },
  {
    key: 'content_id_whitelist',
    label: 'Whitelist Request',
    category: 'content_id',
    body: `Hi {{artist_name}},

I can help with a whitelist request. Please send the channel URL, video URL if available, and confirmation that this channel is allowed to use the recording.

After we confirm the details, we can review whether the channel should be whitelisted or whether a claim release is the better path.`,
  },
  {
    key: 'migration_intake',
    label: 'Migration Intake',
    category: 'migration',
    featured: true,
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
    key: 'migration_plan_ready',
    label: 'Migration Plan Ready',
    category: 'migration',
    body: `Hi {{artist_name}},

I reviewed the catalog details and we can plan the migration for {{release_title}} or the catalog attached to this ticket.

The safest next step is to confirm the UPCs, ISRCs, current distributor status, and target move date before anything is taken down or re-delivered.`,
  },
  {
    key: 'oac_review',
    label: 'YouTube OAC Review',
    category: 'youtube_oac',
    featured: true,
    body: `Hi {{artist_name}},

I am checking the YouTube/OAC details now. Please make sure the channel URL, topic channel link, and artist/release relationship are included in this thread.

Once confirmed, we can tell you whether this is ready to submit, needs more artist mapping, or needs a YouTube-side wait.`,
  },
  {
    key: 'oac_more_info_needed',
    label: 'OAC Info Needed',
    category: 'youtube_oac',
    body: `Hi {{artist_name}},

To keep the YouTube OAC request moving, please send the official artist channel URL, topic channel URL, and one release that clearly belongs to the artist.

Once we have those, we can confirm whether this is ready to submit or needs more mapping first.`,
  },
  {
    key: 'billing_review',
    label: 'Billing Review',
    category: 'billing',
    featured: true,
    body: `Hi {{artist_name}},

I am checking the billing details on your account now.

I will review the plan, invoice or payment status, and any account access impact before giving you the next step. If something needs to be updated, I will point you to the exact item.`,
  },
  {
    key: 'payment_failed_help',
    label: 'Payment Failed Help',
    category: 'billing',
    body: `Hi {{artist_name}},

It looks like this may be tied to a failed or incomplete payment.

Please check that the card or payment method on file is current, then retry the payment from your account. If it still fails, send a screenshot of the error and I will review it further.`,
  },
  {
    key: 'account_access_security',
    label: 'Account Access Security',
    category: 'account_access',
    featured: true,
    body: `Hi {{artist_name}},

I can help with account access, but we need to keep this secure.

Please confirm the account email, artist name, and one release title on the account. Do not send passwords or private payment details in this ticket.`,
  },
  {
    key: 'team_invite_help',
    label: 'Team Invite Help',
    category: 'account_access',
    body: `Hi {{artist_name}},

I can help with team access. Please send the email address you want added, the role or permissions they should have, and whether they need access to all releases or only specific artists.

Once confirmed, we can review the account setup and guide the invite process.`,
  },
  {
    key: 'lyrics_review',
    label: 'Lyrics Review',
    category: 'lyrics',
    body: `Hi {{artist_name}},

I am reviewing the lyrics request for {{release_title}} now.

Please make sure the lyrics are cleanly formatted, match the released audio, and do not include extra notes, credits, timestamps, or section labels unless the store requires them.`,
  },
  {
    key: 'lyrics_correction_needed',
    label: 'Lyrics Correction Needed',
    category: 'lyrics',
    body: `Hi {{artist_name}},

The lyrics for {{release_title}} need a correction before we can move them forward.

Please update the lyric text so it matches the audio exactly, then reply here when it is ready for another review.`,
  },
  {
    key: 'account_manager_route',
    label: 'Route to Account Manager',
    category: 'label_enterprise',
    featured: true,
    body: `Hi {{artist_name}},

I am routing this to the account management side with the ticket details attached.

They will be able to review the label or enterprise context, current priority, and any release impact before deciding the next action.`,
  },
  {
    key: 'enterprise_priority_review',
    label: 'Enterprise Priority Review',
    category: 'label_enterprise',
    body: `Hi {{artist_name}},

I am reviewing this as a priority label support request.

I will check the affected release or account, the timeline, and the business impact listed on the ticket, then reply with the action plan or escalation path.`,
  },
  {
    key: 'resolved_followup',
    label: 'Resolved Follow-Up',
    category: 'general',
    featured: true,
    body: `Hi {{artist_name}},

This should now be resolved. I am marking the ticket as resolved, but if the issue comes back or you notice anything off, reply here with the new details and we can reopen the thread.

Thanks for working through it with us.`,
  },
];

export function fillSupportTemplate(templateBody, ticket) {
  const release = ticket?.release_context || {};
  const values = {
    artist_name: ticket?.user_name || release.artist || 'there',
    user_email: ticket?.user_email || '',
    release_title: release.title || 'this release',
    store_name: ticket?.store_name || 'the store',
    ticket_id: ticket?.ticket_label || ticket?.id || '',
    ticket_label: ticket?.ticket_label || ticket?.id || '',
    category: ticket?.category || 'general',
    department: ticket?.department || 'Support',
    priority: ticket?.priority || 'normal',
    impact: ticket?.impact || 'the reported issue',
    external_link: ticket?.external_link || '',
  };

  return String(templateBody || '').replace(/\{\{(\w+)\}\}/g, (_, key) => values[key] || '');
}
