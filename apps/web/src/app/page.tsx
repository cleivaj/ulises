import { Explorer } from "@/components/Explorer";
import { RequireAuth } from "@/components/RequireAuth";

export default function HomePage() {
  return (
    <RequireAuth>
      <Explorer />
    </RequireAuth>
  );
}
