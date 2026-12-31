/**
 * The "Record stock" menu on the Storage page (docs/MAINTENANCE-UI.md §6),
 * in the words people use. Each entry maps onto ONE movement type, or —
 * for parts bought — onto the payment dialog with a parts line to storage,
 * because a Bought movement only ever comes from a payment.
 *
 * Labels are i18n keys under `maintenanceSystem.stock.actions.*` with an English
 * fallback; icons are lucide names resolved by the component, so this file
 * stays React-free.
 */

import type { PostableStockMovementType } from "@/types/storage.types";

export type StockActionId = "bought" | "used" | "returned" | "moved" | "taken" | "brought_back" | "opening_stock" | "damaged_lost";

export interface StockAction {
  id: StockActionId;
  /** i18n key (maintenanceSystem.stock.actions.<id>.label / .help). */
  labelKey: string;
  helpKey: string;
  label: string;
  help: string;
  /** lucide-react icon name. */
  icon: string;
  /** The movement it posts; null = opens the payment dialog instead. */
  movementType: PostableStockMovementType | null;
  /** `used`: pick the ticket issue it went to. */
  needsTicketIssue?: boolean;
  /** `moved`: a source and a destination. */
  twoLocations?: boolean;
}

const key = (id: StockActionId) => `maintenanceSystem.stock.actions.${id}`;

export const STOCK_ACTIONS = [
  {
    id: "bought",
    labelKey: `${key("bought")}.label`,
    helpKey: `${key("bought")}.help`,
    label: "Parts bought",
    help: "Recorded as a payment with a parts line going into storage.",
    icon: "ShoppingCart",
    movementType: null,
  },
  {
    id: "taken",
    labelKey: `${key("taken")}.label`,
    helpKey: `${key("taken")}.help`,
    label: "Taken by a technician",
    help: "They have it with them until it is used or brought back.",
    icon: "Backpack",
    movementType: "taken",
  },
  {
    id: "used",
    labelKey: `${key("used")}.label`,
    helpKey: `${key("used")}.help`,
    label: "Used on a ticket",
    help: "Off the shelf, or from what a technician has, to fix something on a ticket.",
    icon: "Wrench",
    movementType: "used",
    needsTicketIssue: true,
  },
  {
    id: "brought_back",
    labelKey: `${key("brought_back")}.label`,
    helpKey: `${key("brought_back")}.help`,
    label: "Brought back",
    help: "A technician had it, did not use it, and it is back on the shelf.",
    icon: "PackageCheck",
    movementType: "brought_back",
  },
  {
    id: "returned",
    labelKey: `${key("returned")}.label`,
    helpKey: `${key("returned")}.help`,
    label: "Returned",
    help: "Recorded as used, but back on the shelf after all.",
    icon: "Undo2",
    movementType: "returned",
  },
  {
    id: "moved",
    labelKey: `${key("moved")}.label`,
    helpKey: `${key("moved")}.help`,
    label: "Moved",
    help: "From one place to another. Nothing was used.",
    icon: "ArrowLeftRight",
    movementType: "moved",
    twoLocations: true,
  },
  {
    id: "opening_stock",
    labelKey: `${key("opening_stock")}.label`,
    helpKey: `${key("opening_stock")}.help`,
    label: "Opening stock",
    help: "What was already on the shelf before we started counting.",
    icon: "PackageOpen",
    movementType: "opening_stock",
  },
  {
    id: "damaged_lost",
    labelKey: `${key("damaged_lost")}.label`,
    helpKey: `${key("damaged_lost")}.help`,
    label: "Damaged or lost",
    help: "Broken, thrown away, or cannot be found.",
    icon: "PackageX",
    movementType: "damaged_lost",
  },
] as const satisfies readonly StockAction[];

export function stockActionById(id: StockActionId): StockAction {
  const found = STOCK_ACTIONS.find((a) => a.id === id);
  if (!found) throw new Error(`Unknown stock action: ${id}`);
  return found;
}
