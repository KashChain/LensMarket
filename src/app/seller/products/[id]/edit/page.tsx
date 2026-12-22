import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireRoleUser } from "@/lib/auth";
import { listCategories } from "@/lib/services/catalog";
import { getSellerProductForEdit } from "@/lib/services/seller";
import { withStore } from "@/lib/store";
import { ProductForm } from "@/components/product-form";

export const metadata: Metadata = { title: "Edit listing" };

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireRoleUser(["photographer", "camera_shop"], `/seller/products/${id}/edit`);
  const existing = await withStore((store) => getSellerProductForEdit(store, user, id));
  if (!existing) notFound();
  if (existing.product.availability_status === "removed") redirect("/seller");
  const categories = await withStore((store) => listCategories(store));
  return (
    <div className="container-page py-8 sm:py-12">
      <div className="mx-auto max-w-4xl">
        <p className="eyebrow mb-2 text-brand-strong">Seller studio</p>
        <h1 className="font-display text-3xl font-extrabold text-ink">Edit listing</h1>
        <div className="card mt-6 p-5 sm:p-7">
          <ProductForm categories={categories} productId={id} initial={existing.product} />
        </div>
      </div>
    </div>
  );
}
