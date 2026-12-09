export type ID = string;
export type Settlement = "prepaid" | "daily" | "monthly";
export interface SettlementDefaults {
  default_settlement?: Settlement;
  due_days?: number;
  monthly_day?: number;
  monthly_months?: number;
  reminder_days?: number;
}
export interface CatalogItem extends RecordBase {
  name: string;
  sort_order: number;
  is_active: boolean;
  legacy_kind?: string;
}
export type Billing = "hourly" | "session" | "person" | "organization";
export type LessonStatus =
  "scheduled" | "completed" | "cancelled" | "rescheduled";
export interface RecordBase {
  id: ID;
  user_id: ID;
  created_at: string;
  updated_at: string;
}
export interface Profile {
  id: ID;
  name: string;
  phone: string;
  default_rate: number;
}
export interface Payer extends RecordBase, SettlementDefaults {
  name: string;
  kind: "person" | "organization";
  contact: string;
  notes: string;
  archived: boolean;
}
export interface Organization extends RecordBase {
  name: string;
  contact: string;
  notes: string;
  payer_id: ID | null;
  archived: boolean;
}
export interface Venue extends RecordBase, SettlementDefaults {
  category_id?: ID | null;
  name: string;
  kind: "community" | "center" | "studio" | "other";
  city: string;
  address: string;
  contact: string;
  phone: string;
  notes: string;
  color: string;
  archived: boolean;
  default_rate: number;
  default_session_rate: number;
  default_minutes: number;
  billing: Billing;
  payer_id: ID | null;
  organization_id: ID | null;
  rent: number;
  commission_bps: number;
  collection: "self" | "agency";
}
export interface Student extends RecordBase {
  name: string;
  phone: string;
  line: string;
  category: string;
  default_rate: number;
  venue_id: ID | null;
  notes: string;
  archived: boolean;
}
export interface StudentPayer extends RecordBase {
  student_id: ID;
  payer_id: ID;
}
export interface Lesson extends RecordBase {
  course_kind?: "mat" | "equipment" | null;
  class_type_id?: ID | null;
  color?: string | null;
  settlement_type?: Settlement | null;
  due_date?: string | null;
  reminder_date?: string | null;
  name: string;
  category: string;
  kind: "individual" | "group" | "organization";
  venue_id: ID | null;
  payer_id: ID | null;
  organization_id: ID | null;
  temporary_client: string;
  starts_at: string;
  ends_at: string;
  status: LessonStatus;
  billing: Billing;
  unit_price: number;
  headcount: number;
  use_attendance: boolean;
  collection: "self" | "agency";
  rent: number;
  commission_bps: number;
  other_cost: number;
  gross: number;
  teacher_due: number;
  commission: number;
  cash_cost: number;
  cancellation_fee: number;
  waived: boolean;
  notes: string;
  recurrence_id: ID | null;
  completed_at: string | null;
  version: number;
}
export interface Attendee extends RecordBase {
  lesson_id: ID;
  student_id: ID;
  attendance: "pending" | "present" | "absent";
  billable: boolean;
  archived: boolean;
}
export interface Receivable extends RecordBase {
  lesson_id: ID;
  payer_id: ID | null;
  amount: number;
  recognized_on: string | null;
}
export interface Payment extends RecordBase {
  payer_id: ID;
  amount: number;
  paid_on: string;
  method: string;
  notes: string;
  proof_path: string | null;
  voided_at: string | null;
}
export interface Allocation extends RecordBase {
  payment_id: ID;
  receivable_id: ID;
  amount: number;
  allocated_on: string;
}
export interface Refund extends RecordBase {
  payment_id: ID;
  allocation_id: ID | null;
  amount: number;
  refunded_on: string;
  reason: string;
}
export interface Expense extends RecordBase {
  name: string;
  amount: number;
  incurred_on: string;
  category: string;
  venue_id: ID | null;
  lesson_id: ID | null;
  notes: string;
  auto_generated: boolean;
  voided_at: string | null;
}
export interface PaymentMethod extends RecordBase {
  bank_name: string;
  bank_code: string;
  account_name: string;
  account_number: string;
  notes: string;
  qr_path: string | null;
  is_default: boolean;
  archived: boolean;
}
export interface Invoice extends RecordBase {
  number: string;
  payer_id: ID;
  title: string;
  due_on: string;
  total: number;
  teacher_name: string;
  payer_name: string;
  bank_snapshot: PaymentMethod | null;
  notes: string;
  voided_at: string | null;
}
export interface InvoiceItem extends RecordBase {
  invoice_id: ID;
  receivable_id: ID;
  lesson_id: ID;
  description: string;
  starts_at: string;
  minutes: number;
  amount: number;
}
export interface ChangeLog extends RecordBase {
  lesson_id: ID | null;
  entity: string;
  entity_id: ID;
  action: string;
  before_data: unknown;
  after_data: unknown;
}
export interface RecurrenceRule extends RecordBase {
  weekdays: number[];
  until_date: string;
}
export interface DataSet {
  venue_categories: CatalogItem[];
  class_types: CatalogItem[];
  expense_categories: CatalogItem[];
  venues: Venue[];
  students: Student[];
  payers: Payer[];
  organizations: Organization[];
  student_payers: StudentPayer[];
  lessons: Lesson[];
  lesson_attendees: Attendee[];
  receivables: Receivable[];
  payments: Payment[];
  payment_allocations: Allocation[];
  refunds: Refund[];
  expenses: Expense[];
  payment_methods: PaymentMethod[];
  invoices: Invoice[];
  invoice_items: InvoiceItem[];
  lesson_change_logs: ChangeLog[];
  recurrence_rules: RecurrenceRule[];
}
export const emptyData: DataSet = {
  venue_categories: [],
  class_types: [],
  expense_categories: [],
  venues: [],
  students: [],
  payers: [],
  organizations: [],
  student_payers: [],
  lessons: [],
  lesson_attendees: [],
  receivables: [],
  payments: [],
  payment_allocations: [],
  refunds: [],
  expenses: [],
  payment_methods: [],
  invoices: [],
  invoice_items: [],
  lesson_change_logs: [],
  recurrence_rules: [],
};
