import { AlertTriangle, CheckCircle2, Mail, Send } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "../../components/Button";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import { Panel, SectionIntro } from "../../components/settings/SettingsUI";
import { useAuth } from "../../context/AuthContext";
import { getEmailStatus, sendTestEmail, type EmailSettingsStatus } from "../../services/siteSettingsService";
import { getApiErrorMessage } from "../../utils/errorMessage";

const KIND_LABELS: Record<string, string> = {
  login_details: "Login details",
  test: "Test email",
};

const STATUS_STYLES: Record<string, { label: string; tone: string }> = {
  sent: { label: "Sent", tone: "bg-emerald-50 text-emerald-700" },
  failed: { label: "Failed", tone: "bg-rose-50 text-rose-700" },
  not_configured: { label: "Not set up", tone: "bg-amber-50 text-amber-800" },
};

const ENV_EXAMPLE = `SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURITY=starttls
SMTP_USERNAME=youraddress@gmail.com
SMTP_PASSWORD=abcdefghijklmnop
SMTP_FROM_EMAIL=youraddress@gmail.com
SMTP_FROM_NAME=Your boarding house name`;

/**
 * Settings › Email: whether login emails can be sent, how to connect a
 * Gmail account, a test send and the latest deliveries. The SMTP password
 * lives only in the server's .env file - never in the database or the UI.
 */
export function EmailSection() {
  const { user } = useAuth();
  const [status, setStatus] = useState<EmailSettingsStatus | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [to, setTo] = useState("");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(() => {
    setLoadError(false);
    getEmailStatus()
      .then(setStatus)
      .catch(() => setLoadError(true));
  }, []);

  useEffect(load, [load]);

  async function sendTest() {
    const address = to.trim();
    if (address && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)) {
      setResult({ ok: false, text: "Enter a valid email address, or leave it empty to send to yourself." });
      return;
    }
    setSending(true);
    setResult(null);
    try {
      const outcome = await sendTestEmail(address || undefined);
      setResult(
        outcome.status === "sent"
          ? { ok: true, text: `Sent to ${outcome.to}. Check the inbox (and the spam folder).` }
          : outcome.status === "not_configured"
            ? { ok: false, text: "Email isn't set up yet - follow the steps above first." }
            : { ok: false, text: `Couldn't send: ${outcome.error ?? "unknown error"}` },
      );
      load();
    } catch (err) {
      setResult({ ok: false, text: getApiErrorMessage(err, "Couldn't send the test email. Please try again.") });
    } finally {
      setSending(false);
    }
  }

  if (loadError) {
    return (
      <Panel>
        <p className="text-rose-600">Couldn't load the email settings.</p>
        <Button className="mt-3" variant="secondary" onClick={load}>
          Try again
        </Button>
      </Panel>
    );
  }
  if (!status) return <LoadingSpinner label="Loading…" />;

  return (
    <div className="space-y-5">
      <SectionIntro
        icon={Mail}
        title="Email"
        description="Sends new tenants their username and temporary password when you approve their payment."
        tone="bg-indigo-50 text-indigo-600"
      />

      <Panel>
        {status.configured ? (
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-6 w-6 flex-shrink-0 text-emerald-600" />
            <div>
              <p className="font-semibold text-ink">Email is set up</p>
              <p className="mt-0.5 text-[0.95rem] text-slate-600">
                Sending as <strong>{status.from_name}</strong> &lt;{status.from_email}&gt; through {status.host}:{status.port} (
                {status.security}).
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-6 w-6 flex-shrink-0 text-amber-600" />
            <div>
              <p className="font-semibold text-ink">Email isn't set up yet</p>
              <p className="mt-0.5 text-[0.95rem] text-slate-600">
                Accounts are still created when you approve a payment. The username and temporary password are shown to
                you once on screen, so you can hand them over in person.
              </p>
            </div>
          </div>
        )}
        <p className="mt-4 rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
          Emails link tenants to <span className="font-mono text-slate-800">{status.login_url}</span>. When the site is
          online, set <span className="font-mono">FRONTEND_URL</span> in the server's <span className="font-mono">.env</span>{" "}
          to its public address so the link works outside this computer.
        </p>
      </Panel>

      <Panel title="Connect a Gmail account" description="Takes about five minutes. Any SMTP provider works the same way.">
        <ol className="list-decimal space-y-3 pl-5 text-[0.95rem] text-slate-700 marker:font-semibold marker:text-brand-700">
          <li>
            On the Google account you'll send from, turn on <strong>2-Step Verification</strong> (Google Account › Security).
          </li>
          <li>
            In the same place open <strong>App passwords</strong>, create one named "E-Bayad" and copy the 16-letter password.
            Use this instead of your normal Gmail password.
          </li>
          <li>
            Open <span className="font-mono text-sm">backend/.env</span> on the server and fill in these lines (paste the app
            password without spaces):
            <pre className="mt-2 overflow-x-auto rounded-xl bg-slate-900 px-4 py-3 text-sm leading-relaxed text-slate-100">
              {ENV_EXAMPLE}
            </pre>
          </li>
          <li>Restart the system (close it and run start-ebayad again), then send a test email below.</li>
        </ol>
        <p className="mt-4 text-sm text-slate-500">
          The password stays in the server's .env file. It is never saved in the database or shown in the app.
        </p>
      </Panel>

      <Panel title="Send a test email">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void sendTest();
          }}
          className="flex flex-col gap-3 sm:flex-row"
        >
          <label className="min-w-0 flex-1">
            <span className="sr-only">Send the test to</span>
            <input
              type="email"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setResult(null);
              }}
              placeholder={user?.email ? `Leave empty to send to ${user.email}` : "Email address"}
              className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-[0.95rem] focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100"
            />
          </label>
          <Button type="submit" disabled={sending} className="h-11">
            <Send size={16} /> {sending ? "Sending…" : "Send test email"}
          </Button>
        </form>
        {result && (
          <p className={`mt-3 text-[0.95rem] ${result.ok ? "text-emerald-700" : "text-rose-600"}`} role="status">
            {result.text}
          </p>
        )}
      </Panel>

      <Panel title="Recent emails" description="The last 10 attempts, newest first.">
        {status.recent.length === 0 ? (
          <p className="text-[0.95rem] text-slate-500">Nothing sent yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {status.recent.map((entry, index) => {
              const style = STATUS_STYLES[entry.status] ?? STATUS_STYLES.failed;
              return (
                <li key={`${entry.created_at}-${index}`} className="flex flex-wrap items-start justify-between gap-2 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink">{entry.to_email}</p>
                    <p className="text-sm text-slate-500">
                      {KIND_LABELS[entry.kind] ?? entry.kind} ·{" "}
                      {new Date(entry.created_at).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" })}
                    </p>
                    {entry.error && <p className="mt-0.5 text-sm text-rose-600">{entry.error}</p>}
                  </div>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${style.tone}`}>{style.label}</span>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
