import { BrowserRouter } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { BrandingProvider } from "./context/BrandingContext";
import { SiteSettingsProvider } from "./context/SiteSettingsContext";
import { ToastProvider } from "./context/ToastContext";
import { AppRoutes } from "./routes/AppRoutes";

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <BrandingProvider>
          <SiteSettingsProvider>
            <ToastProvider>
              <AppRoutes />
            </ToastProvider>
          </SiteSettingsProvider>
        </BrandingProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
