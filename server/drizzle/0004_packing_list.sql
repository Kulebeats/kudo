-- The starter packing list, updated to the owner's own list. Changed only where it was never edited.
UPDATE "records" SET
  "data" = jsonb_set("data", '{packingList}', to_jsonb('Passport and visa
Tickets and itinerary
Wallet, cards and some cash
Phone, charger and travel adapter
Laptop and charger
Clothes for each day
Belt
Socks
Boxers
Watches
Toiletries
Deodorant
Toothpaste
Perfumes
Copies of documents'::text)),
  "field_times" = jsonb_set("field_times", '{packingList}', to_jsonb((extract(epoch from now()) * 1000)::bigint)),
  "rev" = nextval('records_rev_seq'),
  "updated_at" = now()
WHERE "id" = 'prefs' AND "data"->>'packingList' = 'Passport and visa
Tickets and itinerary
Wallet, cards and some cash
Phone, charger and travel adapter
Laptop and charger
Medicines
Toiletries
Clothes for each day
Copies of documents';
