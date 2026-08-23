// Mock data for TRB Music Group — replace with real API later

export const BRAND = {
  name: "TRB Music Group",
  short: "TRB",
  tagline: "A modern music company for independent artists.",
};

// Flagship + roster artists
export const artists = [
  {
    id: "jaxon-west",
    name: "Jaxon West",
    handle: "@hijaxonwest",
    genre: "Pop / Worship",
    featured: true,
    image:
      "https://images.unsplash.com/photo-1615748562188-07be820cff5b?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA1NzB8MHwxfHNlYXJjaHw0fHxzaW5nZXIlMjBwcmVzcyUyMHBob3RvfGVufDB8fHx8MTc4NzE5NzQ1Mnww&ixlib=rb-4.1.0&q=85",
    bio: "Chairman, CEO & flagship artist of TRB Music Group. A genre-blending voice building a catalog that spans pop, worship, and beyond — released everywhere, owned entirely.",
    monthlyListeners: "2.4M",
    location: "Nashville, TN",
    releases: [
      { id: "r1", title: "God's Swagger", type: "Single", year: "2025", youtubeId: "kJQP7kiw5Fk", cover: "https://images.unsplash.com/photo-1483000805330-4eaf0a0d82da?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA1Mjh8MHwxfHNlYXJjaHwzfHxtdXNpYyUyMHByb2R1Y3Rpb258ZW58MHx8fHwxNzg3MTk3NDg0fDA&ixlib=rb-4.1.0&q=85" },
      { id: "r2", title: "With Your Love", type: "Single", year: "2025", youtubeId: "JGwWNGJdvx8", cover: "https://images.unsplash.com/photo-1633933769681-dc8d28bdeb6d?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA1Mjh8MHwxfHNlYXJjaHw0fHxtdXNpYyUyMHByb2R1Y3Rpb258ZW58MHx8fHwxNzg3MTk3NDg0fDA&ixlib=rb-4.1.0&q=85" },
      { id: "r3", title: "Jesus Is King", type: "Single", year: "2024", youtubeId: "hT_nvWreIhg", cover: "https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA0MTJ8MHwxfHNlYXJjaHwxfHxyZWNvcmRpbmclMjBzdHVkaW98ZW58MHx8fHwxNzg3MTk3NDgzfDA&ixlib=rb-4.1.0&q=85" },
      { id: "r4", title: "Holy Ground", type: "EP", year: "2024", youtubeId: "RgKAFK5djSk", cover: "https://images.unsplash.com/photo-1632582204758-5ac65783517a?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA0MTJ8MHwxfHNlYXJjaHw0fHxyZWNvcmRpbmclMjBzdHVkaW98ZW58MHx8fHwxNzg3MTk3NDgzfDA&ixlib=rb-4.1.0&q=85" },
    ],
  },
  {
    id: "nova-lane",
    name: "Nova Lane",
    handle: "@novalane",
    genre: "Alt-Pop",
    featured: false,
    image:
      "https://images.unsplash.com/photo-1532123675048-773bd75df1b4?crop=entropy&cs=srgb&fm=jpg&ixid=M3w3NTY2NzR8MHwxfHNlYXJjaHwxfHxtdXNpYyUyMGFydGlzdCUyMHBvcnRyYWl0fGVufDB8fHx8MTc4NzE5NzQ1Mnww&ixlib=rb-4.1.0&q=85",
    monthlyListeners: "890K",
    location: "Los Angeles, CA",
    releases: [{ id: "n1", title: "Neon Hours", type: "Single", year: "2025", youtubeId: "9bZkp7q19f0", cover: "" }],
  },
  {
    id: "marcus-vale",
    name: "Marcus Vale",
    handle: "@marcusvale",
    genre: "Hip-Hop / R&B",
    featured: false,
    image:
      "https://images.unsplash.com/photo-1614276101470-329e78630ece?crop=entropy&cs=srgb&fm=jpg&ixid=M3w3NTY2NzR8MHwxfHNlYXJjaHw0fHxtdXNpYyUyMGFydGlzdCUyMHBvcnRyYWl0fGVufDB8fHx8MTc4NzE5NzQ1Mnww&ixlib=rb-4.1.0&q=85",
    monthlyListeners: "1.1M",
    location: "Atlanta, GA",
    releases: [{ id: "m1", title: "Cold Summer", type: "Album", year: "2025", youtubeId: "OPf0YbXqDm0", cover: "" }],
  },
  {
    id: "isla-reyes",
    name: "Isla Reyes",
    handle: "@islareyes",
    genre: "Latin Pop",
    featured: false,
    image:
      "https://images.pexels.com/photos/28385160/pexels-photo-28385160.jpeg?auto=compress&cs=tinysrgb&dpr=2&h=650&w=940",
    monthlyListeners: "3.2M",
    location: "Miami, FL",
    releases: [{ id: "i1", title: "Corazón", type: "Single", year: "2025", youtubeId: "kJQP7kiw5Fk", cover: "" }],
  },
  {
    id: "the-gallows",
    name: "The Gallows",
    handle: "@thegallows",
    genre: "Indie Rock",
    featured: false,
    image:
      "https://images.pexels.com/photos/31833615/pexels-photo-31833615.jpeg?auto=compress&cs=tinysrgb&dpr=2&h=650&w=940",
    monthlyListeners: "640K",
    location: "London, UK",
    releases: [{ id: "g1", title: "Static Bloom", type: "EP", year: "2024", youtubeId: "fJ9rUzIMcZQ", cover: "" }],
  },
  {
    id: "kai-mori",
    name: "Kai Mori",
    handle: "@kaimori",
    genre: "Electronic",
    featured: false,
    image:
      "https://images.unsplash.com/photo-1574892591041-905fbbd00515?crop=entropy&cs=srgb&fm=jpg&ixid=M3w3NTY2NzR8MHwxfHNlYXJjaHwzfHxtdXNpYyUyMGFydGlzdCUyMHBvcnRyYWl0fGVufDB8fHx8MTc4NzE5NzQ1Mnww&ixlib=rb-4.1.0&q=85",
    monthlyListeners: "770K",
    location: "Tokyo, JP",
    releases: [{ id: "k1", title: "Afterglow", type: "Single", year: "2025", youtubeId: "CevxZvSJLk8", cover: "" }],
  },
  {
    id: "sable-rae",
    name: "Sable Rae",
    handle: "@sablerae",
    genre: "Soul",
    featured: false,
    image:
      "https://images.unsplash.com/photo-1559519530-ae79fe5bffc8?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA1NzB8MHwxfHNlYXJjaHwzfHxzaW5nZXIlMjBwcmVzcyUyMHBob3RvfGVufDB8fHx8MTc4NzE5NzQ1Mnww&ixlib=rb-4.1.0&q=85",
    monthlyListeners: "1.4M",
    location: "Chicago, IL",
    releases: [{ id: "s1", title: "Golden Hour", type: "Single", year: "2025", youtubeId: "RgKAFK5djSk", cover: "" }],
  },
  {
    id: "dax-orion",
    name: "Dax Orion",
    handle: "@daxorion",
    genre: "Country",
    featured: false,
    image:
      "https://images.unsplash.com/photo-1520872024865-3ff2805d8bb3?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA1NzB8MHwxfHNlYXJjaHwxfHxzaW5nZXIlMjBwcmVzcyUyMHBob3RvfGVufDB8fHx8MTc4NzE5NzQ1Mnww&ixlib=rb-4.1.0&q=85",
    monthlyListeners: "520K",
    location: "Austin, TX",
    releases: [{ id: "d1", title: "Dust & Gold", type: "Single", year: "2024", youtubeId: "hT_nvWreIhg", cover: "" }],
  },
];

export const platforms = [
  "Spotify", "Apple Music", "YouTube", "TikTok", "Instagram",
  "Deezer", "TIDAL", "Amazon", "Pandora", "SoundCloud",
];

export const services = [
  { no: "01", title: "Distribution", desc: "Release to 450+ stores, social platforms, and international destinations from one dashboard." },
  { no: "02", title: "Release Links", desc: "Generate clean smart links and pre-save pages around every campaign." },
  { no: "03", title: "Analytics", desc: "Monitor streams, sales, audience activity, and catalog movement in real time." },
  { no: "04", title: "Royalties", desc: "Track earnings, payouts, and splits — money movement from one account." },
  { no: "05", title: "Team Workflow", desc: "Give labels, managers, and collaborators the right view of every release." },
  { no: "06", title: "Awards", desc: "Display official TRB milestones and public recognition when artists qualify." },
  { no: "07", title: "Developer API", desc: "Connect external workflows, mobile apps, and catalog tools with scoped access." },
];

export const paths = [
  { title: "Artists", desc: "Start with one release and a simple public launch path. You keep ownership.", cta: "Start Free" },
  { title: "Labels", desc: "Manage releases, branding, rosters, and full team visibility.", cta: "Explore Labels" },
  { title: "Enterprise", desc: "Move catalogs, connect APIs, and build a private operating layer.", cta: "Book Demo" },
];

export const testimonials = [
  { quote: "It is simply the best home for an independent artist in the business.", name: "Jaxon West", role: "Independent Artist" },
  { quote: "TRB has helped us with every single one of our releases — flawless.", name: "Holy House Records", role: "Small Label" },
  { quote: "They helped transfer our entire catalog and saved us money in the process.", name: "Mennenga Records", role: "Enterprise" },
];

export const news = [
  {
    id: "vevo",
    tag: "Product",
    title: "VEVO Video Distribution Is Here",
    excerpt: "Vevo video distribution has arrived at TRB Music Group — deliver official videos alongside your audio releases.",
    image: "https://images.unsplash.com/photo-1657208431551-cbf415b8ef26?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjAxODF8MHwxfHNlYXJjaHwxfHxjb25jZXJ0JTIwc3RhZ2UlMjBsaWdodHN8ZW58MHx8fHwxNzg3MTk3NDg0fDA&ixlib=rb-4.1.0&q=85",
    date: "Jul 2025",
  },
  {
    id: "jaxon-ceo",
    tag: "Company",
    title: "Jaxon West Appointed Chairman & CEO of TRB Music Group",
    excerpt: "Jaxon West has been appointed to the board of directors as CEO and Chairman of TRB Music Group.",
    image: "https://images.unsplash.com/photo-1573339887617-d674bc961c31?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjAxODF8MHwxfHNlYXJjaHw0fHxjb25jZXJ0JTIwc3RhZ2UlMjBsaWdodHN8ZW58MHx8fHwxNzg3MTk3NDg0fDA&ixlib=rb-4.1.0&q=85",
    date: "Jun 2025",
  },
  {
    id: "milestone",
    tag: "Milestone",
    title: "TRB Roster Surpasses 10 Billion Streams",
    excerpt: "Our independent roster has collectively passed 10 billion lifetime streams across all platforms.",
    image: "https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA0MTJ8MHwxfHNlYXJjaHwxfHxyZWNvcmRpbmclMjBzdHVkaW98ZW58MHx8fHwxNzg3MTk3NDgzfDA&ixlib=rb-4.1.0&q=85",
    date: "May 2025",
  },
];

export const stats = [
  { value: "450+", label: "Platforms & stores" },
  { value: "10B+", label: "Streams delivered" },
  { value: "100%", label: "Ownership retained" },
  { value: "24/7", label: "Artist support" },
];

export const studioImages = [
  "https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA0MTJ8MHwxfHNlYXJjaHwxfHxyZWNvcmRpbmclMjBzdHVkaW98ZW58MHx8fHwxNzg3MTk3NDgzfDA&ixlib=rb-4.1.0&q=85",
  "https://images.unsplash.com/photo-1632582204758-5ac65783517a?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA0MTJ8MHwxfHNlYXJjaHw0fHxyZWNvcmRpbmclMjBzdHVkaW98ZW58MHx8fHwxNzg3MTk3NDgzfDA&ixlib=rb-4.1.0&q=85",
  "https://images.unsplash.com/photo-1483000805330-4eaf0a0d82da?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA1Mjh8MHwxfHNlYXJjaHwzfHxtdXNpYyUyMHByb2R1Y3Rpb258ZW58MHx8fHwxNzg3MTk3NDg0fDA&ixlib=rb-4.1.0&q=85",
  "https://images.unsplash.com/photo-1633933769681-dc8d28bdeb6d?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA1Mjh8MHwxfHNlYXJjaHw0fHxtdXNpYyUyMHByb2R1Y3Rpb258ZW58MHx8fHwxNzg3MTk3NDg0fDA&ixlib=rb-4.1.0&q=85",
];

export const stages = [
  {
    id: "core",
    name: "TRB Core",
    tagline: "Artists with a trajectory, building fans and their story in interesting ways.",
    entry: "Join through a trusted referral or our online A&R submission process.",
    services: [
      { title: "Distribution", desc: "Distribute to every major DSP and digital store across 200+ territories. Keep 85% of your revenue and the freedom to leave whenever you want." },
      { title: "TRB Analytics", desc: "Flip streams into insights \u2014 skip rates, completions, playlist history, and more from the most comprehensive analytics layer in music." },
      { title: "A&R Discovery", desc: "Our global A&R team monitors everything and searches for chances to lend a hand to artists gaining traction in interesting ways." },
    ],
  },
  {
    id: "plus",
    name: "TRB+",
    tagline: "A smaller group of artists we think are on the verge.",
    entry: "Most artists reach this stage by being upstreamed from TRB Core.",
    services: [
      { title: "Dedicated Rep", desc: "A point person at TRB to call your own \u2014 fool-proofing releases, refining campaigns, and keeping you on best practices." },
      { title: "Project Funding", desc: "When we see momentum, we contribute funding to your project. You control the budget and are free to make your next move after the campaign." },
      { title: "Synch & Playlisting", desc: "Our global team seeks placements in key playlists, film & TV, ads, and trailers \u2014 anywhere we can help you get exposure." },
    ],
  },
  {
    id: "recordings",
    name: "TRB Recordings",
    tagline: "For artists ready to leverage the power of our global record label.",
    entry: "We build a recording deal customized to you \u2014 you always own 100% of your masters.",
    services: [
      { title: "Elevated Funding", desc: "We put up money; you approve the budget, keep creative control, and own 100% of your masters. You always keep the lion's share." },
      { title: "Worldwide Marketing", desc: "The muscle of our global marketing team \u2014 digital campaigns, brand collaborations, visual production, and whatever pushes your project up the charts." },
      { title: "Global Promotion", desc: "We refine your vision and spread it to the partners that matter most \u2014 from ads to Today's Top Hits to Top 40 radio." },
    ],
  },
];

export const principles = [
  "We follow your vision",
  "You own everything",
  "You keep the lion's share of profits",
  "You see everything we see",
  "You're never locked long-term",
  "You have the final say",
];

export const manifesto = [
  "For most of music's history, gatekeepers controlled which artists were heard, and on what terms. They built complicated systems that worked in their favor, and forced artists to compromise who they were and how they were rewarded. \u201cThat's just the way it is,\u201d they said.",
  "Not anymore.",
  "Streaming isn't just a new way to sell records \u2014 it's a complete shift in how the music industry should work. The next generation of artists and entrepreneurs are already paving a path forward, shaping culture and building empires on their own terms.",
  "TRB Music Group is here to fuel this movement. We're investing in teams and technology around the globe to power independent artists with ownership, freedom and control. Without compromise.",
];

export const departments = [
  "Global Release Planning",
  "Digital Strategy",
  "Worldwide Playlisting",
  "Artist Marketing",
  "Funding",
  "Creative Support",
  "Radio Promotion",
  "Synch & Licensing",
  "Digital & Physical Distribution",
];

// Company news / updates masonry tiles (no artists listed)
export const awards = [
  {
    id: "aw1",
    kind: "image",
    title: "VEVO Video Distribution Is Here",
    sub: "Deliver official videos alongside audio",
    image: "https://images.unsplash.com/photo-1657208431551-cbf415b8ef26?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjAxODF8MHwxfHNlYXJjaHwxfHxjb25jZXJ0JTIwc3RhZ2UlMjBsaWdodHN8ZW58MHx8fHwxNzg3MTk3NDg0fDA&ixlib=rb-4.1.0&q=85",
    span: "tall",
  },
  {
    id: "aw2",
    kind: "text",
    title: "TRB Music Group now delivers to 450+ stores, social platforms, and international destinations.",
    sub: "Release Everywhere",
    handle: "TRB",
  },
  {
    id: "aw3",
    kind: "image",
    title: "Inside the TRB delivery layer",
    sub: "One clean operating layer",
    image: "https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA0MTJ8MHwxfHNlYXJjaHwxfHxyZWNvcmRpbmclMjBzdHVkaW98ZW58MHx8fHwxNzg3MTk3NDgzfDA&ixlib=rb-4.1.0&q=85",
    span: "wide",
  },
  {
    id: "aw4",
    kind: "image",
    title: "Real-time analytics",
    sub: "Streams, sales & audience",
    image: "https://images.unsplash.com/photo-1633933769681-dc8d28bdeb6d?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA1Mjh8MHwxfHNlYXJjaHw0fHxtdXNpYyUyMHByb2R1Y3Rpb258ZW58MHx8fHwxNzg3MTk3NDg0fDA&ixlib=rb-4.1.0&q=85",
    span: "normal",
  },
  {
    id: "aw5",
    kind: "image",
    title: "Global playlisting team",
    sub: "Worldwide pitching",
    image: "https://images.unsplash.com/photo-1573339887617-d674bc961c31?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjAxODF8MHwxfHNlYXJjaHw0fHxjb25jZXJ0JTIwc3RhZ2UlMjBsaWdodHN8ZW58MHx8fHwxNzg3MTk3NDg0fDA&ixlib=rb-4.1.0&q=85",
    span: "normal",
  },
  {
    id: "aw6",
    kind: "text",
    title: "You keep ownership of everything you create \u2014 and the lion's share of the profits.",
    sub: "No Compromise",
    handle: "TRB",
  },
  {
    id: "aw7",
    kind: "image",
    title: "Funding & creative support",
    sub: "Invest in your next release",
    image: "https://images.unsplash.com/photo-1483000805330-4eaf0a0d82da?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA1Mjh8MHwxfHNlYXJjaHwzfHxtdXNpYyUyMHByb2R1Y3Rpb258ZW58MHx8fHwxNzg3MTk3NDg0fDA&ixlib=rb-4.1.0&q=85",
    span: "tall",
  },
  {
    id: "aw8",
    kind: "image",
    title: "Synch & licensing",
    sub: "Film, TV & brand placements",
    image: "https://images.unsplash.com/photo-1632582204758-5ac65783517a?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA0MTJ8MHwxfHNlYXJjaHw0fHxyZWNvcmRpbmclMjBzdHVkaW98ZW58MHx8fHwxNzg3MTk3NDgzfDA&ixlib=rb-4.1.0&q=85",
    span: "wide",
  },
];
