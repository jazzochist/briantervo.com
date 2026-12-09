/**
 * Structured site content for briantervo.com.
 * Edit this file to update recordings, shows, gallery photos, or AI capabilities.
 */

window.BT_SITE_DATA = {
  contact: {
    email: "briantervo@gmail.com",
    location: "Rochester, New York",
    venmoUrl: "https://venmo.com/code?user_id=2739397510299648396&created=1776197606",
    bookingFormUrl: "https://docs.google.com/forms/d/1uJr7s2G2APF-QL0ME-B14A9bZF0iKXu7JYIzuqwYiIE/viewform",
    commentsFormUrl: "https://docs.google.com/forms/d/1Xn0P_Xj-qa52sainLWThgEqavVGo1f74VcuV1j6hBw4/viewform",
    calendarEmbedUrl: "https://calendar.google.com/calendar/embed?src=2ilohnrfris575e2bklakl5lns%40group.calendar.google.com&ctz=America%2FNew_York&mode=AGENDA&showTitle=0&showPrint=0&showCalendars=0",
    calendarPublicUrl: "https://calendar.google.com/calendar/u/0/r?cid=2ilohnrfris575e2bklakl5lns@group.calendar.google.com",
  },

  recordings: [
    {
      id: "second-life",
      title: "Second Life",
      composer: "Brian Tervo",
      context: "Master's Recital · Frost School of Music (2006)",
      category: "Original Composition",
      duration: "9:35",
      src: "assets/audio/Second_Life.mp3",
      driveUrl: "https://drive.google.com/file/d/1m_09XD5Rj6d21jkIpaVyhVE_ct7Sfdfh/view",
    },
    {
      id: "esprit",
      title: "Esprit",
      composer: "Brian Tervo",
      context: "Original Jazz Composition",
      category: "Original Composition",
      duration: "4:36",
      src: "assets/audio/Esprit.mp3",
      driveUrl: "https://drive.google.com/file/d/1E6PAHc5Kzc7wNih54uwPQT7W4MaM5pZ0/view",
    },
    {
      id: "remembering-cindy",
      title: "Remembering Cindy",
      composer: "Brian Tervo",
      context: "Original Jazz Ballad · 2007",
      category: "Original Composition",
      duration: "3:41",
      src: "assets/audio/Remembering_Cindy.mp3",
      driveUrl: "https://drive.google.com/file/d/1wu9DLiKeIc6AxvzLF56JeBX315Q1pkKO/view",
    },
    {
      id: "teen-town",
      title: "Teen Town",
      composer: "Jaco Pastorius",
      context: "Jazz Fusion Arrangement · 2007",
      category: "Arrangement",
      duration: "2:14",
      src: "assets/audio/Teen_Town.mp3",
      driveUrl: "https://drive.google.com/file/d/1-_iVYaZih-mHTM60hCx1qSGsXnvdjkXi/view",
    },
    {
      id: "i-want-it-that-way",
      title: "I Want It That Way",
      composer: "arr. Brian Tervo",
      context: "Contemporary Instrumental Arrangement",
      category: "Arrangement",
      duration: "2:52",
      src: "assets/audio/I_Want_It_That_Way.mp3",
      driveUrl: "https://drive.google.com/file/d/1FepjYPV0mwsTUl7oSYixDkwlcD-49i1v/view",
    },
    {
      id: "tale-of-the-taut-torus",
      title: "Tale of the Taut Torus",
      composer: "Brian Tervo",
      context: "Original Miniature · Composition",
      category: "Original Composition",
      duration: "0:56",
      src: "assets/audio/Tale_of_the_Taut_Torus.mp3",
      driveUrl: "https://drive.google.com/file/d/18gss7IMquex-bTDwRIxH0X78C-lKS8pk/view",
    },
  ],

  shows: {
    upcoming: [
      {
        month: "DEC",
        day: "23",
        year: "2026",
        act: "Bryan Dwyer Band",
        venue: "Faircraft Brauhaus",
        city: "Fairport, NY",
        time: "8:00 PM – 10:00 PM EST",
        isoStart: "20261223T200000",
        isoEnd: "20261223T220000",
      },
      {
        month: "JAN",
        day: "09",
        year: "2027",
        act: "Bryan Dwyer Band",
        venue: "Pleasure Lanes Bowling Alley",
        city: "Rochester Area, NY",
        time: "9:00 PM – 12:00 AM EST",
        isoStart: "20270109T210000",
        isoEnd: "20270110T000000",
      },
    ],
    recent: [
      {
        month: "NOV",
        day: "14",
        year: "2026",
        act: "Bryan Dwyer Band",
        venue: "Faircraft Brauhaus",
        city: "Fairport, NY",
        time: "7:00 PM – 9:00 PM",
      },
      {
        month: "OCT",
        day: "31",
        year: "2026",
        act: "Bryan Dwyer Trio",
        venue: "Birdhouse Brewing Company",
        city: "Honeoye, NY",
        time: "6:00 PM – 9:00 PM",
      },
      {
        month: "OCT",
        day: "16",
        year: "2026",
        act: "Bryan Dwyer Band",
        venue: "Rochester Beer & Park",
        city: "Rochester, NY",
        time: "7:00 PM – 10:00 PM",
      },
      {
        month: "OCT",
        day: "09",
        year: "2026",
        act: "Bryan Dwyer Band",
        venue: "Dinosaur Bar-B-Que",
        city: "Rochester, NY",
        time: "8:00 PM – 10:00 PM",
      },
      {
        month: "SEP",
        day: "12",
        year: "2026",
        act: "Bryan Dwyer Band",
        venue: "Knucklehead Craft Brewing",
        city: "Webster, NY",
        time: "6:00 PM – 9:00 PM",
      },
      {
        month: "AUG",
        day: "15",
        year: "2026",
        act: "Duo w/ Bryan Dwyer",
        venue: "Elvio's Coffee",
        city: "Rochester, NY",
        time: "11:00 AM – 1:00 PM",
      },
    ],
  },

  aiCapabilities: [
    {
      index: "01",
      title: "Applied LLM Systems & Agentic Workflows",
      description:
        "Designing dependable multi-step AI pipelines with structured outputs, tool orchestration, context management, and automated evaluation harnesses built to survive real-world edge cases.",
      tags: ["LLM Architecture", "Evaluation Harnesses", "Prompt Engineering", "Structured Outputs"],
    },
    {
      index: "02",
      title: "Enterprise Data, Observability & Automation",
      description:
        "Rooted in years of enterprise incident resolution, query engineering, and certified RPA, turning complex operational data across SQL, Splunk, and BI stacks into clear, automated workflows.",
      tags: ["SQL & Splunk", "Power BI", "RPA / UiPath", "Workflow Automation"],
    },
    {
      index: "03",
      title: "Multimodal Document & Knowledge Intelligence",
      description:
        "Transforming sprawling legacy materials (handwritten study archives, scanned PDFs, technical runbooks, and audio) into citation-backed, searchable knowledge bases with strict provenance.",
      tags: ["Vision-Language Models", "RAG & Indexing", "Archival Pipelines", "Provenance QA"],
    },
    {
      index: "04",
      title: "AI Advisory, Prototyping & Team Enablement",
      description:
        "Pragmatic consulting, architecture reviews, and hands-on workshops helping organizations separate high-leverage AI engineering from hype and build lasting internal fluency.",
      tags: ["Architecture Reviews", "Rapid Prototyping", "Workshops & Training", "Music × AI Research"],
    },
  ],

  photos: [
    {
      id: "pausa-live-tenor",
      src: "assets/images/brian-pausa-live.jpg",
      alt: "Brian Tervo playing tenor saxophone live on stage at PAUSA Art House alongside Bobby Militello and upright bass",
      title: "PAUSA Art House, Buffalo",
      subtitle: "Live tenor saxophone alongside Bobby Militello and upright bass",
      category: "Live Shows",
      layout: "wide",
      focal: "center 8%",
    },
    {
      id: "keys-monochrome",
      src: "assets/images/brian-keys-bw.jpg",
      alt: "Black-and-white live stage photograph of Brian Tervo playing Korg Kross keyboard with saxophone on stand beside him",
      title: "Keys & Horn, Monochrome",
      subtitle: "Live on Korg Kross workstation with saxophone on stage stand",
      category: "Instruments & Keys",
      layout: "narrow",
      focal: "center 4%",
    },
    {
      id: "holding-tenor-sax",
      src: "assets/images/brian-holding-sax.jpg",
      alt: "Brian Tervo smiling in dark blazer holding his tenor saxophone on stage with upright bassist behind him",
      title: "Between Choruses",
      subtitle: "On the bandstand with tenor saxophone at PAUSA Art House",
      category: "Live Shows",
      layout: "half",
      focal: "center 3%",
    },
    {
      id: "outdoor-festival-sax",
      src: "assets/images/brian-outdoor-sax.jpg",
      alt: "Brian Tervo performing on tenor saxophone outdoors in black shirt and sunglasses",
      title: "Outdoor Summer Set",
      subtitle: "Live tenor saxophone feature on an outdoor stage",
      category: "Live Shows",
      layout: "half",
      focal: "center 18%",
    },
    {
      id: "horn-section-pausa",
      src: "assets/images/brian-horn-section.jpg",
      alt: "Brian Tervo playing tenor saxophone center stage flanked by alto saxophone and trumpet at PAUSA Art House",
      title: "Frontline Horn Section",
      subtitle: "Tenor saxophone flanked by alto sax and trumpet live in Buffalo",
      category: "Live Shows",
      layout: "half",
      focal: "center 20%",
    },
    {
      id: "pausa-full-stage",
      src: "assets/images/brian-pausa-stage.jpg",
      alt: "Full-stage view of the jazz sextet performing to an intimate club audience at PAUSA Art House",
      title: "Listening Room Set",
      subtitle: "Full sextet on stage at PAUSA Art House",
      category: "Live Shows",
      layout: "half",
      focal: "center 35%",
    },
    {
      id: "stand-charts",
      src: "assets/images/brian-stand-charts.jpg",
      alt: "Stage view from behind Brian's music stand showing Star People tenor folder and Wayne Shorter jazz charts",
      title: "From the Music Stand",
      subtitle: "Bandstand view with Wayne Shorter tenor charts before downbeat",
      category: "Stage & Archive",
      layout: "wide",
      focal: "center 55%",
    },
    {
      id: "sax-piano",
      src: "assets/images/saxpiano.jpg",
      alt: "Monochrome close-up of a saxophone bell resting across piano keys",
      title: "Brass & Keys",
      subtitle: "Saxophone and piano monochrome archive study",
      category: "Instruments & Keys",
      layout: "narrow",
      focal: "center center",
    },
  ],
};

/**
 * TervoTunes dynamic live-sync configuration.
 * Exposes ONLY Title and Status from the "Tunes" tab of your TervoTunes sheet.
 *
 * Option 1 (Recommended, keeps spreadsheet private):
 *   Deploy scripts/tervotunes-apps-script.gs as a Web App and paste its URL into appsScriptUrl.
 * Option 2 (Zero-script):
 *   In Google Sheets choose File -> Share -> Publish to web -> select "Tunes" -> CSV,
 *   and paste the link into publishedCsvUrl.
 */
window.BT_TERVOTUNES_CONFIG = {
  spreadsheetId: "1f8S5FF5Ik32IXWx2DMFh5_O-to54vEghUoPgqPvc-As",
  sheetName: "Tunes",
  sheetGid: "386206569",
  appsScriptUrl: "",
  publishedCsvUrl: "",
  usePublicGviz: false,
  cacheMinutes: 5,
};
