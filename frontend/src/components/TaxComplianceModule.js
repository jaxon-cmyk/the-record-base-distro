import { ExternalLink, FileText } from 'lucide-react';
import { Button } from './ui/button';

const resources = [
  {
    label: 'Download Form W-9 (US persons)',
    href: 'https://www.irs.gov/pub/irs-pdf/fw9.pdf',
  },
  {
    label: 'Download Form W-8BEN (foreign individuals)',
    href: 'https://www.irs.gov/pub/irs-pdf/fw8ben.pdf',
  },
  {
    label: 'Download Form W-8BEN-E (foreign entities)',
    href: 'https://www.irs.gov/pub/irs-pdf/fw8bene.pdf',
  },
];

export default function TaxComplianceModule() {
  return (
    <div className="mt-6 rounded-2xl border border-white/10 bg-black/20 p-5 sm:p-6">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0070f3]/15">
          <FileText className="h-5 w-5 text-[#66a8ff]" />
        </div>
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff]">Tax Resource Center</p>
          <h3 className="font-unbounded text-lg text-white">Choose the right IRS form</h3>
        </div>
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {resources.map((resource) => (
          <div key={resource.href} className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0070f3]/15">
                <ExternalLink className="h-4 w-4 text-[#66a8ff]" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium leading-6 text-white">{resource.label}</p>
                <p className="mt-1 text-xs leading-5 text-gray-500">
                  Opens in a new tab so you can keep working in the dashboard.
                </p>
              </div>
            </div>

            <Button asChild className="mt-4 w-full justify-between whitespace-normal bg-[#0070f3] px-4 py-3 text-left text-white hover:bg-[#328bf6]">
              <a href={resource.href} target="_blank" rel="noopener noreferrer">
                <span className="block text-sm leading-5">{resource.label}</span>
                <ExternalLink className="h-4 w-4 shrink-0" />
              </a>
            </Button>
          </div>
        ))}
      </div>

      <p className="mt-4 text-sm leading-6 text-gray-300">
        Generally, US persons use W-9, foreign individuals use W-8BEN, and foreign entities use W-8BEN-E. Some entity types require a different W-8 form; check the IRS instructions or ask a tax adviser if unsure.
      </p>
    </div>
  );
}
