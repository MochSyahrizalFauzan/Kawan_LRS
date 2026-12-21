import { Suspense } from "react";
import { GatewayView } from "@/modules/public-portal";

export default function PublicGatewayPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Memuat Portal KAWAN LRS...
        </div>
      }
    >
      <GatewayView />
    </Suspense>
  );
}
