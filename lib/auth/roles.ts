/**
 * pizzasys role names, as the auth store's `roles` and `getStoreRoles()` return
 * them: the role's display NAME (roles.name in pizzasys), compared exactly.
 */
export const STORE_MANAGER_ROLE = "Store Manager";

/**
 * The auditor / head-office role. Holds the `cleaning specialist` permission
 * GLOBALLY (so it applies to every store), unlike `Store Manager`, which holds
 * it per store. The feedback rules also let this role through by name.
 */
export const CLEANING_SPECIALIST_ROLE = "Cleaning Specialist";
