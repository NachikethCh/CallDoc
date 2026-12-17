import { LogOut, Activity } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import SafetyDisclaimer from "./SafetyDisclaimer";

export default function Layout({ children }) {
  const { user, logoutUser } = useAuth();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="w-6 h-6 text-blue-600" />
            <span className="font-bold text-lg tracking-tight">CareRecall</span>
            {user && (
              <span className="ml-2 text-xs font-medium px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 capitalize">
                {user.role} • {user.id}
              </span>
            )}
          </div>
          {user && (
            <div className="flex items-center gap-4">
              <span className="text-sm text-slate-600 hidden sm:inline">{user.name}</span>
              <button
                onClick={logoutUser}
                className="flex items-center gap-1.5 text-sm text-slate-600 hover:text-red-600 font-medium"
              >
                <LogOut className="w-4 h-4" /> Logout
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