"""Keep policy-only conversations distinct and reopenable."""

from alembic import op

revision = "0011_policy_chats"
down_revision = "0010_scout_voice"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
        ALTER TABLE policy_questions ADD COLUMN conversation_id UUID;
        UPDATE policy_questions SET conversation_id = request_id WHERE report_id IS NULL;
        ALTER TABLE policy_questions ADD CONSTRAINT policy_conversation_scope
            CHECK ((report_id IS NULL AND conversation_id IS NOT NULL) OR
                   (report_id IS NOT NULL AND conversation_id IS NULL));
    """)


def downgrade():
    op.execute("""
        DO $$ BEGIN
            IF EXISTS (SELECT 1 FROM policy_questions WHERE conversation_id IS NOT NULL) THEN
                RAISE EXCEPTION 'Policy conversations exist; preserve their history';
            END IF;
        END $$;
        ALTER TABLE policy_questions DROP CONSTRAINT policy_conversation_scope;
        ALTER TABLE policy_questions DROP COLUMN conversation_id;
    """)
