import { PageTitle } from "@/components/page-title";

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PageTitle />
      {children}
    </>
  );
}
