// components/shared/forms/product/ProductOrgShippingFields.tsx

import { UseFormRegister, FieldErrors, UseFormWatch } from "react-hook-form";
import { FormSelect, FormInput } from "../FormField";
import { Icon } from "@/components/ui/icon";
import { Button } from "@/components/ui/button";
import { PickupAddressSheet } from "@/components/org/pickup-address-sheet";
import type { ProductFormInput } from "@/components/product/console/types";
import type { OrgSummary } from "@/domain/org";
import type { OrgLocation } from "@server/catalog/org.address.types";
import { PRODUCT_ORG_SHIPPING_FIELDS_COPY } from "./product-copy";
import { ORG_SHIPPING_FIELDS_COPY } from "@/components/shared/forms/product/product-copy";

export interface LocationOption {
  id: string;
  name: string;
  city: string;
  pincode: string;
  isActive: boolean;
}

interface ProductOrgShippingFieldsProps {
  register: UseFormRegister<ProductFormInput>;
  errors: FieldErrors<ProductFormInput>;
  watch: UseFormWatch<ProductFormInput>;
  orgs?: OrgSummary[];
  /** The selected org's pickup locations — one stock input per active location (R2/R3). */
  locations: LocationOption[];
  /** Called with a location added from this form, so the stock rows can grow without a reload. */
  onLocationAdded?: (location: LocationOption) => void;
  readOnly?: boolean;
}

export function ProductOrgShippingFields({
  register,
  errors,
  watch,
  orgs,
  locations,
  onLocationAdded,
  readOnly = false,
}: ProductOrgShippingFieldsProps) {
  const selectedOrgId = watch("orgId");
  // One org offered means the caller already knows which — the portal — so nothing is asked.
  const fixedOrg = orgs?.length === 1 ? orgs[0] : null;
  const orgField = register("orgId", { required: ORG_SHIPPING_FIELDS_COPY.orgRequired });
  const stockRows = watch("stockLocations") ?? [];
  const totalStock = stockRows.reduce(
    (sum, row) =>
      sum + (Number.isFinite(row?.quantity) ? Number(row.quantity) : 0),
    0,
  );
  // Root-level rules (min one location, some stock somewhere, no duplicates) land here.
  const stockLocationsError = errors.stockLocations as
    { message?: string; root?: { message?: string } } | undefined;
  const rootMessage =
    stockLocationsError?.message ?? stockLocationsError?.root?.message;
  // One sheet for every place an address is created (own-store onboarding Q26); the form stays underneath.
  const addLocation = (label: string, variant: "default" | "outline", size: "sm" | "lg", className?: string) =>
    selectedOrgId && onLocationAdded && !readOnly ? (
      <PickupAddressSheet
        orgId={selectedOrgId}
        trigger={
          <Button type="button" size={size} variant={variant} className={className} data-add-location>
            <Icon name="add" /> {label}
          </Button>
        }
        onAdded={(location: OrgLocation) =>
          onLocationAdded({
            id: location.id,
            name: location.name,
            city: location.city,
            pincode: location.pincode,
            isActive: location.isActive,
          })
        }
      />
    ) : null;

  return (
    <div className={fixedOrg ? undefined : "bg-card rounded-lg border border-border p-6"}>
      {/* A shop with one org is just asked for its stock; the card and heading are for the admin's org choice. */}
      {!fixedOrg && (
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-foreground">{ORG_SHIPPING_FIELDS_COPY.title}</h2>
          <p className="text-sm text-muted-foreground mt-1">{ORG_SHIPPING_FIELDS_COPY.body}</p>
        </div>
      )}

      <div className="space-y-6">
        {fixedOrg ? (
          <input type="hidden" {...orgField} />
        ) : (
          <FormSelect
            label={PRODUCT_ORG_SHIPPING_FIELDS_COPY.organisation}
            required
            {...orgField}
            error={errors.orgId?.message}
            disabled={readOnly}
          >
            <option value="">{PRODUCT_ORG_SHIPPING_FIELDS_COPY.selectAnOrganisation}</option>
            {orgs?.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name} ({org.code})
              </option>
            ))}
          </FormSelect>
        )}

        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-2xs font-medium uppercase tracking-eyebrow text-muted-foreground">
              {ORG_SHIPPING_FIELDS_COPY.stockPerLocation} <span className="text-destructive">*</span>
            </span>
            {locations.length > 0 && (
              <span className="text-small text-muted-foreground">{ORG_SHIPPING_FIELDS_COPY.total(totalStock)}</span>
            )}
          </div>

          {rootMessage && (
            <p role="alert" className="mb-2 text-sm text-destructive">
              {rootMessage}
            </p>
          )}

          {locations.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-card border-2 border-dashed border-border bg-card p-4 text-center">
              <p className="text-small text-muted-foreground">
                {selectedOrgId
                  ? ORG_SHIPPING_FIELDS_COPY.noLocationFixed
                  : ORG_SHIPPING_FIELDS_COPY.noLocation}
              </p>
              {addLocation(ORG_SHIPPING_FIELDS_COPY.add, "default", "lg")}
            </div>
          ) : (
            <div className="space-y-2">
              {locations.map((location, index) => (
                <div
                  key={location.id}
                  className="flex items-center gap-3 rounded-card border border-border bg-card p-3"
                >
                  <input
                    type="hidden"
                    value={location.id}
                    {...register(`stockLocations.${index}.orgAddressId`)}
                  />
                  <Icon name="location" tone="muted" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">
                      {location.name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {location.city} — {location.pincode}
                    </p>
                  </div>
                  {/* setValueAs, not valueAsNumber: the latter makes a cleared box NaN
                      (CHANGELOG PR-66). */}
                  <FormInput
                    label=""
                    aria-label={ORG_SHIPPING_FIELDS_COPY.stockAt(location.name)}
                    type="number"
                    min="0"
                    placeholder="0"
                    className="w-28"
                    disabled={readOnly}
                    {...register(`stockLocations.${index}.quantity`, {
                      setValueAs: (v) =>
                        v === "" || v === null ? 0 : Number(v),
                    })}
                    error={errors.stockLocations?.[index]?.quantity?.message}
                  />
                </div>
              ))}
            </div>
          )}
          {locations.length > 0 && addLocation(ORG_SHIPPING_FIELDS_COPY.addAnother, "outline", "sm", "mt-2")}
        </div>
      </div>
    </div>
  );
}
