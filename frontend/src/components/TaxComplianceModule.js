import { ExternalLink, FileText } from 'lucide-react';
import { Button } from './ui/button';

const resources = [
  {
    label: 'Download Form W-9 (US Residents)',
    href: 'https://www.irs.gov/pub/irs-pdf/fw9.pdf',
  },
  {
    label: 'Download Form W-8BEN (International)',
    href: 'https://www.irs.gov/pub/irs-pdf/fw8ben.pdf',
  },
];

export default function TaxComplianceModule() {
  return (
    <div className="mt-6 rounded-2xl border border-white/10 bg-black/20 p-5">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0070f3]/15">
          <FileText className="h-5 w-5 text-[#66a8ff]" />
        </div>
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff]">Tax Resource Center</p>
          <h3 className="font-unbounded text-lg text-white">Choose the right IRS form</h3>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {resources.map((resource) => (
          <Button key={resource.href} asChild className="w-full bg-[#0070f3] text-white hover:bg-[#328bf6]">
            <a href={resource.href} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="h-4 w-4" />
              {resource.label}
            </a>
          </Button>
        ))}
      </div>

      <p className="mt-4 text-sm leading-6 text-gray-300">
        Not sure which to use? If you pay taxes in the USA, use W-9. If you live outside the USA, use W-8BEN.
      </p>
    </div>
  );
}
