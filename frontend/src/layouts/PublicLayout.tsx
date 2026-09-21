import { Outlet, useLocation } from "react-router-dom";
import { BrandLogo } from "../components/BrandLogo";
import { FloatingChatbot } from "../components/FloatingChatbot";
import { Navbar } from "../components/Navbar";
import { PageFade } from "../components/PageFade";

export function PublicLayout() {
  const { pathname } = useLocation();
  const isHome = pathname === "/";

  return (
    <div className="flex min-h-screen flex-col bg-sand">
      <Navbar />
      <main
        className={
          isHome
            ? "w-full flex-1"
            : "mx-auto w-full max-w-6xl flex-1 px-5 py-8 sm:px-6 sm:py-10"
        }
      >
        <PageFade>
          <Outlet />
        </PageFade>
      </main>
      <footer className="border-t border-brand-100/80 bg-gradient-to-b from-white to-mist/60 py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-3 px-5 text-center sm:px-6">
          <BrandLogo to="/" size="sm" />
          <p className="text-sm text-slate-500">
            © {new Date().getFullYear()} E-Bayad. All rights reserved.
          </p>
        </div>
      </footer>
      <FloatingChatbot />
    </div>
  );
}
