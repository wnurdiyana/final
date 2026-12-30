import { useEffect, useRef, useState } from "react";

type Member = {
  role: string;
  name: string;
  affiliation: string;
  photo: string;
  initials: string;
  url: string;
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
};

const CO_CHAIR: Member = {
  role: "Co-Chair",
  name: "Prof. Anil Namdeo",
  affiliation: "Northumbria University, Newcastle",
  photo: "/committee/anil-namdeo.jpg",
  initials: "AN",
  url: "https://researchportal.northumbria.ac.uk/en/persons/anil-namdeo/",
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
  },
  {
    role: "Head of Media",
    name: "Dr. Wan Nurdiyana Wan Mansor",
    affiliation: "Universiti Malaysia Terengganu (UMT)",
    photo: "/committee/wan-nurdiyana.jpg",
    initials: "WN",
    url: "https://ftkk.umt.edu.my/wp-content/uploads/2024/10/nurdiyana_cv.pdf",
  },
];

function MemberCard({ member, className = "" }: { member: Member; className?: string }) {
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
      className={`group w-full bg-white rounded-2xl border border-cyan-100 shadow-sm overflow-hidden flex flex-col text-center hover:shadow-xl hover:-translate-y-1 transition-all ${className}`}
    >
      <div className="aspect-[4/5] overflow-hidden bg-gradient-to-b from-cyan-50 to-emerald-100">
        <div className={`committee-photo h-full w-full ${visible ? "is-visible" : ""}`}>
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
      <div className="p-4 flex flex-col flex-1">
        <div className="text-xs font-semibold uppercase tracking-wider text-primary mb-2">{member.role}</div>
        <div className="font-bold text-base leading-snug mb-1 group-hover:text-primary group-hover:underline">{member.name}</div>
        <div className="text-sm text-muted-foreground">{member.affiliation}</div>
      </div>
    </a>
  );
}

export default function Committee() {
  return (
    <div className="flex flex-col items-center">
      {/* Chairman and Co-Chair share the same rank, joined by a line. */}
      <div className="relative w-full max-w-lg grid grid-cols-2 gap-4 sm:gap-12">
        <div aria-hidden="true" className="absolute top-1/2 left-1/2 -translate-x-1/2 h-0.5 w-4 sm:w-12 bg-primary opacity-40" />
        <div aria-hidden="true" className="absolute top-1/2 bottom-0 left-1/2 -translate-x-1/2 w-0.5 bg-primary opacity-40" />
        <MemberCard member={CHAIRMAN} />
        <MemberCard member={CO_CHAIR} />
      </div>
      <div aria-hidden="true" className="h-8 w-0.5 bg-primary opacity-40" />

      <div className="w-full flex flex-wrap justify-center">
        {HEADS.map((member, i) => (
          <div key={`${member.role}-${member.name}`} className="relative w-1/2 sm:w-56 px-2 sm:px-3 pt-6 flex">
            {HEADS.length > 1 && (
              <div
                aria-hidden="true"
                className={`absolute top-0 h-0.5 bg-primary opacity-40 ${i === 0 ? "left-1/2" : "left-0"} ${i === HEADS.length - 1 ? "right-1/2" : "right-0"}`}
              />
            )}
            <div aria-hidden="true" className="absolute top-0 left-1/2 -translate-x-1/2 h-6 w-0.5 bg-primary opacity-40" />
            <MemberCard member={member} />
          </div>
        ))}
      </div>
    </div>
  );
}
