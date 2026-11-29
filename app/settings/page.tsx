import ClientOnly from "@/components/ClientOnly";
import SettingsView from "@/components/SettingsView";

export const metadata = { title: "설정 · 가계부" };

export default function Page() {
  return (
    <ClientOnly>
      <SettingsView />
    </ClientOnly>
  );
}
