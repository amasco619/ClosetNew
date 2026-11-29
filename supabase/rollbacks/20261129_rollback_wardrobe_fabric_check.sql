-- Restore the original 17-value fabric constraint.
-- This fails if any row still uses one of the 15 added values.
ALTER TABLE public.wardrobe_items
  DROP CONSTRAINT wardrobe_items_fabric_check,
  ADD CONSTRAINT wardrobe_items_fabric_check
    CHECK (fabric IN (
      'chiffon', 'silk', 'satin', 'linen', 'lace', 'cotton', 'jersey',
      'synthetic', 'knit', 'denim', 'tweed', 'wool', 'cashmere', 'suede',
      'leather', 'velvet', 'corduroy'
    ));
