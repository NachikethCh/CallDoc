import { LogOut, ShieldAlert } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import MedicalBackground from "./MedicalBackground";

export function CallDocLogoMark({ className = "w-7 h-7" }) {
  return (
    <svg
      className={className}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="9" fill="#0F766E" />
      <path
        d="M8.5 16.5H12L14 11.5L17.2 21L19.8 14.5L21.4 16.5H23.5"
        stroke="white"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function Layout({
  activeTab = "overview",
  onNavigate,
  openOpinionCount = 0,
  children,
}) {
  const { user, logoutUser } = useAuth();
  const isPatient = user?.role === "patient";

  const patientLinks = [
    { id: "overview", label: "Overview" },
    { id: "upload", label: "Upload Records" },
    { id: "access", label: "Doctor Access" },
  ];

  const doctorLinks = [
    { id: "patients", label: "Authorized Patients" },
    {
      id: "opinions",
      label: openOpinionCount > 0 ? `Opinions (${openOpinionCount})` : "Specialist Opinions",
    },
  ];

  const navLinks = isPatient ? patientLinks : doctorLinks;

  const handleNav = (id) => {
    if (typeof onNavigate === "function") {
      onNavigate(id);
    }
  };

  return (
    <div className="relative min-h-screen bg-white text-slate-900">
      <MedicalBackground />

      <div className="relative z-10 flex min-h-screen flex-col">
        <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
            <button
              type="button"
              onClick={() => handleNav(isPatient ? "overview" : "patients")}
              className="flex items-center gap-2.5 whitespace-nowrap shrink-0 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/40"
            >
              <CallDocLogoMark className="w-7 h-7 shrink-0" />
              <span className="font-display text-lg font-bold tracking-tight text-slate-900">
                CallDoc
              </span>
            </button>

            <nav aria-label="Primary" className="hidden md:flex items-center gap-7">
              {navLinks.map((link) => {
                const active = activeTab === link.id;
                return (
                  <button
                    key={link.id}
                    type="button"
                    onClick={() => handleNav(link.id)}
                    className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/40 ${
                      active ? "text-teal-700" : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {link.label}
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 -bottom-[17px] h-[2px] bg-teal-700"
                      />
                    )}
                  </button>
                );
              })}
            </nav>

            <button
              type="button"
              onClick={logoutUser}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-slate-300 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Logout</span>
            </button>
          </div>

          <div className="flex md:hidden items-center gap-5 overflow-x-auto border-t border-slate-100 px-4 py-2">
            {navLinks.map((link) => {
              const active = activeTab === link.id;
              return (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => handleNav(link.id)}
                  className={`text-xs font-medium whitespace-nowrap shrink-0 py-1 ${
                    active
                      ? "text-teal-700 border-b-2 border-teal-700"
                      : "text-slate-600"
                  }`}
                >
                  {link.label}
                </button>
              );
            })}
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 sm:px-6 lg:px-8 py-7 space-y-6">
          <div className="flex items-start sm:items-center gap-2.5 border border-amber-200/70 bg-amber-50/70 px-4 py-2.5 rounded-xl text-xs text-amber-900/90">
            <ShieldAlert
              className="w-4 h-4 shrink-0 text-amber-600 mt-0.5 sm:mt-0"
              aria-hidden="true"
            />
            <p className="leading-relaxed">
              <span className="font-semibold">Clinical notice:</span> CallDoc organizes medical
              records and longitudinal memory—it does not diagnose, prescribe, or alter dosages.
            </p>
          </div>

          {children}
        </main>

        <footer className="relative z-10 border-t border-slate-200/70 bg-white/70">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 sm:px-6 lg:px-8 py-4 text-xs text-slate-500">
            <span>CallDoc · Longitudinal Medical Memory</span>
            <span>Patient-controlled records &amp; provenance</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
