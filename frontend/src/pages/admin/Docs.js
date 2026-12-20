import { useMemo, useState } from 'react';
import { Clipboard, ClipboardCheck, Download, FileText, Mail, Printer, Search, ShieldAlert, UserMinus, Users } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';

const templates = [
  {
    id: 'written-reprimand', title: 'Written Reprimand', category: 'People', icon: ShieldAlert,
    description: 'Document a policy, conduct, performance, or workplace issue and the expectations going forward.',
    body: `WRITTEN REPRIMAND\n\nDate: {{date}}\nEmployee / Contractor: {{employee_name}}\nRole: {{role}}\nManager: {{manager_name}}\n\nSubject: Written reprimand regarding {{issue_summary}}\n\nThis document records a formal concern regarding {{employee_name}}'s conduct or performance on or around {{incident_date}}. The concern is described below:\n\nIncident / concern summary:\n{{incident_details}}\n\nApplicable expectation or policy:\n{{policy_reference}}\n\nRequired correction:\nEffective immediately, {{employee_name}} is expected to {{required_correction}}. Improvement must be consistent and sustained. The company may take additional corrective action if the concern continues or if another serious issue occurs, up to and including ending the working relationship, subject to the applicable agreement and law.\n\nSupport and follow-up:\nThe next review date is {{follow_up_date}}. Questions or additional context may be directed to {{contact_name}}. This document is not a contract and does not change any applicable agreement.\n\nEmployee / contractor comments:\n{{employee_comments}}\n\nAcknowledgment of receipt:\nMy signature confirms receipt, not necessarily agreement with the contents.\n\nEmployee / Contractor signature: ____________________  Date: __________\nManager signature: _________________________________  Date: __________`,
  },
  {
    id: 'final-warning', title: 'Final Written Warning', category: 'People', icon: ShieldAlert,
    description: 'Use for a serious or repeated issue after prior coaching or discipline has been documented.',
    body: `FINAL WRITTEN WARNING\n\nDate: {{date}}\nEmployee / Contractor: {{employee_name}}\nRole: {{role}}\nManager: {{manager_name}}\n\nSubject: Final warning regarding {{issue_summary}}\n\nPrior discussion or action:\n{{prior_action_summary}}\n\nCurrent concern:\n{{incident_details}}\n\nRequired standard:\n{{employee_name}} must immediately and consistently {{required_correction}}. Any further violation of the applicable policy, failure to meet the stated standard, or retaliation related to this process may result in additional action, up to and including ending the working relationship, subject to the applicable agreement and law.\n\nFollow-up date: {{follow_up_date}}\nDecision owner: {{decision_owner}}\n\nEmployee / contractor comments:\n{{employee_comments}}\n\nAcknowledgment of receipt:\nMy signature confirms receipt, not necessarily agreement with the contents.\n\nEmployee / Contractor signature: ____________________  Date: __________\nManager signature: _________________________________  Date: __________`,
  },
  {
    id: 'performance-improvement-plan', title: 'Performance Improvement Plan', category: 'People', icon: Users,
    description: 'Set measurable expectations, support, checkpoints, and consequences for a performance issue.',
    body: `PERFORMANCE IMPROVEMENT PLAN\n\nPlan date: {{date}}\nTeam member: {{employee_name}}\nRole: {{role}}\nManager: {{manager_name}}\nPlan period: {{plan_start_date}} through {{plan_end_date}}\n\nPurpose:\nThis plan is intended to clarify the required standard, provide a fair opportunity to improve, and establish documented check-ins. It is not a guarantee of continued work.\n\nPerformance areas requiring improvement:\n1. Area: {{performance_area_1}}\n   Current gap: {{current_gap_1}}\n   Required result: {{required_result_1}}\n   Measurement / evidence: {{measurement_1}}\n\n2. Area: {{performance_area_2}}\n   Current gap: {{current_gap_2}}\n   Required result: {{required_result_2}}\n   Measurement / evidence: {{measurement_2}}\n\nSupport provided:\n{{support_and_resources}}\n\nCheck-in schedule:\n{{check_in_schedule}}\n\nCompletion standard and consequences:\nSuccessful completion requires sustained performance against the standards above during the plan period. Failure to improve, missed commitments, or additional conduct concerns may lead to further action, up to and including ending the working relationship, subject to the applicable agreement and law.\n\nTeam member comments:\n{{employee_comments}}\n\nTeam member signature: _____________________________  Date: __________\nManager signature: __________________________________  Date: __________`,
  },
  {
    id: 'incident-report', title: 'Internal Incident Report', category: 'Operations', icon: Clipboard, 
    description: 'Capture facts and follow-up for security, privacy, rights, safety, service, or customer incidents.',
    body: `INTERNAL INCIDENT REPORT\n\nReport date: {{date}}\nIncident owner: {{incident_owner}}\nSeverity: {{severity}}\nStatus: {{status}}\n\nIncident title:\n{{incident_title}}\n\nWhat happened:\n{{what_happened}}\n\nDate, time, and location / system:\n{{when_where}}\n\nPeople, accounts, releases, systems, or partners affected:\n{{affected_parties}}\n\nImmediate actions taken:\n{{immediate_actions}}\n\nEvidence and records preserved:\n{{evidence_preserved}}\n\nRoot cause or contributing factors:\n{{root_cause}}\n\nCorrective and preventive actions:\n{{corrective_actions}}\n\nNotifications or escalations:\n{{notifications}}\n\nOwner and due date for follow-up:\n{{follow_up_owner}} / {{follow_up_date}}\n\nOpen questions:\n{{open_questions}}\n\nPrepared by: {{prepared_by}}\nReviewed by: {{reviewed_by}}`,
  },
  {
    id: 'policy-acknowledgment', title: 'Policy Acknowledgment', category: 'People', icon: FileText,
    description: 'Send when a staff member needs to confirm receipt and understanding of a company policy.',
    body: `POLICY ACKNOWLEDGMENT\n\nPolicy: {{policy_title}}\nVersion: {{policy_version}}\nAcknowledgment date: {{date}}\nTeam member: {{employee_name}}\nRole: {{role}}\n\nI acknowledge that I received and reviewed the {{policy_title}} policy, version {{policy_version}}. I understand that I am responsible for following the policy and asking questions when I am unsure how it applies.\n\nQuestions or comments:\n{{employee_comments}}\n\nThis acknowledgment confirms receipt and review. It does not replace the policy, any applicable agreement, or any rights provided by law.\n\nTeam member signature: _____________________________  Date: __________\nManager / owner signature: __________________________  Date: __________`,
  },
  {
    id: 'confidentiality-acknowledgment', title: 'Confidentiality Acknowledgment', category: 'Security', icon: ShieldAlert,
    description: 'Confirm that a staff member understands how to handle non-public company and customer information.',
    body: `CONFIDENTIALITY ACKNOWLEDGMENT\n\nDate: {{date}}\nTeam member: {{employee_name}}\nRole: {{role}}\n\nI understand that my work may give me access to non-public information belonging to The Record Base, JW Systems LLC, artists, labels, customers, employees, vendors, or partners. I will use that information only for authorized work, keep it in approved systems, protect credentials and access, and not disclose it without authorization.\n\nI will promptly report suspected loss, mistaken disclosure, unauthorized access, or requests for confidential information. These responsibilities continue after my work with the company ends to the extent required by the applicable agreement and law.\n\nQuestions or exceptions approved by: {{approver_name}}\n\nTeam member signature: _____________________________  Date: __________\nOwner / manager signature: _________________________  Date: __________`,
  },
  {
    id: 'offboarding-checklist', title: 'Termination and Offboarding Checklist', category: 'People', icon: UserMinus,
    description: 'Coordinate a clean, documented, and security-conscious staff or contractor offboarding.',
    body: `TERMINATION / OFFBOARDING CHECKLIST\n\nTeam member: {{employee_name}}\nRole: {{role}}\nManager: {{manager_name}}\nLast working date: {{last_working_date}}\nOffboarding owner: {{offboarding_owner}}\n\nDecision and records\n[ ] Applicable agreement and notice requirements reviewed\n[ ] Final decision and effective date documented\n[ ] Final pay, invoice, commission, or expense items routed to the responsible owner\n[ ] Required personnel and company records retained\n\nAccess and security\n[ ] Email and admin sessions reviewed and closed\n[ ] Passwords, API keys, tokens, and shared credentials rotated where needed\n[ ] Admin roles and custom permissions removed\n[ ] Device, files, storage, and repository access reviewed\n[ ] Company equipment and credentials returned or disabled\n\nWork handoff\n[ ] Active releases, tickets, customers, vendors, and deadlines reassigned\n[ ] Documentation and passwords transferred through approved systems\n[ ] Customers and partners notified when appropriate\n[ ] Confidentiality and continuing obligations reviewed\n\nCompleted by: {{completed_by}}\nCompletion date: {{date}}\nOutstanding items / notes:\n{{outstanding_items}}`,
  },
  {
    id: 'customer-escalation', title: 'Customer or Partner Escalation Brief', category: 'Operations', icon: Mail,
    description: 'Give leadership a concise factual brief before responding to a serious customer or partner issue.',
    body: `CUSTOMER / PARTNER ESCALATION BRIEF\n\nDate: {{date}}\nPrepared by: {{prepared_by}}\nPriority: {{priority}}\nCustomer / partner: {{customer_name}}\nRelease / account / ticket: {{reference}}\n\nIssue in one sentence:\n{{issue_summary}}\n\nKnown facts and timeline:\n{{timeline}}\n\nCustomer or partner impact:\n{{impact}}\n\nWhat has already been communicated:\n{{communications_so_far}}\n\nRights, policy, security, billing, or legal considerations:\n{{risk_considerations}}\n\nRecommended response and owner:\n{{recommended_response}}\n\nApproval needed from:\n{{approval_owner}}\n\nNext update due: {{next_update_due}}`,
  },
];

const categories = ['All', ...new Set(templates.map((template) => template.category))];

export default function AdminDocs() {
  const [selectedId, setSelectedId] = useState(templates[0].id);
  const [draft, setDraft] = useState(templates[0].body);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [copied, setCopied] = useState(false);

  const visibleTemplates = useMemo(() => {
    const query = search.trim().toLowerCase();
    return templates.filter((template) => {
      if (category !== 'All' && template.category !== category) return false;
      return !query || [template.title, template.category, template.description].some((value) => value.toLowerCase().includes(query));
    });
  }, [category, search]);

  const selected = templates.find((template) => template.id === selectedId) || templates[0];

  const selectTemplate = (template) => {
    setSelectedId(template.id);
    setDraft(template.body);
    setCopied(false);
  };

  const copyDraft = async () => {
    await navigator.clipboard.writeText(draft);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const downloadDraft = () => {
    const blob = new Blob([draft], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${selected.id}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <Layout>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-cyan-500/15"><FileText className="h-6 w-6 text-cyan-300" /></div>
            <div><h1 className="font-unbounded text-2xl font-bold text-white">Owner Docs & Templates</h1><p className="text-sm text-gray-400">Reusable documents for managing The Record Base.</p></div>
          </div>
          <p className="max-w-md text-xs leading-5 text-gray-500">Replace the placeholders before sending. These templates are operational starting points, not legal advice.</p>
        </div>

        <div className="mb-6 grid gap-3 md:grid-cols-[1fr_220px]">
          <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search documents..." className="bg-surface pl-10 text-white" /></div>
          <Select value={category} onValueChange={setCategory}><SelectTrigger className="bg-surface text-white"><SelectValue /></SelectTrigger><SelectContent>{categories.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select>
        </div>

        <div className="grid gap-6 xl:grid-cols-[350px_1fr]">
          <section className="rounded-3xl border border-white/10 bg-surface p-4">
            <div className="mb-4 flex items-center justify-between"><div><h2 className="font-unbounded text-lg text-white">Templates</h2><p className="text-xs text-gray-500">{visibleTemplates.length} available</p></div><FileText className="h-5 w-5 text-gray-500" /></div>
            <div className="space-y-2">{visibleTemplates.map((template) => { const Icon = template.icon; return <button key={template.id} type="button" onClick={() => selectTemplate(template)} className={`w-full rounded-2xl border p-4 text-left transition-colors ${template.id === selectedId ? 'border-cyan-400/40 bg-cyan-400/10' : 'border-white/10 bg-black/20 hover:border-white/20'}`}><div className="flex items-start gap-3"><Icon className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" /><div><p className="font-medium text-white">{template.title}</p><p className="mt-1 text-xs text-gray-500">{template.category}</p><p className="mt-2 text-xs leading-5 text-gray-400">{template.description}</p></div></div></button>; })}</div>
          </section>

          <section className="rounded-3xl border border-white/10 bg-surface p-6">
            <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between"><div><div className="mb-2 inline-flex rounded-full bg-cyan-500/15 px-2 py-1 text-xs text-cyan-200">{selected.category}</div><h2 className="font-unbounded text-xl text-white">{selected.title}</h2><p className="mt-2 text-sm text-gray-400">{selected.description}</p></div><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={copyDraft} className="border-white/10 text-white hover:bg-white/5">{copied ? <ClipboardCheck className="mr-2 h-4 w-4 text-emerald-300" /> : <Clipboard className="mr-2 h-4 w-4" />}{copied ? 'Copied' : 'Copy'}</Button><Button variant="outline" onClick={downloadDraft} className="border-white/10 text-white hover:bg-white/5"><Download className="mr-2 h-4 w-4" />Download .txt</Button><Button variant="outline" onClick={() => window.print()} className="border-white/10 text-white hover:bg-white/5"><Printer className="mr-2 h-4 w-4" />Print / PDF</Button></div></div>
            <div><Label className="text-gray-300">Editable document</Label><Textarea value={draft} onChange={(event) => setDraft(event.target.value)} rows={26} className="mt-2 whitespace-pre-wrap bg-black/30 font-mono text-sm leading-6 text-gray-200" /></div>
            <div className="mt-4 rounded-2xl border border-amber-500/20 bg-amber-500/5 p-4 text-xs leading-5 text-amber-100/80"><strong className="text-amber-200">Before sending:</strong> replace every {'{{placeholder}}'}, confirm the facts, check the applicable agreement and law, and keep a copy in the appropriate company record.</div>
          </section>
        </div>
      </div>
    </Layout>
  );
}
