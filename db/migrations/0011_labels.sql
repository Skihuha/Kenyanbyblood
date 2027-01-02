-- D37: a unit that passed is labelled where it is kept. The label carries the blood type the laboratory found, and a person confirms it is on the right bag.
alter table bms.blood_inventory add column labelled_at timestamptz, add column labelled_by uuid references bms.users, add check ((labelled_at is null) = (labelled_by is null));
