-- 003 filtered on the new, still empty column, so it copied nothing.
UPDATE notes SET content = body WHERE content IS NULL;
