"use client";

import { useAuth } from "@/lib/auth/use-auth";

/** What the viewer may do on one store's profile. `storeId` is the numeric id the auth rules are scoped by. */
export function useStorePermissions(storeId: string | undefined) {
  const { canAccessRoute } = useAuth();
  const can = (method: string, path: string) => canAccessRoute({ service: "Maintenance", method, path, storeId });
  const unit = "/stores/placeholder/equipment/placeholder";
  return {
    view: can("GET", "/stores/placeholder/profile"),
    editStore: can("POST", "/stores/placeholder/profile"),
    setProviders: can("PUT", "/stores/placeholder/providers/placeholder"),
    addProviderName: canAccessRoute({ service: "Maintenance", method: "POST", path: "/utility-providers" }),
    manage: canAccessRoute({ service: "Maintenance", method: "POST", path: "/utilities" }),
    add: can("POST", "/stores/placeholder/equipment"),
    edit: can("PATCH", unit),
    move: can("POST", `${unit}/move`),
    replace: can("POST", `${unit}/replace`),
    remove: can("DELETE", unit),
    addPhotos: can("POST", `${unit}/photos`),
    removePhotos: can("DELETE", `${unit}/photos/placeholder`),
    costs: can("GET", `${unit}/costs`),
  };
}
