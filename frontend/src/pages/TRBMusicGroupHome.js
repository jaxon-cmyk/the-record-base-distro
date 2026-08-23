import "../trbMusicGroup/App.css";
import { useEffect } from "react";
import Hero from "../trbMusicGroup/components/Hero";
import Navbar from "../trbMusicGroup/components/Navbar";
import HowItWorks from "../trbMusicGroup/components/HowItWorks";
import GlobalTeam from "../trbMusicGroup/components/GlobalTeam";
import Departments from "../trbMusicGroup/components/Departments";
import Awards from "../trbMusicGroup/components/Awards";
import Footer from "../trbMusicGroup/components/Footer";
import useReveal from "../trbMusicGroup/hooks/useReveal";

export default function TRBMusicGroupHome() {
  useReveal();

  useEffect(() => {
    document.title = "TRB Music Group";
  }, []);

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
