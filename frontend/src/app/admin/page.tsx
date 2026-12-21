import { redirect } from "next/navigation";

/**
 * Rute indeks `/admin` langsung mengarah ke `/admin/dashboard`
 * yang dilindungi oleh `AdminProtectedLayout`.
 */
export default function AdminIndexPage() {
  redirect("/admin/dashboard");
}
