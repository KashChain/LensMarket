import type { Metadata } from "next";
import { requireRoleUser } from "@/lib/auth";
import { getAnchorMode, getCkbNetwork } from "@/lib/backend";
import { getAdminDashboardData } from "@/lib/services/admin";
import { withStore } from "@/lib/store";
import { formatKes } from "@/lib/utils";
import { AdminAnchorQueue } from "@/components/admin-anchor-queue";

export const metadata: Metadata = { title: "Administrator dashboard" };

export default async function AdminPage() {
  const user = await requireRoleUser(["admin"], "/admin");
  const data = await withStore((store) => getAdminDashboardData(store, user));
  const a = data.analytics;
  const network = getCkbNetwork();
  const anchorMode = getAnchorMode();

  return (
    <div className="container-page py-8 sm:py-12">
      <p className="eyebrow mb-2 text-brand-strong">Administration</p>
      <h1 className="font-display text-3xl font-extrabold text-ink">LensMarket control room</h1>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Registered users", a.totalUsers],
          ["Pending shop reviews", a.pendingShops],
          ["Active listings", a.activeListings],
          ["Open reports", a.openReports],
          ["Completed orders", a.completedOrders],
          ["Open disputes", a.openDisputes],
          ["Verified photographers", a.verifiedPhotographers],
          ["Gross paid value", formatKes(a.grossMerchandiseValueKes)],
        ].map(([label, value]) => (
          <div key={String(label)} className="card p-5"><p className="text-xs text-ink/50">{label}</p><p className="mt-1 font-display text-2xl font-bold text-ink">{value}</p></div>
        ))}
      </div>

      <div className="mt-8">
        <AdminAnchorQueue items={data.anchorQueue} network={network} anchorMode={anchorMode} />
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="font-display text-xl font-bold text-ink">Pending camera shops</h2>
          {data.pendingShops.length === 0 ? <p className="mt-4 text-sm text-ink/55">No applications awaiting review.</p> : (
            <div className="mt-4 space-y-3">
              {data.pendingShops.map((view) => (
                <div key={view.business.user_id} className="rounded-xl border border-line p-4">
                  <p className="text-sm font-bold text-ink">{view.business.business_name}</p>
                  <p className="mt-1 text-xs text-ink/50">{view.business.location} · {view.business.registration_number}</p>
                  <p className="mt-2 text-xs text-ink/60">{view.documents.length} supporting document(s)</p>
                </div>
              ))}
            </div>
          )}
        </section>
        <section className="card p-5">
          <h2 className="font-display text-xl font-bold text-ink">Recent reports</h2>
          {data.reports.length === 0 ? <p className="mt-4 text-sm text-ink/55">No reports submitted.</p> : (
            <div className="mt-4 space-y-3">
              {data.reports.slice(0, 8).map((report) => (
                <div key={report.id} className="rounded-xl border border-line p-4">
                  <p className="text-sm font-bold text-ink">{report.reason}</p>
                  <p className="mt-1 text-xs text-ink/50">{report.target_type} · {report.status}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
