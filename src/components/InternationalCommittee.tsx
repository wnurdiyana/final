import { useEffect, useRef, useState } from "react";

type InternationalMember = {
  name: string;
  university: string;
  country: string;
  flag: string; // file name in public/flags/ (from flag-icons, MIT License)
  photo?: string;
  url?: string;
};

// SAMPLE CARDS ONLY. Replace with the real members before this goes live.
const MEMBERS: InternationalMember[] = [
  { country: "United Kingdom", flag: "gb" },
  { country: "Australia", flag: "au" },
  { country: "China", flag: "cn" },
  { country: "India", flag: "in" },
  { country: "Indonesia", flag: "id" },
  { country: "Japan", flag: "jp" },
  { country: "Singapore", flag: "sg" },
  { country: "Thailand", flag: "th" },
].map((c) => ({ ...c, name: "Member name", university: "University name" }));

// Alphabetical by country, then by name, so no one is ranked above anyone else.
const SORTED = [...MEMBERS].sort((a, b) => a.country.localeCompare(b.country) || a.name.localeCompare(b.name));

function SmallCard({ member }: { member: InternationalMember }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const card = ref.current;
    if (!card) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setVisible(true);
        observer.disconnect();
      }
    });
    observer.observe(card);
    return () => observer.disconnect();
  }, []);

  const content = (
    <>
      <div className="aspect-square overflow-hidden bg-gradient-to-b from-cyan-50 to-emerald-100">
        <div className={`committee-photo h-full w-full ${visible ? "is-visible" : ""}`}>
          {member.photo ? (
            <img src={member.photo} alt="" className="h-full w-full object-cover object-top transition-transform duration-500 group-hover:scale-105" />
          ) : (
            <svg viewBox="0 0 100 100" aria-hidden="true" className="h-full w-full text-primary opacity-30" fill="currentColor">
              <circle cx="50" cy="42" r="18" />
              <path d="M14 100c0-22 16-34 36-34s36 12 36 34z" />
            </svg>
          )}
        </div>
      </div>
      <div className="p-3 sm:p-4">
        <div className="font-bold leading-snug group-hover:text-primary">{member.name}</div>
        <div className="text-sm text-muted-foreground leading-snug mt-1">{member.university}</div>
        <div className="flex items-center gap-2 mt-3 text-sm font-medium">
          <img src={`/flags/${member.flag}.svg`} alt="" className="w-6 h-[18px] rounded-sm border border-slate-200 flex-shrink-0" />
          {member.country}
        </div>
      </div>
    </>
  );

  return (
    <div ref={ref} className="group h-full bg-white rounded-2xl border border-cyan-100 shadow-sm overflow-hidden hover:shadow-xl transition-shadow">
      {member.url ? (
        <a href={member.url} target="_blank" rel="noopener noreferrer" className="block h-full">{content}</a>
      ) : content}
    </div>
  );
}

export default function InternationalCommittee() {
  return (
    <div className="max-w-5xl mx-auto grid grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-6">
      {SORTED.map((member, i) => (
        <SmallCard key={`${member.country}-${i}`} member={member} />
      ))}
    </div>
  );
}
