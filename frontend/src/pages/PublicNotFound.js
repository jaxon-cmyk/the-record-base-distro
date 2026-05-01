import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { Button } from '../components/ui/button';

export default function PublicNotFound() {
  return (
    <div className="min-h-screen bg-[#0a0a0a] px-4 py-16 text-white">
      <div className="mx-auto flex max-w-xl flex-col items-center text-center">
        <Compass className="mb-4 h-14 w-14 text-[#66a8ff]" />
        <h1 className="font-unbounded text-3xl font-bold">Page not found</h1>
        <p className="mt-3 text-sm text-gray-400">
          This public page does not exist, or the link may be misspelled.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button asChild className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
            <Link to="/">Go Home</Link>
          </Button>
          <Button asChild variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
            <Link to="/pricing">View Pricing</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
