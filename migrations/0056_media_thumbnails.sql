-- A photograph's small copy, for the lists that show it on a card (P-03).
--
-- A card is a few hundred pixels wide, and every card asked for the whole
-- photograph: up to 2048 pixels and several hundred kilobytes each, on a
-- phone, in a cellar. The small copy is kept beside the photograph in the
-- bucket, under the photograph's key with `.thumbnail` after it; this column
-- says it is there, and how large it is. NULL: there is none yet, and the
-- photograph itself is served in its place.
ALTER TABLE media_assets ADD COLUMN thumbnail_byte_size INTEGER
  CHECK (thumbnail_byte_size IS NULL OR thumbnail_byte_size BETWEEN 1 AND 262144);
