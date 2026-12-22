"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { saveProductAction } from "@/app/actions/seller";
import { KENYAN_LOCATIONS, PRODUCT_BRANDS, PRODUCT_CONDITION_VALUES, CONDITION_LABELS } from "@/lib/constants";
import type { CategoryRow, ProductRow } from "@/lib/types";
import { Field, FormAlert, SubmitButton } from "./form-controls";

export function ProductForm({
  categories,
  productId = "",
  initial,
}: {
  categories: CategoryRow[];
  productId?: string;
  initial?: ProductRow;
}) {
  const [state, formAction, pending] = useActionState(saveProductAction, null);
  const router = useRouter();
  useEffect(() => {
    if (state?.ok && state.redirectTo) {
      router.push(state.redirectTo);
      router.refresh();
    }
  }, [router, state]);
  const errors = state?.fieldErrors ?? {};

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <input type="hidden" name="productId" value={productId} />
      <FormAlert state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Listing title" htmlFor="title" error={errors.title} required>
          <input id="title" name="title" className="field" required defaultValue={initial?.title ?? ""} placeholder="Canon EOS R6 Mark II with 24–105mm" />
        </Field>
        <Field label="Category" htmlFor="category" error={errors.category_id} required>
          <select id="category" name="category_id" className="field" defaultValue={initial?.category_id ?? ""} required>
            <option value="" disabled>Choose a category</option>
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Brand" htmlFor="brand" error={errors.brand} required>
          <select id="brand" name="brand" className="field" defaultValue={initial?.brand ?? ""} required>
            <option value="" disabled>Choose brand</option>
            {PRODUCT_BRANDS.map((brand) => <option key={brand} value={brand}>{brand}</option>)}
          </select>
        </Field>
        <Field label="Model" htmlFor="model" error={errors.model} required>
          <input id="model" name="model" className="field" required defaultValue={initial?.model ?? ""} placeholder="EOS R6 II" />
        </Field>
        <Field label="Condition" htmlFor="condition" error={errors.condition} required>
          <select id="condition" name="condition" className="field" defaultValue={initial?.condition ?? ""} required>
            <option value="" disabled>Choose condition</option>
            {PRODUCT_CONDITION_VALUES.map((condition) => <option key={condition} value={condition}>{CONDITION_LABELS[condition]}</option>)}
          </select>
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Price (KES)" htmlFor="price" error={errors.price_kes} required>
          <input id="price" name="price_kes" type="number" min={100} className="field" required defaultValue={initial?.price_kes ?? ""} placeholder="185000" />
        </Field>
        <Field label="Stock" htmlFor="stock" error={errors.stock} required>
          <input id="stock" name="stock" type="number" min={0} defaultValue={initial?.stock ?? 1} className="field" required />
        </Field>
        <Field label="Location" htmlFor="location" error={errors.location} required>
          <select id="location" name="location" className="field" defaultValue={initial?.location ?? ""} required>
            <option value="" disabled>Choose town</option>
            {KENYAN_LOCATIONS.map((location) => <option key={location} value={location}>{location}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Description" htmlFor="description" error={errors.description} required hint="Include what is included, known defects and collection or delivery terms.">
        <textarea id="description" name="description" rows={7} className="field" required defaultValue={initial?.description ?? ""} placeholder="Describe the item honestly…" />
      </Field>
      <Field label="Product photos" htmlFor="images" error={errors.images} required hint="JPG, PNG or WebP. Upload up to 6 clear photos.">
        <input id="images" name="images" type="file" accept="image/jpeg,image/png,image/webp" multiple className="field" />
      </Field>
      <SubmitButton pending={pending} className="w-full sm:w-auto" pendingText="Publishing…">Publish listing</SubmitButton>
    </form>
  );
}
