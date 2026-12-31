import { useState, useEffect, useCallback } from "react";
import { Link } from "wouter";
import GoogleSheetCard, { useGoogleSheet } from "../components/GoogleSheetCard";

const logoUrl = "/logo.png";

type Reg = {
  id: string;
  category: string;
  name: string;
  email: string;
  affiliation: string;
  country: string;
  theme: string;
  sub_role: string;
  paper_title: string;
  keywords: string;
  abstract_file: string;
  dietary: string;
  visa: string;
  chairperson: string;
  payment_status: string;
  review_status: string;
  status: string;
  invoice_sent: boolean;
  decision_sent: boolean;
  presentation_requested_at?: string | null;
  presentation_received_at?: string | null;
  created_at: string;
};

type EmailPreview = { subject: string; html: string } | null;

type AdminRole = "super" | "submissions" | "finance";

const ROLE_LABELS: Record<AdminRole, string> = {
  super: "Super admin",
  submissions: "Submissions",
  finance: "Finance",
};

type ReviewerRow = {
  id: number;
  name: string;
  email: string;
  affiliation?: string;
  expertise?: string;
  active: boolean;
  created_at: string;
};

type AssignmentRow = {
  id: number;
  registration_id: string;
  reviewer_id: number;
  status: string;
  recommendation: string | null;
  comments_to_author: string | null;
  comments_to_organizer: string | null;
  assigned_at: string;
  submitted_at: string | null;
  sent_to_author_at: string | null;
};

type VisitRecord = {
  id?: number | string;
  visitor_id?: string;
  path?: string;
  referrer?: string;
  ip?: string;
  country?: string;
  city?: string;
  device?: string;
  browser?: string;
  os?: string;
  user_agent?: string;
  created_at: string;
};

type VisitorAnalytics = {
  tableExists: boolean;
  totalVisits: number;
  uniqueVisitors: number;
  visitsToday: number;
  topCountries: { country: string; count: number }[];
  topPages: { path: string; count: number }[];
  recentVisits: VisitRecord[];
};

function getFlag(code?: string): string {
  if (!code || code === "Unknown" || code.length !== 2) return "🌐";
  const codePoints = code
    .toUpperCase()
    .split("")
    .map((c) => 127397 + c.charCodeAt(0));
  return String.fromCodePoint(...codePoints);
}

function getCountryName(code?: string): string {
  if (!code || code === "Unknown") return "Unknown";
  try {
    const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
    return regionNames.of(code.toUpperCase()) || code;
  } catch {
    return code;
  }
}

function formatRelativeTime(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    const now = new Date();
    const diffSec = Math.floor((now.getTime() - d.getTime()) / 1000);
    if (diffSec < 60) return "Just now";
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    return d.toLocaleDateString("en-GB", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  } catch {
    return dateStr;
  }
}

type PaperStatus = "Pending" | "Accepted" | "Rejected" | "None";

// Participants who only attend have no paper, so there is nothing to accept or reject.
function getPaperStatus(reg: Reg): PaperStatus {
  if (reg.review_status === "Accepted" || reg.review_status === "Rejected") return reg.review_status;
  const hasPaper =
    reg.sub_role === "presenter" || !!reg.paper_title || !!reg.abstract_file || /presenter/i.test(reg.category ?? "");
  return hasPaper ? "Pending" : "None";
}

type Tone = "done" | "todo" | "bad" | "none";

const TONE_CLS: Record<Tone, string> = {
  done: "bg-emerald-600 text-white",
  todo: "bg-amber-100 text-amber-800",
  bad: "bg-red-600 text-white",
  none: "bg-slate-100 text-slate-600",
};

const PAPER_LABELS: Record<PaperStatus, { label: string; tone: Tone }> = {
  Pending: { label: "Not decided yet", tone: "todo" },
  Accepted: { label: "✓ Accepted", tone: "done" },
  Rejected: { label: "✕ Rejected", tone: "bad" },
  None: { label: "No paper", tone: "none" },
};

function StatusLabel({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return (
    <span className={`inline-block px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap ${TONE_CLS[tone]}`}>
      {children}
    </span>
  );
}

function EmailModal({ preview, onClose }: { preview: EmailPreview; onClose: () => void }) {
  if (!preview) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <div>
            <div className="text-xs text-muted-foreground uppercase tracking-widest font-semibold mb-0.5">Email sent</div>
            <div className="font-bold text-sm">{preview.subject}</div>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-slate-100">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="flex-1 overflow-auto p-4">
          <div className="bg-slate-50 rounded-xl p-4 text-xs text-muted-foreground mb-3 font-mono break-all">
            <strong>Subject:</strong> {preview.subject}
          </div>
          <iframe
            srcDoc={preview.html}
            className="w-full rounded-xl border"
            style={{ height: 480 }}
            title="Email preview"
          />
        </div>
        <div className="px-6 pb-4 flex gap-2 justify-end">
          <button
            onClick={() => navigator.clipboard.writeText(preview.html)}
            className="px-4 py-2 rounded-xl border text-sm font-semibold hover:bg-slate-50"
          >
            Copy HTML
          </button>
          <button onClick={onClose} className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

const BTN_CLS = "px-4 py-2 rounded-lg text-sm font-semibold whitespace-nowrap border disabled:opacity-50 transition-colors";
const BTN_MAIN = `${BTN_CLS} bg-primary border-primary text-primary-foreground hover:bg-primary/90`;
const BTN_PLAIN = `${BTN_CLS} bg-white border-slate-300 text-slate-700 hover:bg-slate-50`;

type RegActionProps = {
  reg: Reg;
  token: string;
  role: AdminRole;
  onUpdate: () => void;
  onPreview: (p: EmailPreview) => void;
};

function useRegActions({ reg, token, onUpdate, onPreview }: Omit<RegActionProps, "role">) {
  const [loading, setLoading] = useState<string | null>(null);

  async function callApi(action: string, body: object, key = action) {
    setLoading(key);
    try {
      const res = await fetch(`/api/admin/registrations/${reg.id}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Request failed");
      onPreview(data.emailContent ?? null);
      onUpdate();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Request failed");
    } finally {
      setLoading(null);
    }
  }

  function decide(decision: "Accepted" | "Rejected") {
    const current = getPaperStatus(reg);
    const word = decision.toLowerCase();
    const question =
      current === decision
        ? `Email ${reg.email} again to say the paper is ${word}?`
        : current === "Pending"
        ? `Mark this paper as ${word} and email ${reg.email}?`
        : `This paper is ${current.toLowerCase()}. Change it to ${word} and email ${reg.email}?`;
    if (confirm(question)) callApi("decision", { decision }, decision);
  }

  function sendInvoice() {
    const question = reg.invoice_sent
      ? `An invoice was already sent to ${reg.email}.${reg.payment_status === "Paid" ? " They have also paid." : ""} Send it again?`
      : `Email the invoice to ${reg.email}?`;
    if (confirm(question)) callApi("invoice", {});
  }

  function markPaid() {
    if (!confirm(`Mark ${reg.id} (${reg.name}) as paid?`)) return;
    const sendReceipt = confirm("Also email a payment receipt to the participant?\n\nOK = send receipt, Cancel = just mark as paid.");
    callApi("payment", { paid: true, sendReceipt });
  }

  function markUnpaid() {
    if (confirm(`Mark ${reg.id} as NOT paid? No email will be sent.`)) callApi("payment", { paid: false });
  }

  return { loading, busy: !!loading, callApi, decide, sendInvoice, markPaid, markUnpaid };
}

function PaperLabel({ reg }: { reg: Reg }) {
  const cfg = PAPER_LABELS[getPaperStatus(reg)];
  return <StatusLabel tone={cfg.tone}>{cfg.label}</StatusLabel>;
}

function InvoiceLabel({ reg }: { reg: Reg }) {
  return <StatusLabel tone={reg.invoice_sent ? "done" : "todo"}>{reg.invoice_sent ? "✓ Invoice sent" : "Invoice not sent"}</StatusLabel>;
}

function PaymentLabel({ reg }: { reg: Reg }) {
  const isPaid = reg.payment_status === "Paid";
  return <StatusLabel tone={isPaid ? "done" : "todo"}>{isPaid ? "✓ Paid" : "Not paid"}</StatusLabel>;
}

// The one button on each row: whatever this admin should do next for this person.
function NextStep({ onOpen, ...props }: RegActionProps & { onOpen: () => void }) {
  const { reg, role } = props;
  const { loading, busy, sendInvoice, markPaid } = useRegActions(props);
  const canSubmissions = role === "super" || role === "submissions";
  const canFinance = role === "super" || role === "finance";
  const paperStatus = getPaperStatus(reg);

  let label = "View";
  let action = onOpen;
  if (canSubmissions && paperStatus === "Pending") {
    label = "Accept or reject";
  } else if (canFinance && paperStatus !== "Rejected" && reg.payment_status !== "Paid") {
    label = reg.invoice_sent ? "Mark as paid" : "Send invoice";
    action = reg.invoice_sent ? markPaid : sendInvoice;
  }

  return (
    <button disabled={busy} onClick={action} className={`${label === "View" ? BTN_PLAIN : BTN_MAIN} w-36 text-center !px-2`}>
      {loading ? "Working…" : label}
    </button>
  );
}

function PanelSection({ title, status, children }: { title: string; status?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="px-6 py-5 border-b border-slate-200">
      <div className="flex items-center justify-between gap-3 mb-3">
        <h3 className="font-bold text-sm">{title}</h3>
        {status}
      </div>
      {children}
    </section>
  );
}

function Detail({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="flex gap-3 text-sm py-0.5">
      <span className="w-28 flex-shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 break-words">{value || "N/A"}</span>
    </div>
  );
}

// Slides in from the right with everything about one person.
function RegistrationPanel({
  onClose,
  onOpenAbstract,
  children,
  ...props
}: RegActionProps & { onClose: () => void; onOpenAbstract: () => void; children?: React.ReactNode }) {
  const { reg, role } = props;
  const { loading, busy, callApi, decide, sendInvoice, markPaid, markUnpaid } = useRegActions(props);
  const canSubmissions = role === "super" || role === "submissions";
  const canFinance = role === "super" || role === "finance";
  const isPaid = reg.payment_status === "Paid";
  const paperStatus = getPaperStatus(reg);
  const opposite = paperStatus === "Accepted" ? "Rejected" : "Accepted";
  const isAcceptedPresenter = reg.review_status === "Accepted" && (reg.sub_role === "presenter" || !!reg.paper_title);

  return (
    <div className="fixed inset-0 z-[45] bg-black/30" onClick={onClose}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Details for ${reg.name}`}
        className="absolute right-0 top-0 h-full w-full max-w-lg bg-white shadow-2xl overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-6 py-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-bold text-lg leading-tight">{reg.name}</h2>
            <div className="text-sm text-muted-foreground break-all">{reg.email}</div>
            <div className="text-xs text-muted-foreground mt-0.5">{reg.id}</div>
          </div>
          <button autoFocus onClick={onClose} className={BTN_PLAIN}>Close</button>
        </div>

        <PanelSection title="Paper" status={<PaperLabel reg={reg} />}>
          {paperStatus === "None" ? (
            <p className="text-sm text-muted-foreground">This person is attending without a paper.</p>
          ) : (<>
            <Detail label="Title" value={reg.paper_title} />
            <Detail label="Theme" value={reg.theme} />
            <Detail label="Keywords" value={reg.keywords} />
            {paperStatus !== "Pending" && <Detail label="Decision email" value={reg.decision_sent ? "Sent" : "Not sent"} />}
            {canSubmissions && (
              <div className="flex flex-wrap gap-2 mt-4">
                {reg.abstract_file && <button onClick={onOpenAbstract} className={BTN_PLAIN}>Open abstract</button>}
                {paperStatus === "Pending" ? (<>
                  <button disabled={busy} onClick={() => decide("Accepted")} className={`${BTN_CLS} bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-700`}>
                    {loading === "Accepted" ? "Sending…" : "Accept paper"}
                  </button>
                  <button disabled={busy} onClick={() => decide("Rejected")} className={`${BTN_CLS} bg-white border-red-300 text-red-700 hover:bg-red-50`}>
                    {loading === "Rejected" ? "Sending…" : "Reject paper"}
                  </button>
                </>) : (<>
                  <button disabled={busy} onClick={() => decide(paperStatus)} className={BTN_PLAIN}>
                    {loading === paperStatus ? "Sending…" : reg.decision_sent ? "Email decision again" : "Email decision"}
                  </button>
                  <button disabled={busy} onClick={() => decide(opposite)} className={BTN_PLAIN}>
                    {loading === opposite ? "Sending…" : `Change to ${opposite.toLowerCase()}`}
                  </button>
                </>)}
              </div>
            )}
            {children}
          </>)}
        </PanelSection>

        <PanelSection title="Invoice" status={<InvoiceLabel reg={reg} />}>
          {canFinance ? (
            <button disabled={busy} onClick={sendInvoice} className={reg.invoice_sent ? BTN_PLAIN : BTN_MAIN}>
              {loading === "invoice" ? "Sending…" : reg.invoice_sent ? "Send invoice again" : "Send invoice"}
            </button>
          ) : (
            <p className="text-sm text-muted-foreground">Handled by the finance team.</p>
          )}
        </PanelSection>

        <PanelSection title="Payment" status={<PaymentLabel reg={reg} />}>
          {canFinance ? (
            <button disabled={busy} onClick={isPaid ? markUnpaid : markPaid} className={isPaid ? BTN_PLAIN : BTN_MAIN}>
              {loading === "payment" ? "Saving…" : isPaid ? "Change to not paid" : "Mark as paid"}
            </button>
          ) : (
            <p className="text-sm text-muted-foreground">Handled by the finance team.</p>
          )}
        </PanelSection>

        {isAcceptedPresenter && (
          <PanelSection
            title="Presentation slides"
            status={
              <StatusLabel tone={reg.presentation_received_at ? "done" : "todo"}>
                {reg.presentation_received_at ? "✓ Slides received" : "Slides not received"}
              </StatusLabel>
            }
          >
            <Detail label="Last requested" value={reg.presentation_requested_at ? new Date(reg.presentation_requested_at).toLocaleDateString() : "Not requested yet"} />
            {canSubmissions && (
              <div className="flex flex-wrap gap-2 mt-4">
                <button
                  disabled={busy}
                  onClick={() => {
                    if (confirm(`Email ${reg.email} asking them to upload their presentation file?`)) callApi("request-presentation", {});
                  }}
                  className={BTN_PLAIN}
                >
                  {loading === "request-presentation" ? "Sending…" : reg.presentation_requested_at ? "Send reminder" : "Request slides"}
                </button>
                <button
                  disabled={busy}
                  onClick={() => {
                    const received = !reg.presentation_received_at;
                    if (confirm(received ? `Confirm the slides from ${reg.name} are in Dropbox?` : "Mark the slides as NOT received?")) {
                      callApi("presentation-received", { received });
                    }
                  }}
                  className={BTN_PLAIN}
                >
                  {loading === "presentation-received" ? "Saving…" : reg.presentation_received_at ? "Change to not received" : "Mark as received"}
                </button>
              </div>
            )}
          </PanelSection>
        )}

        <PanelSection title="About this person">
          <Detail label="Category" value={reg.category?.replace(/ — (.+)$/, " ($1)")} />
          <Detail label="Affiliation" value={reg.affiliation} />
          <Detail label="Country" value={reg.country} />
          <Detail label="Dietary" value={reg.dietary || "None"} />
          <Detail label="Visa needed" value={reg.visa} />
          <Detail label="Chairperson" value={reg.chairperson} />
          <Detail label="Registered" value={new Date(reg.created_at).toLocaleString()} />
          <button
            disabled={busy}
            onClick={() => {
              const subject = prompt("Custom email subject");
              const message = prompt("Custom email message");
              if (!subject || !message) return;
              callApi("custom-email", { subject, message });
            }}
            className={`${BTN_PLAIN} mt-4`}
          >
            {loading === "custom-email" ? "Sending…" : "Write a custom email"}
          </button>
        </PanelSection>
      </aside>
    </div>
  );
}

function ReviewPanel({
  reg,
  reviewers,
  assignments,
  token,
  onChange,
  onPreview,
}: {
  reg: Reg;
  reviewers: ReviewerRow[];
  assignments: AssignmentRow[];
  token: string;
  onChange: () => void;
  onPreview: (p: EmailPreview) => void;
}) {
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState("");
  const mine = assignments.filter((a) => a.registration_id === reg.id);
  const reviewerById = new Map(reviewers.map((r) => [r.id, r]));
  const available = reviewers.filter((r) => r.active && !mine.some((a) => a.reviewer_id === r.id));
  const submittedCount = mine.filter((a) => a.status === "Submitted").length;

  async function post(path: string, body: object, key: string) {
    setBusy(key);
    try {
      const res = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Request failed");
      return data;
    } catch (err) {
      alert(err instanceof Error ? err.message : "Request failed");
      return null;
    } finally {
      setBusy("");
    }
  }

  async function assign() {
    if (!selected) return;
    const data = await post(`/api/admin/registrations/${reg.id}/assign-reviewer`, { reviewerId: Number(selected) }, "assign");
    if (data) {
      if (data.emailSent === false) alert("Assigned, but the email to the reviewer could not be sent.");
      setSelected("");
      onChange();
    }
  }

  async function remove(a: AssignmentRow) {
    const name = reviewerById.get(a.reviewer_id)?.name ?? "this reviewer";
    if (!confirm(`Remove ${name} from this abstract?${a.status === "Submitted" ? " Their submitted review will be deleted." : ""}`)) return;
    if (await post(`/api/admin/assignments/${a.id}/remove`, {}, `remove-${a.id}`)) onChange();
  }

  async function sendToAuthor() {
    const note = prompt(
      `Send ${submittedCount} review(s) to ${reg.email}? Reviewer names are not included.\n\nOptional message to add at the top (leave empty for none):`,
      ""
    );
    if (note === null) return;
    const data = await post(`/api/admin/registrations/${reg.id}/send-reviews`, { note }, "send");
    if (data) {
      onPreview(data.emailContent ?? null);
      onChange();
    }
  }

  return (
    <div className="mt-5 pt-5 border-t border-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          Abstract review ({submittedCount}/{mine.length} submitted)
        </div>
        {submittedCount > 0 && (
          <button
            disabled={!!busy}
            onClick={sendToAuthor}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary/10 text-primary hover:bg-primary/20 disabled:opacity-50"
          >
            {busy === "send" ? "Sending…" : "Send reviewer suggestions to author"}
          </button>
        )}
      </div>

      {mine.length === 0 && <p className="text-sm text-muted-foreground mb-3">Not assigned to any reviewer yet.</p>}

      <div className="space-y-3">
        {mine.map((a) => {
          const r = reviewerById.get(a.reviewer_id);
          return (
            <div key={a.id} className="bg-white rounded-xl border border-slate-200 p-4 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="font-semibold">{r?.name ?? `Reviewer #${a.reviewer_id}`}</div>
                  <div className="text-xs text-muted-foreground">{r?.email}</div>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                    a.status === "Submitted" ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"
                  }`}>
                    {a.status === "Submitted" ? "Submitted" : "Awaiting review"}
                  </span>
                  {a.sent_to_author_at && (
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-sky-100 text-sky-700">Sent to author</span>
                  )}
                  <button
                    disabled={!!busy}
                    onClick={() => remove(a)}
                    className="text-xs text-red-600 hover:underline disabled:opacity-50"
                  >
                    Remove
                  </button>
                </div>
              </div>
              {a.status === "Submitted" && (
                <div className="mt-3 space-y-2">
                  <div><span className="text-muted-foreground">Recommendation:</span> <strong>{a.recommendation}</strong></div>
                  <div>
                    <div className="text-muted-foreground">Suggestions for the author:</div>
                    <p className="whitespace-pre-wrap">{a.comments_to_author}</p>
                  </div>
                  {a.comments_to_organizer && (
                    <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
                      <div className="text-amber-800 text-xs font-semibold">Confidential note to organisers</div>
                      <p className="whitespace-pre-wrap">{a.comments_to_organizer}</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2 mt-4">
        <select
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
          className="px-3 py-2 rounded-lg border border-input bg-white text-sm max-w-full"
        >
          <option value="">
            {reviewers.length === 0 ? "No reviewers registered yet" : available.length === 0 ? "All reviewers already assigned" : "Choose a reviewer…"}
          </option>
          {available.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}{r.expertise ? ` (${r.expertise})` : ""}
            </option>
          ))}
        </select>
        <button
          disabled={!selected || !!busy}
          onClick={assign}
          className="px-4 py-2 rounded-lg text-sm font-semibold bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          {busy === "assign" ? "Assigning…" : "Assign & email reviewer"}
        </button>
      </div>
    </div>
  );
}

function ReviewersTab({
  reviewers,
  assignments,
  setupNeeded,
  token,
  onChange,
}: {
  reviewers: ReviewerRow[];
  assignments: AssignmentRow[];
  setupNeeded: boolean;
  token: string;
  onChange: () => void;
}) {
  async function toggle(r: ReviewerRow) {
    if (r.active && !confirm(`Disable ${r.name}? They will no longer be able to sign in.`)) return;
    const res = await fetch(`/api/admin/reviewers/${r.id}/active`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ active: !r.active }),
    });
    if (!res.ok) alert("Could not update the reviewer.");
    onChange();
  }

  const reviewerLink = `${window.location.origin}/reviewer`;

  return (
    <div className="space-y-6">
      {setupNeeded && (
        <div className="p-5 rounded-2xl bg-amber-50 border border-amber-200 text-sm text-amber-900">
          The reviewer tables are not set up in Supabase yet. Run the SQL in <code>supabase/setup.sql</code> (in the website code) in the Supabase SQL Editor, then refresh this page.
        </div>
      )}
      <div className="p-5 rounded-2xl bg-white border border-cyan-100 text-sm">
        Reviewers register and sign in at{" "}
        <a href={reviewerLink} target="_blank" rel="noreferrer" className="text-primary font-semibold hover:underline break-all">{reviewerLink}</a>.
        Share this link with the people you invite to review. Once they have registered, assign abstracts to them from each registration's details in the Registrations tab.
      </div>
      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Reviewer</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Expertise</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Reviews</th>
              <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</th>
            </tr>
          </thead>
          <tbody>
            {reviewers.length === 0 && (
              <tr><td colSpan={4} className="px-4 py-8 text-center text-muted-foreground">No reviewers have registered yet.</td></tr>
            )}
            {reviewers.map((r) => {
              const theirs = assignments.filter((a) => a.reviewer_id === r.id);
              const done = theirs.filter((a) => a.status === "Submitted").length;
              return (
                <tr key={r.id} className="border-b border-slate-100 last:border-0">
                  <td className="px-4 py-3">
                    <div className="font-semibold">{r.name}</div>
                    <div className="text-xs text-muted-foreground">{r.email}</div>
                    {r.affiliation && <div className="text-xs text-muted-foreground">{r.affiliation}</div>}
                  </td>
                  <td className="px-4 py-3">{r.expertise || "N/A"}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{done} of {theirs.length} done</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => toggle(r)}
                      className={`text-xs font-semibold px-3 py-1 rounded-full ${
                        r.active ? "bg-emerald-100 text-emerald-700 hover:bg-emerald-200" : "bg-slate-200 text-slate-600 hover:bg-slate-300"
                      }`}
                      title={r.active ? "Click to disable" : "Click to enable"}
                    >
                      {r.active ? "Active" : "Disabled"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SettingsTab({ token }: { token: string }) {
  const [link, setLink] = useState("");
  const [due, setDue] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/admin/settings", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((data) => {
        setLink(data.settings?.presentation_upload_link ?? "");
        setDue(data.settings?.presentation_due_date ?? "");
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, [token]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const res = await fetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ presentation_upload_link: link, presentation_due_date: due }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not save.");
        return;
      }
      setMessage("Saved.");
    } catch {
      setError("Could not connect to server.");
    } finally {
      setBusy(false);
    }
  }

  const inputCls = "w-full px-4 py-3 rounded-xl border border-input bg-background focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition";

  return (
    <div className="space-y-6 max-w-2xl">
      <form onSubmit={save} className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
        <div>
          <h2 className="font-bold text-lg">Presentation files</h2>
          <p className="text-sm text-muted-foreground mt-1">
            Included in the acceptance email to presenters and in the "Request presentation" email.
          </p>
        </div>
        <div>
          <label className="text-sm font-semibold mb-1 block" htmlFor="uploadLink">Upload link</label>
          <p className="text-xs text-muted-foreground mb-2">
            For example a Dropbox file request link (presenters can upload without a Dropbox account).
          </p>
          <input id="uploadLink" type="url" value={link} onChange={(e) => setLink(e.target.value)} className={inputCls} placeholder="https://www.dropbox.com/request/..." disabled={!loaded} />
        </div>
        <div>
          <label className="text-sm font-semibold mb-1 block" htmlFor="dueDate">Due date</label>
          <p className="text-xs text-muted-foreground mb-2">Written exactly as it should appear in the email.</p>
          <input id="dueDate" value={due} onChange={(e) => setDue(e.target.value)} className={inputCls} placeholder="e.g. 15 September 2027" disabled={!loaded} />
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {message && <p className="text-sm text-emerald-700">{message}</p>}
        <button type="submit" disabled={busy || !loaded} className="px-6 py-3 rounded-full bg-primary text-primary-foreground font-semibold hover:bg-primary/90 transition-colors disabled:opacity-60">
          {busy ? "Saving…" : "Save settings"}
        </button>
      </form>
      <GoogleSheetCard token={token} />
      <div className="bg-white rounded-2xl border border-slate-200 p-6 text-sm space-y-2">
        <h2 className="font-bold text-lg">Admin roles</h2>
        <p>Roles are set in Vercel with the environment variable <code className="bg-slate-100 px-1 rounded">ADMIN_ROLES</code>, for example:</p>
        <pre className="bg-slate-100 rounded-lg p-3 overflow-x-auto text-xs">siti:submissions,ahmad:finance</pre>
        <ul className="list-disc pl-5 space-y-1 text-muted-foreground">
          <li><strong className="text-foreground">super</strong>: everything (default for admins not listed).</li>
          <li><strong className="text-foreground">submissions</strong>: accept/reject papers, reviewers, presentation requests, visitor traffic.</li>
          <li><strong className="text-foreground">finance</strong>: invoices and payments.</li>
        </ul>
        <p className="text-muted-foreground">All roles can see the registration list and send custom emails. Redeploy in Vercel after changing roles.</p>
      </div>
    </div>
  );
}

function StatCard({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="bg-white rounded-2xl border border-cyan-100 shadow-sm px-6 py-5">
      <div className={`text-3xl font-extrabold ${color}`}>{value}</div>
      <div className="text-xs text-muted-foreground uppercase tracking-wider mt-1">{label}</div>
    </div>
  );
}

export default function Admin() {
  const [token, setToken] = useState(() => sessionStorage.getItem("pwb_admin_token") ?? "");
  const [adminId, setAdminId] = useState("");
  const [loginInput, setLoginInput] = useState("");
  const [loginError, setLoginError] = useState("");
  const [resetToken] = useState(() => new URLSearchParams(window.location.search).get("reset") ?? "");
  const [authMode, setAuthMode] = useState<"login" | "forgot" | "reset">(() =>
    new URLSearchParams(window.location.search).get("reset") ? "reset" : "login"
  );
  const [forgotEmail, setForgotEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [registrations, setRegistrations] = useState<Reg[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<"all" | "Pending" | "Accepted" | "Rejected">("all");
  const [search, setSearch] = useState("");
  const [emailPreview, setEmailPreview] = useState<EmailPreview>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [loggedIn, setLoggedIn] = useState(false);
  const [activeTab, setActiveTab] = useState<"registrations" | "reviewers" | "visitors" | "settings">("registrations");
  const [role, setRole] = useState<AdminRole>("super");
  const [adminName, setAdminName] = useState("");
  const [reviewers, setReviewers] = useState<ReviewerRow[]>([]);
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [reviewSetupNeeded, setReviewSetupNeeded] = useState(false);
  const [visitorStats, setVisitorStats] = useState<VisitorAnalytics | null>(null);
  const [loadingVisits, setLoadingVisits] = useState(false);
  const [visitSearch, setVisitSearch] = useState("");
  const [copiedSql, setCopiedSql] = useState(false);

  const fetchVisits = useCallback(async (tok: string) => {
    setLoadingVisits(true);
    try {
      const res = await fetch("/api/admin/visits", {
        headers: { Authorization: `Bearer ${tok}` },
      });
      if (res.ok) {
        const data = await res.json();
        setVisitorStats(data);
      }
    } catch {
    } finally {
      setLoadingVisits(false);
    }
  }, []);

  const fetchMe = useCallback(async (tok: string) => {
    try {
      const res = await fetch("/api/admin/me", { headers: { Authorization: `Bearer ${tok}` } });
      if (!res.ok) return;
      const data = await res.json();
      setRole(data.role ?? "super");
      setAdminName(data.id ?? "");
    } catch {}
  }, []);

  const fetchReviewers = useCallback(async (tok: string) => {
    try {
      const res = await fetch("/api/admin/reviewers", {
        headers: { Authorization: `Bearer ${tok}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      setReviewers(data.reviewers ?? []);
      setAssignments(data.assignments ?? []);
      setReviewSetupNeeded(!!data.setupNeeded);
    } catch {}
  }, []);

  const fetchRegs = useCallback(async (tok: string) => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/registrations", {
        headers: { Authorization: `Bearer ${tok}` },
      });
      if (res.status === 401) {
        setLoggedIn(false);
        sessionStorage.removeItem("pwb_admin_token");
        setToken("");
        setLoginError("Incorrect admin ID or password.");
        return;
      }
      const data = await res.json();
      setRegistrations(data.registrations ?? []);
      setLoggedIn(true);
    } catch {
      setLoginError("Could not connect to server.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (token) {
      fetchRegs(token);
      fetchMe(token);
      fetchVisits(token);
      fetchReviewers(token);
    }
  }, [token, fetchRegs, fetchVisits, fetchReviewers, fetchMe]);

  useEffect(() => {
    if (!openId && !emailPreview) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (emailPreview) setEmailPreview(null);
      else setOpenId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openId, emailPreview]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError("");
    const adminToken = btoa(`${adminId}:${loginInput}`);
    sessionStorage.setItem("pwb_admin_token", adminToken);
    setToken(adminToken);
    await fetchRegs(adminToken);
    await fetchMe(adminToken);
    await fetchVisits(adminToken);
    await fetchReviewers(adminToken);
  }
  function switchAuthMode(mode: "login" | "forgot" | "reset") {
    setAuthMode(mode);
    setLoginError("");
    setAuthMessage("");
  }

  async function handleForgot(e: React.FormEvent) {
    e.preventDefault();
    setLoginError("");
    setAuthMessage("");
    setAuthBusy(true);
    try {
      const res = await fetch("/api/admin/forgot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: forgotEmail }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLoginError(data.error || "Something went wrong. Please try again.");
        return;
      }
      setAuthMessage(data.message || "Check your email for your admin ID and a reset link.");
    } catch {
      setLoginError("Could not connect to server.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    setLoginError("");
    setAuthMessage("");
    if (newPassword.length < 10) {
      setLoginError("The new password must be at least 10 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setLoginError("The two passwords do not match.");
      return;
    }
    setAuthBusy(true);
    try {
      const res = await fetch("/api/admin/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: resetToken, password: newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLoginError(data.error || "Could not reset the password.");
        return;
      }
      window.history.replaceState(null, "", "/admin");
      setAdminId(data.adminId || "");
      setLoginInput("");
      setNewPassword("");
      setConfirmPassword("");
      setAuthMode("login");
      setAuthMessage("Your password has been changed. Sign in with your new password.");
    } catch {
      setLoginError("Could not connect to server.");
    } finally {
      setAuthBusy(false);
    }
  }


  const [exporting, setExporting] = useState(false);

  async function downloadExcel() {
    setExporting(true);
    try {
      const res = await fetch("/api/admin/export", { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Download failed");
      }
      const blob = await res.blob();
      const match = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") || "");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = match?.[1] || "PWB-registrations.xlsx";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Download failed");
    } finally {
      setExporting(false);
    }
  }

  async function openAbstract(reg: Reg) {
    try {
      const res = await fetch(`/api/admin/registrations/${reg.id}/abstract`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not open abstract");
      window.open(data.url, "_blank", "noopener,noreferrer");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Could not open abstract");
    }
  }

  const filtered = registrations.filter((r) => {
    if (filter !== "all" && getPaperStatus(r) !== filter) return false;
    if (search) {
      const q = search.toLowerCase();
      return r.name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q) || r.id.toLowerCase().includes(q) || (r.paper_title ?? "").toLowerCase().includes(q);
    }
    return true;
  });

  const counts = {
    all: registrations.length,
    pending: registrations.filter((r) => getPaperStatus(r) === "Pending").length,
    accepted: registrations.filter((r) => getPaperStatus(r) === "Accepted").length,
    rejected: registrations.filter((r) => getPaperStatus(r) === "Rejected").length,
    invoiced: registrations.filter((r) => r.invoice_sent).length,
  };

  const filteredVisits = (visitorStats?.recentVisits || []).filter((v) => {
    if (!visitSearch) return true;
    const q = visitSearch.toLowerCase();
    return (
      (v.country ?? "").toLowerCase().includes(q) ||
      (v.city ?? "").toLowerCase().includes(q) ||
      (v.ip ?? "").toLowerCase().includes(q) ||
      (v.path ?? "").toLowerCase().includes(q) ||
      (v.browser ?? "").toLowerCase().includes(q) ||
      (v.device ?? "").toLowerCase().includes(q) ||
      (v.os ?? "").toLowerCase().includes(q)
    );
  });

  const canSubmissions = role === "super" || role === "submissions";
  const isSuper = role === "super";
  const openReg = registrations.find((r) => r.id === openId);
  const { status: googleSheet } = useGoogleSheet(token, loggedIn && canSubmissions && activeTab === "registrations");

  if (!loggedIn) {
    return (
      <div className="min-h-screen gradient-bg flex items-center justify-center px-4">
        <div className="w-full max-w-md">
          <div className="text-center mb-8">
            <img src={logoUrl} alt="PWB" className="h-16 w-auto mx-auto mb-4" />
            <h1 className="text-2xl font-extrabold gradient-text">Admin Dashboard</h1>
            <p className="text-muted-foreground text-sm mt-1">Particles Without Borders 2027</p>
          </div>
          {authMode === "forgot" ? (
          <form onSubmit={handleForgot} className="bg-white rounded-2xl border border-cyan-100 shadow-lg p-8 space-y-5">
            <div>
              <h2 className="font-bold text-lg">Forgot admin ID or password</h2>
              <p className="text-sm text-muted-foreground mt-1">
                Enter the email address registered for your admin account. We will email you your admin ID and a link to set a new password.
              </p>
            </div>
            <div>
              <label className="text-sm font-semibold mb-2 block" htmlFor="forgotEmail">
                Email
              </label>
              <input
                id="forgotEmail"
                type="email"
                required
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-input bg-background focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition"
                placeholder="you@example.com"
              />
              {loginError && <p className="text-xs text-destructive mt-2">{loginError}</p>}
              {authMessage && <p className="text-sm text-emerald-700 mt-2">{authMessage}</p>}
            </div>
            <button type="submit" disabled={authBusy} className="w-full py-3 rounded-full bg-primary text-primary-foreground font-semibold hover:bg-primary/90 transition-colors disabled:opacity-60">
              {authBusy ? "Sending…" : "Send email"}
            </button>
            <div className="text-center">
              <button type="button" onClick={() => switchAuthMode("login")} className="text-sm text-primary hover:underline">
                Back to sign in
              </button>
            </div>
          </form>
          ) : authMode === "reset" ? (
          <form onSubmit={handleReset} className="bg-white rounded-2xl border border-cyan-100 shadow-lg p-8 space-y-5">
            <div>
              <h2 className="font-bold text-lg">Set a new admin password</h2>
              <p className="text-sm text-muted-foreground mt-1">Use at least 10 characters.</p>
            </div>
            <div>
              <label className="text-sm font-semibold mb-2 block" htmlFor="newPassword">
                New password
              </label>
              <input
                id="newPassword"
                type="password"
                required
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-input bg-background focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition"
              />
            </div>
            <div>
              <label className="text-sm font-semibold mb-2 block" htmlFor="confirmPassword">
                Confirm new password
              </label>
              <input
                id="confirmPassword"
                type="password"
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-input bg-background focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition"
              />
              {loginError && <p className="text-xs text-destructive mt-2">{loginError}</p>}
            </div>
            <button type="submit" disabled={authBusy} className="w-full py-3 rounded-full bg-primary text-primary-foreground font-semibold hover:bg-primary/90 transition-colors disabled:opacity-60">
              {authBusy ? "Saving…" : "Save new password"}
            </button>
            <div className="text-center">
              <button type="button" onClick={() => switchAuthMode("forgot")} className="text-sm text-primary hover:underline">
                Request a new link
              </button>
            </div>
          </form>
          ) : (
          <form onSubmit={handleLogin} className="bg-white rounded-2xl border border-cyan-100 shadow-lg p-8 space-y-5">
            {authMessage && <p className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3">{authMessage}</p>}
            <div>
              <label className="text-sm font-semibold mb-2 block" htmlFor="adminId">
                Admin ID
              </label>
              <input
                id="adminId"
                type="text"
                required
                value={adminId}
                onChange={(e) => setAdminId(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-input bg-background focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition"
                placeholder="Enter admin ID"
              />
            </div>
            <div>
              <label className="text-sm font-semibold mb-2 block" htmlFor="password">
                Admin Password
              </label>
              <input
                id="password"
                type="password"
                required
                value={loginInput}
                onChange={(e) => setLoginInput(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-input bg-background focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition"
                placeholder="Enter admin password"
              />
              {loginError && <p className="text-xs text-destructive mt-2">{loginError}</p>}
            </div>
            <button
              type="submit"
              className="w-full py-3 rounded-full bg-primary text-primary-foreground font-semibold hover:bg-primary/90 transition-colors"
            >
              Sign In
            </button>
            <div className="text-center">
              <button type="button" onClick={() => switchAuthMode("forgot")} className="text-sm text-primary hover:underline">
                Forgot admin ID or password?
              </button>
            </div>
          </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <EmailModal preview={emailPreview} onClose={() => setEmailPreview(null)} />
      {openReg && (
        <RegistrationPanel
          key={openReg.id}
          reg={openReg}
          token={token}
          role={role}
          onUpdate={() => fetchRegs(token)}
          onPreview={setEmailPreview}
          onClose={() => setOpenId(null)}
          onOpenAbstract={() => openAbstract(openReg)}
        >
          {canSubmissions && (
            <ReviewPanel
              reg={openReg}
              reviewers={reviewers}
              assignments={assignments}
              token={token}
              onChange={() => fetchReviewers(token)}
              onPreview={setEmailPreview}
            />
          )}
        </RegistrationPanel>
      )}

      {/* Header */}
      <header className="sticky top-0 z-40 bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <img src={logoUrl} alt="PWB" className="h-9 w-auto" />
          <div>
            <div className="font-bold text-sm gradient-text">Admin Dashboard</div>
            <div className="text-[10px] text-muted-foreground uppercase tracking-wide">
              {adminName ? `${adminName} · ${ROLE_LABELS[role]}` : "Particles Without Borders 2027"}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Link href="/" className="text-sm text-muted-foreground hover:text-foreground transition-colors">
            ← Public site
          </Link>
          <button
            onClick={() => {
              sessionStorage.removeItem("pwb_admin_token");
              setLoggedIn(false);
              setToken("");
              setRegistrations([]);
            }}
            className="px-4 py-2 rounded-full text-sm font-semibold border border-slate-200 hover:bg-slate-50 transition-colors"
          >
            Sign out
          </button>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">

        {/* Navigation Tabs */}
        <div className="flex border-b border-slate-200 gap-2 overflow-x-auto whitespace-nowrap">
          <button
            onClick={() => setActiveTab("registrations")}
            className={`flex items-center gap-2 px-5 py-3 font-semibold text-sm border-b-2 transition-all -mb-[1px] ${
              activeTab === "registrations"
                ? "border-primary text-primary"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
            </svg>
            Conference Registrations
            <span className={`text-xs px-2 py-0.5 rounded-full font-bold ${
              activeTab === "registrations" ? "bg-primary/10 text-primary" : "bg-slate-100 text-slate-600"
            }`}>
              {counts.all}
            </span>
          </button>
          {canSubmissions && (<>
          <button
            onClick={() => setActiveTab("reviewers")}
            className={`flex items-center gap-2 px-5 py-3 font-semibold text-sm border-b-2 transition-all -mb-[1px] ${
              activeTab === "reviewers"
                ? "border-primary text-primary"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            Reviewers
            <span className={`text-xs px-2 py-0.5 rounded-full font-bold ${
              activeTab === "reviewers" ? "bg-primary/10 text-primary" : "bg-slate-100 text-slate-600"
            }`}>
              {reviewers.length}
            </span>
          </button>
          <button
            onClick={() => setActiveTab("visitors")}
            className={`flex items-center gap-2 px-5 py-3 font-semibold text-sm border-b-2 transition-all -mb-[1px] ${
              activeTab === "visitors"
                ? "border-primary text-primary"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
            </svg>
            Website Visitors & Traffic
            <span className={`text-xs px-2 py-0.5 rounded-full font-bold ${
              activeTab === "visitors" ? "bg-primary/10 text-primary" : "bg-slate-100 text-slate-600"
            }`}>
              {visitorStats?.totalVisits ?? (loadingVisits ? "…" : 0)}
            </span>
          </button>
          </>)}
          {isSuper && (
            <button
              onClick={() => setActiveTab("settings")}
              className={`flex items-center gap-2 px-5 py-3 font-semibold text-sm border-b-2 transition-all -mb-[1px] ${
                activeTab === "settings"
                  ? "border-primary text-primary"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              Settings
            </button>
          )}
        </div>

        {activeTab === "registrations" ? (
          <div className="space-y-8">
            {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
          <StatCard label="Total Registrations" value={counts.all} color="gradient-text" />
          <StatCard label="Pending Review" value={counts.pending} color="text-amber-600" />
          <StatCard label="Accepted" value={counts.accepted} color="text-emerald-600" />
          <StatCard label="Rejected" value={counts.rejected} color="text-red-500" />
          <StatCard label="Invoices Sent" value={counts.invoiced} color="text-primary" />
        </div>

        {/* SMTP notice */}
        {!loading && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-800 flex gap-3">
            <svg className="w-5 h-5 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span>
              Emails are sent via SMTP. Set <code className="bg-amber-100 px-1 rounded">SMTP_HOST</code>, <code className="bg-amber-100 px-1 rounded">SMTP_USER</code>, <code className="bg-amber-100 px-1 rounded">SMTP_PASS</code> and <code className="bg-amber-100 px-1 rounded">SMTP_FROM</code> environment variables to enable live sending.
              Until then, clicking send will still show you a full preview of the email that would be sent.
            </span>
          </div>
        )}

        {/* Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          {/* Toolbar */}
          <div className="px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
            <div className="flex gap-1 flex-wrap">
              {(["all", "Pending", "Accepted", "Rejected"] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`px-4 py-1.5 rounded-full text-sm font-semibold capitalize transition-all ${
                    filter === f ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground hover:bg-slate-100"
                  }`}
                >
                  {f} {f === "all" ? `(${counts.all})` : f === "Pending" ? `(${counts.pending})` : f === "Accepted" ? `(${counts.accepted})` : `(${counts.rejected})`}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-64">
                <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
                <input
                  type="text"
                  placeholder="Search name, email, ID…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary/50 transition"
                />
              </div>
              {canSubmissions && googleSheet?.url && (
                <a
                  href={googleSheet.url}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-2 rounded-xl border border-emerald-600 bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors whitespace-nowrap"
                >
                  Open Google Sheet
                </a>
              )}
              {canSubmissions && (
                <button
                  onClick={downloadExcel}
                  disabled={exporting}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 text-sm font-semibold hover:bg-emerald-100 transition-colors disabled:opacity-50 whitespace-nowrap"
                  title="Download all registrations, payments, reviews and slides status as an Excel file"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5m0 0l5-5m-5 5V4" />
                  </svg>
                  {exporting ? "Preparing…" : "Download Excel"}
                </button>
              )}
              <button
                onClick={() => fetchRegs(token)}
                disabled={loading}
                className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 transition-colors disabled:opacity-50"
                title="Refresh"
              >
                <svg className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
              </button>
            </div>
          </div>

          {loading && registrations.length === 0 ? (
            <div className="py-20 text-center text-muted-foreground">
              <svg className="w-8 h-8 animate-spin mx-auto mb-3 text-primary" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
              Loading registrations…
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-20 text-center text-muted-foreground">
              <div className="text-4xl mb-3">📭</div>
              <div className="font-semibold">No registrations found</div>
              <div className="text-sm mt-1">{search ? "Try a different search." : "Registrations will appear here once submitted."}</div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/60">
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider whitespace-nowrap">Name</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider whitespace-nowrap hidden lg:table-cell">Category</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider whitespace-nowrap hidden md:table-cell">Paper</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider whitespace-nowrap hidden md:table-cell">Invoice</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider whitespace-nowrap hidden md:table-cell">Payment</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider whitespace-nowrap">Next step</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((reg) => (
                    <tr key={reg.id} className="hover:bg-slate-50/60 transition-colors cursor-pointer" onClick={() => setOpenId(reg.id)}>
                      <td className="px-4 py-3">
                        <button onClick={() => setOpenId(reg.id)} className="font-semibold text-left hover:text-primary hover:underline">{reg.name}</button>
                        <div className="text-xs text-muted-foreground">{reg.id}</div>
                        <div className="flex flex-wrap gap-1 mt-2 md:hidden">
                          <PaperLabel reg={reg} />
                          <InvoiceLabel reg={reg} />
                          <PaymentLabel reg={reg} />
                        </div>
                      </td>
                      <td className="px-4 py-3 hidden lg:table-cell">{reg.category?.replace(/ — (.+)$/, " ($1)")}</td>
                      <td className="px-4 py-3 hidden md:table-cell"><PaperLabel reg={reg} /></td>
                      <td className="px-4 py-3 hidden md:table-cell"><InvoiceLabel reg={reg} /></td>
                      <td className="px-4 py-3 hidden md:table-cell"><PaymentLabel reg={reg} /></td>
                      <td className="px-4 py-3 w-px" onClick={(e) => e.stopPropagation()}>
                        <NextStep
                          reg={reg}
                          token={token}
                          role={role}
                          onUpdate={() => fetchRegs(token)}
                          onPreview={setEmailPreview}
                          onOpen={() => setOpenId(reg.id)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="px-6 py-3 border-t border-slate-100 text-xs text-muted-foreground">
            Showing {filtered.length} of {registrations.length} registrations
          </div>
        </div>
      </div>
    ) : activeTab === "settings" && isSuper ? (
      <SettingsTab token={token} />
    ) : activeTab === "reviewers" && canSubmissions ? (
      <ReviewersTab
        reviewers={reviewers}
        assignments={assignments}
        setupNeeded={reviewSetupNeeded}
        token={token}
        onChange={() => fetchReviewers(token)}
      />
    ) : !canSubmissions ? null : (
      /* Visitors & Traffic Tab */
      <div className="space-y-8">
        {/* Visitors Stat Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <StatCard label="Total Page Views" value={visitorStats?.totalVisits ?? 0} color="gradient-text" />
          <StatCard label="Unique Visitors" value={visitorStats?.uniqueVisitors ?? 0} color="text-cyan-600" />
          <StatCard label="Visits Today" value={visitorStats?.visitsToday ?? 0} color="text-emerald-600" />
          <StatCard label="Countries Reached" value={visitorStats?.topCountries?.length ?? 0} color="text-amber-600" />
        </div>

        {/* Supabase Notice & 1-Click Setup if table not created yet */}
        {visitorStats && !visitorStats.tableExists && (
          <div className="p-5 rounded-2xl bg-cyan-50/80 border border-cyan-200 text-slate-800">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="font-bold text-sm text-cyan-950 flex items-center gap-2">
                  <span className="flex h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
                  Live In-Memory Tracking Active (Optional Permanent Supabase Storage)
                </div>
                <p className="text-xs text-slate-600 leading-relaxed max-w-3xl">
                  Website visits are actively logged in server memory and displayed live below. To store visit history permanently across all future server restarts, run this 1-click SQL in your <strong>Supabase SQL Editor</strong>:
                </p>
              </div>
              <button
                onClick={() => {
                  const sql = `CREATE TABLE IF NOT EXISTS site_visits (
  id BIGSERIAL PRIMARY KEY,
  visitor_id TEXT,
  path TEXT DEFAULT '/',
  referrer TEXT,
  ip TEXT,
  country TEXT,
  city TEXT,
  user_agent TEXT,
  device TEXT,
  browser TEXT,
  os TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_site_visits_created ON site_visits(created_at DESC);`;
                  navigator.clipboard.writeText(sql);
                  setCopiedSql(true);
                  setTimeout(() => setCopiedSql(false), 2500);
                }}
                className="flex-shrink-0 px-3.5 py-2 rounded-xl text-xs font-semibold bg-primary text-white hover:bg-primary/90 transition shadow-sm flex items-center gap-1.5"
              >
                {copiedSql ? (
                  <>
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                    Copied to Clipboard!
                  </>
                ) : (
                  <>
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                    </svg>
                    Copy Supabase SQL
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Breakdown Grid: Top Countries & Top Pages */}
        <div className="grid md:grid-cols-2 gap-6">
          {/* Countries */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
            <h3 className="font-bold text-sm text-foreground mb-4 flex items-center justify-between">
              <span>Top Visitor Countries</span>
              <span className="text-xs text-muted-foreground font-normal">By unique locations</span>
            </h3>
            {visitorStats?.topCountries && visitorStats.topCountries.length > 0 ? (
              <div className="space-y-3">
                {visitorStats.topCountries.slice(0, 6).map((item) => {
                  const total = visitorStats.totalVisits || 1;
                  const pct = Math.min(100, Math.round((item.count / total) * 100));
                  return (
                    <div key={item.country} className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-medium">
                        <span className="flex items-center gap-2">
                          <span className="text-base">{getFlag(item.country)}</span>
                          <span>{getCountryName(item.country)}</span>
                          <span className="text-slate-400 font-mono text-[11px]">({item.country})</span>
                        </span>
                        <span className="text-slate-600 font-semibold">{item.count} visits ({pct}%)</span>
                      </div>
                      <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full bg-gradient-to-r from-primary to-cyan-400 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-xs text-muted-foreground py-6 text-center">No location data captured yet.</div>
            )}
          </div>

          {/* Pages */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
            <h3 className="font-bold text-sm text-foreground mb-4 flex items-center justify-between">
              <span>Top Visited Pages</span>
              <span className="text-xs text-muted-foreground font-normal">Most requested routes</span>
            </h3>
            {visitorStats?.topPages && visitorStats.topPages.length > 0 ? (
              <div className="space-y-2.5">
                {visitorStats.topPages.slice(0, 6).map((item) => (
                  <div key={item.path} className="flex items-center justify-between py-1.5 px-3 rounded-lg bg-slate-50 border border-slate-100 text-xs">
                    <span className="font-mono text-primary font-semibold truncate max-w-[220px]">
                      {item.path || "/"}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-200/80 font-bold text-slate-700">
                      {item.count} {item.count === 1 ? "view" : "views"}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-muted-foreground py-6 text-center">No page views recorded yet.</div>
            )}
          </div>
        </div>

        {/* Who Accessed the Website Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
            <div>
              <h3 className="font-bold text-sm text-foreground">Who Accessed the Website (Live Access Logs)</h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Detailed record of visitor locations, devices, pages viewed, and access timestamps.
              </p>
            </div>
            <div className="flex gap-2 w-full sm:w-auto">
              <input
                type="search"
                placeholder="Search country, city, IP, page, device..."
                value={visitSearch}
                onChange={(e) => setVisitSearch(e.target.value)}
                className="px-4 py-1.5 rounded-full border border-input text-sm w-full sm:w-72 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
              />
              <button
                onClick={() => fetchVisits(token)}
                disabled={loadingVisits}
                className="px-4 py-1.5 rounded-full border border-slate-200 text-sm font-medium hover:bg-slate-50 transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                {loadingVisits ? "Refreshing…" : "Refresh"}
              </button>
            </div>
          </div>

          {loadingVisits ? (
            <div className="py-20 text-center text-muted-foreground">Loading visitor records…</div>
          ) : filteredVisits.length === 0 ? (
            <div className="py-20 text-center text-muted-foreground">
              {visitorStats?.recentVisits?.length === 0
                ? "No visits recorded yet. As visitors browse the site, entries will appear here automatically."
                : "No matching access records found."}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    <th className="px-6 py-3">Time</th>
                    <th className="px-4 py-3">Visitor Location</th>
                    <th className="px-4 py-3">Page Visited</th>
                    <th className="px-4 py-3">Device & Browser</th>
                    <th className="px-4 py-3">Traffic Source</th>
                    <th className="px-4 py-3 text-right">Visitor IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredVisits.map((visit, idx) => (
                    <tr key={visit.id ?? idx} className="hover:bg-slate-50/60 transition-colors">
                      {/* Time */}
                      <td className="px-6 py-3.5 whitespace-nowrap">
                        <div className="font-semibold text-xs text-foreground">
                          {formatRelativeTime(visit.created_at)}
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          {new Date(visit.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                        </div>
                      </td>

                      {/* Location */}
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className="text-xl" title={visit.country || "Unknown"}>
                            {getFlag(visit.country)}
                          </span>
                          <div>
                            <div className="font-medium text-xs text-foreground">
                              {visit.city && visit.city !== "Unknown" ? `${visit.city}, ` : ""}
                              {getCountryName(visit.country)}
                            </div>
                            <div className="text-[10px] text-muted-foreground font-mono">
                              {visit.country || "Global / Web"}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Page */}
                      <td className="px-4 py-3.5">
                        <span className="inline-block px-2.5 py-1 rounded-md bg-cyan-50 text-cyan-800 font-mono text-xs font-medium border border-cyan-100">
                          {visit.path || "/"}
                        </span>
                      </td>

                      {/* Device & Browser */}
                      <td className="px-4 py-3.5">
                        <div className="text-xs font-medium text-foreground">
                          {visit.device || "Desktop"} • {visit.browser || "Web Browser"}
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          {visit.os || "OS"}
                        </div>
                      </td>

                      {/* Referrer */}
                      <td className="px-4 py-3.5 text-xs text-muted-foreground max-w-[160px] truncate">
                        {visit.referrer && visit.referrer !== "" ? (
                          <span title={visit.referrer} className="text-slate-600 font-medium">
                            {visit.referrer.replace(/^https?:\/\//, '').replace(/\/$/, '')}
                          </span>
                        ) : (
                          <span className="text-slate-400 italic">Direct / Bookmark</span>
                        )}
                      </td>

                      {/* IP */}
                      <td className="px-4 py-3.5 text-right font-mono text-xs text-slate-600">
                        {visit.ip ? (
                          <span className="bg-slate-100 px-2 py-0.5 rounded text-[11px]">
                            {visit.ip}
                          </span>
                        ) : (
                          "N/A"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="px-6 py-3 border-t border-slate-100 text-xs text-muted-foreground flex items-center justify-between">
            <span>Showing {filteredVisits.length} of {visitorStats?.recentVisits?.length ?? 0} logged visits</span>
            <span className="text-[11px] text-slate-400">Updates live when new visitors browse</span>
          </div>
        </div>
      </div>
    )}
  </div>
</div>
  );
}
