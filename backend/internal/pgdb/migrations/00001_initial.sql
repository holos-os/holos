-- Until the first release this is the only migration. Edit it in place and run
-- `task db:reset`.

-- +goose Up

-- Instance-wide state. The check on id limits the table to a single row.
CREATE TABLE instance (
    id                 boolean     PRIMARY KEY DEFAULT true CHECK (id),
    accent_color       text        NOT NULL DEFAULT '#7c3aed' CHECK (accent_color ~ '^#[0-9a-f]{6}$'),
    setup_step         text        NOT NULL DEFAULT 'instance_settings'
                                   CHECK (setup_step IN ('instance_settings', 'preferences', 'finish')),
    setup_completed_at timestamptz,
    CHECK (setup_completed_at IS NULL OR setup_step = 'finish')
);

INSERT INTO instance DEFAULT VALUES;

CREATE TABLE users (
    id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    oidc_issuer       text        NOT NULL,
    oidc_subject      text        NOT NULL,
    name              text        NOT NULL DEFAULT '',
    email             text        NOT NULL DEFAULT '',
    is_instance_admin boolean     NOT NULL DEFAULT false,
    created_at        timestamptz NOT NULL,
    updated_at        timestamptz NOT NULL,
    UNIQUE (oidc_issuer, oidc_subject)
);

CREATE TABLE user_preferences (
    user_id     uuid        PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    theme       text        NOT NULL CHECK (theme IN ('light', 'dark')),
    -- NULL until the user chooses one during setup.
    country     text        CHECK (country ~ '^[A-Z]{2}$'),
    time_zone   text        NOT NULL,
    date_format text        NOT NULL
                            CHECK (date_format IN ('dmy_slash', 'mdy_slash', 'ymd_dash', 'dmy_dot', 'dmy_text')),
    time_format text        NOT NULL CHECK (time_format IN ('12h', '24h')),
    week_start  text        NOT NULL CHECK (week_start IN ('monday', 'saturday', 'sunday')),
    updated_at  timestamptz NOT NULL
);

CREATE TABLE sessions (
    id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    -- SHA-256 of the cookie's token. The token itself is never stored.
    token_hash     bytea       NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
    user_agent     text        NOT NULL DEFAULT '',
    ip_address     inet,
    created_at     timestamptz NOT NULL,
    last_active_at timestamptz NOT NULL,
    -- The absolute limit. The idle limit is measured from last_active_at.
    expires_at     timestamptz NOT NULL
);

CREATE INDEX sessions_user_id_idx ON sessions (user_id);

-- Sign-ins that have left for the identity provider and not come back yet.
CREATE TABLE login_attempts (
    -- SHA-256 of the OAuth state.
    state_hash           bytea       PRIMARY KEY CHECK (octet_length(state_hash) = 32),
    nonce                text        NOT NULL,
    pkce_verifier        text        NOT NULL,
    return_path          text        NOT NULL,
    bootstrap_authorized boolean     NOT NULL DEFAULT false,
    created_at           timestamptz NOT NULL,
    expires_at           timestamptz NOT NULL
);
