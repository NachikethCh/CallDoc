import { createContext, useContext, useState } from "react";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem("cr_user");
    return saved ? JSON.parse(saved) : null;
  });

  const loginUser = (userData) => {
    // Normalize full_name vs name from backend profile responses
    const normalized = {
      id: userData.id || userData.patient_id || userData.doctor_id,
      role: userData.role,
      name: userData.full_name || userData.name || userData.email,
      full_name: userData.full_name || userData.name || "",
      email: userData.email,
    };
    localStorage.setItem("cr_user", JSON.stringify(normalized));
    setUser(normalized);
  };

  const logoutUser = () => {
    localStorage.removeItem("cr_user");
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loginUser, logoutUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);