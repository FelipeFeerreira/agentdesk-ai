/**
 * Synthetic admin records for the demo workspace: leads and support tickets.
 * Every company, contact and budget below is FICTIONAL demo data ("Demo …",
 * example.com addresses); customers are the synthetic labels A1..A10. Tickets
 * point at real orders from store-orders.json, so subject, amount and order
 * status always match what the agent's tools return.
 */
import type { StoreOrder } from "./store-orders";

export type LeadStage = "NEW" | "UNQUALIFIED" | "NEEDS_MORE_INFO" | "QUALIFIED" | "MEETING_SCHEDULED";

export interface SeedLead {
  customer: string;
  status: LeadStage;
  score: number | null;
  company: string | null;
  companySize: number | null;
  problem: string;
  budgetRange: string | null;
  timeline: string | null;
  notes: string | null;
  daysAgo: number;
}

/** Business buyers asking the store for recurring or bulk supply (all fictional). */
export const seedLeads: SeedLead[] = [
  { customer: "A2", status: "QUALIFIED", score: 8, company: "Demo Office Pantry", companySize: 40, problem: "Weekly restock of coffee, water and snacks for the office", budgetRange: "R$1,500/mo", timeline: "This month", notes: "Wants one monthly invoice.", daysAgo: 2 },
  { customer: "A3", status: "MEETING_SCHEDULED", score: 9, company: "Demo Catering", companySize: 12, problem: "Recurring bulk bread and drinks for events", budgetRange: "R$3,000/mo", timeline: "Next week", notes: "Call booked to agree on delivery days.", daysAgo: 4 },
  { customer: "A4", status: "NEEDS_MORE_INFO", score: 5, company: "Demo Residents Association", companySize: 6, problem: "Deliveries to residents billed to one account", budgetRange: null, timeline: null, notes: "Asked how many units and the delivery frequency.", daysAgo: 1 },
  { customer: "A6", status: "NEW", score: null, company: "Demo Bakery Café", companySize: 8, problem: "Buy fresh produce in bulk", budgetRange: null, timeline: null, notes: null, daysAgo: 0 },
  { customer: "A7", status: "UNQUALIFIED", score: 2, company: null, companySize: null, problem: "One-off party order, below the wholesale minimum", budgetRange: "R$200 one-off", timeline: "Saturday", notes: "Pointed to the regular delivery app.", daysAgo: 6 },
  { customer: "A8", status: "QUALIFIED", score: 7, company: "Demo School Canteen", companySize: 15, problem: "Daily fruit and dairy for the canteen", budgetRange: "R$2,500/mo", timeline: "Next term", notes: null, daysAgo: 5 },
  { customer: "A9", status: "NEEDS_MORE_INFO", score: 4, company: "Demo Gym", companySize: 10, problem: "Water and snacks for resale at the front desk", budgetRange: null, timeline: "Next quarter", notes: "Waiting for expected weekly volume.", daysAgo: 3 },
  { customer: "A10", status: "MEETING_SCHEDULED", score: 8, company: "Demo Clinic", companySize: 30, problem: "Monthly pantry and cleaning supplies", budgetRange: "R$1,200/mo", timeline: "Next month", notes: "Meeting set with the store owner.", daysAgo: 7 },
];

export type TicketState = "OPEN" | "IN_PROGRESS" | "PENDING" | "RESOLVED" | "CLOSED";
export type TicketLevel = "LOW" | "MEDIUM" | "HIGH" | "URGENT";

export interface SeedTicket {
  customer: string;
  /** Real order from store-orders.json, or null for a ticket not about one order. */
  orderNumber: string | null;
  /** Seeded conversation this ticket came from ("c3", "c4", "c6"). */
  conversation: "c3" | "c4" | "c6" | null;
  subject: string;
  description: (order: StoreOrder | null, money: (cents: number) => string) => string;
  status: TicketState;
  priority: TicketLevel;
  assigned: boolean;
  daysAgo: number;
}

export const seedTickets: SeedTicket[] = [
  {
    customer: "A3",
    orderNumber: "4703",
    conversation: "c3",
    subject: "High-value refund request — order #4703",
    description: (o, money) => `Customer requested a full refund of ${money(o!.totalCents)}, which exceeds the approval threshold.`,
    status: "OPEN",
    priority: "HIGH",
    assigned: true,
    daysAgo: 0,
  },
  {
    customer: "A4",
    orderNumber: null,
    conversation: "c4",
    subject: "Customer asked for a human agent",
    description: () => "The customer asked to speak to a person on WhatsApp. The AI handed the conversation over; nobody has picked it up yet.",
    status: "OPEN",
    priority: "URGENT",
    assigned: false,
    daysAgo: 0,
  },
  {
    customer: "A10",
    orderNumber: "4781",
    conversation: "c6",
    subject: "Missing item refunded — order #4781",
    description: (o, money) => `${o!.refundNote ?? "An item was out of stock."} The AI refunded ${money(o!.refundedCents)} (below the approval threshold).`,
    status: "RESOLVED",
    priority: "LOW",
    assigned: true,
    daysAgo: 3,
  },
  {
    customer: "A4",
    orderNumber: "4606",
    conversation: null,
    subject: "Damaged item — order #4606",
    description: (o, money) => `${o!.refundNote ?? "An item arrived damaged."} Refunded ${money(o!.refundedCents)}; customer confirmed.`,
    status: "CLOSED",
    priority: "LOW",
    assigned: true,
    daysAgo: 7,
  },
  {
    customer: "A6",
    orderNumber: "4718",
    conversation: null,
    subject: "Delivery window question — order #4718",
    description: (o, money) => `Order of ${money(o!.totalCents)} is shipped; the customer wants to know if it arrives before noon. Checking with the courier.`,
    status: "IN_PROGRESS",
    priority: "MEDIUM",
    assigned: true,
    daysAgo: 1,
  },
  {
    customer: "A7",
    orderNumber: "4740",
    conversation: null,
    subject: "Order still pending — order #4740",
    description: (o, money) => `Order of ${money(o!.totalCents)} has not been confirmed yet. Customer asked when it will be prepared.`,
    status: "OPEN",
    priority: "MEDIUM",
    assigned: false,
    daysAgo: 0,
  },
  {
    customer: "A8",
    orderNumber: "4760",
    conversation: null,
    subject: "Change items before dispatch — order #4760",
    description: (o, money) => `Customer wants to swap two items on a ${money(o!.totalCents)} order that is still being prepared. Waiting for the customer's final list.`,
    status: "PENDING",
    priority: "HIGH",
    assigned: true,
    daysAgo: 0,
  },
];

/** The order status each ticket's story assumes (checked by the seed test). */
export const ticketOrderStatus: Record<string, StoreOrder["status"]> = {
  "4703": "PROCESSING",
  "4781": "DELIVERED",
  "4606": "DELIVERED",
  "4718": "SHIPPED",
  "4740": "PENDING",
  "4760": "PROCESSING",
};

/** Placeholder address for a synthetic customer (reserved example.com domain). */
export function demoLeadEmail(label: string): string {
  return `customer.${label.toLowerCase()}@example.com`;
}
