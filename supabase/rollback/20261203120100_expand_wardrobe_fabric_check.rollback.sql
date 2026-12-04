-- Roll back R-54 fabric expansion, but only when no row uses the added values.
BEGIN;
LOCK TABLE public.wardrobe_items IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.wardrobe_items
    WHERE fabric IN ('viscose', 'canvas')
  ) THEN
    RAISE EXCEPTION 'Cannot roll back fabric vocabulary while rows use viscose or canvas';
  END IF;
END;
$$;

ALTER TABLE public.wardrobe_items
  DROP CONSTRAINT wardrobe_items_fabric_check,
  ADD CONSTRAINT wardrobe_items_fabric_check
    CHECK (fabric IN (
      'chiffon', 'silk', 'satin', 'linen', 'lace', 'cotton', 'jersey',
      'synthetic', 'knit', 'denim', 'tweed', 'wool', 'cashmere', 'suede',
      'leather', 'velvet', 'corduroy', 'george', 'swiss voile', 'aso-oke',
      'akwete', 'hollandais', 'cord lace', 'french lace', 'beaded lace',
      'ankara/wax print', 'adire', 'brocade', 'sequin', 'crepe', 'wool blend',
      'polyester blend'
    ));
COMMIT;
