/**
 * CORE-05: Asynchronous Notifications (BullMQ + Redis)
 * Tanggung jawab:
 * - Antrean pengiriman email asinkron dengan auto-retry & log pengiriman
 * - Dukungan driver Resend / Mailtarget / SMTP / Log
 * - Isolasi kegagalan: kegagalan SMTP tidak boleh menggagalkan penyimpanan data utama
 */
export const CORE_NOTIFICATIONS_NAME = "CORE-05:notifications" as const;
