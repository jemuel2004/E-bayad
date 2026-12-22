import { GoogleLogin, type CredentialResponse } from "@react-oauth/google";
import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { BrandLogo } from "../../components/BrandLogo";
import { PasswordInput } from "../../components/PasswordInput";
import { useAuth } from "../../context/AuthContext";
import { getAuthErrorMessage } from "../../utils/errorMessage";

interface LocationState {
  from?: string;
}

type Tab = "visitor" | "credentials";

export function Login() {
  const { user, isLoading, loginWithGoogleToken, loginWithCredentials } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [tab, setTab] = useState<Tab>("visitor");

  const [visitorMessage, setVisitorMessage] = useState<string | null>(null);

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [credentialsMessage, setCredentialsMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleGoogleSuccess(credentialResponse: CredentialResponse) {
    setVisitorMessage(null);

    if (!credentialResponse.credential) {
      setVisitorMessage("Google sign-in did not return a credential. Please try again.");
      return;
    }

    try {
      // Google can only ever authenticate a website visitor (enforced
      // server-side) — return to the room/reservation page they came from
      // instead of any dashboard, since visitors don't have one.
      await loginWithGoogleToken(credentialResponse.credential);
      const from = (location.state as LocationState | null)?.from;
      navigate(from ?? "/rooms");
    } catch (error) {
      setVisitorMessage(getAuthErrorMessage(error, "Unable to sign you in. Please try again."));
    }
  }

  async function handleCredentialsSubmit(event: React.FormEvent) {
    event.preventDefault();
    setCredentialsMessage(null);
    setIsSubmitting(true);
    try {
      // The backend determines the role from the account record — this form
      // never asks the user to pick "Admin" or "Client" themselves.
      const user = await loginWithCredentials(username, password);
      if (user.must_change_password) {
        navigate("/change-password");
      } else if (user.role === "admin") {
        navigate("/admin");
      } else {
        navigate("/client");
      }
    } catch (error) {
      setCredentialsMessage(getAuthErrorMessage(error, "Invalid username or password."));
    } finally {
      setIsSubmitting(false);
    }
  }

  // Already signed in (e.g. opened /login from a bookmark): go where they belong.
  if (!isLoading && user) {
    const from = (location.state as LocationState | null)?.from;
    const target = user.must_change_password
      ? "/change-password"
      : user.role === "admin"
        ? "/admin"
        : user.role === "client"
          ? "/client"
          : from ?? "/rooms";
    return <Navigate to={target} replace />;
  }

  return (
    <div className="flex justify-center py-12">
      <Card className="w-full max-w-sm border-brand-100">
        <div className="mb-6 flex justify-center">
          <BrandLogo to="/" size="md" />
        </div>
        <div className="mb-6 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 text-sm font-medium">
          <button
            type="button"
            onClick={() => setTab("visitor")}
            className={`rounded-md py-2 transition-colors ${
              tab === "visitor" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
            }`}
          >
            Visitor Reservation
          </button>
          <button
            type="button"
            onClick={() => setTab("credentials")}
            className={`rounded-md py-2 transition-colors ${
              tab === "credentials" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
            }`}
          >
            Admin / Client
          </button>
        </div>

        {tab === "visitor" && (
          <div className="text-center">
            <h1 className="mb-2 text-xl font-bold text-slate-900">Continue with Google</h1>
            <p className="mb-6 text-sm text-slate-600">
              Sign in with Google to submit a room reservation request. Google verification helps
              prevent fake or disruptive bookings. This login is only for visitors and does not
              provide access to the Client Dashboard.
            </p>

            <div className="flex justify-center">
              <GoogleLogin
                onSuccess={handleGoogleSuccess}
                onError={() => setVisitorMessage("Google sign-in failed. Please try again.")}
              />
            </div>

            {visitorMessage && (
              <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                {visitorMessage}
              </p>
            )}
          </div>
        )}

        {tab === "credentials" && (
          <div>
            <h1 className="mb-2 text-xl font-bold text-slate-900">Admin and Client Login</h1>
            <p className="mb-6 text-sm text-slate-600">
              Use the username and password provided by the system administrator.
            </p>

            <form onSubmit={handleCredentialsSubmit} className="space-y-4">
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-slate-700">Username</span>
                <input
                  required
                  autoFocus
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
              <PasswordInput
                label="Password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />

              <Button type="submit" disabled={isSubmitting} className="w-full justify-center">
                {isSubmitting ? "Signing in..." : "Sign In"}
              </Button>
            </form>

            {credentialsMessage && (
              <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                {credentialsMessage}
              </p>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
