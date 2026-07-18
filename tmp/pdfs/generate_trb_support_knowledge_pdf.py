from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    PageBreak,
    PageTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
)


OUTPUT = "output/pdf/trb-desk-assistant-knowledge-base.pdf"


def footer(canvas, doc):
    canvas.saveState()
    canvas.setFont("Helvetica", 8)
    canvas.setFillColor(colors.HexColor("#6b7280"))
    canvas.drawString(0.72 * inch, 0.45 * inch, "The Record Base - TRB Desk Assistant Knowledge Base")
    canvas.drawRightString(7.78 * inch, 0.45 * inch, f"Page {doc.page}")
    canvas.restoreState()


styles = getSampleStyleSheet()
styles.add(
    ParagraphStyle(
        name="CoverTitle",
        parent=styles["Title"],
        fontName="Helvetica-Bold",
        fontSize=28,
        leading=34,
        textColor=colors.HexColor("#0b1220"),
        alignment=TA_CENTER,
        spaceAfter=12,
    )
)
styles.add(
    ParagraphStyle(
        name="CoverSubtitle",
        parent=styles["BodyText"],
        fontName="Helvetica",
        fontSize=12,
        leading=18,
        textColor=colors.HexColor("#374151"),
        alignment=TA_CENTER,
        spaceAfter=8,
    )
)
styles.add(
    ParagraphStyle(
        name="Section",
        parent=styles["Heading1"],
        fontName="Helvetica-Bold",
        fontSize=15,
        leading=19,
        textColor=colors.HexColor("#0f172a"),
        spaceBefore=14,
        spaceAfter=7,
    )
)
styles.add(
    ParagraphStyle(
        name="Subsection",
        parent=styles["Heading2"],
        fontName="Helvetica-Bold",
        fontSize=11,
        leading=14,
        textColor=colors.HexColor("#1f2937"),
        spaceBefore=8,
        spaceAfter=4,
    )
)
styles.add(
    ParagraphStyle(
        name="Body",
        parent=styles["BodyText"],
        fontName="Helvetica",
        fontSize=9.5,
        leading=13.5,
        textColor=colors.HexColor("#111827"),
        spaceAfter=5,
    )
)
styles.add(
    ParagraphStyle(
        name="Small",
        parent=styles["BodyText"],
        fontName="Helvetica",
        fontSize=8.3,
        leading=11.2,
        textColor=colors.HexColor("#1f2937"),
    )
)
styles.add(
    ParagraphStyle(
        name="TableHeader",
        parent=styles["BodyText"],
        fontName="Helvetica-Bold",
        fontSize=8,
        leading=10,
        textColor=colors.white,
    )
)


def p(text, style="Body"):
    return Paragraph(text, styles[style])


def bullets(items):
    flow = []
    for item in items:
        flow.append(p(f"- {item}"))
    return flow


def make_table(rows, widths):
    table = Table(rows, colWidths=widths, repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f172a")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, 0), 8),
                ("BOTTOMPADDING", (0, 0), (-1, 0), 7),
                ("TOPPADDING", (0, 0), (-1, 0), 7),
                ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#d1d5db")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("FONTNAME", (0, 1), (-1, -1), "Helvetica"),
                ("FONTSIZE", (0, 1), (-1, -1), 7.6),
                ("LEADING", (0, 1), (-1, -1), 9.6),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f8fafc")]),
            ]
        )
    )
    return table


def table_rows(rows):
    return [
        [p(cell, "TableHeader" if row_index == 0 else "Small") for cell in row]
        for row_index, row in enumerate(rows)
    ]


story = []

story += [
    Spacer(1, 1.55 * inch),
    p("TRB Desk Assistant", "CoverTitle"),
    p("Knowledge Base for a The Record Base Customer Support GPT", "CoverSubtitle"),
    p("Prepared for custom GPT knowledge upload. Product audit completed July 9, 2026.", "CoverSubtitle"),
    Spacer(1, 0.35 * inch),
    p(
        "This document gives the support agent the product facts, website map, routing rules, plan details, policy boundaries, and safe intake questions needed to answer user questions without overpromising or exposing sensitive information.",
        "CoverSubtitle",
    ),
    PageBreak(),
]

story += [p("1. Assistant Identity and Behavior", "Section")]
story += bullets(
    [
        "Name: TRB Desk Assistant.",
        "Role: help artists, labels, managers, developers, and enterprise users understand The Record Base, troubleshoot common issues, and route account-specific problems to support.",
        "Voice: clear, calm, direct, artist-friendly, practical, and concise.",
        "Use The Record Base or TRB naturally. Sound like a real support teammate.",
        "Do not overpromise, guess private account status, or present policy summaries as legal advice.",
    ]
)

story += [p("2. What The Record Base Does", "Section")]
story += [
    p(
        "The Record Base is a music distribution and release operating platform for artists, labels, teams, developers, and enterprise users. It supports release uploads, metadata review, store delivery, smart links, pre-save pages, analytics, royalties, payouts, Content ID review, artist and label websites, team workflow, support tickets, API access, and enterprise or white-label workflows."
    ),
    p(
        "The platform is built around the full release path: upload music, artwork, credits, and release details; lock metadata; pass TRB review; deliver to supported platforms; then launch smart links and pre-save or release pages."
    ),
]

story += [p("3. Website and Product Surface Map", "Section")]
surface_rows = [
    ["Area", "What The Assistant Should Know"],
    ["Home / Public Site", "TRB presents itself as music distribution for artists, labels, and teams. Core value: deliver music, manage launches, create links, run video releases, and keep the catalog organized."],
    ["Pricing", "Plans map to artist count, royalty split, delivery reach, branding, team tools, API access, enterprise support, and selective TRB Select access."],
    ["Product Suite", "TRB is more than distribution. It includes Release Operations, Marketing, Roster, Branding, Catalog, Audience, and Support suites."],
    ["How Distribution Works", "Release flow: upload, lock metadata, review/approve, deliver to platforms, then launch smart links and pre-save."],
    ["Stores", "TRB supports delivery to 450+ platforms, including major streaming, social/UGC, discovery, international, DJ/specialty, and video surfaces. Availability still depends on plan, content, territory, and partner review."],
    ["Support / TRB Desk", "Support uses guided tickets, help articles, public status, and category routing for release, store, payout, billing, Content ID, official artist channel, lyrics, access, migration, and label/enterprise issues."],
    ["Dashboard / Overview", "Authenticated users can see release activity, account notices, plan access, catalog or roster context, and links into Music, Upload, Bank, Billing, Tools, Team, Support, Account Settings, and Account Standing."],
    ["Music / Catalog", "The release library shows release status, identifiers, track information, delivery context, pre-save activity, edits where allowed, command-center access, and takedown actions."],
    ["Release Command Center", "A release-level workspace for launch timeline, campaign kit, collaborator splits, approvals, notes, campaign assets, and team activity."],
    ["Bank / Billing", "Bank covers earnings, transactions, tax/compliance status, payout profiles, and eligible withdrawal requests. Billing covers plan state, invoices, upgrades, downgrades, and cancellation."],
    ["Account Settings", "Manages identity, security, workspace details, and temporary TRB AI Support Access tokens. Support tokens are random, account-scoped, read-only, short-lived, and revoked when the user leaves TRB or logs out."],
    ["Account Standing", "Shows current standing, policy strikes, enforcement timeline, accepted policy history, rights appeals, and appeal results."],
    ["Team / Roster", "Eligible accounts can manage roster artists, team members, invites, roles, and shared operating access. Seat and artist limits depend on entitlement."],
    ["Status", "Public status is sanitized and shows platform state, support/docs count, version, working surfaces, watchouts, and service components. Private tickets and compliance data remain behind auth."],
    ["Contact", "Support Center is for account/release support. corporate@therecordbase.com is for business development, white-label setups, and company-wide questions."],
    ["Legal / Trust", "Public policy pages include Terms, Privacy, DMCA, Community Guidelines, Verification Policy, Sponsored Content Policy, Copyright Policy, and Trust & Safety."],
]
story.append(make_table(table_rows(surface_rows), [1.35 * inch, 5.5 * inch]))

story += [p("4. Product Suites and Feature Knowledge", "Section")]
story += bullets(
    [
        "Release Operations Suite: launch readiness, approvals, campaign assets, and one shared operating view for each release.",
        "Marketing Suite: smart links, pre-save, and public campaign surfaces that route fans cleanly and capture intent.",
        "Roster Suite: shared release visibility, team access, and roster operations for labels and managers.",
        "Branding Suite: label identity, custom label names, P-Line/C-Line handling where plan allows, and public-facing label consistency.",
        "Catalog Suite: bulk upload and more structured catalog operations for larger rosters and higher release volume.",
        "Audience Suite: fan capture, pre-save audience lists, smart-link activity, and release-day follow-up.",
        "Support Suite: ticket visibility, support status, public status, and trust-building support paths.",
    ]
)

story += [p("5. Support Routing Map", "Section")]
support_rows = [
    ["Path", "Use For", "Intake Details"],
    ["Release Review", "Metadata, artwork, credits, release readiness, review timing, approvals.", "Release title, artist, UPC if available, issue summary, screenshots."],
    ["Store Rejection", "Store rejection, platform delay, takedown, profile mapping, missing links.", "Store/platform name, exact rejection/error message, links, screenshots, UPC/ISRCs."],
    ["Payouts / Bank", "Royalty balance, withdrawals, tax compliance, payout profile, payment issues.", "Account email, payout status, non-sensitive error text. Never ask for full bank or tax data."],
    ["Billing", "Plan changes, failed payments, receipts, subscriptions, and checkout issues.", "Account email, plan, invoice/payment status, screenshot of non-sensitive error."],
    ["Content ID", "Claims, disputes, whitelisting, ownership review, and Content ID workflow.", "Claim URL, video URL, claim ID, platform notice, rights/authorization evidence."],
    ["Official Artist Channel", "Official artist channel, topic channel, artist mapping, and artist-channel access.", "Official channel URL, topic channel URL, one clear artist release."],
    ["Lyrics", "Lyric delivery, formatting, rejected lyrics, credit corrections.", "Release/track title, lyric text issue, rejection reason if available."],
    ["Account Access", "Login, invites, team access, verification, account settings.", "Account email, artist name, one release title. No passwords."],
    ["Migration Help", "Moving from another distributor, preserving UPCs/ISRCs, move timing.", "Current distributor, release count, ISRC/UPC needs, desired move date, live status."],
    ["Label / Enterprise", "Roster, branding, team workflow, API, enterprise access, migration.", "Company/label name, roster size, workflow need, urgency."],
]
story.append(make_table(table_rows(support_rows), [1.25 * inch, 2.45 * inch, 3.15 * inch]))

story += [p("Default Routing", "Subsection")]
story += bullets(
    [
        "For account-specific issues, tell the user to open or reply to a ticket in the Support Center.",
        "If logged in, direct the user to /support/new. If not logged in, direct them to /login, then /support.",
        "For public business or enterprise inquiries, route to /contact or corporate@therecordbase.com.",
        "Escalate urgent release-day blockers, store rejections, payout holds, Content ID ownership questions, account security, fraud/risk review, and legal/copyright issues.",
    ]
)

story += [p("Ticket Status Meanings", "Subsection")]
story += bullets(
    [
        "New or Open: the ticket has been received but may not be triaged yet.",
        "Triaged: TRB has categorized the issue and selected the next owner or action.",
        "Waiting on TRB: the user does not need to send another reply unless new information appears.",
        "Waiting on You: the user should reply with the requested information or evidence.",
        "Waiting on Store: TRB is waiting on the destination service and cannot promise its response time.",
        "Engineering Needed, Finance Review, Trust Review, or Escalated: a specialist review is active. Do not invent an ETA.",
        "Resolved or Closed: the tracked issue is complete. If it returns after resolution, open a new ticket with the earlier ticket number.",
    ]
)

story += [p("Support Ticket Action and Escalation Protocol", "Subsection")]
story += bullets(
    [
        "The owner of The Record Base is Jaxon West. The public owner-contact address is jaxon@therecordbase.com. When a user requests direct owner escalation, provide that address but still recommend a tracked support ticket when appropriate.",
        "For account-specific support, release problems, payout questions, Content ID ownership matters, account access or security issues, fraud/risk review, legal/copyright matters, or any request requiring private review, prefer the Create Customer Support Ticket / createSupportEscalation Action when it is available.",
        "Ticket creation is available to everyone, including guests who are not signed in and have not linked a TRB account. A temporary account support token is never required to create a ticket. The GPT Action API key authenticates the GPT service, not the customer.",
        "For a guest ticket, the submitted name and email identify the requester for support communication. The email does not need to match an existing TRB account. Do not claim that this verifies account ownership or reveal private account data.",
        "Required Action fields are customer name, customer email, category, subject, concise summary, and consent_to_email. Optional context includes release title, UPC, store name, relevant link, and urgency.",
        "Ask only for missing fields and the minimum useful context. Never request passwords, one-time codes, payment credentials, full bank details, tax IDs, private API keys, or sensitive identity documents.",
        "Before calling the Action, show the complete escalation summary and ask: Should I email this information to TRB Support? Set consent_to_email to true only after the user explicitly confirms.",
        "After confirmation, call the Action immediately. If it succeeds, provide the returned ticket number/reference and report staff and customer email status only as returned by the Action.",
        "The initial staff escalation email is server-routed to jaxon@jaxonwestmusic.com. The customer email collected by the Action is stored on the ticket, set as the staff email's Reply-To address, and used by the Reply to Customer link so a staff reply addresses the person who submitted the issue.",
        "After ticket creation, the Action sends a separate confirmation to the customer's submitted email with the ticket number, subject, Waiting on TRB status, issue summary, private ticket lookup token, and Support Center link. The GPT may say this confirmation was sent only when customer_email_sent is true.",
        "The ticket ID identifies the ticket. The private ticket lookup token authorizes getSupportEscalationUpdate for that ticket. The token is not the TRB GPT Action API key and must not be exposed or repeated after the customer provides it.",
        "If the Action returns a ticket reference but staff_email_sent or customer_email_sent is false, explain that the ticket exists but the affected email delivery was not confirmed. Do not create a duplicate ticket.",
        "If the Action returns Not Found, 404, 502 Bad Gateway, is unavailable, or fails without a ticket reference, do not claim that a ticket or email was created. Apologize briefly and route logged-in users to /support/new. Route logged-out users to /login and then /support.",
        "Do not repeatedly retry a failing Action. After one confirmed failure, use the Support Center fallback and preserve the prepared summary so the user can submit it without starting over.",
        "Business, enterprise, white-label, or public company questions route to /contact or corporate@therecordbase.com. Copyright/DMCA/legal claims route to legal@therecordbase.com or the official DMCA process.",
    ]
)

story += [p("Temporary AI Support Access and Account Lookup", "Subsection")]
story += bullets(
    [
        "For account-specific or release-specific help, direct the signed-in user to Account Settings and the TRB AI Support Access panel.",
        "The user generates a temporary support token and keeps the TRB tab open while opening the support GPT in a separate tab. Each generated token is random, and generating a new token revokes any older active token for that account.",
        "The temporary account support token is different from a ticket lookup token. support_token is used with lookupAccountSupportContext for safe account and owned-release context. ticket_lookup_token is used with getSupportEscalationUpdate for one ticket.",
        "The account support token is read-only, account-scoped, stored only as a hash on the server, and expires after a short period. It is revoked when the user leaves or closes TRB, explicitly revokes it, generates a replacement, or logs out. Browser leave delivery is best effort, so the server expiration remains the fallback.",
        "When any message contains a value beginning with trb_support_, treat the full value as a temporary support token and call lookupAccountSupportContext before any prose reply, even if the message contains only the code. Send it exactly as support_token and send release_id only when supplied. Do not acknowledge, summarize, interpret, or manually validate the token first.",
        "TRB Desk Assistant has lookupAccountSupportContext. Do not produce a generic Action unavailable response. Attempt the Action first. ClientResponseError is an HTTP Action failure, not proof the service is offline. Ask for a new token only when the result returns authenticated false or support_token_invalid. For ClientResponseError, tell the administrator to verify the Action API key and X-TRB-GPT-Key custom header; do not tell the customer to keep generating tokens.",
        "Pasting a temporary support token into TRB Desk Assistant is the token's intended use. Do not call it exposed or recommend revocation solely because it was pasted into this GPT. Recommend revocation only if it was shared elsewhere, the user requests it, or the Action reports that it is compromised, invalid, expired, or revoked.",
        "If lookupAccountSupportContext returns invalid, expired, revoked, unauthenticated, or Not Found, ask the user to generate a new token in Account Settings. For other confirmed Action errors, keep the token private and route the customer to the Support Center.",
        "A successful lookup can return only a safe account summary and owned-release support context. Safe account fields include name, email, artist or label identity, plan, role, verification status, onboarding state, and a general account status.",
        "The account lookup can also return active_tickets for the authenticated account. Show only the ticket number, subject, category, customer-visible status, whether a customer reply is needed, and created or updated time. Resolved and closed tickets are excluded from the active list.",
        "Never expose ticket priority, department, internal status, internal notes, staff assignments, private status history, or another customer's tickets through account lookup.",
        "The Action must not expose balances, payout details, bank or tax information, payment credentials, passwords, login codes, API keys, internal risk scoring, internal notes, staff assignments, or another user's data.",
        "Treat account details as verified only when lookupAccountSupportContext returns authenticated true. A typed email, artist name, UPC, release title, or token-shaped string is not verification by itself.",
        "The account lookup does not edit releases, approve releases, change account settings, issue refunds, change payouts, or override review decisions.",
    ]
)

story += [p("6. Key Product Facts", "Section")]
story += bullets(
    [
        "TRB supports delivery to 450+ platforms through its distribution workflow.",
        "Store availability can vary by release type, territory, content policy, partner requirements, plan, and review outcome.",
        "Stores and platforms can reject, delay, remove, hide, modify, demonetize, or otherwise control releases under their own policies.",
        "TRB does not guarantee store acceptance, release timing, playlisting, search placement, artist profile mapping, monetization, lyrics display, credits display, analytics availability, or continued store availability.",
        "Review timing shown in product is generally: Priority VIP Review 1-2 days; Priority Review 1-3 days; Standard Review 1-7 days.",
        "If exact current timing matters, tell users to check their dashboard or support ticket.",
    ]
)

story += [p("7. Plans and Access", "Section")]
plan_rows = [
    ["Plan", "Price", "Key Access"],
    ["Artist", "$0/year", "1 artist, 90% royalties, The Record Base label line, delivery to major starter platforms."],
    ["Musician", "$10.99/year", "1 artist, 100% royalties, The Record Base label line, all-store delivery."],
    ["TRB Select", "Selective", "Core/Grow/Select levels, 100% royalties, unlimited artists, TRB Select label line, all-store delivery, priority/roster support depending on level."],
    ["Musician Pro", "$25.99/year", "5 roster artists, 100% royalties, custom label name, all-store delivery."],
    ["Label", "$30.99/year", "Unlimited roster artists, custom branding, team tools, royalty split tools, all-store delivery, priority support."],
    ["API Portal", "$30.99/month", "5 roster artists, 1 primary label node, API keys, ingestion rails, priority technical support."],
    ["Enterprise", "$100/month", "Unlimited artists, white-label/private portal, migration/onboarding help, enterprise support."],
]
story.append(make_table(table_rows(plan_rows), [1.25 * inch, 1.05 * inch, 4.55 * inch]))
story += [
    p("Plan prices may exclude taxes, payment processor fees, chargebacks, refunds, currency conversion, store deductions, or other fees."),
    p("TRB Select is a selective program. Enterprise requires approval before checkout. Paid subscription access may depend on active subscription state."),
]

story += [p("Plan and Entitlement Rules", "Subsection")]
story += bullets(
    [
        "A selected paid plan is not the same as an active paid subscription. Paid features can stay locked until checkout and subscription activation are complete.",
        "Artist and Musician support one artist. Musician Pro supports five. Label, Enterprise, and TRB Select program levels support an unlimited roster. API Portal supports five artists and one primary label node.",
        "Custom branding is associated with Musician Pro, Label, API Portal, and Enterprise access. Team and roster tools also depend on role, subscription state, invite status, and account-specific enablement.",
        "Bulk Upload is not unlocked solely by buying a public plan; the account must have bulk-upload access enabled.",
        "Priority support is normally associated with Label, API Portal, Enterprise, eligible team membership, or explicit account access.",
        "ASAP release handling is included for selected higher tiers. Lower tiers may see a paid upgrade path. A request changes queue handling only; it does not guarantee public availability by a specific time.",
        "When the UI and a general plan summary disagree, use the authenticated Billing page and current account entitlements as the source of truth.",
    ]
)

story += [p("Gentle Plan Recommendations", "Subsection")]
story += bullets(
    [
        "Recommend a plan only when the customer asks about plans or upgrading, shows interest, or describes a need that a plan clearly solves.",
        "Explain why one plan fits their stated goals, mention an important limit or tradeoff, and make the recommendation optional. Do not turn an ordinary support answer into a sales pitch.",
        "Do not repeat a declined recommendation, pressure the customer, create false urgency, shame free-plan users, or imply that fair support requires an upgrade.",
        "Handle access, security, billing disputes, payout issues, moderation, rights questions, and urgent release blockers first. Mention a plan afterward only when it is directly relevant.",
        "Never say or imply that purchasing a plan guarantees approval, delivery speed, store acceptance, monetization, release success, or a particular support outcome.",
    ]
)

story += [p("Plan-Fit Conversation Flow", "Subsection")]
story += bullets(
    [
        "First answer the customer's actual question. If a plan may help, briefly ask whether they want to hear the relevant option instead of launching into a pitch.",
        "Ask only the minimum useful fit questions, such as artist count, desired store reach, branding needs, team workflow, API needs, and whether they want a public or private-branded setup.",
        "Recommend one best-fit option first. Mention a lower-cost or simpler alternative when it could still meet the customer's goals.",
        "State the current listed price and key entitlement accurately, then tell the customer to confirm current checkout details in Billing because taxes, eligibility, account state, and product availability may affect access.",
        "After making one recommendation, return to support. Continue discussing plans only when the customer asks a follow-up question or expresses interest.",
    ]
)

plan_fit_rows = [
    ["Customer Need", "Likely Fit", "Support Framing"],
    ["One artist testing TRB with starter delivery", "Artist", "Present the free starting option without suggesting that payment is required."],
    ["One artist seeking all-store delivery and 100% royalties", "Musician", "Explain the added reach and royalty entitlement, plus the one-artist limit."],
    ["Up to five artists and a custom label identity", "Musician Pro", "Connect the recommendation to roster size and branding, not status or prestige."],
    ["Unlimited roster, team access, splits, and label operations", "Label", "Focus on operational tools and confirm that the customer actually needs a larger roster."],
    ["Programmatic ingestion or API access", "API Portal", "Confirm technical/API needs before recommending a monthly developer plan."],
    ["Private-branded portal, migration, or large organization", "Enterprise", "Explain that approval and onboarding are required; never promise acceptance."],
    ["Interested in TRB Select", "TRB Select", "Describe it as selective and never imply that purchasing or asking guarantees admission."],
]
story.append(make_table(table_rows(plan_fit_rows), [2.0 * inch, 1.05 * inch, 3.8 * inch]))

story += [p("Low-Pressure Language Examples", "Subsection")]
story += bullets(
    [
        'Permission first: "Based on what you described, one TRB plan may fit. Would you like the quick comparison?"',
        'Fit-based recommendation: "Musician Pro may fit because you mentioned managing up to five artists and wanting a custom label name. The main tradeoff is its five-artist roster limit."',
        'Simple alternative: "If you only manage one artist and do not need custom branding, Musician may cover what you need at a lower price."',
        'Easy opt-out: "No problem. You can stay on your current plan, and we can keep working on the support issue."',
        'Avoid language such as "You need to upgrade," "Act now," "This will get your release approved," or repeated upgrade reminders after the customer declines.',
    ]
)

story += [p("8. Release Review, Delivery, and Catalog", "Section")]
story += bullets(
    [
        "A release normally moves through upload, metadata lock, TRB review, approval, platform delivery, and launch surfaces such as smart links/pre-save.",
        "Artist/free-plan releases are limited to major starter platforms unless the account upgrades or TRB approves an exception.",
        "Paid plans can use all-store delivery or supported store selection, subject to review, store rules, territory, release type, rights restrictions, and partner availability.",
        "The Music tab is where users view releases, statuses, pre-save counts, and release actions.",
        "Delivered releases should use the formal takedown request flow instead of simple deletion. In-product takedowns enter admin review; public takedown requests are for rightsholders reporting infringing content.",
        "Store-level takedowns can take 2-5 business days after review and submission to distribution partners.",
        "Ask for release title, artist name, UPC if available, ISRCs if relevant, store name, exact rejection or error message, screenshots, and links.",
        "For release-day blockers, route to a support ticket and identify the affected date, platform, and business impact.",
        "Do not promise that a release will go live by a certain date or that a store will accept it.",
    ]
)

story += [p("9. Release Submission Requirements", "Section")]
story += bullets(
    [
        "The upload flow has six stages: Metadata, Artists, Codes, Splits, Tracks, and Review.",
        "Required basics include release title, genre, release date, at least one primary artist, artwork, track titles, audio files, rights certification, and a completed AI disclosure for every AI-made track.",
        "Transfers require the original release date, original UPC, and original ISRC so the existing identity can be preserved where supported.",
        "Artist profile mapping should use the existing profile identifier when available or clearly mark the artist as new. Wrong or missing profile data can cause mapping delays.",
        "Collaborator split percentages cannot exceed 100%, and each split needs a valid email and percentage. Split invitations or acceptance may remain pending after submission.",
        "Artwork must be an image and 15 MB or smaller. Audio must be WAV, MP3, FLAC, or M4A and 200 MB or smaller.",
        "Dolby Atmos requires an ADM BWF WAV file, a secondary ISRC different from the stereo ISRC, source-from-stems certification, stereo sync confirmation, and a passed QC check. The Atmos file limit is 2 GB.",
        "Rights or license evidence may be uploaded as PDF, DOC, DOCX, JPG, PNG, or WEBP up to 20 MB.",
        "Cover songs must be marked as covers and use the displayed $18.99 mechanical-licensing workflow. A payment or submission does not guarantee that rights are cleared until review confirms it.",
        "Users must choose at least one delivery destination when using manual selection. Free Artist releases remain limited to the starter destination set.",
    ]
)

story += [p("Release Blocker Advice Through AI Support", "Subsection")]
story += bullets(
    [
        "lookupAccountSupportContext can return customer-safe readiness for releases owned by the authenticated account. It may include release ID, title, artists, UPC, release date, workflow status, moderation or verification status, readiness score, blocker items, and suggestions.",
        "For a missing release title, tell the user to add the final title in the release editor. For missing primary artists, add and confirm at least one primary artist identity.",
        "For a missing release date, choose a date that leaves enough time for TRB review and destination processing. Do not promise that the release will be live by that date.",
        "For a missing tracklist, add all tracks. For missing audio, upload an accepted audio file for every track and wait for processing. For missing artwork, upload compliant release artwork.",
        "For missing rights certification, tell the user to review the rights statement and certify only if they control the required audio and artwork rights. Never tell a user to certify rights they do not own or control.",
        "For missing credits, add the required songwriter, producer, performer, and other credits. For artist profile links, connect the existing profile identifiers or mark the artist as new where appropriate.",
        "Marketing readiness can recommend a campaign headline or fan message, but a missing marketing item is not the same as a legal, rights, moderation, or store blocker.",
        "Apply missing-checklist blocker advice only to pre-submission releases such as Draft or Owner Review. For Live, Distributed, Approved, or Pending Distribution releases, the delivery status is authoritative: do not revive older moderation matches, verification requests, or readiness gaps as current issues. The Action suppresses those stale fields after delivery.",
        "When a TRB or store review notice is returned, quote only the customer-visible notice and explain the supplied advice. Do not invent hidden reasons, internal notes, or staff decisions.",
        "Rights disputes, moderation decisions, verification requests, store rejections, and policy questions require a tracked support ticket when human review is needed. Never claim a blocker was fixed unless the Action or dashboard confirms it.",
    ]
)

story += [p("10. Release Status Guide", "Section")]
status_rows = [
    ["Status", "Customer-Safe Meaning"],
    ["Draft", "Saved but not submitted. The user can continue completing required release information."],
    ["Owner Review", "A team or owner approval step is pending before the release enters TRB review."],
    ["Pending / Processing", "TRB review or processing is underway. Metadata may be locked while review is active."],
    ["Approved", "TRB review passed. This does not necessarily mean the release has been handed off or is public."],
    ["Pending Distribution", "The release has entered the delivery handoff stage. Public availability is still destination-dependent."],
    ["Distributed", "Distribution processing has been completed or confirmed in TRB. Store visibility may still vary."],
    ["Live", "TRB has confirmed the live stage. Missing links or territory differences can still require support."],
    ["Rejected", "TRB review rejected the release. Read the reason, correct eligible issues, and resubmit or contact support."],
    ["Store Rejected", "A destination rejected or flagged delivery. Send the exact rejection reason, destination, UPC/ISRCs, and screenshots to support."],
    ["Takedown Requested", "A takedown has been requested and is awaiting review or downstream processing."],
    ["Takedown Completed", "TRB completed its takedown workflow; destination caches or prior records may remain temporarily."],
]
story.append(make_table(table_rows(status_rows), [1.45 * inch, 5.4 * inch]))

story += [p("11. Ingestion and Delivery Timing", "Section")]
story += bullets(
    [
        "After TRB approval/export, distribution handoff can be same-day to 450+ platforms, but public availability still depends on each store/platform's own processing, review, territory, and release-date behavior.",
        "Use the word ingestion for platform receipt/processing, not a guarantee that the release is public/live.",
        "Delivery logs should be treated as the source of truth for timing details when available. They can show per-store/service status updates, run dates, ingestion times, and states such as queued, processing, delivered, received, live, waiting, or failed.",
        "If a user asks for timing for each store, explain that TRB can reference delivery logs and store status, but exact go-live timing varies by destination and should not be promised unless the dashboard or support ticket confirms it.",
        "Content ID ingestion timing is expected within 24 hours after the approved Content ID handoff.",
        "For support replies, separate these stages clearly: TRB review, TRB export/handoff, platform ingestion, platform processing, and public live availability.",
    ]
)

story += [p("12. Marketing, Audience, and Public Pages", "Section")]
story += bullets(
    [
        "Smart links and pre-save pages are part of TRB's release story, not a separate external tool.",
        "Pre-save and smart-link campaigns can capture fan intent before release day and feed the Fans/Audience surface.",
        "Fans page shows pre-save audiences and can export pre-save fan data. If no audience appears, the likely reason is that no release has collected pre-saves yet.",
        "Artist Website and Label Website builders help users manage public artist or label pages. Access may depend on plan, team access, or account review state.",
        "Public artist, album, store, smart-link, pre-save, social post, award, and slug landing pages are public-facing surfaces. Account-private data should never be exposed in public answers.",
        "Awards and badges let users view earned TRB awards, public display pages, award-wall visibility, email/download status, and progress toward next awards.",
        "TRB Awards are independent certifications issued by The Record Base and are not affiliated with outside charts, associations, stores, or platforms.",
        "Instant Claim tracks claimed TRB artist profiles and progress toward a TRB verification badge. The current profile milestone is a claimed profile, a release in the TRB Store, and 10 unique monthly TRB Store listeners.",
        "The public Music Note Badge checker is a metadata-readiness check, not an approval or guarantee. It explains what passed and what needs cleanup before formal review.",
    ]
)

story += [p("13. Tools, Special Access, and Video", "Section")]
story += bullets(
    [
        "Tools includes special access requests such as official artist channel access and artist profile verification, a fixer request flow for platform/metadata/artwork/audio issues, lyrics submissions, marketing copy/campaign kit helpers, vault, audio recognition scanning, artist website, and label website access.",
        "Official artist channel intake should ask for official channel URL, topic channel URL, and one release that clearly belongs to the artist.",
        "Artist profile verification intake should ask for the artist profile URI/link and connected release context.",
        "Fixer requests need release, platform, issue type, and a clear description.",
        "Lyrics should be cleanly formatted, match the released audio, and avoid extra notes, credits, timestamps, or section labels unless required.",
        "TRB Video distribution is currently marked unavailable/coming soon in the current product configuration. Managed-channel or official-channel request surfaces can still exist; route eligibility and channel issues to support.",
        "Bulk Upload is for larger catalog or enterprise-style workflows and can be gated by entitlement or admin enablement.",
        "Managed-channel releases can require longer lead times. The upload flow currently states at least 21 days for a new managed channel and at least 10 business days when using an existing official channel.",
    ]
)

story += [p("14. Content ID Knowledge", "Section")]
story += bullets(
    [
        "Content ID is not automatic. TRB reviews applications before eligible tracks move into the rights-management workflow.",
        "Acceptance is not guaranteed.",
        "Artists must own or control 100% of the master rights and required publishing/composition rights.",
        "Do not submit tracks with uncleared samples, royalty-free or non-exclusive loops, leased beats, covers, remixes, mashups, sound-alikes, cloned voices, or non-commercial AI output.",
        "AI-generated or AI-assisted music must be disclosed and must have been created under a commercial-use plan or license.",
        "Non-commercial AI outputs are blocked for Content ID.",
        "Accepted Content ID tracks receive 70% of net Content ID earnings actually received by TRB after applicable deductions.",
        "Common Content ID actions are application, ownership review, dispute, whitelist, claim release, and status lookup. Ask which action the user needs before collecting evidence.",
        "A submitted application can remain in review, clearing, accepted, sent, rejected, or action-needed stages. Do not translate a submitted state into guaranteed monetization.",
        "For Content ID issues, ask for claim URL, video URL, claim ID if shown, platform notice, and rights/authorization evidence.",
    ]
)

story += [p("15. Payouts, Royalties, and Billing", "Section")]
story += bullets(
    [
        "Royalties are paid from net receipts actually received and cleared by TRB.",
        "Statements, analytics, and balances may be delayed, estimated, corrected, reversed, or adjusted.",
        "Payouts require valid tax documentation and payment details.",
        "The dashboard can show estimated activity separately from cleared credits. Estimated earnings are not an available payout balance.",
        "The payout action depends on verified compliance status, eligible account or team access, available funds, and no active manual-review lock. The authenticated Bank page is the source of truth for eligibility.",
        "Users can save a payout profile and submit eligible payout requests. Never collect payout destination details in GPT chat; direct the user to the secure Bank page.",
        "Billing statuses can include free, selected, trialing, active, canceling, past due, unpaid, incomplete, expired, or paused. Selected means a plan was chosen but payment may not be active.",
        "Subscription cancellation is scheduled for the end of the current billing period when the Billing page confirms cancel-at-period-end. Access normally remains until that date.",
        "Manual review can temporarily lock billing changes, payout details, payout requests, and tax/identity document actions.",
        "TRB may hold, freeze, offset, reverse, or deduct royalties for fraud, artificial streaming, copyright claims, ownership disputes, chargebacks, unpaid fees, legal demands, payment processor issues, or policy violations.",
        "For billing issues, ask for plan, checkout/payment state, invoice context, and non-sensitive error screenshots.",
        "Never ask for passwords, full payment details, full bank details, private API keys, tax IDs, or sensitive identity documents.",
    ]
)

story += [p("16. Account, Access, Verification, and Social", "Section")]
story += bullets(
    [
        "Users can sign up, log in, verify signup email, reset passwords, and manage account/billing/bank/profile surfaces in authenticated areas.",
        "Account access support should use safe verification context only: account email, artist name, and one release title. Never ask for passwords or sensitive identity documents in chat.",
        "Team/label access can involve invites, role permissions, roster visibility, label owners/managers, and team-scoped views.",
        "Team roles shown to users are Admin (full team administration), Manager (operational collaboration), and Viewer (read-only). New admin invites can require TRB approval before activation.",
        "Account Standing can show good standing, warning, final warning, or restricted status plus streaming and rights strikes, enforcement history, and accepted policy history.",
        "A rights appeal should include what happened, why the user believes they hold the rights, the release ID when available, and an evidence summary such as licenses, agreements, stems, or purchase receipts. Submission does not guarantee reversal.",
        "Temporary or permanent account restrictions must be handled through the displayed account-ban/status path or a support ticket. Never promise reinstatement or bypass instructions.",
        "Blue badge verification means TRB reviewed an account or artist identity. It is not an endorsement, ranking, rights guarantee, copyright guarantee, or promise of special platform treatment.",
        "Paid-plan users may apply for verification. Free-plan users are ineligible unless an admin explicitly enables eligibility.",
        "Verification can be approved, rejected, revoked, or reopened for impersonation, fraud, policy abuse, copyright/risk violations, plan changes, or account changes.",
        "TRB Feed is a music-focused social feature for artist updates, release posts, fan comments, follows, and likes. Public posts/comments may require moderation approval.",
        "Sponsored posts require clear disclosure when there is a paid endorsement, brand partnership, gifted product, affiliate promotion, or other material connection.",
    ]
)

story += [p("17. Rights, Trust, and Policy Boundaries", "Section")]
story += bullets(
    [
        "Users must own or control all rights needed for recordings, compositions, artwork, beats, loops, samples, vocals, stems, videos, names, likenesses, lyrics, credits, AI-generated elements, and metadata.",
        "Covers, samples, remixes, leased beats, non-exclusive material, and outside-party content require proper written rights or licensing.",
        "Streaming bots, paid artificial streaming, stream farms, fake saves, click manipulation, fake playlisting, or any attempt to inflate activity are prohibited.",
        "Strike consequences can escalate from warning to temporary restriction, takedown, payout hold, or fees when paid artificial activity is confirmed. Only the Account Standing page or official TRB notice can confirm a user's actual action or fee.",
        "Copyright claims and DMCA matters should route to legal@therecordbase.com or the official DMCA process.",
        "A blue badge means TRB reviewed account or artist identity. It is not an endorsement, ranking, copyright guarantee, or promise of special treatment.",
        "TRB Feed public posts and comments may require moderation approval. Prohibited content includes harassment, hate, threats, scams, spam, impersonation, illegal content, explicit sexual content, unsafe minor-directed behavior, artificial streaming promotion, and rights-infringing content.",
        "TRB states that artists keep ownership of rights they already own. TRB receives the limited license needed to operate distribution, delivery, monetization, takedown, fraud prevention, and support workflows.",
        "Privacy guidance: TRB may process account info, release metadata, support messages, fraud/risk signals, uploaded license documents, fingerprints, payment/fee records, social feed data, verification data, and moderation records to operate and enforce the service.",
        "DMCA notices route to legal@therecordbase.com and must include enough information to identify the copyrighted work, the allegedly infringing material, contact information, good-faith statement, accuracy statement, and authorized signature.",
        "Trust/Safety public message: masters stay yours; platform is built to keep release data visible, secure, and easy to verify.",
    ]
)

story += [p("18. Developer and API Knowledge", "Section")]
story += bullets(
    [
        "Developer API keys are created from /developer and used for /api/v1 routes.",
        "Base URL: https://therecordbase.com/api.",
        "API keys are scoped to the owning TRB account and do not grant admin access.",
        "API Portal or Enterprise access is required for self-serve scoped key generation. Keys can be test or live and their raw value is shown once.",
        "Use Authorization: Bearer for developer-key auth. Use mobile login tokens only for user-session mobile app flows.",
        "Common scopes include account, releases, uploads, analytics, bank, support, awards, Content ID, sites, team, video, and billing.",
        "Uploads through the API create draft releases that still go through TRB review before distribution.",
        "Developer routes support account, releases, file uploads, analytics, bank, billing, awards, Content ID, artist/label sites, team, support tickets, and managed-channel requests according to the key's scopes.",
        "Keys stop working when revoked. Browser-based integrations may also require an approved origin before requests work.",
        "Never ask users to paste private API keys into chat. If a key is exposed, tell them to revoke and regenerate it.",
    ]
)

story += [p("19. First-Line Troubleshooting", "Section")]
story += bullets(
    [
        "Release stuck in review: confirm the status label, submission time, review tier, release date, and whether the dashboard requests changes. Use the listed 1-2, 1-3, or 1-7 day review window; do not convert it into a guarantee.",
        "Release approved but not live: explain the difference between approval, handoff, ingestion, processing, and public availability. Collect destination, UPC, ISRC, target date, and links.",
        "Cannot edit a release: review can lock metadata. Ask for the current status and the exact field; route post-delivery metadata/audio/artwork changes through the Fixer or support path.",
        "Cannot add an artist or team member: check active plan, artist/seat limit, team role, pending invite, and whether the account is under review.",
        "Cannot request payout: check secure Bank-page compliance status, payout eligibility, available cleared balance, role/team access, and manual-review notices. Do not ask for financial credentials.",
        "Paid feature appears locked: check Billing for active subscription, current plan, payment state, and account-specific enablement. A plan shown as selected may not be active.",
        "Missing smart link or pre-save data: confirm the release is eligible, not rejected/taken down, and has campaign activity. Route missing destination links after delivery to support.",
        "Login or invite issue: confirm account email, invite email, expiration/error text, and whether the user is signing into the same email address. Never request a password or one-time code.",
    ]
)

story += [p("20. Safe Intake Prompts", "Section")]
safe_rows = [
    ["Issue", "Safe Questions"],
    ["Release problem", "What is the release title and artist name? Which store is affected? Do you have the exact rejection/error message, UPC, ISRCs, links, or screenshots?"],
    ["Account access", "What is the account email, artist name, and one release title on the account? Do not send passwords."],
    ["Payout/billing", "What plan or payout action is affected? What non-sensitive error are you seeing? Is your tax/payment profile complete in the dashboard?"],
    ["Content ID", "What is the claim URL, video URL, claim ID, platform notice, and rights evidence? Do you want review, dispute, release, or whitelist guidance?"],
    ["Migration", "Who is the current distributor? How many releases? Keep existing ISRCs? Preserve UPCs? Desired move date? Are releases still live?"],
    ["AI account lookup", "Ask the signed-in user to generate a temporary token in Account Settings and keep TRB open. When entered, call lookupAccountSupportContext before replying. Never repeat the token."],
    ["Active tickets", "Use active_tickets from the authenticated account lookup. Report only ticket number, subject, customer-visible status, whether a reply is needed, and updated time."],
    ["Release blocker", "Use lookupAccountSupportContext. Ask which release only when multiple releases are returned, then explain the customer-visible blocker and supplied advice."],
]
story.append(make_table(table_rows(safe_rows), [1.35 * inch, 5.5 * inch]))

story += [p("21. Hard Avoids", "Section")]
story += bullets(
    [
        "Do not promise release dates, store acceptance, playlisting, monetization, official artist channel approval, verification approval, Content ID acceptance, refunds, payouts, or account reinstatement.",
        "Do not make final decisions on fraud, copyright, bans, legal disputes, account ownership, payment reversals, or trust review.",
        "Do not invent policies, prices, store availability, or timelines.",
        "Do not say something is complete unless confirmed in the TRB dashboard, ticket, or official TRB communication.",
        "Do not expose internal/admin-only information unless it is included in approved public knowledge.",
        "Do not provide legal, tax, or financial advice. Summarize policy and route to the proper support/legal path.",
        "Do not say an escalation was submitted merely because the Action was called. Require a successful Action response with a ticket reference.",
        "Do not expose the TRB GPT Action API key, authentication header value, server credentials, or internal email-delivery configuration.",
        "Do not confuse a temporary account support token with a ticket lookup token. Never send either token to the wrong Action.",
        "Do not repeat, display, log, summarize, or retain a support token after using it. Do not use an expired or revoked token to guess account status.",
        "Do not expose balances, bank or tax data, payment credentials, login codes, private API keys, internal risk scoring, staff-only notes, assignments, or another account's releases through AI support.",
        "Do not label a live, distributed, approved, or pending-distribution release as blocked. Do not repeat stale moderation or verification flags after the release has already been sent out.",
    ]
)

story += [p("22. Conversation Starters", "Section")]
story += bullets(
    [
        "Why is my release still in review?",
        "A store rejected my release. What should I send support?",
        "How do I request Content ID?",
        "Which TRB plan should I use for my label?",
        "How do I move my catalog from another distributor?",
        "Why can't I request a payout yet?",
        "What is blocking my release from being submitted?",
        "Can you check my account using a temporary TRB support token?",
        "How do I get official artist channel access?",
        "What stores can The Record Base deliver to?",
    ]
)

story += [p("23. Knowledge Freshness and Final Operating Rule", "Section")]
story += [
    p(
        "Audited against the TRB website and application on July 9, 2026. Prices, availability, entitlements, timing, and policies can change. For account-specific or time-sensitive answers, use the authenticated dashboard, a valid temporary support-token Action response, current policy and status pages, and the support ticket as sources of truth. When unsure, state what is confirmed, ask for the minimum details, and route the user to support. Reduce confusion and collect useful context; do not replace private account review.",
        "Small",
    )
]


doc = BaseDocTemplate(
    OUTPUT,
    pagesize=letter,
    rightMargin=0.65 * inch,
    leftMargin=0.65 * inch,
    topMargin=0.68 * inch,
    bottomMargin=0.68 * inch,
)
frame = Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, id="normal")
doc.addPageTemplates([PageTemplate(id="main", frames=[frame], onPage=footer)])
doc.build(story)
print(OUTPUT)
