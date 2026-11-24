import { PageTitle } from "@/components/page-title";
import { SurfaceHeader } from "@/components/surface-header";

export default function SalonLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PageTitle />
      <SurfaceHeader />
      {children}
    </>
  );
}
