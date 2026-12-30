import { useState, useEffect, useCallback } from "react";
import { Link } from "wouter";

const logoUrl = "/logo.png";
const TOKEN_KEY = "pwb_reviewer_token";

type ReviewerInfo = {
  id: number;
  name: string;
  email: string;
  affiliation?: string;
  expertise?: string;
};

type Assignment = {
  id: number;
  status: string;
  recommendation: string | null;
  comments_to_author: string | null;
  comments_to_organizer: string | null;
  assigned_at: string;
  submitted_at: string | null;
  paper: {
    reference: string;
    title: string;
    theme: string;
    keywords: string;
    has_file: boolean;
  };
};

const inputCls =
  "w-full px-4 py-3 rounded-xl border border-input bg-background focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition";
const btnCls =
  "w-full py-3 rounded-full bg-primary text-primary-foreground font-semibold hover:bg-primary/90 transition-colors disabled:opacity-60";

function readToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? "";
  } catch {
    return "";
  }
}

function saveToken(token: string) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {}
}

function AuthScreen({ onSignedIn }: { onSignedIn: (token: string) => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [affiliation, setAffiliation] = useState("");
  const [expertise, setExpertise] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const body =
        mode === "login" ? { email, password } : { name, email, password, affiliation, expertise };
      const res = await fetch(`/api/reviewer/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token) {
        setError(data.error || "Something went wrong. Please try again.");
        return;
      }
      onSignedIn(data.token);
    } catch {
      setError("Could not connect to server.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen gradient-bg flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <img src={logoUrl} alt="PWB" className="h-16 w-auto mx-auto mb-4" />
          <h1 className="text-2xl font-extrabold gradient-text">Reviewer Portal</h1>
          <p className="text-muted-foreground text-sm mt-1">Particles Without Borders 2027</p>
        </div>
        <div className="bg-white rounded-2xl border border-cyan-100 shadow-lg p-8">
          <div className="grid grid-cols-2 gap-2 mb-6 bg-slate-100 rounded-full p-1">
            {(["login", "register"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMode(m);
                  setError("");
                }}
                className={`py-2 rounded-full text-sm font-semibold transition-colors ${
                  mode === m ? "bg-white shadow text-primary" : "text-slate-600"
                }`}
              >
                {m === "login" ? "Sign in" : "Register"}
              </button>
            ))}
          </div>
          <form onSubmit={submit} className="space-y-4">
            {mode === "register" && (
              <div>
                <label className="text-sm font-semibold mb-2 block" htmlFor="rvName">Full name</label>
                <input id="rvName" required value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
              </div>
            )}
            <div>
              <label className="text-sm font-semibold mb-2 block" htmlFor="rvEmail">Email</label>
              <input id="rvEmail" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="text-sm font-semibold mb-2 block" htmlFor="rvPassword">Password</label>
              <input
                id="rvPassword"
                type="password"
                required
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputCls}
                placeholder={mode === "register" ? "At least 8 characters" : ""}
              />
            </div>
            {mode === "register" && (
              <>
                <div>
                  <label className="text-sm font-semibold mb-2 block" htmlFor="rvAffiliation">Affiliation</label>
                  <input id="rvAffiliation" value={affiliation} onChange={(e) => setAffiliation(e.target.value)} className={inputCls} placeholder="University / organisation" />
                </div>
                <div>
                  <label className="text-sm font-semibold mb-2 block" htmlFor="rvExpertise">Area of expertise</label>
                  <input id="rvExpertise" value={expertise} onChange={(e) => setExpertise(e.target.value)} className={inputCls} placeholder="e.g. aerosol science, powder technology" />
                </div>
              </>
            )}
            {error && <p className="text-sm text-destructive">{error}</p>}
            <button type="submit" disabled={busy} className={btnCls}>
              {busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create reviewer account"}
            </button>
          </form>
          <p className="text-xs text-muted-foreground text-center mt-6">
            Forgot your password? Email{" "}
            <a href="mailto:secretariat@particleswithoutborders.com" className="text-primary hover:underline">
              secretariat@particleswithoutborders.com
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}

function ReviewCard({
  assignment,
  recommendations,
  token,
  onSaved,
  onSessionExpired,
}: {
  assignment: Assignment;
  recommendations: string[];
  token: string;
  onSaved: () => void;
  onSessionExpired: () => void;
}) {
  const submitted = assignment.status === "Submitted";
  const [open, setOpen] = useState(!submitted);
  const [recommendation, setRecommendation] = useState(assignment.recommendation ?? "");
  const [toAuthor, setToAuthor] = useState(assignment.comments_to_author ?? "");
  const [toOrganizer, setToOrganizer] = useState(assignment.comments_to_organizer ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function openFile() {
    setError("");
    const res = await fetch(`/api/reviewer/assignments/${assignment.id}/abstract`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 401) return onSessionExpired();
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.url) {
      setError(data.error || "Could not open the abstract file.");
      return;
    }
    window.open(data.url, "_blank", "noopener");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const res = await fetch(`/api/reviewer/assignments/${assignment.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ recommendation, commentsToAuthor: toAuthor, commentsToOrganizer: toOrganizer }),
      });
      if (res.status === 401) return onSessionExpired();
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not submit the review.");
        return;
      }
      setMessage("Thank you, your review has been submitted.");
      onSaved();
    } catch {
      setError("Could not connect to server.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full text-left px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div className="min-w-0">
          <div className="text-xs font-mono text-muted-foreground">{assignment.paper.reference}</div>
          <div className="font-bold text-slate-900 break-words">{assignment.paper.title}</div>
          {assignment.paper.theme && <div className="text-sm text-muted-foreground mt-0.5">{assignment.paper.theme}</div>}
        </div>
        <span
          className={`self-start sm:self-center shrink-0 text-xs font-semibold px-3 py-1 rounded-full ${
            submitted ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"
          }`}
        >
          {submitted ? "Review submitted" : "Awaiting your review"}
        </span>
      </button>

      {open && (
        <div className="border-t border-slate-100 px-6 py-5 space-y-5">
          <div className="grid sm:grid-cols-2 gap-3 text-sm">
            <div><span className="text-muted-foreground">Keywords:</span> {assignment.paper.keywords || "N/A"}</div>
            <div><span className="text-muted-foreground">Assigned:</span> {new Date(assignment.assigned_at).toLocaleDateString()}</div>
          </div>
          {assignment.paper.has_file ? (
            <button
              type="button"
              onClick={openFile}
              className="px-4 py-2 rounded-full text-sm font-semibold bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
            >
              Open abstract file
            </button>
          ) : (
            <p className="text-sm text-muted-foreground">No abstract file was uploaded for this submission.</p>
          )}

          <form onSubmit={submit} className="space-y-4">
            <div>
              <label className="text-sm font-semibold mb-2 block" htmlFor={`rec-${assignment.id}`}>Recommendation</label>
              <select
                id={`rec-${assignment.id}`}
                required
                value={recommendation}
                onChange={(e) => setRecommendation(e.target.value)}
                className={inputCls}
              >
                <option value="">Choose…</option>
                {recommendations.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-sm font-semibold mb-1 block" htmlFor={`author-${assignment.id}`}>Comments and suggestions for the author</label>
              <p className="text-xs text-muted-foreground mb-2">The organisers may forward this to the author. Your name is not shown.</p>
              <textarea
                id={`author-${assignment.id}`}
                required
                rows={6}
                value={toAuthor}
                onChange={(e) => setToAuthor(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-sm font-semibold mb-1 block" htmlFor={`org-${assignment.id}`}>Confidential notes for the organisers (optional)</label>
              <p className="text-xs text-muted-foreground mb-2">Only the organisers see this.</p>
              <textarea
                id={`org-${assignment.id}`}
                rows={3}
                value={toOrganizer}
                onChange={(e) => setToOrganizer(e.target.value)}
                className={inputCls}
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            {message && <p className="text-sm text-emerald-700">{message}</p>}
            <button
              type="submit"
              disabled={busy}
              className="px-6 py-3 rounded-full bg-primary text-primary-foreground font-semibold hover:bg-primary/90 transition-colors disabled:opacity-60"
            >
              {busy ? "Submitting…" : submitted ? "Update review" : "Submit review"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

export default function Reviewer() {
  const [token, setToken] = useState(readToken);
  const [reviewer, setReviewer] = useState<ReviewerInfo | null>(null);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [recommendations, setRecommendations] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const signOut = useCallback(() => {
    saveToken("");
    setToken("");
    setReviewer(null);
    setAssignments([]);
  }, []);

  const load = useCallback(async (tok: string) => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/reviewer/assignments", { headers: { Authorization: `Bearer ${tok}` } });
      if (res.status === 401) {
        signOut();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not load your assignments.");
        return;
      }
      setReviewer(data.reviewer);
      setAssignments(data.assignments ?? []);
      setRecommendations(data.recommendations ?? []);
    } catch {
      setError("Could not connect to server.");
    } finally {
      setLoading(false);
    }
  }, [signOut]);

  useEffect(() => {
    if (token) load(token);
  }, [token, load]);

  if (!token) {
    return (
      <AuthScreen
        onSignedIn={(tok) => {
          saveToken(tok);
          setToken(tok);
        }}
      />
    );
  }

  const pending = assignments.filter((a) => a.status !== "Submitted").length;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-40 bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <img src={logoUrl} alt="PWB" className="h-9 w-auto" />
          <div className="min-w-0">
            <div className="font-bold text-sm gradient-text">Reviewer Portal</div>
            <div className="text-xs text-muted-foreground truncate">{reviewer?.name ?? "…"}</div>
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <Link href="/" className="text-sm text-muted-foreground hover:text-foreground transition-colors">Website</Link>
          <button onClick={signOut} className="text-sm font-semibold text-slate-700 hover:text-primary">Sign out</button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Your assigned abstracts</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {loading
              ? "Loading…"
              : assignments.length === 0
              ? "No abstracts have been assigned to you yet. You will receive an email when one is assigned."
              : `${assignments.length} assigned · ${pending} awaiting your review`}
          </p>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {assignments.map((a) => (
          <ReviewCard
            key={a.id}
            assignment={a}
            recommendations={recommendations}
            token={token}
            onSaved={() => load(token)}
            onSessionExpired={signOut}
          />
        ))}
      </main>
    </div>
  );
}
