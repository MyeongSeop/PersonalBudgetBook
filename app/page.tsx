import ClientOnly from "@/components/ClientOnly";
import HomeView from "@/components/HomeView";

export default function Page() {
  return (
    <ClientOnly>
      <HomeView />
    </ClientOnly>
  );
}
