create table invoices(id bigserial primary key, number text unique, vendor text, total numeric, pdf_url text, created_at timestamptz default now());
create table phones(id bigserial primary key, invoice_id bigint references invoices(id) on delete cascade, brand text, name text, storage text, qty integer default 1, price numeric, imei text);
alter table invoices enable row level security; alter table phones enable row level security;
-- Pour une base existante : alter table phones add column if not exists storage text, add column if not exists qty integer default 1;
