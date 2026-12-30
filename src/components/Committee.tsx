import { useEffect, useRef, useState } from "react";

type Member = {
  role: string;
  name: string;
  affiliation: string;
  photo: string;
  initials: string;
  url: string;
  linkLabel: string;
};

// To add someone: put their photo in public/committee/ and add an entry here.
const COMMITTEE: Member[] = [
  {
    role: "Chairman",
    name: "Professor Dr. Juliana Jalaludin",
    affiliation: "Universiti Putra Malaysia (UPM)",
    photo: "/committee/juliana-jalaludin.jpg",
    initials: "JJ",
    url: "https://profile.upm.edu.my/juliana",
    linkLabel: "View profile",
  },
  {
    role: "Co-Chair",
    name: "Prof. Dr. Kasturi Devi Kanniah",
    affiliation: "Universiti Teknologi Malaysia (UTM)",
    photo: "/committee/kasturi-kanniah.jpg",
    initials: "KK",
    url: "https://www.utm.my/directory/staff/kasturi",
    linkLabel: "View profile",
  },
  {
    role: "Head of Scientific",
    name: "Prof. Dr. Mohd Shahrul Mohd Nadzir",
    affiliation: "Universiti Kebangsaan Malaysia (UKM)",
    photo: "/committee/mohd-shahrul.jpg",
    initials: "MS",
    url: "https://ukmsarjana.ukm.my/main/lihat_profil/SzAyMDE2NA==",
    linkLabel: "View profile",
  },
  {
    role: "Head of Media",
    name: "Dr. Wan Nurdiyana Wan Mansor",
    affiliation: "Universiti Malaysia Terengganu (UMT)",
    photo: "/committee/wan-nurdiyana.jpg",
    initials: "WN",
    url: "/cv/wan-nurdiyana-cv.pdf",
    linkLabel: "View CV",
  },
];

function MemberCard({ member, index, visible }: { member: Member; index: number; visible: boolean }) {
  const [photoFailed, setPhotoFailed] = useState(false);
  return (
    <a
      href={member.url}
      target="_blank"
      rel="noopener noreferrer"
      className="group bg-white rounded-2xl border border-cyan-100 shadow-sm overflow-hidden flex flex-col hover:shadow-xl hover:-translate-y-1 transition-all"
    >
      <div className="aspect-[4/5] overflow-hidden bg-gradient-to-b from-cyan-50 to-emerald-100">
        <div
          className={`committee-photo h-full w-full ${visible ? "is-visible" : ""}`}
          style={{ transitionDelay: `${index * 180}ms` }}
        >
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
      <div className="p-6 flex flex-col flex-1">
        <div className="text-xs font-semibold uppercase tracking-wider text-primary mb-2">{member.role}</div>
        <div className="font-bold text-lg leading-snug mb-1">{member.name}</div>
        <div className="text-sm text-muted-foreground mb-4">{member.affiliation}</div>
        <div className="mt-auto text-sm font-semibold text-primary group-hover:underline">{member.linkLabel} →</div>
      </div>
    </a>
  );
}

export default function Committee() {
  const gridRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "0px 0px -20% 0px" },
    );
    observer.observe(grid);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={gridRef} className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
      {COMMITTEE.map((member, i) => (
        <MemberCard key={member.name} member={member} index={i} visible={visible} />
      ))}
    </div>
  );
}
