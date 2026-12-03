-- Proposal only: apply only after the user approves this exact migration.
-- Add viscose and canvas to the current fabric constraint; NULL remains allowed.
ALTER TABLE public.wardrobe_items
  DROP CONSTRAINT wardrobe_items_fabric_check,
  ADD CONSTRAINT wardrobe_items_fabric_check
    CHECK (fabric IN (
      'chiffon', 'silk', 'satin', 'linen', 'lace', 'cotton', 'jersey',
      'synthetic', 'knit', 'denim', 'tweed', 'wool', 'cashmere', 'suede',
      'leather', 'velvet', 'corduroy', 'george', 'swiss voile', 'aso-oke',
      'akwete', 'hollandais', 'cord lace', 'french lace', 'beaded lace',
      'ankara/wax print', 'adire', 'brocade', 'sequin', 'crepe', 'wool blend',
      'polyester blend', 'viscose', 'canvas'
    ));
