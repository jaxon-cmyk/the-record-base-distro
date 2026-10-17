import "../trbMusicGroup/App.css";
import Hero from "../trbMusicGroup/components/Hero";
import Navbar from "../trbMusicGroup/components/Navbar";
import HowItWorks from "../trbMusicGroup/components/HowItWorks";
import GlobalTeam from "../trbMusicGroup/components/GlobalTeam";
import Departments from "../trbMusicGroup/components/Departments";
import Awards from "../trbMusicGroup/components/Awards";
import Footer from "../trbMusicGroup/components/Footer";
import useReveal from "../trbMusicGroup/hooks/useReveal";
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema } from '../lib/seo';

export default function TRBMusicGroupHome() {
  useReveal();

  useDocumentMeta({
    title: 'TRB Music Group | Independent Record Label',
    description: 'TRB Music Group is an independent record label for selective artist relationships, release strategy, creative development, and long-term career support.',
    canonicalPath: '/trb-music-group',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'TRB Music Group', path: '/trb-music-group' },
    ]),
  });

  return (
    <div className="App">
      <Navbar />
      <main>
        <Hero />
        <HowItWorks />
        <GlobalTeam />
        <Departments />
        <Awards />
      </main>
      <Footer />
    </div>
  );
}
