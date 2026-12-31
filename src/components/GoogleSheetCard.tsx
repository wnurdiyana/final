import { useCallback, useEffect, useState } from "react";
import { buildGoogleSheetScript } from "./googleSheetScript";

type GoogleSheetStatus = { hasKey: boolean; url: string; lastSync: string };

export function useGoogleSheet(token: string, enabled = true) {
  const [status, setStatus] = useState<GoogleSheetStatus | null>(null);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/google-sheet", { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not check the Google Sheet.");
      setStatus(data);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not check the Google Sheet.");
    }
  }, [token]);

  useEffect(() => {
    if (enabled) reload();
    else setStatus(null);
  }, [enabled, reload]);

  return { status, error, reload };
}

export default function GoogleSheetCard({ token }: { token: string }) {
  const { status, error: loadError, reload } = useGoogleSheet(token);
  const [script, setScript] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function post(path: string) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/google-sheet/${path}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "That did not work. Please try again.");
      return data;
    } catch (err) {
      setError(err instanceof Error ? err.message : "That did not work. Please try again.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function createScript() {
    if (status?.hasKey && !confirm("Create a new script? The Google Sheet connected now will stop updating until you paste the new script into it.")) return;
    const data = await post("key");
    if (!data) return;
    setScript(buildGoogleSheetScript(window.location.origin, data.key));
    setCopied(false);
    reload();
  }

  async function disconnect() {
    if (!confirm("Disconnect the Google Sheet? What is already in the Sheet stays there, but it stops updating.")) return;
    if (await post("disconnect")) {
      setScript("");
      reload();
    }
  }

  async function copyScript() {
    try {
      await navigator.clipboard.writeText(script);
      setCopied(true);
    } catch {
      setError("Could not copy. Click inside the box, select everything and copy it yourself.");
    }
  }

  const connected = !!status?.url;
  const message = error || loadError;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 text-sm">
      <div>
        <h2 className="font-bold text-lg">Google Sheet</h2>
        <p className="text-muted-foreground mt-1">
          Shows registrations, payments and reviews in your own Google Sheet, updated every 10 minutes. Changes made in the Sheet do not come back to this dashboard.
        </p>
      </div>

      {connected && (
        <p className="text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3">
          Connected. Last updated {status?.lastSync ? new Date(status.lastSync).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "never"}.{" "}
          <a href={status?.url} target="_blank" rel="noreferrer" className="font-semibold underline">Open Google Sheet</a>
        </p>
      )}

      {script && (
        <div className="space-y-3">
          <ol className="list-decimal pl-5 space-y-1.5">
            <li>
              <button type="button" onClick={copyScript} className="font-semibold text-primary underline">
                {copied ? "Script copied ✓" : "Copy the script"}
              </button>
              . It is shown only this once.
            </li>
            <li>
              Open a <a href="https://sheets.new" target="_blank" rel="noreferrer" className="text-primary underline">new Google Sheet</a> and give it a name.
            </li>
            <li>In the Sheet, choose <strong>Extensions</strong>, then <strong>Apps Script</strong>.</li>
            <li>Delete what is there, paste the script and press <strong>Save</strong>.</li>
            <li>Press <strong>Run</strong> and allow access when Google asks.</li>
            <li>
              Go back to the Sheet to see your registrations, then{" "}
              <button type="button" onClick={reload} className="text-primary underline">check the connection</button>.
            </li>
          </ol>
          <textarea
            readOnly
            value={script}
            aria-label="Google Sheet script"
            onFocus={(e) => e.target.select()}
            className="w-full h-32 rounded-lg bg-slate-100 p-3 text-xs font-mono"
          />
        </div>
      )}

      <p className="text-muted-foreground">
        The Sheet holds personal details, so keep it private. Share it as Viewer where you can: anyone with edit access can also open the script.
      </p>

      {message && <p className="text-destructive">{message}</p>}

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={createScript}
          disabled={busy || !status}
          className="px-6 py-3 rounded-full bg-primary text-primary-foreground font-semibold hover:bg-primary/90 transition-colors disabled:opacity-60"
        >
          {busy ? "Please wait…" : status?.hasKey ? "Create a new script" : "Connect a Google Sheet"}
        </button>
        {status?.hasKey && (
          <button
            type="button"
            onClick={disconnect}
            disabled={busy}
            className="px-6 py-3 rounded-full border border-slate-200 font-semibold hover:bg-slate-50 transition-colors disabled:opacity-60"
          >
            Disconnect
          </button>
        )}
      </div>
    </div>
  );
}
