import { Loading } from "@/components/page-state";

// Route-level loading: shown while the nearest segment suspends or a server component loads.
export default function LoadingState() {
  return (
    <main>
      <Loading />
    </main>
  );
}
