/** Curated study resources, one entry per subject tile on the Resources page. */

export interface Book { title: string; by?: string; note?: string }
export interface WebLink { label: string; url: string; note?: string }
export interface ResourceSubject {
  slug: string;
  name: string;
  emoji: string;
  /** tile colour, used as a soft tint */
  hue: number;
  blurb: string;
  /** slug of the matching question subject, to link to its previous-year questions */
  practice?: string;
  ncert: Book[];
  books: Book[];
  links: WebLink[];
  tips: string[];
}

const NCERT = 'https://ncert.nic.in/textbook.php';
const PIB = 'https://pib.gov.in';

export const RESOURCES: ResourceSubject[] = [
  {
    slug: 'polity', name: 'Polity', emoji: '⚖️', hue: 210, practice: 'polity',
    blurb: 'Constitution, Parliament, judiciary, federalism, local government and constitutional bodies.',
    ncert: [
      { title: 'Indian Constitution at Work', by: 'Class 11' },
      { title: 'Politics in India since Independence', by: 'Class 12' },
      { title: 'Democratic Politics I & II', by: 'Class 9 & 10' },
    ],
    books: [
      { title: 'Indian Polity', by: 'M. Laxmikanth', note: 'The standard reference; read it cover to cover.' },
      { title: 'Introduction to the Constitution of India', by: 'D. D. Basu' },
      { title: 'Our Constitution', by: 'Subhash C. Kashyap' },
    ],
    links: [
      { label: 'Constitution of India (official text)', url: 'https://legislative.gov.in/constitution-of-india/' },
      { label: 'PRS Legislative Research', url: 'https://prsindia.org', note: 'Bill summaries and Parliament data' },
      { label: 'Supreme Court of India', url: 'https://www.sci.gov.in' },
    ],
    tips: ['Learn the article numbers for the parts that are asked again and again: Fundamental Rights, DPSP, emergency provisions, amendment.', 'Link every new bill or judgment in the news back to the article it touches.'],
  },
  {
    slug: 'history', name: 'History', emoji: '🏛️', hue: 28, practice: 'history',
    blurb: 'Ancient, medieval and modern India, with the freedom struggle at the centre.',
    ncert: [
      { title: 'Our Pasts I–III', by: 'Class 6–8' },
      { title: 'Themes in Indian History I–III', by: 'Class 12' },
      { title: 'Ancient India', by: 'R. S. Sharma (old NCERT)' },
      { title: 'Medieval India', by: 'Satish Chandra (old NCERT)' },
      { title: 'Modern India', by: 'Bipan Chandra (old NCERT)' },
    ],
    books: [
      { title: 'A Brief History of Modern India', by: 'Rajiv Ahir (Spectrum)' },
      { title: "India's Struggle for Independence", by: 'Bipan Chandra et al.' },
      { title: 'A History of Ancient and Early Medieval India', by: 'Upinder Singh', note: 'For depth, not first reading.' },
    ],
    links: [
      { label: 'Archaeological Survey of India', url: 'https://asi.nic.in' },
      { label: 'Indian Culture portal (Ministry of Culture)', url: 'https://indianculture.gov.in' },
    ],
    tips: ['Make one timeline for modern India (1757–1947) and keep adding to it.', 'Most State PCS papers ask more modern than ancient history — weigh your time that way.'],
  },
  {
    slug: 'geography', name: 'Geography', emoji: '🌏', hue: 160, practice: 'geography',
    blurb: 'Physical, human and economic geography of the world and of India, with maps.',
    ncert: [
      { title: 'Fundamentals of Physical Geography', by: 'Class 11' },
      { title: 'India: Physical Environment', by: 'Class 11' },
      { title: 'Fundamentals of Human Geography', by: 'Class 12' },
      { title: 'India: People and Economy', by: 'Class 12' },
    ],
    books: [
      { title: 'Certificate Physical and Human Geography', by: 'G. C. Leong' },
      { title: 'Geography of India', by: 'Majid Husain' },
      { title: 'School Atlas', by: 'Oxford or Orient BlackSwan', note: 'Keep it open while you read.' },
    ],
    links: [
      { label: 'Bhuvan (ISRO geoportal)', url: 'https://bhuvan.nrsc.gov.in' },
      { label: 'India Meteorological Department', url: 'https://mausam.imd.gov.in' },
    ],
    tips: ['Locate every river, pass, national park and strait you read about on the atlas.', 'Pair physical geography with current events: cyclones, earthquakes, glaciers in the news.'],
  },
  {
    slug: 'economy', name: 'Economy', emoji: '📈', hue: 135, practice: 'economy',
    blurb: 'Macroeconomics, banking, budget, planning, poverty and social development schemes.',
    ncert: [
      { title: 'Indian Economic Development', by: 'Class 11' },
      { title: 'Introductory Macroeconomics', by: 'Class 12' },
    ],
    books: [
      { title: 'Indian Economy', by: 'Ramesh Singh' },
      { title: 'The Indian Economy', by: 'Sanjiv Verma' },
    ],
    links: [
      { label: 'Union Budget & Economic Survey', url: 'https://www.indiabudget.gov.in' },
      { label: 'Reserve Bank of India', url: 'https://www.rbi.org.in' },
      { label: 'PIB — economy releases', url: PIB },
    ],
    tips: ['Read the Economic Survey summary chapter every year.', 'Know the basics cold — repo rate, CRR, fiscal deficit, GDP vs GVA — before reading the news.'],
  },
  {
    slug: 'environment', name: 'Environment & Ecology', emoji: '🌱', hue: 100, practice: 'environment',
    blurb: 'Ecosystems, biodiversity, climate change, conservation laws and international conventions.',
    ncert: [
      { title: 'Biology — ecology chapters', by: 'Class 12' },
      { title: 'Science — Our Environment', by: 'Class 10' },
    ],
    books: [
      { title: 'Environment', by: 'Shankar IAS Academy' },
    ],
    links: [
      { label: 'Ministry of Environment, Forest and Climate Change', url: 'https://moef.gov.in' },
      { label: 'Forest Survey of India', url: 'https://fsi.nic.in', note: 'India State of Forest Report' },
      { label: 'IUCN Red List', url: 'https://www.iucnredlist.org' },
    ],
    tips: ['Make a table of national parks, tiger reserves and Ramsar sites by state.', 'Track which convention (CBD, CITES, UNFCCC, Ramsar) deals with what.'],
  },
  {
    slug: 'science', name: 'Science & Technology', emoji: '🔬', hue: 265, practice: 'science',
    blurb: 'Physics, chemistry and biology basics, plus space, defence, health and new technology.',
    ncert: [
      { title: 'Science', by: 'Class 6–10' },
      { title: 'Biology — human health and disease', by: 'Class 12' },
    ],
    books: [
      { title: "Lucent's General Science", by: 'Lucent Publications' },
    ],
    links: [
      { label: 'ISRO', url: 'https://www.isro.gov.in' },
      { label: 'Department of Science & Technology', url: 'https://dst.gov.in' },
      { label: 'PIB — science releases', url: PIB },
    ],
    tips: ['Class 6–10 science covers most static questions — revise it more than once.', 'For technology, focus on what it is and what it is used for, not the engineering.'],
  },
  {
    slug: 'art-culture', name: 'Art & Culture', emoji: '🎭', hue: 330, practice: 'history',
    blurb: 'Architecture, painting, music, dance, literature, religion and festivals of India.',
    ncert: [
      { title: 'An Introduction to Indian Art', by: 'Class 11' },
      { title: 'Living Craft Traditions of India', by: 'Class 11 (Heritage Crafts)' },
    ],
    books: [
      { title: 'Indian Art and Culture', by: 'Nitin Singhania' },
    ],
    links: [
      { label: 'Centre for Cultural Resources and Training', url: 'https://ccrtindia.gov.in' },
      { label: 'Indian Culture portal', url: 'https://indianculture.gov.in' },
      { label: 'UNESCO World Heritage sites in India', url: 'https://whc.unesco.org/en/statesparties/in' },
    ],
    tips: ['Group facts by state: dance, painting, crafts and GI tags.', 'Art & culture questions sit under History in this app — practise them there.'],
  },
  {
    slug: 'current-affairs', name: 'Current Affairs', emoji: '📰', hue: 0, practice: 'current-events',
    blurb: 'National and international news, government schemes, reports and indices.',
    ncert: [],
    books: [
      { title: 'India Year Book', by: 'Publications Division' },
      { title: 'Yojana & Kurukshetra', by: 'Monthly magazines, Publications Division' },
    ],
    links: [
      { label: 'Press Information Bureau', url: PIB },
      { label: 'PRS Legislative Research', url: 'https://prsindia.org' },
      { label: 'Publications Division', url: 'https://publicationsdivision.nic.in' },
    ],
    tips: ['Read one national newspaper daily and write short notes by subject, not by date.', 'Cover the last 12–18 months before your exam.'],
  },
  {
    slug: 'international-relations', name: 'International Relations', emoji: '🤝', hue: 190,
    blurb: "India's neighbourhood, groupings, international organisations and treaties.",
    ncert: [
      { title: 'Contemporary World Politics', by: 'Class 12' },
    ],
    books: [
      { title: 'Challenge and Strategy: Rethinking India\'s Foreign Policy', by: 'Rajiv Sikri' },
    ],
    links: [
      { label: 'Ministry of External Affairs', url: 'https://www.mea.gov.in' },
      { label: 'United Nations', url: 'https://www.un.org' },
    ],
    tips: ['Keep one page per grouping — members, headquarters, India\'s role.'],
  },
  {
    slug: 'up-special', name: 'Uttar Pradesh Special', emoji: '🗺️', hue: 45, practice: 'up-special',
    blurb: 'History, geography, economy, culture and schemes of Uttar Pradesh, for UPPCS.',
    ncert: [],
    books: [],
    links: [
      { label: 'Uttar Pradesh government portal', url: 'https://up.gov.in' },
      { label: 'UPPSC — notices and syllabus', url: 'https://uppsc.up.nic.in' },
    ],
    tips: ['Previous-year questions are the best guide here — practise them first and read around what they ask.', 'Track the state budget and the major state schemes each year.'],
  },
  {
    slug: 'bihar-special', name: 'Bihar Special', emoji: '🪔', hue: 15, practice: 'bihar-special',
    blurb: 'History, geography, economy and culture of Bihar, for BPSC.',
    ncert: [],
    books: [],
    links: [
      { label: 'Bihar government portal', url: 'https://state.bihar.gov.in' },
      { label: 'BPSC — notices and syllabus', url: 'https://www.bpsc.bihar.gov.in' },
    ],
    tips: ['Read the Bihar Economic Survey highlights every year.', 'Practise the previous-year questions to see which topics repeat.'],
  },
  {
    slug: 'mental-ability', name: 'Mental Ability', emoji: '🧩', hue: 290, practice: 'mental-ability',
    blurb: 'Reasoning, number series, data interpretation and basic arithmetic.',
    ncert: [
      { title: 'Mathematics', by: 'Class 6–10', note: 'For arithmetic basics.' },
    ],
    books: [
      { title: 'A Modern Approach to Verbal & Non-Verbal Reasoning', by: 'R. S. Aggarwal' },
      { title: 'Quantitative Aptitude for Competitive Examinations', by: 'R. S. Aggarwal' },
    ],
    links: [],
    tips: ['Time yourself: a minute a question is the target.', 'Learn tables to 20, squares to 30 and cubes to 15.'],
  },
];

export const NCERT_URL = NCERT;
