import { Suspense } from "react";
import { SurveyFormView } from "@/modules/public-portal";

export default function PublicSurveyPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Memuat Formulir Survei Kepuasan...
        </div>
      }
    >
      <SurveyFormView />
    </Suspense>
  );
}
