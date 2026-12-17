import { LogOut, Activity } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import SafetyDisclaimer from "./SafetyDisclaimer";

export default function Layout({ children }) {
  const { user, logoutUser } = useAuth();

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      <header className="bg-white/85 backdrop-blur-md border-b border-slate-200/80 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-sm">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <span className="font-bold text-base tracking-tight block leading-none">
                CareRecall
              </span>
              <span className="text-[11px] text-slate-500">Medical Memory</span>
            </div>
            {user && (
              <span className="ml-2 font-mono text-[11px] font-medium px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200/80">
                <span className="capitalize font-sans">{user.role}</span> • {user.id}
              </span>
            )}
          </div>

          {user && (
            <div className="flex items-center gap-4">
              <span className="text-sm font-medium text-slate-700 hidden sm:inline">
                {user.name}
              </span>
              <button
                onClick={logoutUser}
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-red-600 bg-slate-100 hover:bg-red-50 px-3 py-1.5 rounded-full transition"
              >
                <LogOut className="w-3.5 h-3.5" /> Logout
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        <SafetyDisclaimer />
        {children}
      </main>
    </div>
  );
}