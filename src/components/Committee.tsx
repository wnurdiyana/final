import { Fragment, useEffect, useId, useRef, useState } from "react";
import { ANIL_BIO, ASHRAF_BIO, FAHIMAH_BIO, FASEEHA_BIO, JULIANA_BIO, KASTURI_BIO, KHAIRUL_BIO, NURDIYANA_BIO, SHAHRUL_BIO, TEZARA_BIO } from "./committeeBios";

type Member = {
  role: string;
  name: string;
  affiliation?: string;
  photo?: string;
  initials: string;
  url?: string;
  summary?: { label: string; text: string }[];
  bio?: string[];
};

// Listed in order of rank. To add someone, put their photo in public/committee/
// and add an entry in the matching place below. Only role, name and initials are
// required: without a photo the card shows the initials, and without a url or bio
// it has no link or "Read more" button.
const CHAIR: Member = {
  role: "Chair",
  name: "Professor Dr. Juliana Jalaludin",
  affiliation: "Universiti Putra Malaysia (UPM)",
  photo: "/committee/juliana-jalaludin.jpg",
  initials: "JJ",
  url: "https://profile.upm.edu.my/juliana",
  summary: [
    { label: "Position", text: "Professor of Environmental Health specialising in air quality" },
    { label: "Expertise", text: "Air quality and health impact, indoor air quality, children's environmental health" },
    { label: "Highlight", text: "First Malaysian recipient of the EPIC Air Quality Fund, University of Chicago" },
  ],
  bio: JULIANA_BIO,
};

const CO_CHAIR: Member = {
  role: "Co-Chair",
  name: "Prof. Anil Namdeo",
  affiliation: "Northumbria University, Newcastle",
  photo: "/committee/anil-namdeo.jpg",
  initials: "AN",
  url: "https://researchportal.northumbria.ac.uk/en/persons/anil-namdeo/",
  summary: [
    { label: "Position", text: "Professor of Air Quality Management and Net Zero" },
    { label: "Expertise", text: "Air pollution monitoring and modelling, transport emissions, exposure and health" },
    { label: "Highlight", text: "Commissioner, Global Commission on Healthy Indoor Air" },
  ],
  bio: ANIL_BIO,
};

const SECRETARIAT: Member[] = [
  {
    role: "Secretary",
    name: "Dr. Nur Faseeha Suhaimi",
    affiliation: "Universiti Putra Malaysia (UPM)",
    photo: "/committee/nur-faseeha.jpg",
    initials: "NF",
    url: "https://profile.upm.edu.my/nurfaseeha",
    summary: [
      { label: "Position", text: "Senior Lecturer, Department of Environmental and Occupational Health" },
      { label: "Expertise", text: "Environmental pollutant exposure, epigenetics, indoor air quality, microplastics" },
      { label: "Highlight", text: "Best Oral Presenter, International Conference on Air Quality and Climate Change 2021" },
    ],
    bio: FASEEHA_BIO,
  },
  {
    role: "Treasurer",
    name: "Fahimah Hashim",
    affiliation: "Universiti Putra Malaysia (UPM)",
    photo: "/committee/fahimah-hashim.jpg",
    initials: "FH",
    url: "https://www.researchgate.net/profile/Fahimah-Hashim",
    summary: [
      { label: "Department", text: "Environmental and Occupational Health" },
      { label: "Expertise", text: "Air quality inside vehicles, particulate matter" },
      { label: "Education", text: "Master of Science" },
    ],
    bio: FAHIMAH_BIO,
  },
];

const REGISTRATION: Member[] = [
  {
    role: "Registration",
    name: "Dr. Nurul Ashraf Razali",
    affiliation: "Universiti Malaysia Terengganu (UMT)",
    initials: "NA",
    url: "https://ftkk.umt.edu.my/wp-content/uploads/2024/10/nurulashraf_cv.pdf",
    summary: [
      { label: "Position", text: "Lecturer, Faculty of Ocean Engineering Technology" },
      { label: "Expertise", text: "Biochar, eco-charcoal, energy from food waste" },
      { label: "Education", text: "PhD in Chemical Engineering" },
    ],
    bio: ASHRAF_BIO,
  },
  { role: "Registration", name: "Dr. Nor Aniza Ibrahim", photo: "/committee/nor-aniza.jpg", initials: "NI" },
];

const EXHIBITION_AND_MEDIA: Member[] = [
  {
    role: "Exhibition",
    name: "Professor Dr. Mohd Shahrul Mohd Nadzir",
    affiliation: "Universiti Kebangsaan Malaysia (UKM)",
    photo: "/committee/mohd-shahrul.jpg",
    initials: "MS",
    url: "https://ukmsarjana.ukm.my/main/lihat_profil/SzAyMDE2NA==",
    summary: [
      { label: "Department", text: "Earth and Environmental Sciences" },
      { label: "Expertise", text: "Atmospheric science, air quality, climate change, low-cost sensors" },
      { label: "Education", text: "PhD in Atmospheric Science, Universiti Malaya" },
    ],
    bio: SHAHRUL_BIO,
  },
  {
    role: "Head of Media and Publicity",
    name: "Dr. Wan Nurdiyana Wan Mansor",
    affiliation: "Universiti Malaysia Terengganu (UMT)",
    photo: "/committee/wan-nurdiyana.jpg",
    initials: "WN",
    url: "https://ftkk.umt.edu.my/wp-content/uploads/2024/10/nurdiyana_cv.pdf",
    summary: [
      { label: "Position", text: "Senior Lecturer, Faculty of Ocean Engineering Technology" },
      { label: "Expertise", text: "Marine diesel engines, alternative fuels, emissions control, air quality" },
      { label: "Highlight", text: "Honorary Secretary, Clean Air Forum Society of Malaysia (MyCAS)" },
    ],
    bio: NURDIYANA_BIO,
  },
];

const SCIENTIFIC_TEAM: Member[] = [
  {
    role: "Scientific Team",
    name: "Professor Dr. Tezara Cionita",
    affiliation: "SEGi University",
    photo: "/committee/tezara-cionita.jpg",
    initials: "TC",
    url: "https://www.researchgate.net/profile/Tezara-Cionita-2",
    summary: [
      { label: "Position", text: "Director of International Collaborations and Research" },
      { label: "Expertise", text: "Natural fibre composite materials" },
      { label: "Education", text: "PhD in Mechanical Engineering" },
    ],
    bio: TEZARA_BIO,
  },
  {
    role: "Scientific Team",
    name: "Professor Dr. Kasturi Devi Kanniah",
    affiliation: "Universiti Teknologi Malaysia (UTM)",
    photo: "/committee/kasturi-kanniah.jpg",
    initials: "KK",
    url: "https://www.utm.my/directory/staff/kasturi",
    summary: [
      { label: "Position", text: "Professor, Faculty of Built Environment and Surveying" },
      { label: "Expertise", text: "Remote sensing, atmospheric aerosols, carbon cycle, climate change" },
      { label: "Highlight", text: "Associate Editor, International Journal of Remote Sensing" },
    ],
    bio: KASTURI_BIO,
  },
  {
    role: "Scientific Team",
    name: "Dr. Khairul Nizam Mohd Isa",
    affiliation: "Universiti Kuala Lumpur (UniKL)",
    photo: "/committee/khairul-nizam.jpg",
    initials: "KN",
    url: "https://mestech.unikl.edu.my/home/academic/eosh-academic/",
    summary: [
      { label: "Position", text: "Senior Lecturer, Institute of Medical Science Technology" },
      { label: "Expertise", text: "Environmental health, indoor air quality, respiratory health of school children" },
      { label: "Education", text: "Master of Community Health Science (Environmental Health), Universiti Kebangsaan Malaysia" },
    ],
    bio: KHAIRUL_BIO,
  },
  { role: "Scientific Team", name: "Dr. Norhaziqah Kamaludin", photo: "/committee/norhaziqah.jpg", initials: "NK" },
];

// Groups under the Chair and Co-Chair, from top to bottom.
const GROUPS: { title: string; members: Member[] }[] = [
  { title: "Secretariat", members: SECRETARIAT },
  { title: "Registration", members: REGISTRATION },
  { title: "Exhibition and Media", members: EXHIBITION_AND_MEDIA },
  { title: "Scientific Team", members: SCIENTIFIC_TEAM },
];

function MemberCard({ member }: { member: Member }) {
  const cardRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [visible, setVisible] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(!member.photo);

  useEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "0px 0px -20% 0px" },
    );
    observer.observe(card);
    return () => observer.disconnect();
  }, []);

  const profileLink = { href: member.url, target: "_blank", rel: "noopener noreferrer" };
  const hasDetails = Boolean(member.photo || member.summary);
  const photoClass = `block relative ${hasDetails ? "aspect-square sm:min-h-56" : "h-32 sm:min-h-36"} sm:aspect-auto sm:h-auto sm:w-44 flex-shrink-0 overflow-hidden bg-gradient-to-b from-cyan-50 to-emerald-100`;
  const photo = (
    <div className={`committee-photo absolute inset-0 ${visible ? "is-visible" : ""}`}>
      {photoFailed ? (
        <div className="h-full w-full flex items-center justify-center bg-gradient-to-br from-primary to-secondary text-white text-6xl font-bold">
          {member.initials}
        </div>
      ) : (
        <img
          src={member.photo}
          alt=""
          onError={() => setPhotoFailed(true)}
          className="h-full w-full object-cover object-top transition-transform duration-500 group-hover:scale-105"
        />
      )}
    </div>
  );

  return (
    <div
      ref={cardRef}
      className="group w-full bg-white rounded-2xl border border-cyan-100 shadow-sm overflow-hidden flex flex-col sm:flex-row hover:shadow-xl transition-shadow"
    >
      {member.url ? (
        <a {...profileLink} aria-label={`${member.name}, open profile`} className={photoClass}>{photo}</a>
      ) : (
        <div aria-hidden="true" className={photoClass}>{photo}</div>
      )}
      <div className="p-5 flex-1 flex flex-col items-start">
        <div className="text-xs font-semibold uppercase tracking-wider text-primary mb-1">{member.role}</div>
        {member.url ? (
          <a {...profileLink} className="font-bold text-lg leading-snug mb-1 hover:text-primary hover:underline">{member.name}</a>
        ) : (
          <div className="font-bold text-lg leading-snug">{member.name}</div>
        )}
        {member.affiliation && <div className="text-sm text-muted-foreground">{member.affiliation}</div>}
        {member.summary && <dl className="w-full mt-3 pt-3 border-t border-cyan-100 space-y-2 text-sm leading-snug">
          {member.summary.map((item) => (
            <div key={item.label}>
              <dt className="text-xs font-semibold text-muted-foreground">{item.label}</dt>
              <dd className="text-foreground">{item.text}</dd>
            </div>
          ))}
        </dl>}
        {member.bio && <div className="mt-auto pt-4">
          <button
            type="button"
            onClick={() => dialogRef.current?.showModal()}
            aria-label={`Read more about ${member.name}`}
            className="px-4 py-2 rounded-full bg-accent text-accent-foreground text-sm font-semibold hover:bg-primary hover:text-primary-foreground transition-colors"
          >
            Read more
          </button>
        </div>}
      </div>

      {member.bio && <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}
        className="w-[calc(100%-2rem)] max-w-3xl max-h-[85vh] p-0 rounded-2xl bg-white text-foreground shadow-2xl overflow-y-auto overscroll-contain backdrop:bg-slate-900/60"
      >
        <div className="sticky top-0 bg-white border-b border-cyan-100 px-5 sm:px-8 py-4 flex items-center gap-4">
          {!photoFailed && <img src={member.photo} alt="" className="w-16 h-16 rounded-full object-cover object-top flex-shrink-0" />}
          <div className="flex-1 min-w-0">
            <div className="text-xs font-semibold uppercase tracking-wider text-primary">{member.role}</div>
            <h3 id={titleId} className="font-bold text-lg sm:text-xl leading-snug">
              <a {...profileLink} className="hover:text-primary hover:underline">{member.name}</a>
            </h3>
            <div className="text-sm text-muted-foreground">{member.affiliation}</div>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close"
            className="self-start w-10 h-10 rounded-full text-2xl leading-none text-muted-foreground hover:bg-cyan-50 flex-shrink-0"
          >
            ×
          </button>
        </div>
        <div className="px-5 sm:px-8 py-6 space-y-4 leading-relaxed">
          {member.bio.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
      </dialog>}
    </div>
  );
}

const LINE = "absolute bg-primary opacity-40";

// A row of cards branching from the line above. "continues" carries the line down
// between the cards to the next row.
function MemberRow({ members, continues = false }: { members: Member[]; continues?: boolean }) {
  return (
    <div className="relative w-full max-w-xl lg:max-w-5xl flex flex-wrap justify-center">
      {continues && <div aria-hidden="true" className={`${LINE} hidden lg:block inset-y-0 left-1/2 -translate-x-1/2 w-0.5`} />}
      {members.map((member, i) => (
        <div
          key={`${member.role}-${member.name}`}
          className={`relative w-full lg:w-1/2 lg:px-3 lg:pt-6 flex ${i > 0 ? "pt-6" : ""}`}
        >
          {i < 2 && (
            <>
              {members.length > 1 && (
                <div
                  aria-hidden="true"
                  className={`${LINE} hidden lg:block top-0 h-0.5 ${i === 0 ? "left-1/2 right-0" : "left-0 right-1/2"}`}
                />
              )}
              <div aria-hidden="true" className={`${LINE} hidden lg:block top-0 left-1/2 -translate-x-1/2 h-6 w-0.5`} />
            </>
          )}
          <MemberCard member={member} />
        </div>
      ))}
    </div>
  );
}

export default function Committee() {
  return (
    <div className="flex flex-col items-center">
      {/* Chair and Co-Chair share the same rank, joined by a line on wide screens. */}
      <div className="relative w-full max-w-xl lg:max-w-6xl grid lg:grid-cols-2 gap-6 lg:gap-12">
        <div aria-hidden="true" className={`${LINE} hidden lg:block top-1/2 left-1/2 -translate-x-1/2 h-0.5 w-12`} />
        <div aria-hidden="true" className={`${LINE} hidden lg:block top-1/2 bottom-0 left-1/2 -translate-x-1/2 w-0.5`} />
        <MemberCard member={CHAIR} />
        <MemberCard member={CO_CHAIR} />
      </div>

      {GROUPS.map((group, i) => (
        <Fragment key={group.title}>
          <div aria-hidden="true" className="h-8 w-0.5 bg-primary opacity-40" />
          <h3 className="mb-4 lg:mb-0 px-5 py-1.5 rounded-full bg-primary text-primary-foreground text-sm font-semibold">{group.title}</h3>
          <div aria-hidden="true" className="hidden lg:block h-6 w-0.5 bg-primary opacity-40" />
          <MemberRow members={group.members} continues={i < GROUPS.length - 1} />
        </Fragment>
      ))}
    </div>
  );
}
