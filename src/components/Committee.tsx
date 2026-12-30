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

// Set this to a member to show a Head of Scientific above the scientific committee.
const HEAD_OF_SCIENTIFIC: Member | null = null;

const SCIENTIFIC_COMMITTEE: Member[] = [
  {
    role: "Scientific Committee",
    name: "Dr. Khairul Nizam Mohd Isa",
    affiliation: "Universiti Kuala Lumpur (UniKL)",
    photo: "/committee/khairul-nizam.jpg",
    initials: "KN",
    url: "https://mestech.unikl.edu.my/home/academic/eosh-academic/",
  },
];

// Head of Media first, then Technical, Logistic, Registration & Protocol, etc.
const OTHER_HEADS: Member[] = [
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

function Connector({ className = "h-12" }: { className?: string }) {
  return <div aria-hidden="true" className={`w-0.5 bg-gradient-to-b from-primary to-secondary opacity-40 ${className}`} />;
}

function CardRow({ members, cardClassName }: { members: Member[]; cardClassName: string }) {
  return (
    <div className="w-full flex flex-wrap justify-center gap-6">
      {members.map((member) => (
        <MemberCard key={`${member.role}-${member.name}`} member={member} className={cardClassName} />
      ))}
    </div>
  );
}

export default function Committee() {
  return (
    <div className="flex flex-col items-center">
      {/* The Co-Chair sits beside the Chairman, half a card lower. */}
      <div className="w-full max-w-3xl grid md:grid-cols-3 gap-x-6">
        <div className="md:col-start-2 flex flex-col items-center">
          <MemberCard member={CHAIRMAN} className="max-w-56" />
          <Connector className="h-12 md:h-auto md:flex-1" />
        </div>
        <div className="flex flex-col items-center md:pt-52">
          <MemberCard member={CO_CHAIR} className="max-w-52" />
          <Connector className="h-12 md:hidden" />
        </div>
      </div>
      <Connector className="hidden md:block h-12" />

      {HEAD_OF_SCIENTIFIC && (
        <>
          <MemberCard member={HEAD_OF_SCIENTIFIC} className="max-w-48" />
          <Connector />
        </>
      )}
      {SCIENTIFIC_COMMITTEE.length > 0 && (
        <>
          <CardRow members={SCIENTIFIC_COMMITTEE} cardClassName="max-w-48" />
          <Connector />
        </>
      )}

      <CardRow members={OTHER_HEADS} cardClassName="max-w-48" />
    </div>
  );
}
