-- Add a dedicated source for customer and field catalogue availability attempts.
alter type public.demand_source add value if not exists 'catalogue_attempt';
