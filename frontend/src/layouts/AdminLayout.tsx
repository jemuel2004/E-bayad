import { useCallback, useEffect, useMemo, useState } from "react";
import { NotificationBell } from "../components/notifications/NotificationBell";
import { adminNavSections } from "../config/adminNav";
import { SETTINGS_SECTION_LABELS } from "../config/settingsSections";
import { CallProvider } from "../context/CallContext";
import { ChatProvider } from "../context/ChatContext";
import { countPendingRentPayments, RENT_PAYMENTS_CHANGED } from "../services/rentPaymentService";
import { AppShell } from "./AppShell";

function usePendingRentPayments(): number {
  const [pending, setPending] = useState(0);
  const refresh = useCallback(() => {
    countPendingRentPayments()
      .then(setPending)
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    refresh();
    const id = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    window.addEventListener(RENT_PAYMENTS_CHANGED, refresh);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", refresh);
      window.removeEventListener(RENT_PAYMENTS_CHANGED, refresh);
    };
  }, [refresh]);
  return pending;
}

function AdminShell() {
  const pendingPayments = usePendingRentPayments();
  const badges = useMemo(() => ({ payments: pendingPayments }), [pendingPayments]);
  return (
    <AppShell
      title="Admin Panel"
      rootLabel="Admin"
      rootPath="/admin"
      sections={adminNavSections}
      badges={badges}
      extraCrumbs={SETTINGS_SECTION_LABELS.admin}
      topbarExtras={<NotificationBell />}
    />
  );
}

export function AdminLayout() {
  return (
    <ChatProvider>
      <CallProvider>
        <AdminShell />
      </CallProvider>
    </ChatProvider>
  );
}
