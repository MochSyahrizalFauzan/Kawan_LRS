import { Suspense } from "react";
import { ComplaintFormView } from "@/modules/public-portal";

export default function PublicComplaintPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Memuat Formulir Laporan Keluhan...
        </div>
      }
    >
      <ComplaintFormView />
    </Suspense>
  );
}
