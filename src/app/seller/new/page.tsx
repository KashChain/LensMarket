import type { Metadata } from "next";
import { requireRoleUser } from "@/lib/auth";
import { listCategories } from "@/lib/services/catalog";
import { withStore } from "@/lib/store";
import { ProductForm } from "@/components/product-form";
import { redirect } from "next/navigation";

export const metadata: Metadata = { title: "Add a listing" };

export default async function NewProductPage() {
  const user = await requireRoleUser(["photographer", "camera_shop"], "/seller/new");
  if (user.role === "camera_shop" && user.shop_verification_status !== "verified") {
    redirect("/seller");
  }
  const categories = await withStore((store) => listCategories(store));
  return (
    <div className="container-page py-8 sm:py-12">
      <div className="mx-auto max-w-4xl">
        <p className="eyebrow mb-2 text-brand-strong">Seller studio</p>
        <h1 className="font-display text-3xl font-extrabold text-ink">Create a product listing</h1>
        <div className="card mt-6 p-5 sm:p-7">
          <ProductForm categories={categories} />
        </div>
      </div>
    </div>
  );
}
