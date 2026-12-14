"""General policy guidance and durable, separate voice usage limits."""

from alembic import op

revision = "0010_scout_voice"
down_revision = "0009_manager_policy"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
        ALTER TABLE policy_questions ALTER COLUMN report_id DROP NOT NULL;
        ALTER TABLE policy_questions ADD CONSTRAINT policy_general_context
            CHECK (report_id IS NOT NULL OR
                (expense_id IS NULL AND submitted_line_id IS NULL AND persona = 'employee'));
        ALTER TABLE policy_questions ADD CONSTRAINT policy_session_owner
            FOREIGN KEY (session_id) REFERENCES demo_sessions(id) ON DELETE CASCADE;
        CREATE TABLE voice_usage (
            key VARCHAR(100) PRIMARY KEY,
            seconds INTEGER NOT NULL DEFAULT 0 CHECK (seconds >= 0),
            calls INTEGER NOT NULL DEFAULT 0 CHECK (calls >= 0)
        );
    """)


def downgrade():
    op.execute("""
        DO $$ BEGIN
            IF EXISTS (SELECT 1 FROM voice_usage) THEN
                RAISE EXCEPTION 'Voice usage exists; preserve the budget history';
            END IF;
        END $$;
        ALTER TABLE policy_questions ALTER COLUMN report_id SET NOT NULL;
        ALTER TABLE policy_questions DROP CONSTRAINT policy_general_context;
        ALTER TABLE policy_questions DROP CONSTRAINT policy_session_owner;
        DROP TABLE voice_usage;
    """)
