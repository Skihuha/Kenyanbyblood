-- Donor numbers no longer need the pgcrypto extension, which Supabase keeps in a schema our roles cannot use.
create or replace function bms.new_donor_ref() returns text language plpgsql volatile as $$
declare a text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; r text := ''; b bytea;
begin
  -- bytes 0 to 5 and 10 to 15 of a version 4 UUID are fully random; 6 to 9 are partly fixed
  b := uuid_send(gen_random_uuid());
  for i in 0..7 loop r := r || substr(a, (get_byte(b, case when i < 6 then i else i + 4 end) & 31) + 1, 1); end loop;
  return 'don_' || r;
end $$;
