"""Separate persona guidance and bind manager context to immutable submitted lines."""

from alembic import op

revision = "0009_manager_policy"
down_revision = "0008_phase5_review"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
        ALTER TABLE policy_questions
        ADD COLUMN persona VARCHAR(16) NOT NULL DEFAULT 'employee',
        ADD COLUMN submitted_line_id UUID REFERENCES submitted_lines(id),
        ADD CONSTRAINT policy_question_persona CHECK (persona IN ('employee','manager'))
    """)


def downgrade():
    op.execute("""
        DO $$ BEGIN
            IF EXISTS (SELECT 1 FROM policy_questions WHERE persona = 'manager') THEN
                RAISE EXCEPTION 'Manager guidance exists; preserve its history';
            END IF;
        END $$;
        ALTER TABLE policy_questions DROP CONSTRAINT policy_question_persona,
        DROP COLUMN submitted_line_id, DROP COLUMN persona
    """)
