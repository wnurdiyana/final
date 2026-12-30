import { useEffect, useRef, useState } from "react";

type Member = {
  role: string;
  name: string;
  affiliation: string;
  photo: string;
  initials: string;
  url: string;
  summary: { label: string; text: string }[];
};

// Listed in order of rank. To add someone, put their photo in public/committee/
// and add an entry in the matching place below.
const CHAIRMAN: Member = {
  role: "Chairman",
  name: "Professor Dr. Juliana Jalaludin",
  affiliation: "Universiti Putra Malaysia (UPM)",
  photo: "/committee/juliana-jalaludin.jpg",
  initials: "JJ",
  url: "https://profile.upm.edu.my/juliana",
  summary: [
    { label: "Position", text: "Professor, Faculty of Medicine and Health Sciences" },
    { label: "Expertise", text: "Air quality and health impact, indoor air quality, children's environmental health" },
    { label: "Highlight", text: "More than 150 journal papers since 2010" },
  ],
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
    { label: "Highlight", text: "Member of the UK Government's Air Quality Expert Group (DEFRA)" },
  ],
};

// Shown side by side under the Chairman and Co-Chair, in this order. Add Technical,
// Logistic, Registration & Protocol, etc. here.
const HEADS: Member[] = [
  {
    role: "Scientific Committee",
    name: "Dr. Khairul Nizam Mohd Isa",
    affiliation: "Universiti Kuala Lumpur (UniKL)",
    photo: "/committee/khairul-nizam.jpg",
    initials: "KN",
    url: "https://mestech.unikl.edu.my/home/academic/eosh-academic/",
    summary: [
      { label: "Position", text: "Senior Lecturer, Institute of Medical Science Technology" },
      { label: "Expertise", text: "Environmental health" },
      { label: "Education", text: "Master of Community Health Science (Environmental Health), Universiti Kebangsaan Malaysia" },
    ],
  },
  {
    role: "Head of Media",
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
  },
];

function MemberCard({ member }: { member: Member }) {
  const cardRef = useRef<HTMLAnchorElement>(null);
  const [visible, setVisible] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);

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

  return (
    <a
      ref={cardRef}
      href={member.url}
      target="_blank"
      rel="noopener noreferrer"
      className="group w-full bg-white rounded-2xl border border-cyan-100 shadow-sm overflow-hidden flex flex-col sm:flex-row hover:shadow-xl hover:-translate-y-1 transition-all"
    >
      <div className="relative aspect-square sm:aspect-auto sm:w-44 sm:min-h-56 flex-shrink-0 overflow-hidden bg-gradient-to-b from-cyan-50 to-emerald-100">
        <div className={`committee-photo absolute inset-0 ${visible ? "is-visible" : ""}`}>
          {photoFailed ? (
            <div className="h-full w-full flex items-center justify-center bg-gradient-to-br from-primary to-secondary text-white text-6xl font-bold">
              {member.initials}
            </div>
          ) : (
            <img
              src={member.photo}
              alt={member.name}
              onError={() => setPhotoFailed(true)}
              className="h-full w-full object-cover object-top transition-transform duration-500 group-hover:scale-105"
            />
          )}
        </div>
      </div>
      <div className="p-5 flex-1">
        <div className="text-xs font-semibold uppercase tracking-wider text-primary mb-1">{member.role}</div>
        <div className="font-bold text-lg leading-snug mb-1 group-hover:text-primary group-hover:underline">{member.name}</div>
        <div className="text-sm text-muted-foreground">{member.affiliation}</div>
        <dl className="mt-3 pt-3 border-t border-cyan-100 space-y-2 text-sm leading-snug">
          {member.summary.map((item) => (
            <div key={item.label}>
              <dt className="text-xs font-semibold text-muted-foreground">{item.label}</dt>
              <dd className="text-foreground">{item.text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </a>
  );
}

const LINE = "absolute bg-primary opacity-40";

export default function Committee() {
  return (
    <div className="flex flex-col items-center">
      {/* Chairman and Co-Chair share the same rank, joined by a line on wide screens. */}
      <div className="relative w-full max-w-xl lg:max-w-6xl grid lg:grid-cols-2 gap-6 lg:gap-12">
        <div aria-hidden="true" className={`${LINE} hidden lg:block top-1/2 left-1/2 -translate-x-1/2 h-0.5 w-12`} />
        <div aria-hidden="true" className={`${LINE} hidden lg:block top-1/2 bottom-0 left-1/2 -translate-x-1/2 w-0.5`} />
        <MemberCard member={CHAIRMAN} />
        <MemberCard member={CO_CHAIR} />
      </div>
      <div aria-hidden="true" className="h-8 w-0.5 bg-primary opacity-40" />

      <div className="w-full max-w-xl lg:max-w-5xl flex flex-wrap justify-center">
        {HEADS.map((member, i) => (
          <div
            key={`${member.role}-${member.name}`}
            className={`relative w-full lg:w-1/2 lg:px-3 lg:pt-6 flex ${i > 0 ? "pt-6" : ""}`}
          >
            {i < 2 && (
              <>
                {HEADS.length > 1 && (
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
    </div>
  );
}
