import { NotificationBell } from "../components/notifications/NotificationBell";
import { clientNavSections } from "../config/clientNav";
import { SETTINGS_SECTION_LABELS } from "../config/settingsSections";
import { CallProvider } from "../context/CallContext";
import { ChatProvider } from "../context/ChatContext";
import { AppShell } from "./AppShell";

export function ClientLayout() {
  return (
    <ChatProvider>
      <CallProvider>
        <AppShell
          title="Tenant Portal"
          rootLabel="My account"
          rootPath="/client"
          sections={clientNavSections}
          extraCrumbs={SETTINGS_SECTION_LABELS.client}
          topbarExtras={<NotificationBell />}
        />
      </CallProvider>
    </ChatProvider>
  );
}
