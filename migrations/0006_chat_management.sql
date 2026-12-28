ALTER TABLE workspace_chats ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1));
ALTER TABLE workspace_chats ADD COLUMN title_custom INTEGER NOT NULL DEFAULT 0 CHECK (title_custom IN (0, 1));
