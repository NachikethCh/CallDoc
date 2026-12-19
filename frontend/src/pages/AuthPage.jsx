import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { User, Stethoscope, ArrowRight } from "lucide-react";
import { api } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { CallDocLogoMark } from "../components/Layout";
import MedicalBackground from "../components/MedicalBackground";

const EDITORIAL_PHOTO =
  "/src/assets/images/calldoc_editorial_photo_1797688277628.jpg";

export default function AuthPage() {
  const [role, setRole] = useState("patient");
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);

  const { loginUser } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const payload = { ...form, role };
      const data =
        mode === "login" ? await api.login(payload) : await api.register(payload);
      loginUser(data);
      navigate(`/${data.role}`);
    } catch (err) {
      setError(err.message || "Authentication failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-white text-slate-900">
      <div className="grid min-h-screen grid-cols-1 lg:grid-cols-12">
        <div className="relative hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col justify-end overflow-hidden bg-slate-900">
          {!photoFailed ? (
            <img
              src={EDITORIAL_PHOTO}
              alt="Doctor consulting calmly with a patient at a sunlit modern clinic desk"
              referrerPolicy="no-referrer"
              onError={() => setPhotoFailed(true)}
              className="absolute inset-0 h-full w-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-teal-900 via-slate-900 to-slate-950" />
          )}

          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-slate-950/15"
          />

          <div className="relative z-10 max-w-xl p-12 xl:p-16 space-y-4">
            <div className="inline-flex items-center gap-2.5 text-white">
              <CallDocLogoMark className="w-8 h-8" />
              <span className="font-display text-xl font-bold tracking-tight">CallDoc</span>
            </div>

            <h1 className="font-display text-3xl xl:text-4xl font-bold tracking-tight text-white [text-wrap:balance] leading-[1.15]">
              One clear timeline for every consultation.
            </h1>

            <p className="text-sm xl:text-base leading-relaxed text-slate-200 max-w-md">
              Organize lab reports, prescriptions, and doctor notes in one patient-controlled
              space—and share verified context only with clinicians you authorize.
            </p>
          </div>
        </div>

        <div className="relative flex lg:col-span-6 xl:col-span-5 flex-col items-center justify-center px-6 py-12 sm:px-10 overflow-hidden bg-white">
          <div className="lg:hidden absolute inset-0 pointer-events-none">
            <MedicalBackground />
          </div>
          <div className="hidden lg:block absolute inset-0 pointer-events-none opacity-80">
            <MedicalBackground />
          </div>

          <div className="relative z-10 w-full max-w-sm space-y-7">
            <div className="space-y-2 text-center lg:text-left">
              <div className="inline-flex items-center gap-2.5 lg:hidden mb-1">
                <CallDocLogoMark className="w-8 h-8" />
                <span className="font-display text-xl font-bold tracking-tight text-slate-900">
                  CallDoc
                </span>
              </div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
                {mode === "login" ? "Sign in to CallDoc" : "Create your account"}
              </h2>
              <p className="text-sm text-slate-600">
                {mode === "login"
                  ? "Select your role to continue to your workspace."
                  : "Get started with patient-controlled medical history."}
              </p>
            </div>

            <div
              className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1"
              role="tablist"
              aria-label="Choose account role"
            >
              <button
                type="button"
                role="tab"
                aria-selected={role === "patient"}
                onClick={() => setRole("patient")}
                className={`flex items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold transition-colors ${
                  role === "patient"
                    ? "bg-white text-teal-800 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <User className="w-4 h-4" aria-hidden="true" />
                <span>Patient</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={role === "doctor"}
                onClick={() => setRole("doctor")}
                className={`flex items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold transition-colors ${
                  role === "doctor"
                    ? "bg-white text-teal-800 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Stethoscope className="w-4 h-4" aria-hidden="true" />
                <span>Doctor</span>
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === "signup" && (
                <div>
                  <label
                    htmlFor="auth-name"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Full Name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder={role === "patient" ? "Ravi Kumar" : "Dr. Ananya Rao"}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Email
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder={
                    role === "patient"
                      ? "ravi.kumar@example.com"
                      : "ananya.rao@calldoc.example"
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                />
              </div>

              {error && (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 transition-colors disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/40"
              >
                <span>
                  {loading
                    ? "Please wait..."
                    : mode === "login"
                    ? `Sign in as ${role}`
                    : `Create ${role} account`}
                </span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>

            <div className="space-y-2 border-t border-slate-100 pt-5 text-center">
              <p className="text-xs text-slate-500">
                {mode === "login" ? "Don't have an account? " : "Already have an account? "}
                <button
                  type="button"
                  onClick={() => setMode(mode === "login" ? "signup" : "login")}
                  className="font-semibold text-teal-700 hover:underline"
                >
                  {mode === "login" ? "Sign up" : "Log in"}
                </button>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
