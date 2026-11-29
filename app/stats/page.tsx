import ClientOnly from "@/components/ClientOnly";
import StatsView from "@/components/StatsView";

export const metadata = { title: "통계 · 가계부" };

export default function Page() {
  return (
    <ClientOnly>
      <StatsView />
    </ClientOnly>
  );
}
