import { Link } from 'react-router-dom';
import { Lock, ArrowLeft, Building2 } from 'lucide-react';
import { Button } from '../components/ui/button';

export default function EnterpriseAccessDenied() {
  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white">
      <div className="mx-auto flex min-h-screen max-w-4xl items-center justify-center px-4 py-16 sm:px-6 lg:px-8">
        <div className="w-full rounded-3xl border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.05),rgba(255,255,255,0.03))] p-8 shadow-2xl shadow-black/30">
          <div className="flex flex-col items-center text-center">
            <div className="mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-red-500/10">
              <Lock className="h-10 w-10 text-red-300" />
            </div>
            <p className="text-xs uppercase tracking-[0.35em] text-[#66a8ff]">Private Portal</p>
            <h1 className="mt-3 font-unbounded text-3xl font-bold">Enterprise Access Required</h1>
            <p className="mt-4 max-w-2xl text-sm leading-7 text-white/65">
              This portal is reserved for accounts with enterprise access. If your account has not been approved for enterprise,
              you will need a normal platform account or an invite from the team before entering this area.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button asChild className="bg-white text-black hover:bg-[#c0c0c0]">
                <a href="https://therecordbase.com">
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Go to Main Site
                </a>
              </Button>
              <Button asChild variant="outline" className="border-white/10 bg-transparent text-white hover:bg-white/[0.04]">
                <Link to="/login">
                  <Building2 className="mr-2 h-4 w-4" />
                  Sign In
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
