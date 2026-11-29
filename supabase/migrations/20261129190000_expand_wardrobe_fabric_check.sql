-- Match the database constraint to the fabric picker and classifier vocabulary.
-- Existing rows remain valid; NULL remains allowed by SQL CHECK semantics.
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
