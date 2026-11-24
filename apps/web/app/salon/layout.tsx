import { PageTitle } from "@/components/page-title";

export default function SalonLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PageTitle />
      {children}
    </>
  );
}
