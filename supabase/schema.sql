-- Kho lưu lâu dài của shop. Máy chủ đọc và ghi bằng secret key; khóa công khai không có quyền gì.
create table public.shop_customers (
  email text primary key,
  password_hash text not null,
  created_at bigint not null
);

-- Mỗi lần chạy của máy chủ có run_id riêng, nên hai bản chạy chồng lúc cập nhật không ghi đè nhau.
create table public.shop_orders (
  run_id text not null,
  order_id bigint not null,
  email text not null,
  created_at bigint not null,
  data jsonb not null,
  primary key (run_id, order_id)
);

alter table public.shop_customers enable row level security;
alter table public.shop_orders enable row level security;
revoke all on public.shop_customers, public.shop_orders from anon, authenticated;
grant select, insert, update on public.shop_customers, public.shop_orders to service_role;
